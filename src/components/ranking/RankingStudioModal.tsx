import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  pointerWithin,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Download,
  GripVertical,
  Inbox,
  Loader2,
  MessageSquareQuote,
  Palette,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Star,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import type { MediaKind, RankingBoard, RankingItem, RankingTierDef } from '../../types/schema';
import {
  H2L_PRESET_TIERS,
  TIER_PRESET_TIERS,
  createDefaultRankingBoard,
  type RankingTierPreset,
} from '../../data/defaults';
import { clearSandbox, readSandbox, writeSandbox } from '../../store/storage';
import { useAppStore } from '../../store/useAppStore';
import { useRankingHistory } from '../../hooks/useRankingHistory';
import { exportRankingBoardAsPng } from '../../utils/rankingCanvasExport';
import { CoverImage } from '../common/CoverImage';
import { ModalShell } from '../common/ModalShell';
import { RankingPoolImporter } from './RankingPoolImporter';

export interface RankingStudioModalProps {
  open: boolean;
  onClose: () => void;
  mode: 'owner' | 'visitor';
  initialBoardId?: string;
}

interface SandboxPayload {
  version: 1;
  sourceBoardId: string;
  board: RankingBoard;
  updatedAt: string;
}

function cloneBoard(board: RankingBoard): RankingBoard {
  const items: Record<string, RankingItem> = {};
  for (const [id, item] of Object.entries(board.items)) {
    items[id] = {
      ...item,
      ...(item.entityRef ? { entityRef: { ...item.entityRef } } : {}),
    };
  }
  return {
    ...board,
    tiers: board.tiers.map((tier) => ({
      ...tier,
      itemIds: [...tier.itemIds],
    })),
    poolItemIds: [...board.poolItemIds],
    items,
  };
}

function isValidRankingBoard(value: unknown): value is RankingBoard {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const candidate = value as Partial<RankingBoard>;
  if (
    typeof candidate.id !== 'string' ||
    typeof candidate.title !== 'string' ||
    !Array.isArray(candidate.tiers) ||
    !Array.isArray(candidate.poolItemIds) ||
    typeof candidate.items !== 'object' ||
    candidate.items === null ||
    Array.isArray(candidate.items)
  ) {
    return false;
  }

  for (const tier of candidate.tiers) {
    if (!tier || typeof tier !== 'object' || Array.isArray(tier)) return false;
    const tierRecord = tier as Partial<RankingTierDef>;
    if (
      typeof tierRecord.id !== 'string' ||
      typeof tierRecord.label !== 'string' ||
      typeof tierRecord.color !== 'string' ||
      !Array.isArray(tierRecord.itemIds) ||
      !tierRecord.itemIds.every((id) => typeof id === 'string')
    ) {
      return false;
    }
  }

  if (!candidate.poolItemIds.every((id) => typeof id === 'string')) {
    return false;
  }

  for (const item of Object.values(candidate.items)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
    const itemRecord = item as Partial<RankingItem>;
    if (typeof itemRecord.id !== 'string' || typeof itemRecord.label !== 'string') {
      return false;
    }
  }

  return true;
}

function readValidSandboxBoard(fallbackSourceId: string): RankingBoard | null {
  const raw = readSandbox<unknown>();
  if (!raw) return null;
  if (isValidRankingBoard(raw)) {
    return cloneBoard(raw);
  }
  if (
    typeof raw === 'object' &&
    raw !== null &&
    'board' in raw &&
    isValidRankingBoard((raw as SandboxPayload).board)
  ) {
    const payload = raw as SandboxPayload;
    if (
      payload.sourceBoardId &&
      fallbackSourceId &&
      payload.sourceBoardId !== fallbackSourceId
    ) {
      return null;
    }
    return cloneBoard(payload.board);
  }
  return null;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  return target.isContentEditable;
}

function findItemContainer(board: RankingBoard, itemId: string): string | null {
  if (board.poolItemIds.includes(itemId)) return 'pool';
  for (const tier of board.tiers) {
    if (tier.itemIds.includes(itemId)) return `tier:${tier.id}`;
  }
  return null;
}

function resolveDropContainer(board: RankingBoard, overId: string): string | null {
  if (overId === 'pool') return 'pool';
  if (overId.startsWith('tier:')) {
    const tierId = overId.slice('tier:'.length);
    return board.tiers.some((t) => t.id === tierId) ? overId : null;
  }
  return findItemContainer(board, overId);
}

const rankingCollisionDetection: CollisionDetection = (args) => {
  const pointerCollisions = pointerWithin(args);
  if (pointerCollisions.length > 0) {
    return pointerCollisions;
  }
  return closestCenter(args);
};

interface SortableRankingCardProps {
  item: RankingItem;
  tierColor?: string;
  selected: boolean;
  onSelect: () => void;
  onEditRoast: () => void;
}

function SortableRankingCard({
  item,
  tierColor,
  selected,
  onSelect,
  onEditRoast,
}: SortableRankingCardProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: item.id,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    borderColor: selected ? 'var(--accent)' : 'var(--border-subtle)',
    backgroundColor: 'var(--bg-canvas)',
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      data-ranking-item={item.id}
      className={`group relative flex w-[92px] shrink-0 flex-col overflow-hidden rounded-xl border text-left transition select-none sm:w-[100px] ${
        isDragging ? 'z-20 opacity-40 shadow-lg' : 'shadow-xs hover:shadow-sm'
      } ${selected ? 'ring-2 ring-[var(--accent)] ring-offset-1' : ''}`}
    >
      {/* 触控拖拽手柄（touch-action: none，避免与页面滚动冲突） */}
      <button
        ref={setActivatorNodeRef}
        type="button"
        {...attributes}
        {...listeners}
        aria-label={`拖拽 ${item.label}`}
        data-drag-handle="true"
        style={{ touchAction: 'none' }}
        className="absolute top-1 left-1 z-10 flex h-5 w-5 cursor-grab items-center justify-center rounded-md bg-black/55 text-white opacity-85 transition hover:bg-black/75 active:cursor-grabbing"
      >
        <GripVertical className="h-3 w-3" aria-hidden="true" />
      </button>

      {/* 单条锐评编辑按钮 */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onEditRoast();
        }}
        title={item.roast ? `编辑锐评：${item.roast}` : '添加单条锐评'}
        aria-label={`编辑 ${item.label} 的锐评`}
        className={`absolute top-1 right-1 z-10 flex h-5 w-5 cursor-pointer items-center justify-center rounded-md transition ${
          item.roast
            ? 'bg-amber-500 text-white shadow-xs hover:bg-amber-600'
            : 'bg-black/50 text-white/90 opacity-85 hover:bg-black/75'
        }`}
      >
        <MessageSquareQuote className="h-3 w-3" aria-hidden="true" />
      </button>

      {/* 点击选中主体 → 快速归入档位 */}
      <button
        type="button"
        onClick={onSelect}
        className="flex w-full cursor-pointer flex-col text-left focus:outline-none"
      >
        {item.coverUrl ? (
          <CoverImage
            src={item.coverUrl}
            alt={item.label}
            title={item.label}
            width={200}
            shape="rect"
            showTitleOnFallback={false}
            className="h-[92px] w-full sm:h-[100px]"
          />
        ) : (
          <div className="flex h-[92px] w-full flex-col items-center justify-center gap-1 bg-black/[0.04] px-1.5 text-center sm:h-[100px] dark:bg-white/[0.06]">
            {tierColor && (
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: tierColor }}
              />
            )}
            <span className="line-clamp-3 text-[11px] leading-tight font-bold">{item.label}</span>
          </div>
        )}
        <div className="w-full px-1.5 py-1">
          <div className="truncate text-[11px] font-semibold">{item.label}</div>
          {item.roast && (
            <div className="truncate text-[9px] font-medium text-amber-600 dark:text-amber-400">
              {item.roast}
            </div>
          )}
        </div>
      </button>
    </div>
  );
}

interface DroppableTierRowProps {
  tier: RankingTierDef;
  items: RankingItem[];
  selectedItemId: string | null;
  onSelectItem: (itemId: string) => void;
  onEditRoast: (itemId: string) => void;
}

function DroppableTierRow({
  tier,
  items,
  selectedItemId,
  onSelectItem,
  onEditRoast,
}: DroppableTierRowProps) {
  const { isOver, setNodeRef } = useDroppable({ id: `tier:${tier.id}` });

  return (
    <div
      ref={setNodeRef}
      data-tier-dropzone={tier.id}
      className={`flex min-h-[112px] overflow-hidden rounded-2xl border transition ${
        isOver ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/40' : ''
      }`}
      style={
        isOver
          ? { backgroundColor: 'var(--bg-surface)' }
          : { borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }
      }
    >
      <div
        className="flex w-20 shrink-0 flex-col items-center justify-center px-1.5 py-2 text-center sm:w-28"
        style={{
          backgroundColor: tier.color,
          color: tier.textColor ?? '#1F2937',
        }}
      >
        <span className="line-clamp-2 text-sm font-extrabold break-words sm:text-base">
          {tier.label}
        </span>
        <span className="mt-0.5 text-[10px] font-medium opacity-75">{items.length}</span>
      </div>

      <SortableContext items={tier.itemIds} strategy={rectSortingStrategy}>
        <div className="flex min-h-[112px] flex-1 flex-wrap content-start items-start gap-2 p-2.5">
          {items.length === 0 ? (
            <div
              className="flex h-[96px] w-full items-center justify-center rounded-xl border border-dashed text-xs"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
            >
              拖拽条目至此，或点击条目后一键归入「{tier.label}」
            </div>
          ) : (
            items.map((item) => (
              <SortableRankingCard
                key={item.id}
                item={item}
                tierColor={tier.color}
                selected={selectedItemId === item.id}
                onSelect={() => onSelectItem(item.id)}
                onEditRoast={() => onEditRoast(item.id)}
              />
            ))
          )}
        </div>
      </SortableContext>
    </div>
  );
}

interface DroppablePoolAreaProps {
  poolItemIds: string[];
  items: RankingItem[];
  selectedItemId: string | null;
  onSelectItem: (itemId: string) => void;
  onEditRoast: (itemId: string) => void;
}

function DroppablePoolArea({
  poolItemIds,
  items,
  selectedItemId,
  onSelectItem,
  onEditRoast,
}: DroppablePoolAreaProps) {
  const { isOver, setNodeRef } = useDroppable({ id: 'pool' });

  return (
    <div
      ref={setNodeRef}
      data-pool-dropzone="true"
      className={`rounded-2xl border p-3 transition ${
        isOver ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/40' : ''
      }`}
      style={
        isOver
          ? { backgroundColor: 'var(--bg-surface)' }
          : { borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }
      }
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold">
          <Inbox className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
          <span>待排池 ({items.length})</span>
        </div>
        <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
          点击任意条目可弹出快捷档位条一键归入
        </span>
      </div>

      <SortableContext items={poolItemIds} strategy={rectSortingStrategy}>
        <div className="flex min-h-[108px] flex-wrap content-start items-start gap-2">
          {items.length === 0 ? (
            <div
              className="flex h-[96px] w-full items-center justify-center rounded-xl border border-dashed text-xs"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
            >
              待排池为空，可使用上方导入面板添加番剧、角色或自定义条目
            </div>
          ) : (
            items.map((item) => (
              <SortableRankingCard
                key={item.id}
                item={item}
                selected={selectedItemId === item.id}
                onSelect={() => onSelectItem(item.id)}
                onEditRoast={() => onEditRoast(item.id)}
              />
            ))
          )}
        </div>
      </SortableContext>
    </div>
  );
}

interface StudioInnerProps {
  mode: 'owner' | 'visitor';
  initialBoardId?: string;
  onClose: () => void;
}

function makeBoardId(): string {
  return `board-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function makeTierId(): string {
  return `tier-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function RankingStudioInner({ mode, initialBoardId, onClose }: StudioInnerProps) {
  const { data, updateData } = useAppStore();
  const isOwner = mode === 'owner';

  const sourceBoardsSnapshot = useMemo<RankingBoard[]>(() => {
    if (data.rankings.boards.length > 0) {
      return data.rankings.boards.map(cloneBoard);
    }
    return [createDefaultRankingBoard()];
  }, [data.rankings.boards]);

  const initialSourceBoard = useMemo<RankingBoard>(() => {
    const preferredId = initialBoardId || data.rankings.activeBoardId;
    return (
      sourceBoardsSnapshot.find((b) => b.id === preferredId) ??
      sourceBoardsSnapshot[0] ??
      createDefaultRankingBoard()
    );
  }, [data.rankings.activeBoardId, initialBoardId, sourceBoardsSnapshot]);

  // 站长模式：管理完整榜单列表与默认榜单开关
  const [ownerBoards, setOwnerBoards] = useState<RankingBoard[]>(() => sourceBoardsSnapshot);
  const [ownerActiveBoardId, setOwnerActiveBoardId] = useState<string>(
    () => data.rankings.activeBoardId || initialSourceBoard.id,
  );
  const [allowVisitorSandbox, setAllowVisitorSandbox] = useState<boolean>(
    () => data.rankings.allowVisitorSandbox,
  );
  const [editingBoardId, setEditingBoardId] = useState<string>(() => initialSourceBoard.id);

  // 初始化当前工作板（访客优先恢复 sandbox:v1）
  const history = useRankingHistory<RankingBoard>(
    () => {
      if (!isOwner) {
        const sandboxBoard = readValidSandboxBoard(initialSourceBoard.id);
        if (sandboxBoard) return sandboxBoard;
      }
      return cloneBoard(initialSourceBoard);
    },
    { maxSteps: 50 },
  );

  const currentBoard = history.present;
  const hasUserEditedRef = useRef(false);

  // 本地文本/取色草稿态：避免按键或拖动取色器逐帧压爆 50 步撤销栈
  const boardMetaKey = `${currentBoard.id}\0${currentBoard.title}\0${currentBoard.subtitle ?? ''}`;
  const [prevBoardMetaKey, setPrevBoardMetaKey] = useState(boardMetaKey);
  const [titleDraft, setTitleDraft] = useState(currentBoard.title);
  const [subtitleDraft, setSubtitleDraft] = useState(currentBoard.subtitle ?? '');

  if (boardMetaKey !== prevBoardMetaKey) {
    setPrevBoardMetaKey(boardMetaKey);
    setTitleDraft(currentBoard.title);
    setSubtitleDraft(currentBoard.subtitle ?? '');
  }

  type TierFieldPatch = Partial<Pick<RankingTierDef, 'label' | 'color' | 'textColor'>>;
  const [tierDrafts, setTierDrafts] = useState<Record<string, TierFieldPatch>>({});
  const pendingTierPatchesRef = useRef<Map<string, TierFieldPatch>>(new Map());
  const tierCommitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sandboxTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingSandboxPayloadRef = useRef<SandboxPayload | null>(null);

  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [roastEditingId, setRoastEditingId] = useState<string | null>(null);
  const [roastDraft, setRoastDraft] = useState('');
  const [showTierCustomizer, setShowTierCustomizer] = useState(false);
  const [showImporter, setShowImporter] = useState(true);
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    setStatusMessage({ type, text });
    if (statusTimerRef.current !== null) {
      clearTimeout(statusTimerRef.current);
    }
    statusTimerRef.current = setTimeout(() => {
      statusTimerRef.current = null;
      setStatusMessage(null);
    }, 3500);
  }, []);

  const clearTierDraftState = useCallback(() => {
    if (tierCommitTimerRef.current !== null) {
      clearTimeout(tierCommitTimerRef.current);
      tierCommitTimerRef.current = null;
    }
    pendingTierPatchesRef.current.clear();
    setTierDrafts({});
  }, []);

  const flushSandbox = useCallback(() => {
    if (sandboxTimerRef.current !== null) {
      clearTimeout(sandboxTimerRef.current);
      sandboxTimerRef.current = null;
    }
    if (pendingSandboxPayloadRef.current) {
      writeSandbox(pendingSandboxPayloadRef.current);
      pendingSandboxPayloadRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      if (statusTimerRef.current !== null) {
        clearTimeout(statusTimerRef.current);
        statusTimerRef.current = null;
      }
      if (tierCommitTimerRef.current !== null) {
        clearTimeout(tierCommitTimerRef.current);
        tierCommitTimerRef.current = null;
      }
      flushSandbox();
    };
  }, [flushSandbox]);

  // 访客沙盒隔离自动持久化：300ms 防抖写 sandbox:v1，卸载时 flush，绝不调用 AppStore.updateData
  useEffect(() => {
    if (isOwner || !hasUserEditedRef.current) return;
    const payload: SandboxPayload = {
      version: 1,
      sourceBoardId: initialSourceBoard.id,
      board: currentBoard,
      updatedAt: new Date().toISOString(),
    };
    pendingSandboxPayloadRef.current = payload;
    if (sandboxTimerRef.current !== null) {
      clearTimeout(sandboxTimerRef.current);
    }
    sandboxTimerRef.current = setTimeout(() => {
      sandboxTimerRef.current = null;
      if (pendingSandboxPayloadRef.current) {
        writeSandbox(pendingSandboxPayloadRef.current);
        pendingSandboxPayloadRef.current = null;
      }
    }, 300);
  }, [currentBoard, initialSourceBoard.id, isOwner]);

  const commitBoard = useCallback(
    (updater: RankingBoard | ((prev: RankingBoard) => RankingBoard)) => {
      hasUserEditedRef.current = true;
      history.push((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        return {
          ...next,
          updatedAt: new Date().toISOString(),
        };
      });
    },
    [history],
  );

  const applyPendingDraftsToBoard = useCallback(
    (board: RankingBoard): RankingBoard => {
      const patches = pendingTierPatchesRef.current;
      const nextTitle = titleDraft !== board.title ? titleDraft : board.title;
      const nextSubtitle =
        subtitleDraft !== (board.subtitle ?? '') ? subtitleDraft : board.subtitle;
      const hasTierPatches = patches.size > 0;
      if (nextTitle === board.title && nextSubtitle === board.subtitle && !hasTierPatches) {
        return board;
      }
      return {
        ...board,
        title: nextTitle,
        subtitle: nextSubtitle,
        ...(hasTierPatches
          ? {
              presetType: 'custom' as const,
              tiers: board.tiers.map((tier) => {
                const patch = patches.get(tier.id);
                return patch ? { ...tier, ...patch } : tier;
              }),
            }
          : {}),
      };
    },
    [titleDraft, subtitleDraft],
  );

  const flushTierDrafts = useCallback(() => {
    if (tierCommitTimerRef.current !== null) {
      clearTimeout(tierCommitTimerRef.current);
      tierCommitTimerRef.current = null;
    }
    const entries = Array.from(pendingTierPatchesRef.current.entries());
    if (entries.length === 0) return;
    const patchMap = new Map(entries);
    pendingTierPatchesRef.current.clear();
    setTierDrafts({});
    commitBoard((prev) => ({
      ...prev,
      presetType: 'custom',
      tiers: prev.tiers.map((tier) => {
        const patch = patchMap.get(tier.id);
        return patch ? { ...tier, ...patch } : tier;
      }),
    }));
  }, [commitBoard]);

  const commitTitleDraft = useCallback(() => {
    if (titleDraft !== currentBoard.title) {
      commitBoard((prev) => ({ ...prev, title: titleDraft }));
    }
  }, [titleDraft, currentBoard.title, commitBoard]);

  const commitSubtitleDraft = useCallback(() => {
    if (subtitleDraft !== (currentBoard.subtitle ?? '')) {
      commitBoard((prev) => ({ ...prev, subtitle: subtitleDraft }));
    }
  }, [subtitleDraft, currentBoard.subtitle, commitBoard]);

  // 快捷键 Ctrl+Z / Cmd+Z 撤销，Ctrl+Shift+Z / Cmd+Shift+Z 重做
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isEditableTarget(event.target)) return;
      if (!(event.ctrlKey || event.metaKey)) return;
      if (event.key.toLowerCase() !== 'z') return;

      event.preventDefault();
      hasUserEditedRef.current = true;
      clearTierDraftState();
      if (event.shiftKey) {
        history.redo();
      } else {
        history.undo();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [history, clearTierDraftState]);

  // DnD 传感器（桌面鼠标 6px 触发；手机触控 200ms / 5px 容差防误触）
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const handleDragStart = (event: DragStartEvent) => {
    setActiveDragId(String(event.active.id));
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveDragId(null);
    if (!over) return;

    const activeId = String(active.id);
    const overId = String(over.id);
    if (activeId === overId) return;

    commitBoard((prev) => {
      const fromContainer = findItemContainer(prev, activeId);
      const toContainer = resolveDropContainer(prev, overId);
      if (!fromContainer || !toContainer) return prev;

      const getList = (board: RankingBoard, container: string): string[] => {
        if (container === 'pool') return board.poolItemIds;
        const tid = container.slice('tier:'.length);
        return board.tiers.find((t) => t.id === tid)?.itemIds ?? [];
      };

      const setList = (
        board: RankingBoard,
        container: string,
        nextIds: string[],
      ): RankingBoard => {
        if (container === 'pool') {
          return { ...board, poolItemIds: nextIds };
        }
        const tid = container.slice('tier:'.length);
        return {
          ...board,
          tiers: board.tiers.map((t) => (t.id === tid ? { ...t, itemIds: nextIds } : t)),
        };
      };

      const sourceIds = [...getList(prev, fromContainer)];
      const sourceIndex = sourceIds.indexOf(activeId);
      if (sourceIndex === -1) return prev;

      if (fromContainer === toContainer) {
        const overIndex = sourceIds.indexOf(overId);
        if (overIndex === -1 || overIndex === sourceIndex) return prev;
        return setList(prev, fromContainer, arrayMove(sourceIds, sourceIndex, overIndex));
      }

      const destIds = [...getList(prev, toContainer)];
      sourceIds.splice(sourceIndex, 1);

      const overItemIndex = destIds.indexOf(overId);
      if (overItemIndex >= 0) {
        destIds.splice(overItemIndex, 0, activeId);
      } else {
        destIds.push(activeId);
      }

      let nextBoard = setList(prev, fromContainer, sourceIds);
      nextBoard = setList(nextBoard, toContainer, destIds);
      return nextBoard;
    });
  };

  // 点击快速归入档位（手机端双保险）
  const handleQuickAssign = (itemId: string, targetContainer: string) => {
    commitBoard((prev) => {
      if (!prev.items[itemId]) return prev;
      const nextPool = prev.poolItemIds.filter((id) => id !== itemId);
      const nextTiers = prev.tiers.map((tier) => ({
        ...tier,
        itemIds: tier.itemIds.filter((id) => id !== itemId),
      }));

      if (targetContainer === 'pool') {
        nextPool.push(itemId);
      } else {
        const target = nextTiers.find((t) => `tier:${t.id}` === targetContainer);
        if (target) {
          target.itemIds.push(itemId);
        } else {
          nextPool.push(itemId);
        }
      }

      return {
        ...prev,
        poolItemIds: nextPool,
        tiers: nextTiers,
      };
    });
  };

  const handleRemoveItem = (itemId: string) => {
    commitBoard((prev) => {
      const nextItems = { ...prev.items };
      delete nextItems[itemId];
      return {
        ...prev,
        items: nextItems,
        poolItemIds: prev.poolItemIds.filter((id) => id !== itemId),
        tiers: prev.tiers.map((tier) => ({
          ...tier,
          itemIds: tier.itemIds.filter((id) => id !== itemId),
        })),
      };
    });
    if (selectedItemId === itemId) setSelectedItemId(null);
    if (roastEditingId === itemId) setRoastEditingId(null);
  };

  const handleImportItems = (newItems: RankingItem[]) => {
    if (newItems.length === 0) return;
    commitBoard((prev) => {
      const nextItems = { ...prev.items };
      const nextPool = [...prev.poolItemIds];
      for (const item of newItems) {
        let id = item.id;
        while (nextItems[id]) {
          id = `${item.id}-${Math.random().toString(36).slice(2, 5)}`;
        }
        nextItems[id] = { ...item, id };
        nextPool.push(id);
      }
      return {
        ...prev,
        items: nextItems,
        poolItemIds: nextPool,
      };
    });
  };

  // 单条锐评编辑
  const openRoastEditor = (itemId: string) => {
    const item = currentBoard.items[itemId];
    if (!item) return;
    setRoastEditingId(itemId);
    setRoastDraft(item.roast ?? '');
  };

  const saveRoast = () => {
    if (!roastEditingId) return;
    const trimmed = roastDraft.trim();
    const targetId = roastEditingId;
    commitBoard((prev) => {
      const existing = prev.items[targetId];
      if (!existing) return prev;
      const updatedItem: RankingItem = { ...existing };
      if (trimmed) {
        updatedItem.roast = trimmed;
      } else {
        delete updatedItem.roast;
      }
      return {
        ...prev,
        items: {
          ...prev.items,
          [targetId]: updatedItem,
        },
      };
    });
    setRoastEditingId(null);
    setRoastDraft('');
  };

  // 档位自定义
  const applyTierPreset = (
    presetType: 'h2l' | 'tier',
    presetTiers: readonly RankingTierPreset[],
  ) => {
    commitBoard((prev) => {
      const mappedTiers: RankingTierDef[] = presetTiers.map((tpl, idx) => ({
        id: tpl.id,
        label: tpl.label,
        color: tpl.color,
        ...(tpl.textColor !== undefined ? { textColor: tpl.textColor } : {}),
        itemIds: prev.tiers[idx] ? [...prev.tiers[idx].itemIds] : [],
      }));

      const overflowIds: string[] = [];
      for (let i = presetTiers.length; i < prev.tiers.length; i += 1) {
        overflowIds.push(...prev.tiers[i].itemIds);
      }

      return {
        ...prev,
        presetType,
        tiers: mappedTiers,
        poolItemIds: [...prev.poolItemIds, ...overflowIds],
      };
    });
    showToast('success', presetType === 'h2l' ? '已套用「从夯到拉」档位预设' : '已套用「S++~C」档位预设');
  };

  const stageTierDraft = (
    tierId: string,
    patch: TierFieldPatch,
    debounceCommit: boolean,
  ) => {
    setTierDrafts((prev) => ({
      ...prev,
      [tierId]: { ...prev[tierId], ...patch },
    }));
    const prevPending = pendingTierPatchesRef.current.get(tierId);
    pendingTierPatchesRef.current.set(tierId, { ...prevPending, ...patch });

    if (debounceCommit) {
      if (tierCommitTimerRef.current !== null) {
        clearTimeout(tierCommitTimerRef.current);
      }
      tierCommitTimerRef.current = setTimeout(() => {
        tierCommitTimerRef.current = null;
        flushTierDrafts();
      }, 250);
    }
  };

  const addTier = () => {
    commitBoard((prev) => ({
      ...prev,
      presetType: 'custom',
      tiers: [
        ...prev.tiers,
        {
          id: makeTierId(),
          label: `新档位 ${prev.tiers.length + 1}`,
          color: '#6366F1',
          textColor: '#FFFFFF',
          itemIds: [],
        },
      ],
    }));
  };

  const moveTier = (index: number, delta: -1 | 1) => {
    commitBoard((prev) => {
      const targetIndex = index + delta;
      if (targetIndex < 0 || targetIndex >= prev.tiers.length) return prev;
      return {
        ...prev,
        presetType: 'custom',
        tiers: arrayMove(prev.tiers, index, targetIndex),
      };
    });
  };

  const deleteTier = (tierId: string) => {
    commitBoard((prev) => {
      if (prev.tiers.length <= 1) return prev;
      const target = prev.tiers.find((t) => t.id === tierId);
      if (!target) return prev;
      return {
        ...prev,
        presetType: 'custom',
        tiers: prev.tiers.filter((t) => t.id !== tierId),
        poolItemIds: [...prev.poolItemIds, ...target.itemIds],
      };
    });
  };

  // 清空排位回待排池
  const handleClearToPool = () => {
    commitBoard((prev) => {
      const movedIds: string[] = [];
      for (const tier of prev.tiers) {
        movedIds.push(...tier.itemIds);
      }
      if (movedIds.length === 0) return prev;
      return {
        ...prev,
        tiers: prev.tiers.map((tier) => ({ ...tier, itemIds: [] })),
        poolItemIds: [...prev.poolItemIds, ...movedIds],
      };
    });
    showToast('success', '已将全部已排条目放回待排池（可撤销）');
  };

  // 访客重置沙盒
  const handleResetSandbox = () => {
    if (sandboxTimerRef.current !== null) {
      clearTimeout(sandboxTimerRef.current);
      sandboxTimerRef.current = null;
    }
    pendingSandboxPayloadRef.current = null;
    clearTierDraftState();
    clearSandbox();
    hasUserEditedRef.current = false;
    setSelectedItemId(null);
    setRoastEditingId(null);
    history.reset(cloneBoard(initialSourceBoard));
    showToast('success', '沙盒已重置为当前主页榜单');
  };

  // 站长模式：切换/新建/删除/设为主页默认榜单
  const syncOwnerBoardDraft = (nextEditingId: string, boardsList: RankingBoard[]) => {
    const target = boardsList.find((b) => b.id === nextEditingId) ?? boardsList[0];
    if (!target) return;
    clearTierDraftState();
    setEditingBoardId(target.id);
    setSelectedItemId(null);
    setRoastEditingId(null);
    history.reset(cloneBoard(target));
  };

  const handleSwitchOwnerBoard = (targetId: string) => {
    if (!isOwner || targetId === editingBoardId) return;
    const latestCurrent = applyPendingDraftsToBoard(currentBoard);
    const savedList = ownerBoards.map((b) => (b.id === editingBoardId ? cloneBoard(latestCurrent) : b));
    setOwnerBoards(savedList);
    syncOwnerBoardDraft(targetId, savedList);
  };

  const handleCreateOwnerBoard = () => {
    if (!isOwner) return;
    const latestCurrent = applyPendingDraftsToBoard(currentBoard);
    const savedList = ownerBoards.map((b) => (b.id === editingBoardId ? cloneBoard(latestCurrent) : b));
    const newBoard = createDefaultRankingBoard({
      id: makeBoardId(),
      title: `新榜单 ${savedList.length + 1}`,
      subtitle: '自定义你的专属排行榜',
      presetType: 'h2l',
      updatedAt: new Date().toISOString(),
    });
    const nextList = [...savedList, newBoard];
    setOwnerBoards(nextList);
    syncOwnerBoardDraft(newBoard.id, nextList);
    showToast('success', `已新建榜单「${newBoard.title}」`);
  };

  const handleDeleteOwnerBoard = () => {
    if (!isOwner || ownerBoards.length <= 1) return;
    const remaining = ownerBoards.filter((b) => b.id !== editingBoardId);
    const fallbackId = remaining[0].id;
    setOwnerBoards(remaining);
    if (ownerActiveBoardId === editingBoardId) {
      setOwnerActiveBoardId(fallbackId);
    }
    syncOwnerBoardDraft(fallbackId, remaining);
    showToast('success', '已删除当前榜单（保存后生效）');
  };

  const handleSaveOwner = (closeAfter: boolean) => {
    if (!isOwner) return;
    const latestCurrent = applyPendingDraftsToBoard(currentBoard);
    clearTierDraftState();
    const nextBoards = ownerBoards.map((b) =>
      b.id === editingBoardId ? cloneBoard(latestCurrent) : b,
    );
    const validActiveId = nextBoards.some((b) => b.id === ownerActiveBoardId)
      ? ownerActiveBoardId
      : nextBoards[0].id;

    setOwnerBoards(nextBoards);
    setOwnerActiveBoardId(validActiveId);
    if (latestCurrent !== currentBoard) {
      commitBoard(latestCurrent);
    }

    updateData((prev) => ({
      ...prev,
      rankings: {
        activeBoardId: validActiveId,
        allowVisitorSandbox,
        boards: nextBoards,
      },
    }));

    showToast('success', '榜单更改已保存到本地草稿');
    if (closeAfter) {
      onClose();
    }
  };

  // 一键导出 PNG 长图
  const handleExportPng = async () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      await exportRankingBoardAsPng(applyPendingDraftsToBoard(currentBoard), {
        imageProxyPrefix: data.meta.imageProxyPrefix,
        themeMode: data.theme.mode,
      });
      showToast('success', '长图导出成功，已开始下载 PNG');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : '长图导出失败，请稍后重试');
    } finally {
      setIsExporting(false);
    }
  };

  const existingEntityRefs = useMemo(() => {
    const refs: Array<{ kind: MediaKind; id: string }> = [];
    for (const item of Object.values(currentBoard.items)) {
      if (item.entityRef) refs.push(item.entityRef);
    }
    return refs;
  }, [currentBoard.items]);

  const poolItems = useMemo(
    () =>
      currentBoard.poolItemIds
        .map((id) => currentBoard.items[id])
        .filter((item): item is RankingItem => Boolean(item)),
    [currentBoard.items, currentBoard.poolItemIds],
  );

  const selectedItem = selectedItemId ? currentBoard.items[selectedItemId] ?? null : null;
  const activeDragItem = activeDragId ? currentBoard.items[activeDragId] ?? null : null;
  const roastItem = roastEditingId ? currentBoard.items[roastEditingId] ?? null : null;

  return (
    <div className="space-y-4">
      {/* 模式说明与状态栏 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {isOwner ? (
            <span className="rounded-full bg-[var(--accent)]/12 px-2.5 py-1 text-xs font-semibold text-[var(--accent)]">
              站长编辑模式 · 保存写回草稿
            </span>
          ) : (
            <span className="rounded-full bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-700 dark:text-amber-300">
              访客沙盒试玩 · 数据仅存本地，不影响站长主页
            </span>
          )}

          {statusMessage && (
            <span
              role="status"
              className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                statusMessage.type === 'success'
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
              }`}
            >
              {statusMessage.text}
            </span>
          )}
        </div>

        {/* 操作按钮工具条 */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              hasUserEditedRef.current = true;
              clearTierDraftState();
              history.undo();
            }}
            disabled={!history.canUndo}
            title="撤销 (Ctrl+Z / Cmd+Z)"
            aria-label="撤销"
            className="inline-flex cursor-pointer items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition hover:bg-black/5 disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-white/10"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">撤销</span>
          </button>

          <button
            type="button"
            onClick={() => {
              hasUserEditedRef.current = true;
              clearTierDraftState();
              history.redo();
            }}
            disabled={!history.canRedo}
            title="重做 (Ctrl+Shift+Z / Cmd+Shift+Z)"
            aria-label="重做"
            className="inline-flex cursor-pointer items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition hover:bg-black/5 disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-white/10"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">重做</span>
          </button>

          <button
            type="button"
            onClick={() => setShowTierCustomizer((v) => !v)}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition ${
              showTierCustomizer ? 'border-[var(--accent)] text-[var(--accent)]' : 'hover:bg-black/5 dark:hover:bg-white/10'
            }`}
            style={showTierCustomizer ? undefined : { borderColor: 'var(--border-subtle)' }}
          >
            <Palette className="h-3.5 w-3.5" aria-hidden="true" />
            档位设置
          </button>

          <button
            type="button"
            onClick={() => setShowImporter((v) => !v)}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition ${
              showImporter ? 'border-[var(--accent)] text-[var(--accent)]' : 'hover:bg-black/5 dark:hover:bg-white/10'
            }`}
            style={showImporter ? undefined : { borderColor: 'var(--border-subtle)' }}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            导入条目
          </button>

          <button
            type="button"
            onClick={handleClearToPool}
            className="inline-flex cursor-pointer items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition hover:bg-black/5 dark:hover:bg-white/10"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            清空回池
          </button>

          {!isOwner && (
            <button
              type="button"
              onClick={handleResetSandbox}
              className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-xs font-semibold text-amber-700 transition hover:bg-amber-500/20 dark:text-amber-300"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              重置沙盒
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              void handleExportPng();
            }}
            disabled={isExporting}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--accent)] bg-[var(--accent)]/10 px-3 py-1.5 text-xs font-semibold text-[var(--accent)] transition hover:bg-[var(--accent)]/20 disabled:cursor-not-allowed disabled:opacity-55"
          >
            {isExporting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {isExporting ? '导出中...' : '一键导出长图'}
          </button>
        </div>
      </div>

      {/* 站长模式多榜单管理栏 */}
      {isOwner && (
        <div
          className="space-y-2.5 rounded-2xl border p-3"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
        >
          <div className="flex flex-wrap items-center gap-1.5">
            {ownerBoards.map((board) => {
              const isCurrent = board.id === editingBoardId;
              const isDefault = board.id === ownerActiveBoardId;
              return (
                <button
                  key={board.id}
                  type="button"
                  onClick={() => handleSwitchOwnerBoard(board.id)}
                  className={`inline-flex cursor-pointer items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                    isCurrent
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                      : 'hover:bg-black/5 dark:hover:bg-white/10'
                  }`}
                  style={isCurrent ? undefined : { borderColor: 'var(--border-subtle)' }}
                >
                  {isDefault && <Star className="h-3 w-3 fill-current" aria-hidden="true" />}
                  {board.id === editingBoardId ? currentBoard.title || '未命名榜单' : board.title}
                </button>
              );
            })}
            <button
              type="button"
              onClick={handleCreateOwnerBoard}
              className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-dashed px-2.5 py-1.5 text-xs font-medium hover:border-[var(--accent)] hover:text-[var(--accent)]"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              新建榜单
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={commitTitleDraft}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.currentTarget.blur();
                }
              }}
              placeholder="榜单标题"
              aria-label="榜单标题"
              className="min-w-[180px] flex-1 rounded-xl border bg-transparent px-3 py-1.5 text-xs font-semibold focus:border-[var(--accent)] focus:outline-none"
              style={{ borderColor: 'var(--border-subtle)' }}
            />
            <input
              type="text"
              value={subtitleDraft}
              onChange={(e) => setSubtitleDraft(e.target.value)}
              onBlur={commitSubtitleDraft}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.currentTarget.blur();
                }
              }}
              placeholder="副标题（可选）"
              aria-label="榜单副标题"
              className="min-w-[180px] flex-1 rounded-xl border bg-transparent px-3 py-1.5 text-xs focus:border-[var(--accent)] focus:outline-none"
              style={{ borderColor: 'var(--border-subtle)' }}
            />
            <button
              type="button"
              onClick={() => {
                setOwnerActiveBoardId(editingBoardId);
                showToast('success', '已设为主页默认展示榜单（保存后生效）');
              }}
              disabled={ownerActiveBoardId === editingBoardId}
              className="inline-flex cursor-pointer items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition hover:border-[var(--accent)] disabled:cursor-default disabled:opacity-50"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <Star className="h-3.5 w-3.5" aria-hidden="true" />
              {ownerActiveBoardId === editingBoardId ? '已是默认' : '设为默认'}
            </button>
            <button
              type="button"
              onClick={handleDeleteOwnerBoard}
              disabled={ownerBoards.length <= 1}
              aria-label="删除当前榜单"
              className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-rose-500/35 px-2.5 py-1.5 text-xs font-medium text-rose-600 transition hover:bg-rose-500/10 disabled:cursor-not-allowed disabled:opacity-40 dark:text-rose-400"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              删除
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={allowVisitorSandbox}
                onChange={(e) => setAllowVisitorSandbox(e.target.checked)}
                className="h-3.5 w-3.5 accent-[var(--accent)]"
              />
              <span>允许访客在主页点击「我也要排一份」打开隔离沙盒</span>
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleSaveOwner(false)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent)] transition hover:bg-[var(--accent)]/10"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                保存更改
              </button>
              <button
                type="button"
                onClick={() => handleSaveOwner(true)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-xl bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:opacity-90"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                保存并关闭
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 档位自定义面板 */}
      {showTierCustomizer && (
        <div
          className="space-y-3 rounded-2xl border p-3.5"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold">档位自定义与预设</span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => applyTierPreset('h2l', H2L_PRESET_TIERS)}
                className="cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-medium hover:border-[var(--accent)] hover:text-[var(--accent)]"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                套用「夯/顶级/人上人/NPC/拉完了」
              </button>
              <button
                type="button"
                onClick={() => applyTierPreset('tier', TIER_PRESET_TIERS)}
                className="cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-medium hover:border-[var(--accent)] hover:text-[var(--accent)]"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                套用「S++~C」
              </button>
              <button
                type="button"
                onClick={addTier}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[var(--accent)] px-2.5 py-1 text-[11px] font-semibold text-white hover:opacity-90"
              >
                <Plus className="h-3 w-3" aria-hidden="true" />
                新增档位
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            {currentBoard.tiers.map((tier, index) => {
              const draft = tierDrafts[tier.id];
              const displayLabel = draft?.label ?? tier.label;
              const displayColor = draft?.color ?? tier.color;
              const displayTextColor = draft?.textColor ?? tier.textColor ?? '#1F2937';
              return (
                <div
                  key={tier.id}
                  className="flex flex-wrap items-center gap-2 rounded-xl border px-2.5 py-1.5"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <span
                    className="inline-flex h-6 w-14 shrink-0 items-center justify-center rounded-md text-[11px] font-bold"
                    style={{ backgroundColor: displayColor, color: displayTextColor }}
                  >
                    预览
                  </span>
                  <input
                    type="text"
                    value={displayLabel}
                    onChange={(e) => stageTierDraft(tier.id, { label: e.target.value }, false)}
                    onBlur={flushTierDrafts}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.currentTarget.blur();
                      }
                    }}
                    aria-label={`档位 ${index + 1} 名称`}
                    className="w-28 rounded-lg border bg-transparent px-2 py-1 text-xs font-medium focus:border-[var(--accent)] focus:outline-none"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  />
                  <label className="inline-flex items-center gap-1 text-[11px]">
                    <span style={{ color: 'var(--text-secondary)' }}>底色</span>
                    <input
                      type="color"
                      value={displayColor}
                      onChange={(e) => stageTierDraft(tier.id, { color: e.target.value }, true)}
                      onBlur={flushTierDrafts}
                      className="h-6 w-8 cursor-pointer rounded border-0 bg-transparent p-0"
                    />
                  </label>
                  <label className="inline-flex items-center gap-1 text-[11px]">
                    <span style={{ color: 'var(--text-secondary)' }}>字色</span>
                    <input
                      type="color"
                      value={displayTextColor}
                      onChange={(e) => stageTierDraft(tier.id, { textColor: e.target.value }, true)}
                      onBlur={flushTierDrafts}
                      className="h-6 w-8 cursor-pointer rounded border-0 bg-transparent p-0"
                    />
                  </label>

                  <div className="ml-auto flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => moveTier(index, -1)}
                      disabled={index === 0}
                      aria-label="上移档位"
                      className="cursor-pointer rounded-md border p-1 hover:bg-black/5 disabled:cursor-not-allowed disabled:opacity-35 dark:hover:bg-white/10"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <ArrowUp className="h-3 w-3" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveTier(index, 1)}
                      disabled={index === currentBoard.tiers.length - 1}
                      aria-label="下移档位"
                      className="cursor-pointer rounded-md border p-1 hover:bg-black/5 disabled:cursor-not-allowed disabled:opacity-35 dark:hover:bg-white/10"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <ArrowDown className="h-3 w-3" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteTier(tier.id)}
                      disabled={currentBoard.tiers.length <= 1}
                      aria-label="删除档位"
                      className="cursor-pointer rounded-md border border-rose-500/30 p-1 text-rose-500 hover:bg-rose-500/10 disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 待排池三大导入入口 */}
      {showImporter && (
        <RankingPoolImporter
          catalog={data.catalog}
          existingEntityRefs={existingEntityRefs}
          onImportItems={handleImportItems}
        />
      )}

      {/* 单条锐评编辑条 */}
      {roastItem && (
        <div
          role="region"
          aria-label="编辑单条锐评"
          className="flex flex-wrap items-center gap-2 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3"
        >
          <MessageSquareQuote className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <span className="text-xs font-bold">「{roastItem.label}」锐评：</span>
          <input
            type="text"
            value={roastDraft}
            onChange={(e) => setRoastDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                saveRoast();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                e.nativeEvent.stopImmediatePropagation();
                setRoastEditingId(null);
              }
            }}
            placeholder="写一句犀利短评或梗评（留空清除）"
            className="min-w-[180px] flex-1 rounded-xl border bg-[var(--bg-canvas)] px-3 py-1.5 text-xs focus:border-amber-500 focus:outline-none"
            style={{ borderColor: 'var(--border-subtle)' }}
          />
          <button
            type="button"
            onClick={saveRoast}
            className="inline-flex cursor-pointer items-center gap-1 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-600"
          >
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            保存锐评
          </button>
          <button
            type="button"
            onClick={() => setRoastEditingId(null)}
            className="cursor-pointer rounded-xl border px-2.5 py-1.5 text-xs"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            取消
          </button>
        </div>
      )}

      {/* 核心排位画布（桌面拖拽 + 手机触控手柄 & 点击快捷归档） */}
      <DndContext
        sensors={sensors}
        collisionDetection={rankingCollisionDetection}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragCancel={() => setActiveDragId(null)}
      >
        <div className="space-y-2.5">
          {currentBoard.tiers.map((tier) => {
            const tierItems = tier.itemIds
              .map((id) => currentBoard.items[id])
              .filter((item): item is RankingItem => Boolean(item));
            return (
              <DroppableTierRow
                key={tier.id}
                tier={tier}
                items={tierItems}
                selectedItemId={selectedItemId}
                onSelectItem={(id) => setSelectedItemId((prev) => (prev === id ? null : id))}
                onEditRoast={openRoastEditor}
              />
            );
          })}
        </div>

        {/* 选中条目后弹出的快捷档位条（手机端一键归入双保险） */}
        {selectedItem && (
          <div
            role="region"
            aria-label="快捷归入档位栏"
            className="sticky bottom-0 z-20 flex flex-wrap items-center gap-1.5 rounded-2xl border border-[var(--accent)] bg-[var(--bg-canvas)]/95 p-2.5 shadow-lg backdrop-blur-sm"
          >
            <span className="mr-1 max-w-[140px] truncate text-xs font-bold">
              选中：{selectedItem.label}
            </span>
            {currentBoard.tiers.map((tier) => (
              <button
                key={tier.id}
                type="button"
                onClick={() => {
                  handleQuickAssign(selectedItem.id, `tier:${tier.id}`);
                  setSelectedItemId(null);
                }}
                className="cursor-pointer rounded-lg px-2.5 py-1 text-xs font-bold shadow-xs transition hover:opacity-85"
                style={{ backgroundColor: tier.color, color: tier.textColor ?? '#1F2937' }}
              >
                → {tier.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                handleQuickAssign(selectedItem.id, 'pool');
                setSelectedItemId(null);
              }}
              className="cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/10"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              放回待排池
            </button>
            <button
              type="button"
              onClick={() => openRoastEditor(selectedItem.id)}
              className="cursor-pointer rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-700 hover:bg-amber-500/20 dark:text-amber-300"
            >
              锐评
            </button>
            <button
              type="button"
              onClick={() => handleRemoveItem(selectedItem.id)}
              className="cursor-pointer rounded-lg border border-rose-500/35 px-2 py-1 text-xs font-medium text-rose-600 hover:bg-rose-500/10 dark:text-rose-400"
            >
              删除
            </button>
            <button
              type="button"
              onClick={() => setSelectedItemId(null)}
              aria-label="取消选中"
              className="ml-auto cursor-pointer rounded-lg border p-1 opacity-75 hover:opacity-100"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        <div className="pt-1">
          <DroppablePoolArea
            poolItemIds={currentBoard.poolItemIds}
            items={poolItems}
            selectedItemId={selectedItemId}
            onSelectItem={(id) => setSelectedItemId((prev) => (prev === id ? null : id))}
            onEditRoast={openRoastEditor}
          />
        </div>

        <DragOverlay dropAnimation={null}>
          {activeDragItem ? (
            <div
              className="w-[96px] overflow-hidden rounded-xl border-2 border-[var(--accent)] shadow-2xl"
              style={{ backgroundColor: 'var(--bg-canvas)' }}
            >
              {activeDragItem.coverUrl ? (
                <CoverImage
                  src={activeDragItem.coverUrl}
                  alt={activeDragItem.label}
                  title={activeDragItem.label}
                  width={200}
                  shape="rect"
                  showTitleOnFallback={false}
                  className="h-[96px] w-full"
                />
              ) : (
                <div className="flex h-[96px] w-full items-center justify-center p-2 text-center text-xs font-bold">
                  {activeDragItem.label}
                </div>
              )}
              <div className="truncate px-1.5 py-1 text-[11px] font-semibold">
                {activeDragItem.label}
              </div>
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
    </div>
  );
}

export function RankingStudioModal({
  open,
  onClose,
  mode,
  initialBoardId,
}: RankingStudioModalProps) {
  const { isHydrating } = useAppStore();

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      maxWidthClassName="max-w-5xl"
      testId="ranking-studio-modal"
      title={mode === 'owner' ? '从夯到拉 · 榜单工作室' : '我也要排一份 · 访客沙盒'}
      subtitle={
        mode === 'owner'
          ? '管理多张榜单、自定义档位颜色、拖拽排位并一键导出高清长图'
          : '在本地隔离沙盒中自由拖拽排位、写锐评并导出你的专属长图（不会修改站长主页）'
      }
    >
      {open &&
        (isHydrating ? (
          <div
            className="flex items-center justify-center gap-2 py-16 text-sm"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            正在加载榜单数据...
          </div>
        ) : (
          <RankingStudioInner
            key={`${mode}-${initialBoardId ?? 'default'}`}
            mode={mode}
            initialBoardId={initialBoardId}
            onClose={onClose}
          />
        ))}
    </ModalShell>
  );
}
