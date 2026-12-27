import type { ReactNode } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ArrowDown,
  ArrowUp,
  Columns2,
  Eye,
  EyeOff,
  GripVertical,
  Maximize2,
  Pencil,
} from 'lucide-react';
import { MODULE_META, type BentoLayoutItem, type BentoSpan } from '../../types/schema';

export interface SortableBentoItemProps {
  item: BentoLayoutItem;
  index: number;
  total: number;
  children: ReactNode;
  onToggleEnabled: (id: BentoLayoutItem['id']) => void;
  onChangeSpan: (id: BentoLayoutItem['id'], nextSpan: BentoSpan) => void;
  onMoveUp: (index: number) => void;
  onMoveDown: (index: number) => void;
  onEditContent?: (id: BentoLayoutItem['id']) => void;
}

export function SortableBentoItem({
  item,
  index,
  total,
  children,
  onToggleEnabled,
  onChangeSpan,
  onMoveUp,
  onMoveDown,
  onEditContent,
}: SortableBentoItemProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.id });

  const rule = MODULE_META[item.id];
  const canToggleSpan =
    rule.allowedSpans.includes('half') && rule.allowedSpans.includes('full');
  const currentSpan: BentoSpan = rule.allowedSpans.includes(item.span)
    ? item.span
    : rule.defaultSpan;
  const nextSpan: BentoSpan = currentSpan === 'full' ? 'half' : 'full';

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 40 : undefined,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      data-sortable-module={item.id}
      className={`group/edit relative flex h-full flex-col gap-2 rounded-[var(--card-radius)] border-2 border-dashed p-2 transition-shadow ${
        isDragging ? 'shadow-2xl ring-2 ring-[var(--accent)]' : ''
      }`}
      aria-label={`${rule.label} 模块编辑容器`}
    >
      {/* 编辑控制条：仅拖拽手柄禁用 touch-action，卡片主体保留正常页面滚动 */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-xs"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          color: 'var(--text-primary)',
        }}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <button
            ref={setActivatorNodeRef}
            type="button"
            {...attributes}
            {...listeners}
            style={{
              touchAction: 'none',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
            aria-label={`拖拽排序 ${rule.label}`}
            title="按住拖拽排序"
            className="flex h-7 w-7 shrink-0 cursor-grab items-center justify-center rounded-lg border transition-colors hover:opacity-80 active:cursor-grabbing"
          >
            <GripVertical className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <span className="truncate font-semibold">{rule.label}</span>

          {!item.enabled && (
            <span
              className="rounded-full border px-2 py-0.5 text-[10px] font-medium"
              style={{
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              已隐藏
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {onEditContent && (
            <button
              type="button"
              onClick={() => onEditContent(item.id)}
              aria-label={`编辑 ${rule.label} 内容`}
              className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg px-2 text-[11px] font-semibold text-white transition-opacity hover:opacity-90"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <Pencil className="h-3 w-3" aria-hidden="true" />
              <span>编辑内容</span>
            </button>
          )}

          {canToggleSpan && (
            <button
              type="button"
              onClick={() => {
                if (rule.allowedSpans.includes(nextSpan)) {
                  onChangeSpan(item.id, nextSpan);
                }
              }}
              aria-label={`切换 ${rule.label} 宽度为${nextSpan === 'half' ? '半宽' : '全宽'}`}
              title={currentSpan === 'full' ? '切换为半宽' : '切换为全宽'}
              className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition-colors hover:opacity-80"
              style={{
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              {currentSpan === 'full' ? (
                <>
                  <Columns2 className="h-3 w-3" aria-hidden="true" />
                  <span>半宽</span>
                </>
              ) : (
                <>
                  <Maximize2 className="h-3 w-3" aria-hidden="true" />
                  <span>全宽</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            disabled={index <= 0}
            onClick={() => onMoveUp(index)}
            aria-label={`上移 ${rule.label}`}
            title="上移模块"
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border transition-colors hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-35"
            style={{
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            disabled={index >= total - 1}
            onClick={() => onMoveDown(index)}
            aria-label={`下移 ${rule.label}`}
            title="下移模块"
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border transition-colors hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-35"
            style={{
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => onToggleEnabled(item.id)}
            aria-pressed={item.enabled}
            aria-label={item.enabled ? `隐藏 ${rule.label}` : `显示 ${rule.label}`}
            title={item.enabled ? '在展示态隐藏此模块' : '在展示态显示此模块'}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition-colors hover:opacity-80"
            style={{
              borderColor: item.enabled ? 'var(--border-subtle)' : 'var(--accent)',
              color: item.enabled ? 'var(--text-primary)' : 'var(--accent)',
            }}
          >
            {item.enabled ? (
              <>
                <Eye className="h-3 w-3" aria-hidden="true" />
                <span>显示中</span>
              </>
            ) : (
              <>
                <EyeOff className="h-3 w-3" aria-hidden="true" />
                <span>已隐藏</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* 卡片主体保留正常滚动手势 */}
      <div className={`min-w-0 flex-1 ${!item.enabled ? 'opacity-55 grayscale-[30%]' : ''}`}>
        {children}
      </div>
    </div>
  );
}
