import { CheckCircle2, ImagePlus, LayoutList, Palette, SlidersHorizontal, Tag, UploadCloud, X } from 'lucide-react';

export interface EditToolbarProps {
  missingCoverCount: number;
  untaggedAnimeCount?: number;
  onOpenTheme: () => void;
  onOpenBatchCover: () => void;
  onOpenBatchTag?: () => void;
  onOpenFramework?: () => void;
  onOpenPublish: () => void;
  onExitEdit: () => void;
}

export function EditToolbar({
  missingCoverCount,
  untaggedAnimeCount = 0,
  onOpenTheme,
  onOpenBatchCover,
  onOpenBatchTag,
  onOpenFramework,
  onOpenPublish,
  onExitEdit,
}: EditToolbarProps) {
  const hasMissingCovers = missingCoverCount > 0;
  return (
    <div
      role="toolbar"
      aria-label="DIY 编辑工具条"
      className="bento-surface sticky top-[76px] z-20 flex flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 shadow-md sm:top-[86px]"
      style={{
        borderColor: 'var(--accent)',
        color: 'var(--text-primary)',
      }}
    >
      <div className="flex items-center gap-2 text-xs">
        <span
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-white"
          style={{ backgroundColor: 'var(--accent)' }}
          aria-hidden="true"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-bold">DIY 编辑态</span>
          <span className="hidden sm:inline" style={{ color: 'var(--text-secondary)' }}>
            拖拽手柄调整顺序，修改自动保存为本地草稿
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onOpenTheme}
          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors hover:opacity-85"
          style={{
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-primary)',
          }}
        >
          <Palette className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
          <span>外观换肤</span>
        </button>

        {onOpenFramework && (
          <button
            type="button"
            onClick={onOpenFramework}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors hover:opacity-85"
            style={{
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <LayoutList className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
            <span>管理档位/分区</span>
          </button>
        )}

        {onOpenBatchTag && (
          <button
            type="button"
            onClick={onOpenBatchTag}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors hover:opacity-85"
            style={{
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <Tag className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
            <span>批量打标</span>
            {untaggedAnimeCount > 0 && (
              <span
                data-testid="toolbar-untagged-badge"
                className="rounded-full px-1.5 py-0.5 text-[10px] leading-none font-bold text-white tabular-nums"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                {untaggedAnimeCount}
              </span>
            )}
          </button>
        )}

        <button
          type="button"
          onClick={onOpenBatchCover}
          data-state={hasMissingCovers ? 'pending' : 'complete'}
          className={
            hasMissingCovers
              ? 'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-xs font-bold text-white shadow-sm ring-2 ring-[var(--accent)]/25 transition-all hover:opacity-92'
              : 'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3 text-xs font-semibold text-emerald-700 transition-colors hover:opacity-85 dark:text-emerald-300'
          }
          style={
            hasMissingCovers
              ? { backgroundColor: 'var(--accent)' }
              : undefined
          }
        >
          {hasMissingCovers ? (
            <>
              <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>批量补全封面 · 待补 {missingCoverCount} 项</span>
            </>
          ) : (
            <>
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>批量补全封面 · 已完成</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onOpenPublish}
          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-white transition-opacity hover:opacity-90"
          style={{ backgroundColor: 'var(--accent)' }}
        >
          <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" />
          <span>导出 / 发布</span>
        </button>

        <button
          type="button"
          onClick={onExitEdit}
          className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full border px-3 text-xs font-medium transition-colors hover:opacity-80"
          style={{
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-secondary)',
          }}
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
          <span>退出编辑态</span>
        </button>
      </div>
    </div>
  );
}
