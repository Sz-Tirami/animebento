import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { AlertTriangle, X } from 'lucide-react';
import type { BentoModuleId, MediaKind } from './types/schema';
import { AppProvider, useAppStore } from './store/useAppStore';
import { TopBar } from './components/layout/TopBar';
import { BentoGrid } from './components/layout/BentoGrid';
import {
  isSafeHttpsUrl,
  isSafeImageUrl,
  isSafeMediaUrl,
  isSafeTwikooTarget,
  isValidGiscusRepo,
} from './utils/imageCompress';
import { EditToolbar } from './components/editor/EditToolbar';
import {
  applyBatchCoverToData,
  collectMissingCoverItems,
  restoreEntitySnapshotInData,
} from './components/editor/batchCoverHelpers';
import type {
  BatchCoverApplyPayload,
  BatchCoverEntitySnapshot,
  BatchCoverQueueItem,
} from './components/editor/BatchCoverWizardModal';
import { RankingBoardCard } from './components/modules/RankingBoardCard';

const LazyThemeDrawer = lazy(() =>
  import('./components/editor/ThemeDrawer').then((m) => ({ default: m.ThemeDrawer })),
);
const LazyPublishModal = lazy(() =>
  import('./components/editor/PublishModal').then((m) => ({ default: m.PublishModal })),
);
const LazyBatchCoverWizardModal = lazy(() =>
  import('./components/editor/BatchCoverWizardModal').then((m) => ({
    default: m.BatchCoverWizardModal,
  })),
);
const LazyBatchTagWizardModal = lazy(() =>
  import('./components/editor/BatchTagWizardModal').then((m) => ({
    default: m.BatchTagWizardModal,
  })),
);
const LazyBatchCharacterSourceModal = lazy(() =>
  import('./components/editor/BatchCharacterSourceModal').then((m) => ({
    default: m.BatchCharacterSourceModal,
  })),
);
const LazyFrameworkManagerModal = lazy(() =>
  import('./components/editor/FrameworkManagerModal').then((m) => ({
    default: m.FrameworkManagerModal,
  })),
);
const LazyModuleContentEditorModal = lazy(() =>
  import('./components/editor/ModuleContentEditors').then((m) => ({
    default: m.ModuleContentEditorModal,
  })),
);
const LazyArchiveWatchingModal = lazy(() =>
  import('./components/editor/ModuleContentEditors').then((m) => ({
    default: m.ArchiveWatchingModal,
  })),
);
const LazyGuestbookCard = lazy(() =>
  import('./components/modules/GuestbookCard').then((m) => ({
    default: m.GuestbookCard,
  })),
);
const LazyAnnualWatchLogCard = lazy(() =>
  import('./components/modules/AnnualWatchLogCard').then((m) => ({
    default: m.AnnualWatchLogCard,
  })),
);
const LazyAnnualWatchLogEditorModal = lazy(() =>
  import('./components/editor/AnnualWatchLogEditorModal').then((m) => ({
    default: m.AnnualWatchLogEditorModal,
  })),
);
const LazyGuestbookConfigModal = lazy(() =>
  import('./components/editor/GuestbookConfigModal').then((m) => ({
    default: m.GuestbookConfigModal,
  })),
);
const LazyMiniBgmPlayer = lazy(() =>
  import('./components/common/MiniBgmPlayer').then((m) => ({
    default: m.MiniBgmPlayer,
  })),
);

function clampNumber(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

export interface AppProps {
  /** 预留插槽：供总调度挂载 M5 的 <RankingBoardCard /> */
  h2lRankingSlot?: ReactNode;
}

function AnimeBentoShell({ h2lRankingSlot }: AppProps) {
  const {
    data,
    hydrationSource,
    isHydrating,
    fallbackReason,
    isEditMode,
    setEditMode,
    updateData,
  } = useAppStore();
  const [previewMode, setPreviewMode] = useState<'light' | 'dark' | null>(null);
  const [dismissedFallbackNotice, setDismissedFallbackNotice] = useState<boolean>(false);
  const [themeDrawerOpen, setThemeDrawerOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [batchCoverOpen, setBatchCoverOpen] = useState(false);
  const [batchTagOpen, setBatchTagOpen] = useState(false);
  const [batchCharSourceOpen, setBatchCharSourceOpen] = useState(false);
  const [batchCoverKindFilter, setBatchCoverKindFilter] = useState<MediaKind | 'all'>('all');

  useEffect(() => {
    const onOpen = () => setBatchCharSourceOpen(true);
    window.addEventListener('animebento:open-batch-char-source', onOpen);
    return () => window.removeEventListener('animebento:open-batch-char-source', onOpen);
  }, []);
  const [frameworkModalTab, setFrameworkModalTab] = useState<'anime' | 'character' | null>(null);
  const [activeEditorModule, setActiveEditorModule] = useState<BentoModuleId | null>(null);
  const [archivingAnimeId, setArchivingAnimeId] = useState<string | null>(null);
  const [guestbookConfigOpen, setGuestbookConfigOpen] = useState(false);
  const [annualWatchLogEditorOpen, setAnnualWatchLogEditorOpen] = useState(false);

  const missingCoverItems = useMemo(() => collectMissingCoverItems(data), [data]);
  const untaggedAnimeCount = useMemo(
    () =>
      Object.values(data.catalog.anime).filter((anime) => !anime.tags || anime.tags.length === 0)
        .length,
    [data.catalog.anime],
  );

  const openBatchCoverWizard = useCallback((kindFilter: MediaKind | 'all' = 'all') => {
    setBatchCoverKindFilter(kindFilter);
    setBatchCoverOpen(true);
  }, []);

  const handleBatchCoverApply = useCallback(
    (payload: BatchCoverApplyPayload) => {
      updateData((prev) => applyBatchCoverToData(prev, payload));
    },
    [updateData],
  );

  const getBatchEntitySnapshot = useCallback(
    (item: BatchCoverQueueItem): BatchCoverEntitySnapshot => {
      const entity =
        item.kind === 'anime'
          ? data.catalog.anime[item.id]
          : item.kind === 'character'
            ? data.catalog.characters[item.id]
            : data.catalog.voiceActors[item.id];
      if (!entity) return {};
      return {
        coverUrl: entity.coverUrl,
        bangumiId: entity.bangumiId,
        originalName: entity.originalName,
        year: entity.year,
      };
    },
    [data.catalog],
  );

  const handleBatchCoverRevert = useCallback(
    (item: BatchCoverQueueItem, snapshot: BatchCoverEntitySnapshot) => {
      updateData((prev) => restoreEntitySnapshotInData(prev, item, snapshot));
    },
    [updateData],
  );

  const effectiveMode: 'light' | 'dark' = isEditMode
    ? data.theme.mode
    : (previewMode ?? data.theme.mode);

  const { theme, meta } = data;

  // 同步 ThemeConfig 到 document.documentElement
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = effectiveMode;
    root.dataset.preset = theme.preset;

    if (theme.accentColor.trim()) {
      root.style.setProperty('--accent', theme.accentColor.trim());
    }
    const radius = clampNumber(theme.cardRadius, 8, 28, 20);
    const blur = clampNumber(theme.glassBlur, 0, 24, 12);
    const opacity = clampNumber(theme.glassOpacity, 0.4, 1, 0.82);

    root.style.setProperty('--card-radius', `${radius}px`);
    root.style.setProperty('--glass-blur', `${blur}px`);
    root.style.setProperty('--glass-opacity', String(opacity));
  }, [
    effectiveMode,
    theme.preset,
    theme.accentColor,
    theme.cardRadius,
    theme.glassBlur,
    theme.glassOpacity,
  ]);

  // 同步页面标题
  useEffect(() => {
    if (meta.title) {
      document.title = meta.title;
    }
  }, [meta.title]);

  const handleToggleThemeMode = () => {
    const nextMode: 'light' | 'dark' = effectiveMode === 'light' ? 'dark' : 'light';
    if (isEditMode) {
      setPreviewMode(null);
      updateData((prev) => ({
        ...prev,
        theme: {
          ...prev.theme,
          mode: nextMode,
        },
      }));
    } else {
      // 展示态仅切换临时预览模式，避免访客误触发未发布草稿提示条
      setPreviewMode(nextMode);
    }
  };

  // 背景模式：若访客正临时预览与站点默认相反的浅/深色，则回退至 CSS 变量 --bg-canvas
  const backgroundStyle = useMemo<CSSProperties>(() => {
    const isOverridingMode = !isEditMode && previewMode !== null && previewMode !== theme.mode;
    if (isOverridingMode || !theme.backgroundValue.trim()) {
      return { backgroundColor: 'var(--bg-canvas)' };
    }

    if (theme.backgroundType === 'solid') {
      return { backgroundColor: theme.backgroundValue.trim() };
    }

    if (theme.backgroundType === 'gradient') {
      const rawGradient = theme.backgroundValue.trim();
      const isSafeGradient =
        /^(repeating-)?(linear|radial|conic)-gradient\(/i.test(rawGradient) &&
        !/url\s*\(/i.test(rawGradient);
      if (!isSafeGradient) {
        return { backgroundColor: 'var(--bg-canvas)' };
      }
      return {
        backgroundColor: 'var(--bg-canvas)',
        backgroundImage: rawGradient,
      };
    }

    if (theme.backgroundType === 'image' && isSafeImageUrl(theme.backgroundValue)) {
      const safeUrl = theme.backgroundValue
        .trim()
        .replace(/[\\\r\n]/g, '')
        .replace(/"/g, '%22');
      return {
        backgroundColor: 'var(--bg-canvas)',
        backgroundImage: `url("${safeUrl}")`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        backgroundRepeat: 'no-repeat',
        backgroundAttachment: 'fixed',
      };
    }

    return { backgroundColor: 'var(--bg-canvas)' };
  }, [isEditMode, previewMode, theme.mode, theme.backgroundType, theme.backgroundValue]);

  const showFallbackNotice =
    hydrationSource === 'fallback' && !isHydrating && !dismissedFallbackNotice;

  const gb = data.guestbook;
  const guestbookDisplayReady = Boolean(
    gb?.enabled &&
      (gb.provider === 'waline'
        ? Boolean(gb.serverUrl && isSafeHttpsUrl(gb.serverUrl))
        : gb.provider === 'twikoo'
          ? Boolean(gb.serverUrl && isSafeTwikooTarget(gb.serverUrl))
          : gb.provider === 'giscus'
            ? Boolean(
                gb.giscusRepo &&
                  isValidGiscusRepo(gb.giscusRepo) &&
                  gb.giscusRepoId?.trim() &&
                  gb.giscusCategoryId?.trim(),
              )
            : false),
  );

  const hasSafeBgm = Boolean(
    data.bgm?.enabled &&
      data.bgm.tracks.some((track) => Boolean(track.title?.trim() && isSafeMediaUrl(track.url))),
  );

  return (
    <div
      className="flex min-h-screen flex-col transition-colors duration-200"
      style={backgroundStyle}
    >
      <TopBar
        themeMode={effectiveMode}
        onToggleThemeMode={handleToggleThemeMode}
        onOpenPublish={() => setPublishOpen(true)}
      />

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-3 pt-4 pb-10 sm:px-6 sm:pt-5">
        {isEditMode && (
          <EditToolbar
            missingCoverCount={missingCoverItems.length}
            untaggedAnimeCount={untaggedAnimeCount}
            onOpenTheme={() => setThemeDrawerOpen(true)}
            onOpenFramework={() => setFrameworkModalTab('anime')}
            onOpenBatchTag={() => setBatchTagOpen(true)}
            onOpenBatchCover={() => openBatchCoverWizard('all')}
            onOpenPublish={() => setPublishOpen(true)}
            onExitEdit={() => setEditMode(false)}
          />
        )}

        {showFallbackNotice && (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-2xl border border-amber-400/45 bg-amber-50/90 px-4 py-3 text-xs text-amber-900 shadow-xs dark:border-amber-400/35 dark:bg-amber-950/55 dark:text-amber-100"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <div className="space-y-0.5">
                <p className="font-semibold">当前正在使用内置最小兜底数据展示</p>
                {fallbackReason && <p className="opacity-85">{fallbackReason}</p>}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDismissedFallbackNotice(true)}
              aria-label="关闭提示"
              className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full opacity-70 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* h2lRankingSlot 已挂载 M5 排行器卡片，仍支持外部测试覆盖 */}
        <BentoGrid
          editable={isEditMode}
          showDisabled={isEditMode}
          h2lRankingSlot={h2lRankingSlot ?? <RankingBoardCard />}
          guestbookSlot={
            isEditMode || guestbookDisplayReady ? (
              <Suspense fallback={null}>
                <LazyGuestbookCard
                  themeMode={effectiveMode}
                  onOpenConfig={() => setGuestbookConfigOpen(true)}
                />
              </Suspense>
            ) : undefined
          }
          annualWatchLogSlot={
            <Suspense fallback={null}>
              <LazyAnnualWatchLogCard
                onOpenEditor={isEditMode ? () => setAnnualWatchLogEditorOpen(true) : undefined}
              />
            </Suspense>
          }
          onEditModule={(moduleId) => {
            if (moduleId === 'guestbook') {
              setGuestbookConfigOpen(true);
            } else if (moduleId === 'annualWatchLog') {
              setAnnualWatchLogEditorOpen(true);
            } else {
              setActiveEditorModule(moduleId);
            }
          }}
          onOpenFramework={(tab) => setFrameworkModalTab(tab)}
          onOpenBatchCover={(kindFilter) => openBatchCoverWizard(kindFilter)}
          onOpenBatchTag={() => setBatchTagOpen(true)}
          onOpenBatchCharacterSource={() => setBatchCharSourceOpen(true)}
          onArchiveWatching={isEditMode ? setArchivingAnimeId : undefined}
        />
      </main>

      <footer
        className="px-4 pb-6 text-center text-[11px]"
        style={{ color: 'var(--text-secondary)' }}
      >
        Powered by{' '}
        <a
          href="https://github.com/Sz-Tirami/animebento"
          target="_blank"
          rel="noopener noreferrer"
          className="underline decoration-dotted underline-offset-2 hover:opacity-80"
        >
          AnimeBento
        </a>{' '}
        v{__APP_VERSION__} · 纯静态二次元个人痛板
      </footer>

      {themeDrawerOpen && (
        <Suspense fallback={null}>
          <LazyThemeDrawer open onClose={() => setThemeDrawerOpen(false)} />
        </Suspense>
      )}

      {frameworkModalTab !== null && (
        <Suspense fallback={null}>
          <LazyFrameworkManagerModal
            open
            initialTab={frameworkModalTab}
            onClose={() => setFrameworkModalTab(null)}
          />
        </Suspense>
      )}

      {activeEditorModule !== null && (
        <Suspense fallback={null}>
          <LazyModuleContentEditorModal
            activeModule={activeEditorModule}
            onClose={() => setActiveEditorModule(null)}
            onArchiveWatching={setArchivingAnimeId}
            onOpenBatchCover={() => openBatchCoverWizard('all')}
          />
        </Suspense>
      )}

      {archivingAnimeId !== null && (
        <Suspense fallback={null}>
          <LazyArchiveWatchingModal
            animeId={archivingAnimeId}
            onClose={() => setArchivingAnimeId(null)}
          />
        </Suspense>
      )}

      {batchTagOpen && (
        <Suspense fallback={null}>
          <LazyBatchTagWizardModal open onClose={() => setBatchTagOpen(false)} />
        </Suspense>
      )}

      {batchCharSourceOpen && (
        <Suspense fallback={null}>
          <LazyBatchCharacterSourceModal open onClose={() => setBatchCharSourceOpen(false)} />
        </Suspense>
      )}

      {batchCoverOpen && (
        <Suspense fallback={null}>
          <LazyBatchCoverWizardModal
            open
            items={missingCoverItems}
            initialKindFilter={batchCoverKindFilter}
            onClose={() => setBatchCoverOpen(false)}
            onApply={handleBatchCoverApply}
            getEntitySnapshot={getBatchEntitySnapshot}
            onRevertEntity={handleBatchCoverRevert}
          />
        </Suspense>
      )}

      {publishOpen && (
        <Suspense fallback={null}>
          <LazyPublishModal open onClose={() => setPublishOpen(false)} />
        </Suspense>
      )}

      {guestbookConfigOpen && (
        <Suspense fallback={null}>
          <LazyGuestbookConfigModal open onClose={() => setGuestbookConfigOpen(false)} />
        </Suspense>
      )}

      {annualWatchLogEditorOpen && (
        <Suspense fallback={null}>
          <LazyAnnualWatchLogEditorModal
            open
            onClose={() => setAnnualWatchLogEditorOpen(false)}
          />
        </Suspense>
      )}

      {hasSafeBgm && (
        <Suspense fallback={null}>
          <LazyMiniBgmPlayer bgm={data.bgm} />
        </Suspense>
      )}
    </div>
  );
}

export function App({ h2lRankingSlot }: AppProps = {}) {
  return (
    <AppProvider>
      <AnimeBentoShell h2lRankingSlot={h2lRankingSlot} />
    </AppProvider>
  );
}
