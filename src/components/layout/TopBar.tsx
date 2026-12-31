import { useEffect, useState, type ReactNode } from 'react';
import { Moon, RotateCcw, SlidersHorizontal, Sparkles, Sun, UploadCloud } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';

export interface TopBarProps {
  /** 当前生效的主题模式（由 App 控制展示态预览时传入） */
  themeMode?: 'light' | 'dark';
  /** 自定义浅/深色切换回调；未传时展示态仅切预览态、编辑态写入草稿 */
  onToggleThemeMode?: () => void;
  /** 供 M3 挂载「导出 / 发布」面板触发槽位 */
  onOpenPublish?: () => void;
  /** 可选额外操作区插槽 */
  extraActions?: ReactNode;
}

export function TopBar({
  themeMode,
  onToggleThemeMode,
  onOpenPublish,
  extraActions,
}: TopBarProps) {
  const { data, hasDraft, isEditMode, toggleEditMode, updateData, discardDraft, draftSaveError } =
    useAppStore();

  const [localPreviewMode, setLocalPreviewMode] = useState<'light' | 'dark' | null>(null);
  const [isDiscarding, setIsDiscarding] = useState(false);
  const [discardError, setDiscardError] = useState<string | null>(null);

  const handleDiscardDraft = async () => {
    if (isDiscarding) return;
    setIsDiscarding(true);
    setDiscardError(null);
    try {
      const res = await discardDraft();
      if (!res.ok) {
        setDiscardError(res.error);
      }
    } finally {
      setIsDiscarding(false);
    }
  };

  const effectiveMode: 'light' | 'dark' =
    themeMode ?? (isEditMode ? data.theme.mode : (localPreviewMode ?? data.theme.mode));

  // 当未受控时，将本地预览主题同步到 document.documentElement
  useEffect(() => {
    if (themeMode !== undefined) return;
    document.documentElement.dataset.theme = effectiveMode;
  }, [themeMode, effectiveMode]);

  const handleToggleMode = () => {
    if (onToggleThemeMode) {
      onToggleThemeMode();
      return;
    }

    const nextMode: 'light' | 'dark' = effectiveMode === 'light' ? 'dark' : 'light';
    if (isEditMode) {
      setLocalPreviewMode(null);
      updateData((prev) => ({
        ...prev,
        theme: {
          ...prev.theme,
          mode: nextMode,
        },
      }));
    } else {
      // 展示态仅做临时浅/深色预览，避免访客点击时误触发「未发布草稿」提示
      setLocalPreviewMode(nextMode);
    }
  };

  return (
    <>
      <header className="w-full px-3 pt-3 sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-col gap-2">
          <div className="bento-surface flex items-center justify-between gap-3 px-4 py-3 shadow-sm sm:px-5">
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-sm"
                style={{ backgroundColor: 'var(--accent)' }}
                aria-hidden="true"
              >
                <Sparkles className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <h1
                  className="truncate text-base font-bold tracking-tight sm:text-lg"
                  style={{ color: 'var(--text-primary)' }}
                  title={data.meta.title}
                >
                  {data.meta.title}
                </h1>
                {data.meta.description && (
                  <p
                    className="hidden truncate text-xs sm:block"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {data.meta.description}
                  </p>
                )}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2" style={{ color: 'var(--text-primary)' }}>
              {extraActions}

              {onOpenPublish && !(data.meta.hideEditButton && !isEditMode) && (
                <button
                  type="button"
                  onClick={onOpenPublish}
                  aria-label="导入与发布"
                  title="导出 / 发布 / 导入 data.json"
                  className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border transition-all hover:opacity-85"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                    backgroundColor: 'transparent',
                  }}
                >
                  <UploadCloud className="h-4 w-4" aria-hidden="true" />
                </button>
              )}

              <button
                type="button"
                onClick={handleToggleMode}
                aria-label={effectiveMode === 'light' ? '切换为深色模式' : '切换为浅色模式'}
                title={effectiveMode === 'light' ? '切换为深色模式' : '切换为浅色模式'}
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border transition-all hover:opacity-85"
                style={{
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                  backgroundColor: 'transparent',
                }}
              >
                {effectiveMode === 'light' ? (
                  <Moon className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Sun className="h-4 w-4" aria-hidden="true" />
                )}
              </button>

              {!data.meta.hideEditButton && (
                <button
                  type="button"
                  onClick={toggleEditMode}
                  aria-pressed={isEditMode}
                  className="flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-all hover:opacity-90 sm:text-sm"
                  style={{
                    backgroundColor: isEditMode ? 'var(--accent)' : 'transparent',
                    color: isEditMode ? '#ffffff' : 'var(--text-primary)',
                    border: `1px solid ${isEditMode ? 'var(--accent)' : 'var(--border-subtle)'}`,
                  }}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span>{isEditMode ? '退出编辑' : 'DIY 编辑模式'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      {hasDraft && (
        <div className="w-full px-3 pt-2 sm:px-6">
          <div className="mx-auto max-w-6xl">
            <div
              role="status"
              className="bento-surface flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs shadow-xs"
              style={{
                borderColor: 'var(--accent)',
              }}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="inline-block h-2 w-2 rounded-full"
                  style={{ backgroundColor: 'var(--accent)' }}
                  aria-hidden="true"
                />
                <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                  当前正在查看本地未发布草稿
                </span>
                {draftSaveError && (
                  <span className="rounded-md bg-rose-500/15 px-2 py-0.5 text-[11px] font-medium text-rose-600 dark:text-rose-300">
                    {draftSaveError}
                  </span>
                )}
                {discardError && (
                  <span
                    role="alert"
                    className="rounded-md bg-rose-500/15 px-2 py-0.5 text-[11px] font-medium text-rose-600 dark:text-rose-300"
                  >
                    {discardError}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {onOpenPublish && (
                  <button
                    type="button"
                    onClick={onOpenPublish}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold text-white transition-opacity hover:opacity-90"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    <UploadCloud className="h-3 w-3" />
                    <span>导出 / 发布</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={isDiscarding}
                  onClick={() => void handleDiscardDraft()}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full border px-3 py-1 text-[11px] font-medium transition-colors hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-50"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>{isDiscarding ? '还原中…' : '放弃草稿'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
