import type { ReactNode } from 'react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
} from '@dnd-kit/sortable';
import { Trophy } from 'lucide-react';
import {
  MODULE_META,
  type BentoLayoutItem,
  type BentoModuleId,
  type BentoSpan,
} from '../../types/schema';
import { useAppStore } from '../../store/useAppStore';
import { HeroCard } from '../modules/HeroCard';
import { AnnualTimelineCard } from '../modules/AnnualTimelineCard';
import { AnimeTierWallCard } from '../modules/AnimeTierWallCard';
import { CharacterWallCard } from '../modules/CharacterWallCard';
import { WatchStatusCard } from '../modules/WatchStatusCard';
import { SortableBentoItem } from '../editor/SortableBentoItem';

export interface BentoGridProps {
  /** 是否开启 DIY 编辑态拖拽排序与模块控制条 */
  editable?: boolean;
  /** 编辑态可传入 true 以展示已禁用模块 */
  showDisabled?: boolean;
  /** 供 M3 在编辑态包裹每个模块（如拖拽排序、跨度切换、显隐开关） */
  renderItemWrapper?: (item: BentoLayoutItem, node: ReactNode, index: number) => ReactNode;
  /** 供 M5 挂载「从夯到拉」排行器组件 */
  h2lRankingSlot?: ReactNode;
  /** 供 M14 懒加载挂载访客留言板组件 */
  guestbookSlot?: ReactNode;
  /** 供 M20 懒加载挂载年度追番志组件 */
  annualWatchLogSlot?: ReactNode;
  /** 透传给 WatchStatusCard 的归档回调（供 M3 挂载归档弹窗） */
  onArchiveWatching?: (animeId: string) => void;
  /** 编辑态点击模块「编辑内容」按钮回调 */
  onEditModule?: (moduleId: BentoModuleId) => void;
  /** 打开档位/分区框架管理弹窗 */
  onOpenFramework?: (tab: 'anime' | 'character') => void;
  /** 按分类直达批量补全封面向导 */
  onOpenBatchCover?: (kindFilter: 'anime' | 'character') => void;
  /** 打开批量打标向导 */
  onOpenBatchTag?: () => void;
  /** 打开批量角色出处补全向导 */
  onOpenBatchCharacterSource?: () => void;
  /** 供 M3 在编辑态注入各模块头部右侧操作按钮 */
  moduleHeaderActions?: Partial<Record<BentoModuleId, ReactNode>>;
  className?: string;
}

function clampModuleSpan(id: BentoModuleId, span: BentoSpan): BentoSpan {
  const rule = MODULE_META[id];
  return rule.allowedSpans.includes(span) ? span : rule.defaultSpan;
}

function RankingPlaceholder({ headerAction }: { headerAction?: ReactNode }) {
  const { data } = useAppStore();
  const activeBoard =
    data.rankings.boards.find((board) => board.id === data.rankings.activeBoardId) ??
    data.rankings.boards[0];

  const totalItems = activeBoard ? Object.keys(activeBoard.items).length : 0;

  return (
    <section
      className="bento-surface flex flex-col gap-3 p-5 sm:p-6"
      data-module="h2lRanking"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span
            className="flex h-8 w-8 items-center justify-center rounded-xl text-white"
            style={{ backgroundColor: 'var(--accent)' }}
            aria-hidden="true"
          >
            <Trophy className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-base font-bold tracking-tight sm:text-lg">
              {activeBoard?.title ?? '从夯到拉排行器'}
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              {activeBoard?.subtitle ?? '排行器交互模块已预留插槽'}
            </p>
          </div>
        </div>
        {headerAction}
      </div>

      <div
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed px-4 py-5 text-xs"
        style={{
          borderColor: 'var(--border-subtle)',
          color: 'var(--text-secondary)',
        }}
      >
        <span>
          当前榜单共收录 <strong style={{ color: 'var(--text-primary)' }}>{totalItems}</strong> 个条目 ·{' '}
          <strong style={{ color: 'var(--text-primary)' }}>{data.rankings.boards.length}</strong> 张榜单
        </span>
        <span
          className="rounded-full px-2.5 py-1 text-[11px] font-medium"
          style={{
            border: '1px solid var(--border-subtle)',
            color: 'var(--text-secondary)',
          }}
        >
          M5 排行器槽位就绪
        </span>
      </div>
    </section>
  );
}

export function BentoGrid({
  editable = false,
  showDisabled = false,
  renderItemWrapper,
  h2lRankingSlot,
  guestbookSlot,
  annualWatchLogSlot,
  onArchiveWatching,
  onEditModule,
  onOpenFramework,
  onOpenBatchCover,
  onOpenBatchTag,
  onOpenBatchCharacterSource,
  moduleHeaderActions,
  className = '',
}: BentoGridProps) {
  const { data, updateData } = useAppStore();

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

  const visibleItems = data.layout
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => editable || showDisabled || item.enabled);

  const handleToggleEnabled = (id: BentoModuleId) => {
    updateData((prev) => ({
      ...prev,
      layout: prev.layout.map((entry) =>
        entry.id === id ? { ...entry, enabled: !entry.enabled } : entry,
      ),
    }));
  };

  const handleChangeSpan = (id: BentoModuleId, nextSpan: BentoSpan) => {
    const rule = MODULE_META[id];
    if (!rule.allowedSpans.includes(nextSpan)) return;
    updateData((prev) => ({
      ...prev,
      layout: prev.layout.map((entry) =>
        entry.id === id ? { ...entry, span: nextSpan } : entry,
      ),
    }));
  };

  const handleMove = (fromIndex: number, toIndex: number) => {
    if (toIndex < 0 || toIndex >= data.layout.length || fromIndex === toIndex) return;
    updateData((prev) => ({
      ...prev,
      layout: arrayMove(prev.layout, fromIndex, toIndex),
    }));
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = data.layout.findIndex((entry) => entry.id === active.id);
    const newIndex = data.layout.findIndex((entry) => entry.id === over.id);
    handleMove(oldIndex, newIndex);
  };

  const renderModule = (item: BentoLayoutItem, span: BentoSpan): ReactNode => {
    const headerAction = moduleHeaderActions?.[item.id];
    switch (item.id) {
      case 'hero':
        return <HeroCard headerAction={headerAction} span={span} />;
      case 'annualTimeline':
        return <AnnualTimelineCard headerAction={headerAction} />;
      case 'animeTierWall':
        return (
          <AnimeTierWallCard
            headerAction={headerAction}
            onOpenFramework={onOpenFramework}
            onOpenBatchCover={onOpenBatchCover}
            onOpenBatchTag={onOpenBatchTag}
          />
        );
      case 'characterWall':
        return (
          <CharacterWallCard
            headerAction={headerAction}
            span={span}
            onOpenFramework={onOpenFramework}
            onOpenBatchCover={onOpenBatchCover}
            onOpenBatchCharacterSource={onOpenBatchCharacterSource}
          />
        );
      case 'watchStatus':
        return <WatchStatusCard headerAction={headerAction} onArchiveClick={onArchiveWatching} />;
      case 'h2lRanking':
        return h2lRankingSlot ?? <RankingPlaceholder headerAction={headerAction} />;
      case 'guestbook':
        return guestbookSlot ?? null;
      case 'annualWatchLog':
        return annualWatchLogSlot ?? null;
      default:
        return null;
    }
  };

  const gridContent = (
    <div
      className={`mx-auto grid w-full max-w-6xl grid-cols-1 items-stretch gap-4 md:grid-cols-2 md:gap-5 ${className}`}
    >
      {visibleItems.map(({ item, index }) => {
        const span = clampModuleSpan(item.id, item.span);
        const spanClass = span === 'full' ? 'md:col-span-2' : 'md:col-span-1';
        const moduleNode = renderModule(item, span);

        if (!editable && !renderItemWrapper && moduleNode === null) {
          return null;
        }

        let wrappedNode: ReactNode;
        if (renderItemWrapper) {
          wrappedNode = renderItemWrapper(item, moduleNode, index);
        } else if (editable) {
          wrappedNode = (
            <SortableBentoItem
              item={item}
              index={index}
              total={data.layout.length}
              onToggleEnabled={handleToggleEnabled}
              onChangeSpan={handleChangeSpan}
              onMoveUp={(i) => handleMove(i, i - 1)}
              onMoveDown={(i) => handleMove(i, i + 1)}
              onEditContent={onEditModule}
            >
              {moduleNode}
            </SortableBentoItem>
          );
        } else {
          wrappedNode = moduleNode;
        }

        return (
          <div
            key={item.id}
            data-bento-item={item.id}
            data-bento-span={span}
            className={`min-w-0 ${spanClass} ${!item.enabled && !editable ? 'opacity-65' : ''}`}
          >
            {wrappedNode}
          </div>
        );
      })}
    </div>
  );

  if (editable && !renderItemWrapper) {
    return (
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
      >
        <SortableContext
          items={visibleItems.map(({ item }) => item.id)}
          strategy={rectSortingStrategy}
        >
          {gridContent}
        </SortableContext>
      </DndContext>
    );
  }

  return gridContent;
}
