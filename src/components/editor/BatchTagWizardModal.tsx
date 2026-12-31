import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import {
  CheckCircle2,
  Loader2,
  Plus,
  SkipForward,
  Sparkles,
  Square,
  Tag,
  Undo2,
  X,
} from 'lucide-react';
import { COMMON_ANIME_TAGS } from '../../data/defaults';
import { fetchSubjectTags, searchBangumi } from '../../services/bangumi';
import { useAppStore } from '../../store/useAppStore';
import type { AnimeEntity, AnimeTierGroup } from '../../types/schema';
import { CoverImage } from '../common/CoverImage';
import {
  acquireBodyScrollLock,
  isTopEscapeHandler,
  popEscapeHandler,
  pushEscapeHandler,
  releaseBodyScrollLock,
} from '../common/ModalShell';

const MAX_TAGS = 20;

export type BatchTagQueueFilter = 'untagged' | 'all';

export interface BatchTagWizardModalProps {
  open: boolean;
  onClose: () => void;
  initialFilter?: BatchTagQueueFilter;
}

interface QueueEntry {
  id: string;
  tier?: Pick<AnimeTierGroup, 'id' | 'label' | 'color'>;
}

interface HistoryRecord {
  index: number;
  animeId: string;
  prevTags: string[] | undefined;
  prevBangumiId?: number;
  didSetBangumiId?: boolean;
  action: 'saved' | 'skipped';
}

function isAbortError(error: unknown): boolean {
  return (
    (typeof DOMException === 'function' &&
      error instanceof DOMException &&
      error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError')
  );
}

function parseTagList(raw: string): string[] {
  const parts = raw
    .split(/[,，]+/)
    .map((part) => part.trim())
    .filter(Boolean);
  const deduped: string[] = [];
  for (const item of parts) {
    if (!deduped.includes(item)) {
      deduped.push(item);
    }
  }
  return deduped;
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

function mergeTags(base: string[], incoming: string[]): string[] {
  const next = [...base];
  for (const raw of incoming) {
    const tag = raw.trim();
    if (!tag || next.includes(tag) || next.length >= MAX_TAGS) continue;
    next.push(tag);
  }
  return next;
}

function cloneTagsSnapshot(tags: string[] | undefined): string[] | undefined {
  if (tags === undefined) return undefined;
  return [...tags];
}

function sleepAbortable(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const onAbort = () => {
      window.clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
      resolve();
    };
    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function BatchTagWizardSession({
  onClose,
  initialFilter,
}: {
  onClose: () => void;
  initialFilter: BatchTagQueueFilter;
}) {
  const { data, updateAnimeEntity } = useAppStore();
  const titleId = useId();
  const escapeId = useId();
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // 快照：按分级墙顺序优先排列，再补充其余 catalog.anime 条目，避免保存标签后游标偏移
  const [snapshot] = useState<{
    all: QueueEntry[];
    untagged: QueueEntry[];
  }>(() => {
    const ordered: QueueEntry[] = [];
    const seen = new Set<string>();

    for (const tier of data.animeTierWall.tiers) {
      for (const entry of tier.entries) {
        if (seen.has(entry.animeId)) continue;
        if (!data.catalog.anime[entry.animeId]) continue;
        seen.add(entry.animeId);
        ordered.push({
          id: entry.animeId,
          tier: { id: tier.id, label: tier.label, color: tier.color },
        });
      }
    }

    for (const anime of Object.values(data.catalog.anime)) {
      if (seen.has(anime.id)) continue;
      seen.add(anime.id);
      ordered.push({ id: anime.id });
    }

    const untagged = ordered.filter((entry) => {
      const entity = data.catalog.anime[entry.id];
      return !entity?.tags || entity.tags.length === 0;
    });

    return { all: ordered, untagged };
  });

  const [queueFilter, setQueueFilter] = useState<BatchTagQueueFilter>(initialFilter);

  const queue = queueFilter === 'untagged' ? snapshot.untagged : snapshot.all;
  const [currentIndex, setCurrentIndex] = useState(0);
  const [draftTags, setDraftTags] = useState<string[]>(() => {
    const firstId = (initialFilter === 'untagged' ? snapshot.untagged : snapshot.all)[0]?.id;
    const firstEntity = firstId ? data.catalog.anime[firstId] : undefined;
    return firstEntity?.tags ? [...firstEntity.tags] : [];
  });
  const [tagInput, setTagInput] = useState('');

  // Bangumi 标签建议（严禁自动联网，仅手动点击触发）
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [suggestionsError, setSuggestionsError] = useState<string | null>(null);
  const [suggestionsFetched, setSuggestionsFetched] = useState(false);

  // 操作栈与统计
  const [history, setHistory] = useState<HistoryRecord[]>([]);
  const [savedCount, setSavedCount] = useState(0);
  const [skippedCount, setSkippedCount] = useState(0);

  // 一键自动批量打标状态（仅用户手动点击启动）
  const [autoRunning, setAutoRunning] = useState(false);
  const [autoProgress, setAutoProgress] = useState<{
    processed: number;
    total: number;
    succeeded: number;
    missed: number;
    status: 'running' | 'done' | 'stopped';
  } | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const autoAbortRef = useRef<AbortController | null>(null);
  const isMountedRef = useRef(true);

  const abortAuto = useCallback(() => {
    if (autoAbortRef.current) {
      autoAbortRef.current.abort();
      autoAbortRef.current = null;
    }
  }, []);

  const abortInFlight = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    abortAuto();
  }, [abortAuto]);

  const resetSuggestions = () => {
    abortInFlight();
    setSuggestions([]);
    setSuggestionsLoading(false);
    setSuggestionsError(null);
    setSuggestionsFetched(false);
  };

  useEffect(() => {
    isMountedRef.current = true;
    acquireBodyScrollLock();

    const triggerClose = () => {
      abortInFlight();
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
      isMountedRef.current = false;
      abortInFlight();
      releaseBodyScrollLock();
      window.removeEventListener('keydown', handleKeyDown);
      popEscapeHandler(escapeId);
    };
  }, [escapeId, abortInFlight]);

  const total = queue.length;
  const isDone = total === 0 || currentIndex >= total;
  const currentEntry = !isDone ? queue[currentIndex] : null;
  const currentAnime: AnimeEntity | undefined = currentEntry
    ? data.catalog.anime[currentEntry.id]
    : undefined;
  const progressPercent = total > 0 ? Math.round((Math.min(currentIndex, total) / total) * 100) : 100;
  const hasBangumiId = Boolean(currentAnime?.bangumiId && currentAnime.bangumiId > 0);

  const loadTagsForIndex = (targetQueue: QueueEntry[], index: number) => {
    const nextId = targetQueue[index]?.id;
    const nextEntity = nextId ? data.catalog.anime[nextId] : undefined;
    setDraftTags(nextEntity?.tags ? [...nextEntity.tags] : []);
    setTagInput('');
  };

  const handleSwitchFilter = (nextFilter: BatchTagQueueFilter) => {
    if (autoRunning || nextFilter === queueFilter) return;
    resetSuggestions();
    setAutoProgress(null);
    setQueueFilter(nextFilter);
    const nextQueue = nextFilter === 'untagged' ? snapshot.untagged : snapshot.all;
    setCurrentIndex(0);
    setHistory([]);
    setSavedCount(0);
    setSkippedCount(0);
    loadTagsForIndex(nextQueue, 0);
  };

  const quickTagOptions = useMemo(() => {
    const merged: string[] = [...COMMON_ANIME_TAGS];
    for (const tag of draftTags) {
      if (!merged.includes(tag)) merged.push(tag);
    }
    return merged;
  }, [draftTags]);

  const handleToggleTag = (tag: string) => {
    if (autoRunning) return;
    setDraftTags((prev) => {
      if (prev.includes(tag)) {
        return prev.filter((item) => item !== tag);
      }
      if (prev.length >= MAX_TAGS) return prev;
      return [...prev, tag];
    });
  };

  const handleAddCustomTags = () => {
    if (autoRunning || draftTags.length >= MAX_TAGS) return;
    const parsed = parseTagList(tagInput);
    if (parsed.length === 0) return;
    setDraftTags((prev) => mergeTags(prev, parsed));
    setTagInput('');
  };

  const handleCustomTagKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      handleAddCustomTags();
    }
  };

  const handleFetchSuggestions = () => {
    const bgmId = currentAnime?.bangumiId;
    if (!bgmId || bgmId <= 0) return;

    abortInFlight();
    const controller = new AbortController();
    abortRef.current = controller;
    setSuggestionsLoading(true);
    setSuggestionsError(null);

    void fetchSubjectTags(bgmId, controller.signal)
      .then((tags) => {
        if (controller.signal.aborted || !isMountedRef.current) return;
        abortRef.current = null;
        setSuggestions(tags);
        setSuggestionsFetched(true);
        setSuggestionsLoading(false);
      })
      .catch((error: unknown) => {
        if (isAbortError(error) || controller.signal.aborted || !isMountedRef.current) return;
        abortRef.current = null;
        setSuggestions([]);
        setSuggestionsFetched(true);
        setSuggestionsLoading(false);
        setSuggestionsError(error instanceof Error ? error.message : '拉取标签建议失败，请稍后重试');
      });
  };

  const handleAdoptTopFiveSuggestions = () => {
    if (suggestions.length === 0 || autoRunning || draftTags.length >= MAX_TAGS) return;
    setDraftTags((prev) => mergeTags(prev, suggestions.slice(0, 5)));
  };

  const handleStopAutoTag = () => {
    abortAuto();
  };

  const handleStartAutoTag = async () => {
    if (autoRunning || isDone) return;
    resetSuggestions();

    const controller = new AbortController();
    autoAbortRef.current = controller;
    setAutoRunning(true);

    const startIndex = currentIndex;
    const targetQueue = queue;
    const runTotal = targetQueue.length - startIndex;
    const catalogSnapshot = data.catalog.anime;

    let processed = 0;
    let succeeded = 0;
    let missed = 0;
    let nextIndex = startIndex;

    setAutoProgress({
      processed: 0,
      total: runTotal,
      succeeded: 0,
      missed: 0,
      status: 'running',
    });

    try {
      for (let idx = startIndex; idx < targetQueue.length; idx += 1) {
        if (controller.signal.aborted || !isMountedRef.current) break;

        const entry = targetQueue[idx];
        const anime = catalogSnapshot[entry.id];
        if (!anime) {
          processed += 1;
          missed += 1;
          nextIndex = idx + 1;
          setAutoProgress({
            processed,
            total: runTotal,
            succeeded,
            missed,
            status: 'running',
          });
          setSkippedCount((prev) => prev + 1);
          setCurrentIndex(nextIndex);
          continue;
        }

        const existingTags = anime.tags ? [...anime.tags] : [];
        let resolvedId =
          anime.bangumiId && anime.bangumiId > 0 ? anime.bangumiId : undefined;
        let matchedBgmId: number | undefined;
        let resolvedTags: string[] = [];

        try {
          if (!resolvedId) {
            const results = await searchBangumi('anime', anime.name, controller.signal);
            const firstId = results[0]?.bangumiId;
            if (firstId && firstId > 0) {
              resolvedId = firstId;
              matchedBgmId = firstId;
            }
          }

          if (controller.signal.aborted || !isMountedRef.current) break;

          if (resolvedId) {
            const fetchedTags = await fetchSubjectTags(resolvedId, controller.signal);
            resolvedTags = fetchedTags.slice(0, 5);
          }
        } catch (error: unknown) {
          if (isAbortError(error) || controller.signal.aborted || !isMountedRef.current) {
            break;
          }
          resolvedTags = [];
        }

        if (controller.signal.aborted || !isMountedRef.current) break;

        const mergedTags = mergeTags(existingTags, resolvedTags);
        const hasNewTag = mergedTags.length > existingTags.length;

        if (hasNewTag || (resolvedTags.length > 0 && mergedTags.length > 0)) {
          updateAnimeEntity(entry.id, {
            tags: mergedTags,
            ...(matchedBgmId ? { bangumiId: matchedBgmId } : {}),
          });
          setHistory((prev) => [
            ...prev,
            {
              index: idx,
              animeId: entry.id,
              prevTags: cloneTagsSnapshot(anime.tags),
              prevBangumiId: anime.bangumiId,
              didSetBangumiId: Boolean(matchedBgmId),
              action: 'saved',
            },
          ]);
          setSavedCount((prev) => prev + 1);
          succeeded += 1;
        } else {
          if (matchedBgmId) {
            updateAnimeEntity(entry.id, { bangumiId: matchedBgmId });
          }
          setHistory((prev) => [
            ...prev,
            {
              index: idx,
              animeId: entry.id,
              prevTags: cloneTagsSnapshot(anime.tags),
              prevBangumiId: anime.bangumiId,
              didSetBangumiId: Boolean(matchedBgmId),
              action: 'skipped',
            },
          ]);
          setSkippedCount((prev) => prev + 1);
          missed += 1;
        }

        processed += 1;
        nextIndex = idx + 1;
        setAutoProgress({
          processed,
          total: runTotal,
          succeeded,
          missed,
          status: 'running',
        });
        setCurrentIndex(nextIndex);

        if (idx < targetQueue.length - 1) {
          await sleepAbortable(450, controller.signal);
          if (controller.signal.aborted || !isMountedRef.current) break;
        }
      }
    } finally {
      if (autoAbortRef.current === controller) {
        autoAbortRef.current = null;
      }
      if (isMountedRef.current) {
        const finalStatus = controller.signal.aborted ? 'stopped' : 'done';
        setAutoRunning(false);
        setAutoProgress({
          processed,
          total: runTotal,
          succeeded,
          missed,
          status: finalStatus,
        });
        loadTagsForIndex(targetQueue, nextIndex);
      }
    }
  };

  const handleSaveAndNext = () => {
    if (autoRunning || !currentEntry || !currentAnime) return;
    resetSuggestions();

    const pending = parseTagList(tagInput);
    const finalTags = pending.length > 0 ? mergeTags(draftTags, pending) : [...draftTags];
    const prevTags = cloneTagsSnapshot(currentAnime.tags);

    updateAnimeEntity(currentEntry.id, {
      tags: finalTags.length > 0 ? finalTags : undefined,
    });

    setHistory((prev) => [
      ...prev,
      {
        index: currentIndex,
        animeId: currentEntry.id,
        prevTags,
        action: 'saved',
      },
    ]);
    setSavedCount((prev) => prev + 1);

    const nextIndex = currentIndex + 1;
    setCurrentIndex(nextIndex);
    loadTagsForIndex(queue, nextIndex);
  };

  const handleSkip = () => {
    if (autoRunning || !currentEntry) return;
    resetSuggestions();

    const prevTags = cloneTagsSnapshot(currentAnime?.tags);
    setHistory((prev) => [
      ...prev,
      {
        index: currentIndex,
        animeId: currentEntry.id,
        prevTags,
        action: 'skipped',
      },
    ]);
    setSkippedCount((prev) => prev + 1);

    const nextIndex = currentIndex + 1;
    setCurrentIndex(nextIndex);
    loadTagsForIndex(queue, nextIndex);
  };

  const handleUndo = () => {
    if (autoRunning || history.length === 0) return;
    resetSuggestions();

    const last = history[history.length - 1];
    setHistory((prev) => prev.slice(0, -1));

    if (last.action === 'saved') {
      updateAnimeEntity(last.animeId, {
        tags: cloneTagsSnapshot(last.prevTags),
        ...(last.didSetBangumiId ? { bangumiId: last.prevBangumiId } : {}),
      });
      setSavedCount((prev) => Math.max(0, prev - 1));
    } else {
      if (last.didSetBangumiId) {
        updateAnimeEntity(last.animeId, { bangumiId: last.prevBangumiId });
      }
      setSkippedCount((prev) => Math.max(0, prev - 1));
    }

    setCurrentIndex(last.index);
    setDraftTags(last.prevTags ? [...last.prevTags] : []);
    setTagInput('');
  };

  const handleClose = () => {
    abortInFlight();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-testid="batch-tag-wizard-modal"
    >
      <div
        className="absolute inset-0 bg-slate-950/55 backdrop-blur-xs"
        onClick={handleClose}
        aria-hidden="true"
      />
      <div
        className="relative z-10 flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden border shadow-2xl"
        style={{
          backgroundColor: 'var(--bg-canvas)',
          borderColor: 'var(--border-subtle)',
          borderRadius: 'var(--card-radius)',
          color: 'var(--text-primary)',
        }}
        onClick={(event) => event.stopPropagation()}
      >
        {/* 头部 */}
        <div
          className="flex shrink-0 items-start justify-between gap-3 border-b px-5 py-4"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-white"
                style={{ backgroundColor: 'var(--accent)' }}
                aria-hidden="true"
              >
                <Tag className="h-3.5 w-3.5" />
              </span>
              <h2 id={titleId} className="text-base font-bold tracking-tight sm:text-lg">
                批量打标向导
              </h2>
              {total > 0 && (
                <span
                  data-testid="batch-tag-progress"
                  className="rounded-full border px-2.5 py-0.5 text-xs font-semibold tabular-nums"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {isDone ? `${total}/${total}` : `${currentIndex + 1}/${total}`}
                </span>
              )}
            </div>
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              快速为番剧补充题材标签；Bangumi 建议仅在你手动点击后拉取
            </p>
          </div>

          <button
            type="button"
            onClick={handleClose}
            aria-label="关闭批量打标向导"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border transition-colors hover:opacity-80"
            style={{
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 队列切换与进度条 */}
        <div
          className="flex shrink-0 flex-col gap-2.5 border-b px-5 py-3"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              className="inline-flex rounded-full border p-0.5"
              style={{ borderColor: 'var(--border-subtle)' }}
              role="group"
              aria-label="打标队列筛选"
            >
              <button
                type="button"
                aria-pressed={queueFilter === 'untagged'}
                disabled={autoRunning}
                onClick={() => handleSwitchFilter('untagged')}
                className="cursor-pointer rounded-full px-3 py-1 text-xs font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-50"
                style={{
                  backgroundColor: queueFilter === 'untagged' ? 'var(--accent)' : 'transparent',
                  color: queueFilter === 'untagged' ? '#ffffff' : 'var(--text-secondary)',
                }}
              >
                仅未打标番剧 ({snapshot.untagged.length})
              </button>
              <button
                type="button"
                aria-pressed={queueFilter === 'all'}
                disabled={autoRunning}
                onClick={() => handleSwitchFilter('all')}
                className="cursor-pointer rounded-full px-3 py-1 text-xs font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-50"
                style={{
                  backgroundColor: queueFilter === 'all' ? 'var(--accent)' : 'transparent',
                  color: queueFilter === 'all' ? '#ffffff' : 'var(--text-secondary)',
                }}
              >
                全部番剧 ({snapshot.all.length})
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              {!isDone && !autoRunning && (
                <button
                  type="button"
                  onClick={() => void handleStartAutoTag()}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full border px-3 py-1 text-xs font-semibold transition-opacity hover:opacity-85"
                  style={{
                    borderColor: 'var(--accent)',
                    color: 'var(--accent)',
                  }}
                >
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  <span>一键自动打标</span>
                </button>
              )}
              {autoRunning && (
                <button
                  type="button"
                  onClick={handleStopAutoTag}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/10 px-3 py-1 text-xs font-semibold text-rose-600 transition-opacity hover:opacity-85 dark:text-rose-300"
                >
                  <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                  <span>停止自动打标</span>
                </button>
              )}
              <span>已保存 <strong style={{ color: 'var(--text-primary)' }}>{savedCount}</strong></span>
              <span>已跳过 <strong style={{ color: 'var(--text-primary)' }}>{skippedCount}</strong></span>
            </div>
          </div>

          {autoProgress && (
            <div
              role="status"
              data-testid="batch-tag-auto-progress"
              className="flex items-center gap-1.5 text-[11px] font-medium"
              style={{ color: autoRunning ? 'var(--accent)' : 'var(--text-secondary)' }}
            >
              {autoRunning && <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />}
              <span>
                {autoProgress.status === 'running'
                  ? `自动打标中：已处理 ${autoProgress.processed}/${autoProgress.total}（成功 ${autoProgress.succeeded}，未命中 ${autoProgress.missed}）`
                  : autoProgress.status === 'stopped'
                    ? `已停止自动打标：已处理 ${autoProgress.processed}/${autoProgress.total}（成功 ${autoProgress.succeeded}，未命中 ${autoProgress.missed}）`
                    : `自动打标完成：已处理 ${autoProgress.processed}/${autoProgress.total}（成功 ${autoProgress.succeeded}，未命中 ${autoProgress.missed}）`}
              </span>
            </div>
          )}

          <div
            className="h-1.5 w-full overflow-hidden rounded-full"
            style={{ backgroundColor: 'var(--border-subtle)' }}
            aria-hidden="true"
          >
            <div
              className="h-full rounded-full transition-all duration-200"
              style={{
                width: `${progressPercent}%`,
                backgroundColor: 'var(--accent)',
              }}
            />
          </div>
        </div>

        {/* 主体内容 */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {isDone ? (
            <div className="flex flex-col items-center justify-center gap-3 py-10 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
                <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
              </span>
              <div className="space-y-1">
                <h3 className="text-base font-bold">
                  {total === 0 ? '当前队列没有待打标番剧' : '本轮批量打标已完成'}
                </h3>
                <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  {total === 0
                    ? queueFilter === 'untagged'
                      ? '所有番剧都已标注题材标签，可切换到「全部番剧」继续微调。'
                      : '番剧库为空，请先添加番剧条目。'
                    : `共处理 ${total} 部：已保存 ${savedCount} 部，已跳过 ${skippedCount} 部。`}
                </p>
              </div>
              {total === 0 && queueFilter === 'untagged' && snapshot.all.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleSwitchFilter('all')}
                  className="mt-1 inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  切换到全部番剧
                </button>
              )}
            </div>
          ) : currentEntry && currentAnime ? (
            <div className="space-y-4">
              {/* 当前条目预览 */}
              <div
                className="flex items-center gap-3.5 rounded-2xl border p-3.5"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                <CoverImage
                  src={currentAnime.coverUrl}
                  alt={currentAnime.name}
                  title={currentAnime.name}
                  width={200}
                  coverFit={currentAnime.coverFit ?? 'cover-center'}
                  aspectRatio="3 / 4"
                  showTitleOnFallback={false}
                  className="w-16 shrink-0 rounded-xl shadow-xs"
                />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    {currentEntry.tier && (
                      <span
                        className="rounded-md px-1.5 py-0.5 text-[10px] font-extrabold"
                        style={{
                          backgroundColor: currentEntry.tier.color,
                          color: getReadableBadgeText(currentEntry.tier.color),
                        }}
                      >
                        {currentEntry.tier.label}
                      </span>
                    )}
                    <h3 className="truncate text-sm font-bold sm:text-base">
                      {currentAnime.name}
                    </h3>
                  </div>
                  <div
                    className="flex flex-wrap items-center gap-2 text-[11px]"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {currentAnime.originalName && (
                      <span className="truncate">{currentAnime.originalName}</span>
                    )}
                    {currentAnime.year && <span>· {currentAnime.year}</span>}
                    {currentAnime.mediaFormat && <span>· {currentAnime.mediaFormat}</span>}
                    {hasBangumiId ? (
                      <span className="rounded bg-emerald-500/12 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                        BGM #{currentAnime.bangumiId}
                      </span>
                    ) : (
                      <span
                        className="rounded border px-1.5 py-0.5 text-[10px]"
                        style={{ borderColor: 'var(--border-subtle)' }}
                      >
                        无 Bangumi ID
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1 pt-0.5">
                    <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      已选 ({draftTags.length}/{MAX_TAGS})：
                    </span>
                    {draftTags.length === 0 ? (
                      <span className="text-[11px] opacity-65" style={{ color: 'var(--text-secondary)' }}>
                        暂未选择标签
                      </span>
                    ) : (
                      draftTags.map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          disabled={autoRunning}
                          onClick={() => handleToggleTag(tag)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold text-white transition-opacity hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-50"
                          style={{ backgroundColor: 'var(--accent)' }}
                        >
                          <span>{tag}</span>
                          <X className="h-2.5 w-2.5" aria-hidden="true" />
                        </button>
                      ))
                    )}
                  </div>
                </div>
              </div>

              {/* 快捷标签点选 */}
              <div className="space-y-2">
                <div className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                  常用题材快捷勾选
                </div>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="常用题材标签">
                  {quickTagOptions.map((tag) => {
                    const selected = draftTags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        disabled={autoRunning}
                        onClick={() => handleToggleTag(tag)}
                        aria-pressed={selected}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full border px-3 py-1 text-xs font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-50"
                        style={{
                          borderColor: selected ? 'var(--accent)' : 'var(--border-subtle)',
                          backgroundColor: selected ? 'var(--accent)' : 'transparent',
                          color: selected ? '#ffffff' : 'var(--text-secondary)',
                        }}
                      >
                        <span>{tag}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 自定义添加标签 */}
              <div className="space-y-1.5">
                <label
                  htmlFor="batch-tag-custom-input"
                  className="block text-xs font-semibold"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  自定义标签（支持逗号分隔）
                </label>
                <div className="flex gap-2">
                  <input
                    id="batch-tag-custom-input"
                    type="text"
                    value={tagInput}
                    disabled={autoRunning}
                    onChange={(event) => setTagInput(event.target.value)}
                    onKeyDown={handleCustomTagKeyDown}
                    placeholder="输入题材标签后回车或点击添加..."
                    aria-label="自定义标签"
                    className="flex-1 rounded-xl border px-3 py-2 text-xs outline-none transition-colors focus:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-surface-hover)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomTags}
                    disabled={autoRunning || !tagInput.trim() || draftTags.length >= MAX_TAGS}
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-opacity hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-45"
                    style={{
                      borderColor: 'var(--accent)',
                      color: 'var(--accent)',
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>添加</span>
                  </button>
                </div>
              </div>

              {/* Bangumi 标签建议（手动触发） */}
              <div
                className="space-y-2.5 rounded-2xl border p-3.5"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold">
                    <Sparkles className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
                    <span>Bangumi 标签建议</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleFetchSuggestions}
                    disabled={!hasBangumiId || suggestionsLoading || autoRunning}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-opacity hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-45"
                    style={{
                      borderColor: 'var(--accent)',
                      color: 'var(--accent)',
                    }}
                  >
                    {suggestionsLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{suggestionsLoading ? '拉取中...' : '从 Bangumi 拉取标签建议'}</span>
                  </button>
                </div>

                {!hasBangumiId && (
                  <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                    当前条目未关联 Bangumi ID，可直接使用上方快捷标签或手动输入自定义标签。
                  </p>
                )}

                {suggestionsError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-300"
                  >
                    {suggestionsError}
                  </div>
                )}

                {suggestionsFetched && !suggestionsLoading && !suggestionsError && suggestions.length === 0 && (
                  <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                    未获取到可用的题材标签建议。
                  </p>
                )}

                {suggestions.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                        点击建议胶囊即可采纳或取消（不会自动覆盖已有标签）：
                      </p>
                      <button
                        type="button"
                        onClick={handleAdoptTopFiveSuggestions}
                        disabled={autoRunning || draftTags.length >= MAX_TAGS}
                        className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-opacity hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-45"
                        style={{
                          borderColor: 'var(--accent)',
                          color: 'var(--accent)',
                        }}
                      >
                        <Plus className="h-3 w-3" aria-hidden="true" />
                        <span>一键采纳前 5 个</span>
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Bangumi 建议标签">
                      {suggestions.map((tag) => {
                        const adopted = draftTags.includes(tag);
                        return (
                          <button
                            key={tag}
                            type="button"
                            disabled={autoRunning}
                            onClick={() => handleToggleTag(tag)}
                            aria-pressed={adopted}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-50"
                            style={{
                              borderColor: adopted ? 'var(--accent)' : 'var(--border-subtle)',
                              backgroundColor: adopted
                                ? 'var(--accent)'
                                : 'var(--bg-canvas)',
                              color: adopted ? '#ffffff' : 'var(--text-primary)',
                            }}
                          >
                            {!adopted && <Plus className="h-3 w-3 opacity-70" aria-hidden="true" />}
                            <span>{tag}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : currentEntry ? (
            <div
              role="alert"
              className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed px-6 py-10 text-center"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <p className="text-sm font-semibold">该队列条目已不在站内番剧库中</p>
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                可能已在其他操作中被删除（ID：{currentEntry.id}）。可跳过此项继续后续打标。
              </p>
              <button
                type="button"
                onClick={handleSkip}
                disabled={autoRunning}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                <span>跳过 / 移除此项</span>
              </button>
            </div>
          ) : null}
        </div>

        {/* 底部操作栏 */}
        <div
          className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t px-5 py-3"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <button
            type="button"
            onClick={handleUndo}
            disabled={autoRunning || history.length === 0}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition-colors hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-40"
            style={{
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>撤回上一步</span>
          </button>

          {isDone ? (
            <button
              type="button"
              onClick={handleClose}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-5 text-xs font-semibold text-white transition-opacity hover:opacity-90"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              完成
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSkip}
                disabled={autoRunning}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border px-4 text-xs font-semibold transition-colors hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-45"
                style={{
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                <span>跳过</span>
              </button>
              <button
                type="button"
                onClick={handleSaveAndNext}
                disabled={autoRunning || !currentAnime}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-5 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                <span>保存并下一部</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function BatchTagWizardModal({
  open,
  onClose,
  initialFilter = 'untagged',
}: BatchTagWizardModalProps) {
  const { isHydrating } = useAppStore();
  if (!open || typeof document === 'undefined') return null;
  return (
    <BatchTagWizardSession
      key={isHydrating ? 'hydrating' : 'ready'}
      onClose={onClose}
      initialFilter={initialFilter}
    />
  );
}
