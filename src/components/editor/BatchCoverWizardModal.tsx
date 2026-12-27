import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent, MouseEvent } from 'react';
import {
  AlertTriangle,
  Check,
  Image as ImageIcon,
  Link2,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Search,
  SkipForward,
  Sparkles,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import type { BangumiSearchCategory, MediaKind } from '../../types/schema';
import {
  normalizeBangumiImageUrl,
  searchBangumi,
  type BangumiSearchResult,
} from '../../services/bangumi';
import {
  compressImageToWebP,
  isSafeImageUrl,
  normalizeLocalImageHint,
} from '../../utils/imageCompress';
import {
  acquireBodyScrollLock,
  isTopEscapeHandler,
  popEscapeHandler,
  pushEscapeHandler,
  releaseBodyScrollLock,
} from '../common/ModalShell';
import { BANGUMI_CATEGORY_OPTIONS } from './BangumiSearchPicker';

export type BatchCoverWizardTab = 'bangumi' | 'upload' | 'url';

export interface BatchCoverQueueItem {
  kind: MediaKind;
  id: string;
  name: string;
  originalName?: string;
}

export interface BatchCoverEntitySnapshot {
  coverUrl?: string;
  bangumiId?: number;
  originalName?: string;
  year?: number;
}

export interface BatchCoverHistoryEntry {
  index: number;
  kind: MediaKind;
  id: string;
  prevSnapshot: BatchCoverEntitySnapshot;
  action: 'applied' | 'skipped';
}

export interface BatchCoverApplyPayload {
  kind: MediaKind;
  id: string;
  coverUrl: string;
  bangumiId?: number;
  originalName?: string;
  year?: number;
}

export interface BatchCoverWizardStats {
  applied: number;
  skipped: number;
  total: number;
}

export interface BatchCoverWizardModalProps {
  open: boolean;
  /** 待补全封面的条目队列（无 coverUrl 的 anime / character / voiceActor） */
  items: BatchCoverQueueItem[];
  /** 关闭弹窗回调 */
  onClose: () => void;
  /** 用户明确点击「采用」候选封面后触发（绝不自动写入第一条） */
  onApply: (payload: BatchCoverApplyPayload) => void;
  /** 可选：读取条目当前快照，供「撤回上一步」精确还原 */
  getEntitySnapshot?: (item: BatchCoverQueueItem) => BatchCoverEntitySnapshot;
  /** 可选：撤回「采用」操作时将条目还原为先前快照 */
  onRevertEntity?: (item: BatchCoverQueueItem, snapshot: BatchCoverEntitySnapshot) => void;
  /** 可选：初始按分类筛选队列（预留给按分类直达打开） */
  initialKindFilter?: MediaKind | 'all';
  /** 可选：全部处理完成回调 */
  onComplete?: (stats: BatchCoverWizardStats) => void;
  /** 可选：队列单条请求最小间隔（毫秒），强制 >= 450ms */
  minIntervalMs?: number;
}

const KIND_LABEL: Record<MediaKind, string> = {
  anime: '番剧',
  character: '角色',
  voiceActor: '声优 / 人物',
};

const CONTRACT_MIN_INTERVAL_MS = 450;

function isHttpUrl(url: string): boolean {
  return /^https?:\/\//i.test(url.trim());
}

function isAbortError(error: unknown): boolean {
  return (
    (typeof DOMException === 'function' &&
      error instanceof DOMException &&
      error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError')
  );
}

function formatBytesKB(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

interface BatchCoverWizardSessionProps {
  initialItems: BatchCoverQueueItem[];
  initialKindFilter: MediaKind | 'all';
  onClose: () => void;
  onApply: (payload: BatchCoverApplyPayload) => void;
  getEntitySnapshot?: (item: BatchCoverQueueItem) => BatchCoverEntitySnapshot;
  onRevertEntity?: (item: BatchCoverQueueItem, snapshot: BatchCoverEntitySnapshot) => void;
  onComplete?: (stats: BatchCoverWizardStats) => void;
  effectiveIntervalMs: number;
}

function BatchCoverWizardSession({
  initialItems,
  initialKindFilter,
  onClose,
  onApply,
  getEntitySnapshot,
  onRevertEntity,
  onComplete,
  effectiveIntervalMs,
}: BatchCoverWizardSessionProps) {
  const titleId = useId();
  const escapeId = useId();
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // 快照队列：防止父组件在 onApply 更新 catalog 后动态缩减 items 数组导致游标偏移
  const [queue] = useState<BatchCoverQueueItem[]>(() =>
    initialKindFilter === 'all'
      ? [...initialItems]
      : initialItems.filter((item) => item.kind === initialKindFilter),
  );
  const [currentIndex, setCurrentIndex] = useState(0);
  const [activeTab, setActiveTab] = useState<BatchCoverWizardTab>('bangumi');
  const [searchCategory, setSearchCategory] = useState<BangumiSearchCategory>(
    () => queue[0]?.kind ?? 'anime',
  );
  const [activeKeyword, setActiveKeyword] = useState(() => queue[0]?.name ?? '');
  const [draftKeyword, setDraftKeyword] = useState(() => queue[0]?.name ?? '');
  const [isPaused, setIsPaused] = useState(false);
  const [searchTick, setSearchTick] = useState(0);

  const [status, setStatus] = useState<'idle' | 'loading' | 'loaded' | 'error'>('idle');
  const [candidates, setCandidates] = useState<BangumiSearchResult[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // 本地上传状态
  const [isCompressing, setIsCompressing] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [compressedResult, setCompressedResult] = useState<{
    dataUrl: string;
    byteSize: number;
    warning?: string;
    fileName: string;
  } | null>(null);

  // 粘贴外链状态
  const [urlInput, setUrlInput] = useState('');
  const [urlPreviewError, setUrlPreviewError] = useState(false);

  // 撤回栈与统计
  const [history, setHistory] = useState<BatchCoverHistoryEntry[]>([]);
  const [appliedCount, setAppliedCount] = useState(0);
  const [skippedCount, setSkippedCount] = useState(0);

  const queueTimerRef = useRef<number | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const lastRequestAtRef = useRef<number>(0);
  const completionNotifiedRef = useRef(false);
  const uploadTokenRef = useRef(0);
  const actionLockRef = useRef(false);

  // 切换当前条目或重新打开会话时释放同步操作锁
  useEffect(() => {
    actionLockRef.current = false;
  }, [currentIndex]);

  const total = queue.length;
  const isDone = total === 0 || currentIndex >= total;
  const currentItem = !isDone ? queue[currentIndex] : null;
  const processedCount = Math.min(currentIndex, total);
  const progressPercent = total > 0 ? Math.round((processedCount / total) * 100) : 100;
  const canUndo = history.length > 0;

  const cancelInFlight = () => {
    if (queueTimerRef.current !== null) {
      window.clearTimeout(queueTimerRef.current);
      queueTimerRef.current = null;
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
  };

  const resetTransientInputs = () => {
    uploadTokenRef.current += 1;
    setIsCompressing(false);
    setUploadError(null);
    setCompressedResult(null);
    setUrlInput('');
    setUrlPreviewError(false);
  };

  // body 滚动锁与 Escape 快捷键关闭（接入全局弹窗栈，避免同时关闭下层弹窗）
  useEffect(() => {
    acquireBodyScrollLock();

    const triggerClose = () => {
      cancelInFlight();
      onCloseRef.current();
    };
    pushEscapeHandler(escapeId, triggerClose);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && isTopEscapeHandler(escapeId)) {
        event.preventDefault();
        triggerClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      uploadTokenRef.current += 1;
      releaseBodyScrollLock();
      window.removeEventListener('keydown', handleKeyDown);
      popEscapeHandler(escapeId);
      if (queueTimerRef.current !== null) {
        window.clearTimeout(queueTimerRef.current);
        queueTimerRef.current = null;
      }
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
    };
  }, [escapeId]);

  // 串行低速检索当前条目候选封面（仅在 Bangumi 搜索 tab 激活时执行，绝不自动采用第一条）
  useEffect(() => {
    if (activeTab !== 'bangumi' || !currentItem || isPaused || isDone) return;
    const trimmedKeyword = activeKeyword.trim();
    if (!trimmedKeyword) return;

    const controller = new AbortController();
    abortControllerRef.current = controller;

    const now = Date.now();
    const elapsed = lastRequestAtRef.current > 0 ? now - lastRequestAtRef.current : effectiveIntervalMs;
    const delayMs = Math.max(0, effectiveIntervalMs - elapsed);

    const timer = window.setTimeout(() => {
      queueTimerRef.current = null;
      if (controller.signal.aborted) return;

      lastRequestAtRef.current = Date.now();
      setStatus('loading');
      setErrorMsg(null);
      setCandidates([]);

      void searchBangumi(searchCategory, trimmedKeyword, controller.signal)
        .then((items) => {
          if (controller.signal.aborted) return;
          setCandidates(items);
          setStatus('loaded');
        })
        .catch((error: unknown) => {
          if (isAbortError(error) || controller.signal.aborted) return;
          setErrorMsg(error instanceof Error ? error.message : '检索失败，可手动重试或跳过');
          setStatus('error');
        });
    }, delayMs);

    queueTimerRef.current = timer;

    return () => {
      window.clearTimeout(timer);
      if (queueTimerRef.current === timer) {
        queueTimerRef.current = null;
      }
      controller.abort();
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    };
  }, [activeTab, currentItem, searchCategory, activeKeyword, isPaused, isDone, effectiveIntervalMs, searchTick]);

  const urlEvaluation = useMemo(() => {
    const raw = urlInput.trim();
    if (!raw) {
      return {
        raw: '',
        hintedUrl: '',
        strippedPublicPrefix: false,
        safe: false,
        resolvedUrl: '',
        rewrittenBangumi: false,
      };
    }
    const hint = normalizeLocalImageHint(raw);
    const safe = isSafeImageUrl(hint.url);
    const resolvedUrl = safe ? normalizeBangumiImageUrl(hint.url, 400) : '';
    const rewrittenBangumi = safe && resolvedUrl !== hint.url;
    return {
      raw,
      hintedUrl: hint.url,
      strippedPublicPrefix: hint.strippedPublicPrefix,
      safe,
      resolvedUrl,
      rewrittenBangumi,
    };
  }, [urlInput]);

  const advanceToIndex = (nextIndex: number, nextApplied: number, nextSkipped: number) => {
    cancelInFlight();
    resetTransientInputs();
    setCandidates([]);
    setErrorMsg(null);
    setStatus('idle');
    setCurrentIndex(nextIndex);

    if (nextIndex < total) {
      const nextItem = queue[nextIndex];
      setActiveKeyword(nextItem.name);
      setDraftKeyword(nextItem.name);
      setSearchCategory(nextItem.kind);
    } else if (!completionNotifiedRef.current) {
      completionNotifiedRef.current = true;
      onComplete?.({
        applied: nextApplied,
        skipped: nextSkipped,
        total,
      });
    }
  };

  const captureSnapshot = (item: BatchCoverQueueItem): BatchCoverEntitySnapshot => {
    return getEntitySnapshot ? { ...getEntitySnapshot(item) } : {};
  };

  const applyCoverForCurrentItem = (payload: {
    coverUrl: string;
    bangumiId?: number;
    originalName?: string;
    year?: number;
  }) => {
    if (actionLockRef.current || !currentItem || !payload.coverUrl.trim()) return;
    actionLockRef.current = true;
    const prevSnapshot = captureSnapshot(currentItem);
    onApply({
      kind: currentItem.kind,
      id: currentItem.id,
      coverUrl: payload.coverUrl,
      bangumiId: payload.bangumiId,
      originalName: payload.originalName,
      year: payload.year,
    });
    setHistory((prev) => [
      ...prev,
      {
        index: currentIndex,
        kind: currentItem.kind,
        id: currentItem.id,
        prevSnapshot,
        action: 'applied',
      },
    ]);
    const nextApplied = appliedCount + 1;
    setAppliedCount(nextApplied);
    advanceToIndex(currentIndex + 1, nextApplied, skippedCount);
  };

  const handleApplyCandidate = (candidate: BangumiSearchResult) => {
    if (!candidate.coverUrl) return;
    applyCoverForCurrentItem({
      coverUrl: candidate.coverUrl,
      bangumiId: candidate.bangumiId,
      originalName: candidate.originalName,
      year: candidate.year,
    });
  };

  const handleApplyUrl = () => {
    if (!urlEvaluation.safe || !urlEvaluation.resolvedUrl) return;
    applyCoverForCurrentItem({
      coverUrl: urlEvaluation.resolvedUrl,
    });
  };

  const handleApplyUploaded = () => {
    if (!compressedResult) return;
    applyCoverForCurrentItem({
      coverUrl: compressedResult.dataUrl,
    });
  };

  const handleSkip = () => {
    if (actionLockRef.current || !currentItem) return;
    actionLockRef.current = true;
    const prevSnapshot = captureSnapshot(currentItem);
    setHistory((prev) => [
      ...prev,
      {
        index: currentIndex,
        kind: currentItem.kind,
        id: currentItem.id,
        prevSnapshot,
        action: 'skipped',
      },
    ]);
    const nextSkipped = skippedCount + 1;
    setSkippedCount(nextSkipped);
    advanceToIndex(currentIndex + 1, appliedCount, nextSkipped);
  };

  const handleUndo = () => {
    if (history.length === 0) return;
    actionLockRef.current = false;
    const lastEntry = history[history.length - 1];
    const targetItem = queue[lastEntry.index];

    cancelInFlight();
    resetTransientInputs();
    completionNotifiedRef.current = false;
    setHistory((prev) => prev.slice(0, -1));

    if (lastEntry.action === 'applied') {
      setAppliedCount((prev) => Math.max(0, prev - 1));
      if (targetItem && onRevertEntity) {
        onRevertEntity(targetItem, lastEntry.prevSnapshot);
      }
    } else {
      setSkippedCount((prev) => Math.max(0, prev - 1));
    }

    setCandidates([]);
    setErrorMsg(null);
    setStatus('idle');
    setCurrentIndex(lastEntry.index);
    if (targetItem) {
      setActiveKeyword(targetItem.name);
      setDraftKeyword(targetItem.name);
      setSearchCategory(targetItem.kind);
    }
    setSearchTick((prev) => prev + 1);
  };

  const handleManualResearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = draftKeyword.trim();
    if (!trimmed || !currentItem) return;
    cancelInFlight();
    setIsPaused(false);
    setActiveKeyword(trimmed);
    setCandidates([]);
    setErrorMsg(null);
    setStatus('idle');
    setSearchTick((prev) => prev + 1);
  };

  const handleCategoryChange = (nextCategory: BangumiSearchCategory) => {
    if (!currentItem || nextCategory === searchCategory) return;
    cancelInFlight();
    const nextKeyword = draftKeyword.trim() || activeKeyword.trim() || currentItem.name;
    setIsPaused(false);
    setSearchCategory(nextCategory);
    setActiveKeyword(nextKeyword);
    setDraftKeyword(nextKeyword);
    setCandidates([]);
    setErrorMsg(null);
    setStatus('idle');
    setSearchTick((prev) => prev + 1);
  };

  const handleTabSwitch = (nextTab: BatchCoverWizardTab) => {
    if (nextTab === activeTab) return;
    if (nextTab !== 'bangumi') {
      cancelInFlight();
      if (status === 'loading') {
        setStatus('idle');
      }
    }
    setActiveTab(nextTab);
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const token = uploadTokenRef.current + 1;
    uploadTokenRef.current = token;
    setIsCompressing(true);
    setUploadError(null);
    setCompressedResult(null);

    try {
      const result = await compressImageToWebP(file);
      if (uploadTokenRef.current !== token) return;
      setCompressedResult({
        ...result,
        fileName: file.name,
      });
    } catch (error: unknown) {
      if (uploadTokenRef.current !== token) return;
      setUploadError(error instanceof Error ? error.message : '图片压缩失败，请重试');
    } finally {
      if (uploadTokenRef.current === token) {
        setIsCompressing(false);
      }
    }
  };

  const handleTogglePause = () => {
    if (!isPaused) {
      cancelInFlight();
      if (status === 'loading') {
        setStatus('idle');
      }
      setIsPaused(true);
    } else {
      setIsPaused(false);
      setSearchTick((prev) => prev + 1);
    }
  };

  const handleRequestClose = () => {
    cancelInFlight();
    uploadTokenRef.current += 1;
    onClose();
  };

  const handleBackdropClick = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) {
      handleRequestClose();
    }
  };

  const tabClass = (tab: BatchCoverWizardTab) =>
    `inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
      activeTab === tab
        ? 'bg-[var(--accent)] text-white shadow-sm'
        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
    }`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={handleBackdropClick}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xl">
        {/* 头部 */}
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <Sparkles className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
            <h2 id={titleId} className="text-base font-semibold">
              批量封面补全向导
            </h2>
            {initialKindFilter !== 'all' && (
              <span className="rounded-full bg-[var(--accent)]/15 px-2 py-0.5 text-xs font-medium text-[var(--accent)]">
                仅{KIND_LABEL[initialKindFilter]}
              </span>
            )}
            <span className="rounded-full bg-black/5 px-2 py-0.5 text-xs text-[var(--text-secondary)] dark:bg-white/10">
              人工确认 · 绝不盲写
            </span>
          </div>
          <button
            type="button"
            onClick={handleRequestClose}
            aria-label="关闭批量补全向导"
            className="cursor-pointer rounded-lg p-1.5 text-[var(--text-secondary)] transition hover:bg-black/5 hover:text-[var(--text-primary)] dark:hover:bg-white/10"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* 进度条与控制区 */}
        {total > 0 && (
          <div className="border-b border-[var(--border-subtle)] px-5 py-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="text-[var(--text-secondary)]">
                进度：
                <span className="font-semibold text-[var(--text-primary)]">
                  {processedCount} / {total}
                </span>
                <span className="ml-3">已采用 {appliedCount}</span>
                <span className="ml-2">已跳过 {skippedCount}</span>
              </div>
              {!isDone && activeTab === 'bangumi' && (
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-[var(--text-secondary)]">
                    低速间隔 ≥ {effectiveIntervalMs}ms
                  </span>
                  <button
                    type="button"
                    onClick={handleTogglePause}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-xs font-medium transition hover:bg-[var(--bg-surface-hover)]"
                  >
                    {isPaused ? (
                      <>
                        <Play className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                        继续
                      </>
                    ) : (
                      <>
                        <Pause className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                        暂停
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={total}
              aria-valuenow={processedCount}
              className="h-2 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10"
            >
              <div
                className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        )}

        {/* 主体区域 */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {total === 0 && (
            <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
              <Check className="h-10 w-10 text-emerald-500" aria-hidden="true" />
              <div className="text-sm font-medium">所有条目均已有封面，无需补全</div>
              <button
                type="button"
                onClick={handleRequestClose}
                className="cursor-pointer rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-medium text-white"
              >
                关闭
              </button>
            </div>
          )}

          {total > 0 && isDone && (
            <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                <Check className="h-6 w-6" aria-hidden="true" />
              </div>
              <div className="text-base font-semibold">本轮封面补全已完成</div>
              <div className="text-xs text-[var(--text-secondary)]">
                共处理 {total} 条：已采用 {appliedCount} 条，已跳过 {skippedCount} 条。
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
                {canUndo && (
                  <button
                    type="button"
                    onClick={handleUndo}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] transition hover:bg-[var(--bg-surface-hover)]"
                  >
                    <Undo2 className="h-4 w-4" aria-hidden="true" />
                    撤回上一步
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleRequestClose}
                  className="cursor-pointer rounded-xl bg-[var(--accent)] px-5 py-2 text-sm font-medium text-white transition hover:opacity-90"
                >
                  完成并关闭
                </button>
              </div>
            </div>
          )}

          {currentItem && (
            <div className="space-y-4">
              {/* 当前条目头部与撤回/跳过操作 */}
              <div className="rounded-xl border border-[var(--border-subtle)] bg-black/[0.02] p-3.5 dark:bg-white/[0.03]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-[var(--accent)]/15 px-2 py-0.5 text-[11px] font-medium text-[var(--accent)]">
                      {KIND_LABEL[currentItem.kind]}
                    </span>
                    <span className="text-sm font-semibold">{currentItem.name}</span>
                    {currentItem.originalName && (
                      <span className="text-xs text-[var(--text-secondary)]">
                        ({currentItem.originalName})
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={!canUndo}
                      onClick={handleUndo}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-3 py-1 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                      撤回上一步
                    </button>
                    <button
                      type="button"
                      onClick={handleSkip}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-3 py-1 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
                    >
                      <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                      跳过
                    </button>
                  </div>
                </div>
              </div>

              {/* 3-Tab 操作区 */}
              <div
                role="tablist"
                aria-label="补全封面来源"
                className="flex flex-wrap gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-black/5 p-1 dark:bg-white/5"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'bangumi'}
                  onClick={() => handleTabSwitch('bangumi')}
                  className={tabClass('bangumi')}
                >
                  <Search className="h-3.5 w-3.5" aria-hidden="true" />
                  Bangumi 搜索
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'upload'}
                  onClick={() => handleTabSwitch('upload')}
                  className={tabClass('upload')}
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  本地上传
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'url'}
                  onClick={() => handleTabSwitch('url')}
                  className={tabClass('url')}
                >
                  <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                  粘贴外链
                </button>
              </div>

              {/* Tab 1: Bangumi 搜索 */}
              {activeTab === 'bangumi' && (
                <div role="tabpanel" aria-label="Bangumi 搜索" className="space-y-4">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <form onSubmit={handleManualResearch} className="flex min-w-0 flex-1 gap-2">
                      <input
                        type="text"
                        value={draftKeyword}
                        onChange={(event) => setDraftKeyword(event.target.value)}
                        placeholder="可修改关键词（如日文原名/全称）后重搜"
                        aria-label="手动修改搜索关键词"
                        className="min-w-0 flex-1 rounded-lg border border-[var(--border-subtle)] bg-transparent px-3 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--accent)] focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={!draftKeyword.trim()}
                        className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium transition hover:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        重搜
                      </button>
                    </form>
                    <div
                      role="group"
                      aria-label="条目类型筛选"
                      className="flex flex-wrap gap-1"
                    >
                      {BANGUMI_CATEGORY_OPTIONS.map((option) => {
                        const active = searchCategory === option.value;
                        return (
                          <button
                            key={option.value}
                            type="button"
                            aria-pressed={active}
                            onClick={() => handleCategoryChange(option.value)}
                            className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                              active
                                ? 'border-[var(--accent)] bg-[var(--accent)] text-white shadow-xs'
                                : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            {option.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 状态提示 */}
                  {isPaused && (
                    <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
                      自动检索已暂停。点击右上角「继续」恢复队列，或手动修改关键词点「重搜」。
                    </div>
                  )}

                  {status === 'loading' && (
                    <div className="flex items-center justify-center gap-2 py-12 text-xs text-[var(--text-secondary)]">
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      正在检索「{activeKeyword}」的候选封面...
                    </div>
                  )}

                  {status === 'error' && errorMsg && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300"
                    >
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{errorMsg}</span>
                    </div>
                  )}

                  {status === 'loaded' && candidates.length === 0 && (
                    <div className="rounded-xl border border-dashed border-[var(--border-subtle)] py-10 text-center text-xs text-[var(--text-secondary)]">
                      未检索到候选条目，请切换条目类型、修改关键词重搜，或使用「本地上传 / 粘贴外链」。
                    </div>
                  )}

                  {/* 候选卡片列表：必须手动点击「采用」才会写入 */}
                  {candidates.length > 0 && (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                      {candidates.map((candidate) => (
                        <div
                          key={`${currentItem.id}-${searchCategory}-${candidate.bangumiId}`}
                          className="flex flex-col overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                        >
                          <div className="relative aspect-[3/4] w-full overflow-hidden bg-black/5 dark:bg-white/5">
                            {candidate.coverUrl ? (
                              <img
                                src={candidate.coverUrl}
                                alt={candidate.name}
                                crossOrigin="anonymous"
                                referrerPolicy="no-referrer"
                                loading="lazy"
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-[var(--text-secondary)]">
                                <ImageIcon className="h-6 w-6 opacity-50" aria-hidden="true" />
                                <span className="text-[11px]">无封面</span>
                              </div>
                            )}
                            {candidate.year && (
                              <span className="absolute right-1.5 bottom-1.5 rounded bg-black/65 px-1.5 py-0.5 text-[10px] text-white">
                                {candidate.year}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-1 flex-col gap-2 p-2.5">
                            <div className="min-w-0 flex-1">
                              <div className="line-clamp-1 text-xs font-medium">{candidate.name}</div>
                              {candidate.originalName && (
                                <div className="line-clamp-1 text-[10px] text-[var(--text-secondary)]">
                                  {candidate.originalName}
                                </div>
                              )}
                            </div>
                            <button
                              type="button"
                              disabled={!candidate.coverUrl}
                              onClick={() => handleApplyCandidate(candidate)}
                              className="inline-flex w-full cursor-pointer items-center justify-center gap-1 rounded-lg bg-[var(--accent)] px-2.5 py-1.5 text-xs font-medium text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              采用
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Tab 2: 本地上传 */}
              {activeTab === 'upload' && (
                <div role="tabpanel" aria-label="本地上传" className="space-y-3">
                  <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-subtle)] bg-black/[0.02] px-4 py-8 text-center transition hover:border-[var(--accent)] dark:bg-white/[0.02]">
                    {isCompressing ? (
                      <Loader2 className="h-6 w-6 animate-spin text-[var(--accent)]" aria-hidden="true" />
                    ) : (
                      <Upload className="h-6 w-6 text-[var(--text-secondary)]" aria-hidden="true" />
                    )}
                    <div className="text-xs font-medium text-[var(--text-primary)]">
                      {isCompressing
                        ? '正在压缩为 WebP...'
                        : '点击选择本地图片（自动缩放至 ≤600px 并转 WebP）'}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      支持 PNG / JPG / WebP / GIF（超过 120 KB 会提示改放 public/images/）
                    </div>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      aria-label="上传本地封面图片"
                      onChange={(event) => {
                        void handleFileChange(event);
                      }}
                      className="sr-only"
                      disabled={isCompressing}
                    />
                  </label>

                  {uploadError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300"
                    >
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{uploadError}</span>
                    </div>
                  )}

                  {compressedResult && (
                    <div className="space-y-2.5 rounded-xl border border-[var(--border-subtle)] p-3">
                      <div className="flex items-center gap-3">
                        <img
                          src={compressedResult.dataUrl}
                          alt={compressedResult.fileName}
                          loading="lazy"
                          className="h-28 w-20 shrink-0 rounded-lg border border-[var(--border-subtle)] object-cover"
                        />
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                            {compressedResult.fileName}
                          </div>
                          <div className="text-xs text-[var(--text-secondary)]">
                            压缩后体积：{formatBytesKB(compressedResult.byteSize)}
                          </div>
                          <button
                            type="button"
                            onClick={handleApplyUploaded}
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 py-1.5 text-xs font-medium text-white transition hover:opacity-90"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            采用此图片
                          </button>
                        </div>
                      </div>

                      {compressedResult.warning && (
                        <div
                          role="status"
                          className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-700 dark:text-amber-300"
                        >
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>{compressedResult.warning}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Tab 3: 粘贴外链 */}
              {activeTab === 'url' && (
                <div role="tabpanel" aria-label="粘贴外链" className="space-y-3">
                  <div>
                    <label
                      htmlFor="batch-wizard-url-input"
                      className="mb-1.5 block text-xs text-[var(--text-secondary)]"
                    >
                      粘贴 https:// 外链，或相对路径（如 images/cover.webp、public/images/cover.webp）
                    </label>
                    <input
                      id="batch-wizard-url-input"
                      type="text"
                      value={urlInput}
                      onChange={(event) => {
                        setUrlInput(event.target.value);
                        setUrlPreviewError(false);
                      }}
                      placeholder="https://lain.bgm.tv/pic/... 或 images/demo.webp"
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>

                  {urlEvaluation.raw && !urlEvaluation.safe && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300"
                    >
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>
                        检测到不安全或不支持的图片地址。仅允许 https://、http://、相对路径或安全的 base64 位图。
                      </span>
                    </div>
                  )}

                  {urlEvaluation.strippedPublicPrefix && urlEvaluation.safe && (
                    <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
                      已自动去掉前导 public/ 前缀，线上引用路径为：
                      <code className="ml-1 rounded bg-black/10 px-1 py-0.5">
                        {urlEvaluation.hintedUrl}
                      </code>
                    </div>
                  )}

                  {urlEvaluation.rewrittenBangumi && (
                    <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-700 dark:text-sky-300">
                      已自动将 Bangumi 图片规范化为支持 CORS 的缩放地址：
                      <div className="mt-1 break-all font-mono text-[11px]">
                        {urlEvaluation.resolvedUrl}
                      </div>
                    </div>
                  )}

                  {urlEvaluation.safe && (
                    <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center">
                      <div className="h-28 w-20 shrink-0 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-black/5 dark:bg-white/5">
                        {urlPreviewError ? (
                          <div className="flex h-full w-full flex-col items-center justify-center p-1 text-center text-[10px] text-[var(--text-secondary)]">
                            <ImageIcon className="mb-1 h-4 w-4 opacity-60" aria-hidden="true" />
                            预览失败
                          </div>
                        ) : (
                          <img
                            src={urlEvaluation.resolvedUrl}
                            alt="外链封面预览"
                            crossOrigin={isHttpUrl(urlEvaluation.resolvedUrl) ? 'anonymous' : undefined}
                            referrerPolicy="no-referrer"
                            loading="lazy"
                            onError={() => setUrlPreviewError(true)}
                            className="h-full w-full object-cover"
                          />
                        )}
                      </div>
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="break-all text-xs text-[var(--text-secondary)]">
                          最终地址：{urlEvaluation.resolvedUrl}
                        </div>
                        <button
                          type="button"
                          onClick={handleApplyUrl}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 py-1.5 text-xs font-medium text-white transition hover:opacity-90"
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          采用此地址
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function BatchCoverWizardModal({
  open,
  items,
  onClose,
  onApply,
  getEntitySnapshot,
  onRevertEntity,
  initialKindFilter = 'all',
  onComplete,
  minIntervalMs = 500,
}: BatchCoverWizardModalProps) {
  if (!open) return null;
  const effectiveIntervalMs = Math.max(CONTRACT_MIN_INTERVAL_MS, minIntervalMs);

  return (
    <BatchCoverWizardSession
      initialItems={items}
      initialKindFilter={initialKindFilter}
      onClose={onClose}
      onApply={onApply}
      getEntitySnapshot={getEntitySnapshot}
      onRevertEntity={onRevertEntity}
      onComplete={onComplete}
      effectiveIntervalMs={effectiveIntervalMs}
    />
  );
}
