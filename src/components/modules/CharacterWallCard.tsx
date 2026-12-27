import { useMemo, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCorners,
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
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { CircleDot, Eye, GripVertical, Heart, IdCard, ImagePlus, LayoutList, Pencil, Sparkles } from 'lucide-react';
import {
  type BentoSpan,
  type CharacterEntity,
  type CharacterSectionGroup,
  type CharacterWallEntry,
} from '../../types/schema';
import { useAppStore } from '../../store/useAppStore';
import { CoverImage } from '../common/CoverImage';
import { ModalShell } from '../common/ModalShell';
import { EntityQuickEditForm } from '../editor/EntityQuickEditForm';

const characterCollisionDetection: CollisionDetection = (args) => {
  const pointerHits = pointerWithin(args);
  if (pointerHits.length > 0) return pointerHits;
  return closestCorners(args);
};

export interface CharacterWallCardProps {
  headerAction?: ReactNode;
  span?: BentoSpan;
  onOpenFramework?: (tab: 'anime' | 'character') => void;
  onOpenBatchCover?: (kindFilter: 'anime' | 'character') => void;
  onOpenBatchCharacterSource?: () => void;
}

interface SelectedCharacter {
  sectionId: string;
  entry: CharacterWallEntry;
}

function getReadableBadgeText(hexColor: string): string {
  const cleaned = hexColor.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) return '#FFFFFF';
  const r = Number.parseInt(cleaned.slice(0, 2), 16);
  const g = Number.parseInt(cleaned.slice(2, 4), 16);
  const b = Number.parseInt(cleaned.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? '#1F2937' : '#FFFFFF';
}

function DroppableSectionBody({
  sectionId,
  canDrag,
  isEmpty,
  isWarm,
  children,
}: {
  sectionId: string;
  canDrag: boolean;
  isEmpty: boolean;
  isWarm: boolean;
  children: ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `section-drop:${sectionId}`,
    disabled: !canDrag,
    data: { type: 'section', sectionId },
  });

  return (
    <div
      ref={canDrag ? setNodeRef : undefined}
      data-section-dropzone={sectionId}
      className={`rounded-xl transition-colors ${
        isOver && canDrag ? 'ring-2 ring-[var(--accent)] ring-offset-1' : ''
      }`}
    >
      {isEmpty && canDrag ? (
        <div
          className="flex min-h-16 items-center justify-center rounded-xl border border-dashed px-4 py-4 text-xs"
          style={{
            borderColor: isOver
              ? 'var(--accent)'
              : isWarm
                ? 'var(--daughter-warm-border)'
                : 'var(--border-subtle)',
            color: isOver ? 'var(--accent)' : 'var(--text-secondary)',
          }}
        >
          拖放角色到此分区
        </div>
      ) : (
        children
      )}
    </div>
  );
}

function updateHoloPointerVars(event: ReactPointerEvent<HTMLElement>) {
  const el = event.currentTarget;
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  const x = Math.max(0, Math.min(100, ((event.clientX - rect.left) / rect.width) * 100));
  const y = Math.max(0, Math.min(100, ((event.clientY - rect.top) / rect.height) * 100));
  el.style.setProperty('--holo-x', x.toFixed(2));
  el.style.setProperty('--holo-y', y.toFixed(2));
}

function resetHoloPointerVars(event: ReactPointerEvent<HTMLElement>) {
  const el = event.currentTarget;
  el.style.setProperty('--holo-x', '50');
  el.style.setProperty('--holo-y', '50');
}

function SortableCharacterCard({
  sortableId,
  sectionId,
  entry,
  character,
  sourceWork,
  isWarm,
  canDrag,
  isEditMode,
  holoEnabled,
  sections,
  onOpenDetail,
  onQuickMove,
}: {
  sortableId: string;
  sectionId: string;
  entry: CharacterWallEntry;
  character: CharacterEntity | undefined;
  sourceWork: string | undefined;
  isWarm: boolean;
  canDrag: boolean;
  isEditMode: boolean;
  holoEnabled: boolean;
  sections: CharacterSectionGroup[];
  onOpenDetail: () => void;
  onQuickMove: (toSectionId: string) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: sortableId,
    disabled: !canDrag,
    data: { type: 'character', characterId: entry.characterId, sectionId },
  });

  const name = character?.name ?? entry.characterId;
  const dragStyle = canDrag
    ? {
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.4 : 1,
      }
    : undefined;

  return (
    <div
      ref={canDrag ? setNodeRef : undefined}
      style={{
        borderColor: isWarm ? 'var(--daughter-warm-border)' : 'var(--border-subtle)',
        backgroundColor: 'var(--bg-canvas)',
        ...dragStyle,
      }}
      data-character-card={entry.characterId}
      className={`group flex flex-col gap-1.5 rounded-2xl border p-2 text-left transition-all ${
        isDragging ? 'shadow-lg ring-2 ring-[var(--accent)]' : 'hover:-translate-y-0.5 hover:shadow-md'
      }`}
    >
      <button
        type="button"
        onClick={onOpenDetail}
        className="flex w-full cursor-pointer flex-col gap-2 text-left"
      >
        <div
          className={`w-full rounded-xl ${holoEnabled && !isDragging ? 'holo-item' : ''}`}
          onPointerMove={holoEnabled && !isDragging ? updateHoloPointerVars : undefined}
          onPointerLeave={holoEnabled && !isDragging ? resetHoloPointerVars : undefined}
        >
          <CoverImage
            src={character?.coverUrl}
            alt={name}
            title={name}
            subtitle={sourceWork}
            width={400}
            coverFit={character?.coverFit ?? 'cover-top'}
            aspectRatio="3 / 4"
            className="w-full"
          />
        </div>
        <div className="min-w-0 space-y-0.5 px-0.5">
          <div className="truncate text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
            {name}
          </div>
          {sourceWork && (
            <div className="truncate text-[10px]" style={{ color: 'var(--text-secondary)' }}>
              {sourceWork}
            </div>
          )}
        </div>
      </button>

      {isEditMode && (canDrag || sections.length > 1) && (
        <div
          className="mt-auto flex items-center gap-1 border-t pt-1.5"
          style={{
            borderColor: isWarm ? 'var(--daughter-warm-border)' : 'var(--border-subtle)',
          }}
          onClick={(event) => event.stopPropagation()}
        >
          {canDrag && (
            <button
              type="button"
              ref={setActivatorNodeRef}
              {...attributes}
              {...listeners}
              aria-label="拖拽排序"
              title="拖拽排序"
              onClick={(event) => event.stopPropagation()}
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-secondary)',
                touchAction: 'none',
              }}
              className="flex h-6 w-6 shrink-0 cursor-grab touch-none items-center justify-center rounded-md border opacity-75 transition-opacity hover:opacity-100 focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:outline-none active:cursor-grabbing"
            >
              <GripVertical className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
          {sections.length > 1 && (
            <select
              value={sectionId}
              aria-label={`快速移区 ${name}`}
              onPointerDown={(event) => event.stopPropagation()}
              onChange={(event) => {
                const nextSectionId = event.target.value;
                if (nextSectionId && nextSectionId !== sectionId) {
                  onQuickMove(nextSectionId);
                }
              }}
              className="w-full min-w-0 cursor-pointer rounded-md border px-1 py-0.5 text-[10px] font-medium outline-none focus:border-[var(--accent)]"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-secondary)',
              }}
            >
              {sections.map((s) => (
                <option key={s.id} value={s.id}>
                  移至 {s.label}
                </option>
              ))}
            </select>
          )}
        </div>
      )}
    </div>
  );
}

function SortableCharacterBadge({
  sortableId,
  sectionId,
  entry,
  character,
  isWarm,
  canDrag,
  isEditMode,
  holoEnabled,
  sections,
  onOpenDetail,
  onQuickMove,
}: {
  sortableId: string;
  sectionId: string;
  entry: CharacterWallEntry;
  character: CharacterEntity | undefined;
  isWarm: boolean;
  canDrag: boolean;
  isEditMode: boolean;
  holoEnabled: boolean;
  sections: CharacterSectionGroup[];
  onOpenDetail: () => void;
  onQuickMove: (toSectionId: string) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: sortableId,
    disabled: !canDrag,
    data: { type: 'character', characterId: entry.characterId, sectionId },
  });

  const name = character?.name ?? entry.characterId;
  const dragStyle = canDrag
    ? {
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.4 : 1,
      }
    : undefined;

  return (
    <div
      ref={canDrag ? setNodeRef : undefined}
      style={dragStyle}
      data-character-card={entry.characterId}
      className="group flex flex-col items-center gap-1.5 text-center"
    >
      <button
        type="button"
        onClick={onOpenDetail}
        className="flex w-full cursor-pointer flex-col items-center gap-1.5 text-center transition-transform hover:-translate-y-0.5"
      >
        <div
          className={`w-full max-w-24 rounded-full p-1 shadow-sm ${
            holoEnabled && !isDragging ? 'holo-item holo-item--badge' : ''
          }`}
          onPointerMove={holoEnabled && !isDragging ? updateHoloPointerVars : undefined}
          onPointerLeave={holoEnabled && !isDragging ? resetHoloPointerVars : undefined}
          style={{
            border: `2px solid ${
              isWarm ? 'var(--daughter-warm-border)' : 'var(--border-subtle)'
            }`,
            backgroundColor: 'var(--bg-canvas)',
          }}
        >
          <CoverImage
            src={character?.coverUrl}
            alt={name}
            title={name}
            width={400}
            coverFit={character?.coverFit ?? 'cover-top'}
            aspectRatio="1 / 1"
            shape="circle"
            showTitleOnFallback={false}
            className="w-full ring-2 ring-white/70"
          />
        </div>
        <span
          className="line-clamp-1 w-full text-[11px] font-semibold"
          style={{ color: 'var(--text-primary)' }}
        >
          {name}
        </span>
      </button>

      {isEditMode && (canDrag || sections.length > 1) && (
        <div
          className="flex w-full max-w-24 items-center justify-center gap-1"
          onClick={(event) => event.stopPropagation()}
        >
          {canDrag && (
            <button
              type="button"
              ref={setActivatorNodeRef}
              {...attributes}
              {...listeners}
              aria-label="拖拽排序"
              title="拖拽排序"
              onClick={(event) => event.stopPropagation()}
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-secondary)',
                touchAction: 'none',
              }}
              className="flex h-5 w-5 shrink-0 cursor-grab touch-none items-center justify-center rounded-md border opacity-75 transition-opacity hover:opacity-100 focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:outline-none active:cursor-grabbing"
            >
              <GripVertical className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
          {sections.length > 1 && (
            <select
              value={sectionId}
              aria-label={`快速移区 ${name}`}
              onPointerDown={(event) => event.stopPropagation()}
              onChange={(event) => {
                const nextSectionId = event.target.value;
                if (nextSectionId && nextSectionId !== sectionId) {
                  onQuickMove(nextSectionId);
                }
              }}
              className="w-full min-w-0 cursor-pointer rounded-md border px-1 py-0.5 text-[10px] font-medium outline-none focus:border-[var(--accent)]"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-secondary)',
              }}
            >
              {sections.map((s) => (
                <option key={s.id} value={s.id}>
                  移至 {s.label}
                </option>
              ))}
            </select>
          )}
        </div>
      )}
    </div>
  );
}

export function CharacterWallCard({
  headerAction,
  span = 'full',
  onOpenFramework,
  onOpenBatchCover,
  onOpenBatchCharacterSource,
}: CharacterWallCardProps) {
  const { data, isEditMode, moveCharacterEntry, setCharacterWallConfig } = useAppStore();
  const { characterWall, catalog } = data;
  const holoEnabled = characterWall.enableHoloEffect ?? true;

  const [styleOverride, setStyleOverride] = useState<{
    base: 'card' | 'badge';
    value: 'card' | 'badge';
  } | null>(null);
  const displayStyle: 'card' | 'badge' =
    styleOverride && styleOverride.base === characterWall.displayStyle
      ? styleOverride.value
      : characterWall.displayStyle;

  const [selected, setSelected] = useState<SelectedCharacter | null>(null);
  const [editingInModal, setEditingInModal] = useState(false);
  const [activeDragChar, setActiveDragChar] = useState<{
    characterId: string;
    sectionId: string;
  } | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 200, tolerance: 5 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const canDrag = isEditMode;

  const handleDragStart = (event: DragStartEvent) => {
    const payload = event.active.data.current as
      | { type?: string; characterId?: string; sectionId?: string }
      | undefined;
    if (payload?.type !== 'character' || !payload.characterId || !payload.sectionId) return;
    setActiveDragChar({ characterId: payload.characterId, sectionId: payload.sectionId });
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveDragChar(null);
    const { active, over } = event;
    if (!over) return;

    const activeData = active.data.current as
      | { type?: string; characterId?: string; sectionId?: string }
      | undefined;
    const overData = over.data.current as
      | { type?: string; characterId?: string; sectionId?: string }
      | undefined;

    if (activeData?.type !== 'character' || !activeData.characterId || !activeData.sectionId) {
      return;
    }
    if (!overData?.sectionId) return;

    const fromSectionId = activeData.sectionId;
    const toSectionId = overData.sectionId;
    const characterId = activeData.characterId;

    if (overData.type === 'character' && overData.characterId) {
      if (fromSectionId === toSectionId && overData.characterId === characterId) return;
      const toSection = characterWall.sections.find((s) => s.id === toSectionId);
      const targetIndex = toSection?.entries.findIndex(
        (e) => e.characterId === overData.characterId,
      );
      moveCharacterEntry(
        characterId,
        fromSectionId,
        toSectionId,
        targetIndex !== undefined && targetIndex >= 0 ? targetIndex : undefined,
      );
      return;
    }

    if (overData.type === 'section') {
      if (fromSectionId === toSectionId) return;
      moveCharacterEntry(characterId, fromSectionId, toSectionId);
    }
  };

  const openDetail = (sectionId: string, entry: CharacterWallEntry) => {
    setSelected({ sectionId, entry });
    setEditingInModal(false);
  };

  const closeDetail = () => {
    setSelected(null);
    setEditingInModal(false);
  };

  const totalCount = useMemo(
    () => characterWall.sections.reduce((sum, section) => sum + section.entries.length, 0),
    [characterWall.sections],
  );

  const missingCharacterCoverCount = useMemo(() => {
    const missingIds = new Set<string>();
    for (const section of characterWall.sections) {
      for (const entry of section.entries) {
        const character = catalog.characters[entry.characterId];
        if (!character?.coverUrl?.trim()) {
          missingIds.add(entry.characterId);
        }
      }
    }
    return missingIds.size;
  }, [catalog.characters, characterWall.sections]);

  const missingCharacterSourceCount = useMemo(() => {
    const missingIds = new Set<string>();
    for (const section of characterWall.sections) {
      for (const entry of section.entries) {
        const character = catalog.characters[entry.characterId];
        if (!character?.sourceWork?.trim() && !character?.sourceAnimeId?.trim()) {
          missingIds.add(entry.characterId);
        }
      }
    }
    return missingIds.size;
  }, [catalog.characters, characterWall.sections]);

  const isHalf = span === 'half';
  const cardGridClass = isHalf
    ? 'grid-cols-2 sm:grid-cols-3 gap-2.5'
    : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3';
  const badgeGridClass = isHalf
    ? 'grid-cols-3 gap-3'
    : 'grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-3.5';

  const selectedSection = selected
    ? characterWall.sections.find((s) => s.id === selected.sectionId)
    : undefined;
  const selectedEntry = selected
    ? (selectedSection?.entries.find((e) => e.characterId === selected.entry.characterId) ??
      selected.entry)
    : undefined;
  const selectedChar = selectedEntry ? catalog.characters[selectedEntry.characterId] : undefined;
  const selectedSourceWork =
    selectedChar?.sourceWork ||
    (selectedChar?.sourceAnimeId ? catalog.anime[selectedChar.sourceAnimeId]?.name : undefined);
  const showQuickEdit = Boolean(isEditMode && editingInModal && selectedSection && selectedEntry);

  return (
    <section
      className="bento-surface flex h-full flex-col gap-4 p-5 sm:p-6"
      data-module="characterWall"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white"
            style={{ backgroundColor: 'var(--accent)' }}
            aria-hidden="true"
          >
            <Heart className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-base font-bold tracking-tight sm:text-lg">本命角色推墙</h2>
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              共 {totalCount} 位心头好角色
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex rounded-full border p-0.5"
            style={{ borderColor: 'var(--border-subtle)' }}
            role="group"
            aria-label="角色展示样式"
          >
            <button
              type="button"
              onClick={() =>
                setStyleOverride({ base: characterWall.displayStyle, value: 'card' })
              }
              aria-pressed={displayStyle === 'card'}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition-all"
              style={{
                backgroundColor: displayStyle === 'card' ? 'var(--accent)' : 'transparent',
                color: displayStyle === 'card' ? '#ffffff' : 'var(--text-secondary)',
              }}
            >
              <IdCard className="h-3.5 w-3.5" />
              <span>小卡</span>
            </button>
            <button
              type="button"
              onClick={() =>
                setStyleOverride({ base: characterWall.displayStyle, value: 'badge' })
              }
              aria-pressed={displayStyle === 'badge'}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition-all"
              style={{
                backgroundColor: displayStyle === 'badge' ? 'var(--accent)' : 'transparent',
                color: displayStyle === 'badge' ? '#ffffff' : 'var(--text-secondary)',
              }}
            >
              <CircleDot className="h-3.5 w-3.5" />
              <span>圆形吧唧</span>
            </button>
          </div>

          {isEditMode && (
            <button
              type="button"
              aria-pressed={holoEnabled}
              onClick={() =>
                setCharacterWallConfig((prev) => ({
                  ...prev,
                  enableHoloEffect: !(prev.enableHoloEffect ?? true),
                }))
              }
              className="inline-flex cursor-pointer items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors"
              style={{
                borderColor: holoEnabled ? 'var(--accent)' : 'var(--border-subtle)',
                backgroundColor: holoEnabled
                  ? 'color-mix(in srgb, var(--accent) 14%, transparent)'
                  : 'transparent',
                color: holoEnabled ? 'var(--accent)' : 'var(--text-secondary)',
              }}
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>全息光效</span>
            </button>
          )}

          {isEditMode && (
            <button
              type="button"
              onClick={() => {
                if (onOpenBatchCharacterSource) {
                  onOpenBatchCharacterSource();
                } else {
                  window.dispatchEvent(new CustomEvent('animebento:open-batch-char-source'));
                }
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
              style={{
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <Sparkles className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
              <span>批量补全出处</span>
              {missingCharacterSourceCount > 0 && (
                <span
                  className="rounded-full px-1.5 text-[10px] font-bold text-white tabular-nums"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  {missingCharacterSourceCount}
                </span>
              )}
            </button>
          )}

          {isEditMode && onOpenFramework && (
            <button
              type="button"
              onClick={() => onOpenFramework('character')}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
              style={{
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <LayoutList className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
              <span>管理分区</span>
            </button>
          )}
          {headerAction}
        </div>
      </div>

      {isEditMode && missingCharacterCoverCount > 0 && onOpenBatchCover && (
        <div
          role="region"
          aria-label="角色缺图提醒"
          className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border px-3.5 py-2.5 text-xs"
          style={{
            borderColor: 'color-mix(in srgb, var(--accent) 40%, transparent)',
            backgroundColor: 'color-mix(in srgb, var(--accent) 9%, transparent)',
          }}
        >
          <div className="flex items-center gap-2 font-medium" style={{ color: 'var(--text-primary)' }}>
            <ImagePlus className="h-4 w-4 shrink-0" style={{ color: 'var(--accent)' }} aria-hidden="true" />
            <span>
              还有 <strong className="tabular-nums">{missingCharacterCoverCount}</strong> 位角色尚未配图
            </span>
          </div>
          <button
            type="button"
            onClick={() => onOpenBatchCover('character')}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition-opacity hover:opacity-90"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>立即批量补全</span>
          </button>
        </div>
      )}

      {totalCount === 0 ? (
        <div
          className="rounded-2xl border border-dashed px-4 py-10 text-center text-xs"
          style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
        >
          暂未添加本命角色，进入「DIY 编辑模式」即可建立你的角色推墙。
        </div>
      ) : (() => {
        const sectionsList = (
          <div className="flex flex-col gap-3.5">
            {characterWall.sections.map((section) => {
              const entries = section.entries;
              if (entries.length === 0 && !canDrag) return null;

              const isWarm = Boolean(section.warmStyle);
              const badgeBg = section.color ?? '#6366F1';
              const badgeText = getReadableBadgeText(badgeBg);
              const sortableIds = entries.map(
                (entry) => `char-item:${section.id}:${entry.characterId}`,
              );

              return (
                <div
                  key={section.id}
                  data-section={section.id}
                  className={
                    isWarm
                      ? 'daughter-warm-surface flex flex-col gap-3 p-4 shadow-xs'
                      : 'flex flex-col gap-3 rounded-2xl border p-4'
                  }
                  style={
                    isWarm
                      ? undefined
                      : {
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'var(--bg-surface-hover)',
                        }
                  }
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="inline-flex items-center gap-1 rounded-lg px-2.5 py-0.5 text-xs font-extrabold shadow-2xs"
                        style={{
                          backgroundColor: badgeBg,
                          color: badgeText,
                        }}
                      >
                        {isWarm && <Sparkles className="h-3 w-3" aria-hidden="true" />}
                        <span>{section.label}</span>
                      </span>
                      {isWarm && (
                        <span
                          className="text-xs font-medium"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          专属暖色守护区
                        </span>
                      )}
                      <span
                        className="rounded-full px-2 py-0.5 text-[10px] font-medium tabular-nums"
                        style={{
                          border: `1px solid ${
                            isWarm ? 'var(--daughter-warm-border)' : 'var(--border-subtle)'
                          }`,
                          color: 'var(--text-secondary)',
                        }}
                      >
                        {entries.length} 位
                      </span>
                    </div>
                  </div>

                  <DroppableSectionBody
                    sectionId={section.id}
                    canDrag={canDrag}
                    isEmpty={entries.length === 0}
                    isWarm={isWarm}
                  >
                    <SortableContext
                      id={`section-sort:${section.id}`}
                      items={sortableIds}
                      strategy={rectSortingStrategy}
                    >
                      {displayStyle === 'card' ? (
                        <div className={`grid ${cardGridClass}`}>
                          {entries.map((entry, idx) => {
                            const character = catalog.characters[entry.characterId];
                            const sourceWork =
                              character?.sourceWork ||
                              (character?.sourceAnimeId
                                ? catalog.anime[character.sourceAnimeId]?.name
                                : undefined);
                            const sortableId = `char-item:${section.id}:${entry.characterId}`;

                            return (
                              <SortableCharacterCard
                                key={`${section.id}-${entry.characterId}-${idx}`}
                                sortableId={sortableId}
                                sectionId={section.id}
                                entry={entry}
                                character={character}
                                sourceWork={sourceWork}
                                isWarm={isWarm}
                                canDrag={canDrag}
                                isEditMode={isEditMode}
                                holoEnabled={holoEnabled}
                                sections={characterWall.sections}
                                onOpenDetail={() => openDetail(section.id, entry)}
                                onQuickMove={(toSectionId) =>
                                  moveCharacterEntry(entry.characterId, section.id, toSectionId)
                                }
                              />
                            );
                          })}
                        </div>
                      ) : (
                        <div className={`grid ${badgeGridClass}`}>
                          {entries.map((entry, idx) => {
                            const character = catalog.characters[entry.characterId];
                            const sortableId = `char-item:${section.id}:${entry.characterId}`;

                            return (
                              <SortableCharacterBadge
                                key={`${section.id}-${entry.characterId}-${idx}`}
                                sortableId={sortableId}
                                sectionId={section.id}
                                entry={entry}
                                character={character}
                                isWarm={isWarm}
                                canDrag={canDrag}
                                isEditMode={isEditMode}
                                holoEnabled={holoEnabled}
                                sections={characterWall.sections}
                                onOpenDetail={() => openDetail(section.id, entry)}
                                onQuickMove={(toSectionId) =>
                                  moveCharacterEntry(entry.characterId, section.id, toSectionId)
                                }
                              />
                            );
                          })}
                        </div>
                      )}
                    </SortableContext>
                  </DroppableSectionBody>
                </div>
              );
            })}
          </div>
        );

        if (!canDrag) return sectionsList;

        const overlayChar = activeDragChar
          ? catalog.characters[activeDragChar.characterId]
          : undefined;
        return (
          <DndContext
            sensors={sensors}
            collisionDetection={characterCollisionDetection}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
            onDragCancel={() => setActiveDragChar(null)}
          >
            {sectionsList}
            <DragOverlay>
              {activeDragChar ? (
                <div
                  className="pointer-events-none flex w-24 flex-col items-center gap-1.5 rounded-2xl border p-2 shadow-2xl ring-2 ring-[var(--accent)]"
                  style={{
                    borderColor: 'var(--accent)',
                    backgroundColor: 'var(--bg-canvas)',
                  }}
                >
                  <CoverImage
                    src={overlayChar?.coverUrl}
                    alt={overlayChar?.name ?? activeDragChar.characterId}
                    title={overlayChar?.name ?? activeDragChar.characterId}
                    width={200}
                    coverFit={overlayChar?.coverFit ?? 'cover-top'}
                    aspectRatio={displayStyle === 'badge' ? '1 / 1' : '3 / 4'}
                    shape={displayStyle === 'badge' ? 'circle' : 'rounded'}
                    showTitleOnFallback={false}
                    className="w-full"
                  />
                  <span
                    className="line-clamp-1 text-[11px] font-bold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {overlayChar?.name ?? activeDragChar.characterId}
                  </span>
                </div>
              ) : null}
            </DragOverlay>
          </DndContext>
        );
      })()}

      {/* 角色详情弹窗 */}
      <ModalShell
        open={selected !== null}
        onClose={closeDetail}
        title={selectedChar?.name ?? selectedEntry?.characterId}
        subtitle={
          selectedSection ? (
            <span className="inline-flex flex-wrap items-center gap-2">
              <span
                className="rounded-md px-1.5 py-0.5 text-[10px] font-bold"
                style={{
                  backgroundColor: selectedSection.color ?? '#6366F1',
                  color: getReadableBadgeText(selectedSection.color ?? '#6366F1'),
                }}
              >
                {selectedSection.label}
              </span>
              {selectedChar?.originalName && <span>{selectedChar.originalName}</span>}
            </span>
          ) : undefined
        }
        maxWidthClassName={showQuickEdit ? 'max-w-xl' : 'max-w-md'}
      >
        {selected && selectedEntry && selectedSection && (
          <div className="space-y-4">
            {/* 编辑态直通开关（展示态保持纯净只读） */}
            {isEditMode && (
              <div
                className="inline-flex rounded-full border p-0.5"
                style={{ borderColor: 'var(--border-subtle)' }}
                role="group"
                aria-label="角色详情模式"
              >
                <button
                  type="button"
                  onClick={() => setEditingInModal(false)}
                  aria-pressed={!showQuickEdit}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition-all"
                  style={{
                    backgroundColor: !showQuickEdit ? 'var(--accent)' : 'transparent',
                    color: !showQuickEdit ? '#ffffff' : 'var(--text-secondary)',
                  }}
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>详情预览</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditingInModal(true)}
                  aria-pressed={showQuickEdit}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition-all"
                  style={{
                    backgroundColor: showQuickEdit ? 'var(--accent)' : 'transparent',
                    color: showQuickEdit ? '#ffffff' : 'var(--text-secondary)',
                  }}
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>就地编辑</span>
                </button>
              </div>
            )}

            {showQuickEdit ? (
              <EntityQuickEditForm
                key={`char-edit-${selectedEntry.characterId}-${selectedSection.id}`}
                mode="character"
                characterId={selectedEntry.characterId}
                currentSectionId={selectedSection.id}
                initialComment={selectedEntry.comment}
                onSaved={({ targetSectionId, comment }) => {
                  setSelected({
                    sectionId: targetSectionId,
                    entry: {
                      characterId: selectedEntry.characterId,
                      ...(comment ? { comment } : {}),
                    },
                  });
                }}
                onCancel={() => setEditingInModal(false)}
              />
            ) : (
              <div className="flex flex-col gap-4 sm:flex-row">
                <CoverImage
                  src={selectedChar?.coverUrl}
                  alt={selectedChar?.name ?? selectedEntry.characterId}
                  title={selectedChar?.name ?? selectedEntry.characterId}
                  subtitle={selectedSourceWork}
                  width={800}
                  coverFit={selectedChar?.coverFit ?? 'cover-top'}
                  aspectRatio="3 / 4"
                  className="mx-auto w-32 shrink-0 shadow-sm sm:mx-0"
                />
                <div className="min-w-0 flex-1 space-y-3">
                  <div className="space-y-1">
                    <div
                      className="text-[11px] font-semibold"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      出处作品
                    </div>
                    <div
                      className="text-sm font-semibold"
                      style={{
                        color: selectedSourceWork ? 'var(--text-primary)' : 'var(--text-secondary)',
                      }}
                    >
                      {selectedSourceWork || '暂未标注出处作品'}
                    </div>
                  </div>

                  {selectedChar?.aliases && selectedChar.aliases.length > 0 && (
                    <div className="space-y-1">
                      <div
                        className="text-[11px] font-semibold"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        别名 / 爱称
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {selectedChar.aliases.map((alias) => (
                          <span
                            key={alias}
                            className="rounded-full border px-2 py-0.5 text-[11px]"
                            style={{
                              borderColor: 'var(--border-subtle)',
                              color: 'var(--text-secondary)',
                            }}
                          >
                            {alias}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="space-y-1">
                    <div
                      className="text-[11px] font-semibold"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      厨力短评
                    </div>
                    <p
                      className="rounded-xl border p-3 text-sm leading-relaxed"
                      style={{
                        borderColor: selectedSection.warmStyle
                          ? 'var(--daughter-warm-border)'
                          : 'var(--border-subtle)',
                        backgroundColor: selectedSection.warmStyle
                          ? 'var(--daughter-warm-bg)'
                          : 'var(--bg-surface)',
                        color: selectedEntry.comment ? 'var(--text-primary)' : 'var(--text-secondary)',
                      }}
                    >
                      {selectedEntry.comment || '暂未填写厨力短评。'}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </ModalShell>
    </section>
  );
}
