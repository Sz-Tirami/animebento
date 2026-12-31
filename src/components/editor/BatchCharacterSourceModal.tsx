import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  CheckCircle2,
  Link2,
  Loader2,
  Save,
  SkipForward,
  Sparkles,
  Square,
  Undo2,
  X,
} from 'lucide-react';
import {
  fetchCharacterSubjects,
  matchCatalogAnimeBySubject,
  searchBangumi,
  type BangumiCharacterSubject,
} from '../../services/bangumi';
import { useAppStore } from '../../store/useAppStore';
import type { CharacterEntity, CharacterSectionGroup } from '../../types/schema';
import { CoverImage } from '../common/CoverImage';
import {
  acquireBodyScrollLock,
  isTopEscapeHandler,
  popEscapeHandler,
  pushEscapeHandler,
  releaseBodyScrollLock,
} from '../common/ModalShell';

const THROTTLE_MS = 450;

export type BatchCharacterSourceFilter = 'missing' | 'all';

export interface BatchCharacterSourceModalProps {
  open: boolean;
  onClose: () => void;
  initialFilter?: BatchCharacterSourceFilter;
}

interface QueueEntry {
  id: string;
  section?: Pick<CharacterSectionGroup, 'id' | 'label' | 'color'>;
}

interface HistoryRecord {
  index: number;
  characterId: string;
  prevSourceWork: string | undefined;
  prevSourceAnimeId: string | undefined;
  prevBangumiId: number | undefined;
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

function getReadableBadgeText(hexColor: string): string {
  const cleaned = hexColor.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) return '#FFFFFF';
  const r = Number.parseInt(cleaned.slice(0, 2), 16);
  const g = Number.parseInt(cleaned.slice(2, 4), 16);
  const b = Number.parseInt(cleaned.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? '#1F2937' : '#FFFFFF';
}

function formatSubjectType(type: number): string {
  switch (type) {
    case 1:
      return '书籍';
    case 2:
      return '动画';
    case 3:
      return '音乐';
    case 4:
      return '游戏';
    case 6:
      return '三次元';
    default:
      return '其他';
  }
}

function sleepAbortable(
  ms: number,
  signal: AbortSignal,
  timerRef: { current: ReturnType<typeof setTimeout> | null },
): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const cleanup = () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      signal.removeEventListener('abort', onAbort);
    };
    const onAbort = () => {
      cleanup();
      resolve();
    };
    timerRef.current = setTimeout(() => {
      cleanup();
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function BatchCharacterSourceSession({
  onClose,
  initialFilter,
}: {
  onClose: () => void;
  initialFilter: BatchCharacterSourceFilter;
}) {
  const { data, updateCharacterEntity } = useAppStore();
  const titleId = useId();
  const escapeId = useId();
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const [snapshot] = useState<{
    all: QueueEntry[];
    missing: QueueEntry[];
  }>(() => {
    const ordered: QueueEntry[] = [];
    const seen = new Set<string>();

    for (const section of data.characterWall.sections) {
      for (const entry of section.entries) {
        if (seen.has(entry.characterId)) continue;
        if (!data.catalog.characters[entry.characterId]) continue;
        seen.add(entry.characterId);
        ordered.push({
          id: entry.characterId,
          section: { id: section.id, label: section.label, color: section.color },
        });
      }
    }

    for (const character of Object.values(data.catalog.characters)) {
      if (seen.has(character.id)) continue;
      seen.add(character.id);
      ordered.push({ id: character.id });
    }

    const missing = ordered.filter((entry) => {
      const entity = data.catalog.characters[entry.id];
      return !entity?.sourceWork?.trim() && !entity?.sourceAnimeId?.trim();
    });

    return { all: ordered, missing };
  });

  const [queueFilter, setQueueFilter] = useState<BatchCharacterSourceFilter>(initialFilter);
  const queue = queueFilter === 'missing' ? snapshot.missing : snapshot.all;

  const [currentIndex, setCurrentIndex] = useState(0);
  const [manualSourceWork, setManualSourceWork] = useState(() => {
    const firstId = (initialFilter === 'missing' ? snapshot.missing : snapshot.all)[0]?.id;
    return firstId ? (data.catalog.characters[firstId]?.sourceWork ?? '') : '';
  });

  const [candidates, setCandidates] = useState<BangumiCharacterSubject[]>([]);
  const [detectedBgmId, setDetectedBgmId] = useState<number | undefined>(undefined);
  const [detectLoading, setDetectLoading] = useState(false);
  const [detectError, setDetectError] = useState<string | null>(null);
  const [detectFetched, setDetectFetched] = useState(false);

  const [history, setHistory] = useState<HistoryRecord[]>([]);
  const [savedCount, setSavedCount] = useState(0);
  const [skippedCount, setSkippedCount] = useState(0);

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
  const sleepTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMountedRef = useRef(true);

  const clearSleepTimer = useCallback(() => {
    if (sleepTimerRef.current !== null) {
      clearTimeout(sleepTimerRef.current);
      sleepTimerRef.current = null;
    }
  }, []);

  const abortAuto = useCallback(() => {
    if (autoAbortRef.current) {
      autoAbortRef.current.abort();
      autoAbortRef.current = null;
    }
    clearSleepTimer();
  }, [clearSleepTimer]);

  const abortInFlight = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    abortAuto();
  }, [abortAuto]);

  const resetDetectState = useCallback(() => {
    abortInFlight();
    setCandidates([]);
    setDetectedBgmId(undefined);
    setDetectLoading(false);
    setDetectError(null);
    setDetectFetched(false);
  }, [abortInFlight]);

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
  const currentChar: CharacterEntity | undefined = currentEntry
    ? data.catalog.characters[currentEntry.id]
    : undefined;
  const progressPercent =
    total > 0 ? Math.round((Math.min(currentIndex, total) / total) * 100) : 100;
  const linkedAnimeName = currentChar?.sourceAnimeId
    ? data.catalog.anime[currentChar.sourceAnimeId]?.name
    : undefined;

  const loadDraftForIndex = (targetQueue: QueueEntry[], index: number) => {
    const nextId = targetQueue[index]?.id;
    const nextEntity = nextId ? data.catalog.characters[nextId] : undefined;
    setManualSourceWork(nextEntity?.sourceWork ?? '');
  };

  const handleSwitchFilter = (nextFilter: BatchCharacterSourceFilter) => {
    if (autoRunning || nextFilter === queueFilter) return;
    resetDetectState();
    setAutoProgress(null);
    setQueueFilter(nextFilter);
    const nextQueue = nextFilter === 'missing' ? snapshot.missing : snapshot.all;
    setCurrentIndex(0);
    setHistory([]);
    setSavedCount(0);
    setSkippedCount(0);
    loadDraftForIndex(nextQueue, 0);
  };

  const handleDetectCurrent = () => {
    if (!currentChar || autoRunning) return;
    abortInFlight();

    const controller = new AbortController();
    abortRef.current = controller;
    setDetectLoading(true);
    setDetectError(null);

    void (async () => {
      try {
        let resolvedId =
          currentChar.bangumiId && currentChar.bangumiId > 0 ? currentChar.bangumiId : undefined;
        if (!resolvedId) {
          const results = await searchBangumi('character', currentChar.name, controller.signal);
          if (controller.signal.aborted || !isMountedRef.current) return;
          const firstId = results[0]?.bangumiId;
          if (firstId && firstId > 0) {
            resolvedId = firstId;
          }
        }

        if (!resolvedId) {
          if (abortRef.current === controller) abortRef.current = null;
          setCandidates([]);
          setDetectedBgmId(undefined);
          setDetectFetched(true);
          setDetectLoading(false);
          return;
        }

        const subjects = await fetchCharacterSubjects(resolvedId, controller.signal);
        if (controller.signal.aborted || !isMountedRef.current) return;
        if (abortRef.current === controller) abortRef.current = null;
        setDetectedBgmId(resolvedId);
        setCandidates(subjects.slice(0, 6));
        setDetectFetched(true);
        setDetectLoading(false);
      } catch (error: unknown) {
        if (isAbortError(error) || controller.signal.aborted || !isMountedRef.current) return;
        if (abortRef.current === controller) abortRef.current = null;
        setCandidates([]);
        setDetectFetched(true);
        setDetectLoading(false);
        setDetectError(error instanceof Error ? error.message : '检测出处作品失败，请稍后重试');
      }
    })();
  };

  const commitCharacterSource = (
    nextSourceWork: string | undefined,
    nextSourceAnimeId: string | undefined,
    matchedBgmId?: number,
  ) => {
    if (!currentEntry || !currentChar) return;
    resetDetectState();

    const prevSourceWork = currentChar.sourceWork;
    const prevSourceAnimeId = currentChar.sourceAnimeId;
    const prevBangumiId = currentChar.bangumiId;
    const needsBgmId = (!prevBangumiId || prevBangumiId <= 0) && matchedBgmId && matchedBgmId > 0;

    // 严禁强行覆写 coverUrl
    updateCharacterEntity(currentEntry.id, {
      sourceWork: nextSourceWork,
      sourceAnimeId: nextSourceWork ? nextSourceAnimeId : undefined,
      ...(needsBgmId ? { bangumiId: matchedBgmId } : {}),
    });

    setHistory((prev) => [
      ...prev,
      {
        index: currentIndex,
        characterId: currentEntry.id,
        prevSourceWork,
        prevSourceAnimeId,
        prevBangumiId,
        action: 'saved',
      },
    ]);
    setSavedCount((prev) => prev + 1);

    const nextIndex = currentIndex + 1;
    setCurrentIndex(nextIndex);
    loadDraftForIndex(queue, nextIndex);
  };

  const handleSelectCandidate = (subject: BangumiCharacterSubject) => {
    if (autoRunning) return;
    const matchedAnimeId = matchCatalogAnimeBySubject(data.catalog.anime, subject);
    commitCharacterSource(subject.name, matchedAnimeId, detectedBgmId);
  };

  const handleSaveManual = () => {
    if (autoRunning || !currentChar) return;
    const trimmed = manualSourceWork.trim();
    if (!trimmed) {
      handleSkip();
      return;
    }
    const matchedAnimeId = matchCatalogAnimeBySubject(data.catalog.anime, {
      bangumiId: -1,
      name: trimmed,
      type: 2,
    });
    commitCharacterSource(trimmed, matchedAnimeId, detectedBgmId);
  };

  const handleSkip = () => {
    if (autoRunning || !currentEntry) return;
    resetDetectState();

    setHistory((prev) => [
      ...prev,
      {
        index: currentIndex,
        characterId: currentEntry.id,
        prevSourceWork: currentChar?.sourceWork,
        prevSourceAnimeId: currentChar?.sourceAnimeId,
        prevBangumiId: currentChar?.bangumiId,
        action: 'skipped',
      },
    ]);
    setSkippedCount((prev) => prev + 1);

    const nextIndex = currentIndex + 1;
    setCurrentIndex(nextIndex);
    loadDraftForIndex(queue, nextIndex);
  };

  const handleUndo = () => {
    if (autoRunning || history.length === 0) return;
    resetDetectState();

    const last = history[history.length - 1];
    setHistory((prev) => prev.slice(0, -1));

    if (last.action === 'saved') {
      updateCharacterEntity(last.characterId, {
        sourceWork: last.prevSourceWork,
        sourceAnimeId: last.prevSourceAnimeId,
        bangumiId: last.prevBangumiId,
      });
      setSavedCount((prev) => Math.max(0, prev - 1));
    } else {
      setSkippedCount((prev) => Math.max(0, prev - 1));
    }

    setCurrentIndex(last.index);
    setManualSourceWork(last.prevSourceWork ?? '');
  };

  const handleStopAuto = () => {
    abortAuto();
    setAutoRunning(false);
    setAutoProgress((prev) =>
      prev && prev.status === 'running' ? { ...prev, status: 'stopped' } : prev,
    );
    loadDraftForIndex(queue, currentIndex);
  };

  const handleStartAuto = async () => {
    if (autoRunning || isDone) return;
    resetDetectState();

    const controller = new AbortController();
    autoAbortRef.current = controller;
    setAutoRunning(true);

    const startIndex = currentIndex;
    const targetQueue = queue;
    const runTotal = targetQueue.length - startIndex;
    const charsSnapshot = data.catalog.characters;
    const animeSnapshot = data.catalog.anime;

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
        const character = charsSnapshot[entry.id];
        if (!character) {
          processed += 1;
          missed += 1;
          nextIndex = idx + 1;
          setAutoProgress({ processed, total: runTotal, succeeded, missed, status: 'running' });
          setSkippedCount((prev) => prev + 1);
          setCurrentIndex(nextIndex);
          continue;
        }

        let resolvedId =
          character.bangumiId && character.bangumiId > 0 ? character.bangumiId : undefined;
        let matchedBgmId: number | undefined;
        let bestSubject: BangumiCharacterSubject | undefined;

        try {
          if (!resolvedId) {
            const results = await searchBangumi('character', character.name, controller.signal);
            const firstId = results[0]?.bangumiId;
            if (firstId && firstId > 0) {
              resolvedId = firstId;
              matchedBgmId = firstId;
            }
          }

          if (controller.signal.aborted || !isMountedRef.current) break;

          if (resolvedId) {
            const subjects = await fetchCharacterSubjects(resolvedId, controller.signal);
            bestSubject = subjects[0];
          }
        } catch (error: unknown) {
          if (isAbortError(error) || controller.signal.aborted || !isMountedRef.current) {
            break;
          }
          bestSubject = undefined;
        }

        if (controller.signal.aborted || !isMountedRef.current) break;

        if (bestSubject) {
          const matchedAnimeId = matchCatalogAnimeBySubject(animeSnapshot, bestSubject);
          // 严禁强行覆写 coverUrl
          updateCharacterEntity(entry.id, {
            sourceWork: bestSubject.name,
            sourceAnimeId: matchedAnimeId,
            ...(matchedBgmId ? { bangumiId: matchedBgmId } : {}),
          });
          setHistory((prev) => [
            ...prev,
            {
              index: idx,
              characterId: entry.id,
              prevSourceWork: character.sourceWork,
              prevSourceAnimeId: character.sourceAnimeId,
              prevBangumiId: character.bangumiId,
              action: 'saved',
            },
          ]);
          setSavedCount((prev) => prev + 1);
          succeeded += 1;
        } else {
          setHistory((prev) => [
            ...prev,
            {
              index: idx,
              characterId: entry.id,
              prevSourceWork: character.sourceWork,
              prevSourceAnimeId: character.sourceAnimeId,
              prevBangumiId: character.bangumiId,
              action: 'skipped',
            },
          ]);
          setSkippedCount((prev) => prev + 1);
          missed += 1;
        }

        processed += 1;
        nextIndex = idx + 1;
        setAutoProgress({ processed, total: runTotal, succeeded, missed, status: 'running' });
        setCurrentIndex(nextIndex);

        if (idx < targetQueue.length - 1) {
          await sleepAbortable(THROTTLE_MS, controller.signal, sleepTimerRef);
          if (controller.signal.aborted || !isMountedRef.current) break;
        }
      }
    } finally {
      clearSleepTimer();
      const stillActive = autoAbortRef.current === controller;
      if (stillActive) {
        autoAbortRef.current = null;
      }
      if (isMountedRef.current && stillActive) {
        const finalStatus = controller.signal.aborted ? 'stopped' : 'done';
        setAutoRunning(false);
        setAutoProgress({ processed, total: runTotal, succeeded, missed, status: finalStatus });
        loadDraftForIndex(targetQueue, nextIndex);
      }
    }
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
      data-testid="batch-character-source-modal"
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
                <Sparkles className="h-3.5 w-3.5" />
              </span>
              <h2 id={titleId} className="text-base font-bold tracking-tight sm:text-lg">
                批量补全角色出处
              </h2>
              {total > 0 && (
                <span
                  data-testid="batch-char-source-progress"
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
              从 Bangumi 检测角色所属作品并自动关联站内番剧；不会覆盖现有封面
            </p>
          </div>

          <button
            type="button"
            onClick={handleClose}
            aria-label="关闭批量补全出处弹窗"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border transition-colors hover:opacity-80"
            style={{
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 队列切换与自动补全控制栏 */}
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
              aria-label="角色队列筛选"
            >
              <button
                type="button"
                aria-pressed={queueFilter === 'missing'}
                disabled={autoRunning}
                onClick={() => handleSwitchFilter('missing')}
                className="cursor-pointer rounded-full px-3 py-1 text-xs font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-50"
                style={{
                  backgroundColor: queueFilter === 'missing' ? 'var(--accent)' : 'transparent',
                  color: queueFilter === 'missing' ? '#ffffff' : 'var(--text-secondary)',
                }}
              >
                仅缺出处角色 ({snapshot.missing.length})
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
                全部角色 ({snapshot.all.length})
              </button>
            </div>

            <div
              className="flex flex-wrap items-center gap-2.5 text-[11px]"
              style={{ color: 'var(--text-secondary)' }}
            >
              {!isDone && !autoRunning && (
                <button
                  type="button"
                  onClick={() => void handleStartAuto()}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full border px-3 py-1 text-xs font-semibold transition-opacity hover:opacity-85"
                  style={{
                    borderColor: 'var(--accent)',
                    color: 'var(--accent)',
                  }}
                >
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  <span>一键自动补全</span>
                </button>
              )}
              {autoRunning && (
                <button
                  type="button"
                  onClick={handleStopAuto}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/10 px-3 py-1 text-xs font-semibold text-rose-600 transition-opacity hover:opacity-85 dark:text-rose-300"
                >
                  <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                  <span>停止补全</span>
                </button>
              )}
              <span>
                已保存 <strong style={{ color: 'var(--text-primary)' }}>{savedCount}</strong>
              </span>
              <span>
                已跳过 <strong style={{ color: 'var(--text-primary)' }}>{skippedCount}</strong>
              </span>
            </div>
          </div>

          {autoProgress && (
            <div
              role="status"
              data-testid="batch-char-source-auto-progress"
              className="flex items-center gap-1.5 text-[11px] font-medium"
              style={{ color: autoRunning ? 'var(--accent)' : 'var(--text-secondary)' }}
            >
              {autoRunning && <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />}
              <span>
                {autoProgress.status === 'running'
                  ? `自动补全中：已处理 ${autoProgress.processed}/${autoProgress.total}（成功 ${autoProgress.succeeded}，未命中 ${autoProgress.missed}）`
                  : autoProgress.status === 'stopped'
                    ? `已停止补全：已处理 ${autoProgress.processed}/${autoProgress.total}（成功 ${autoProgress.succeeded}，未命中 ${autoProgress.missed}）`
                    : `自动补全完成：已处理 ${autoProgress.processed}/${autoProgress.total}（成功 ${autoProgress.succeeded}，未命中 ${autoProgress.missed}）`}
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

        {/* 主体区域 */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {isDone ? (
            <div className="flex flex-col items-center justify-center gap-3 py-10 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
                <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
              </span>
              <div className="space-y-1">
                <h3 className="text-base font-bold">
                  {total === 0 ? '当前队列没有待补全角色' : '本轮出处补全已完成'}
                </h3>
                <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  {total === 0
                    ? queueFilter === 'missing'
                      ? '所有角色都已填写出处作品，可切换到「全部角色」继续校对。'
                      : '角色库为空，请先添加本命角色。'
                    : `共处理 ${total} 位：已保存 ${savedCount} 位，已跳过 ${skippedCount} 位。`}
                </p>
              </div>
              {total === 0 && queueFilter === 'missing' && snapshot.all.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleSwitchFilter('all')}
                  className="mt-1 inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  切换到全部角色
                </button>
              )}
            </div>
          ) : currentEntry && currentChar ? (
            <div className="space-y-4">
              {/* 当前角色预览 */}
              <div
                className="flex items-center gap-3.5 rounded-2xl border p-3.5"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                <CoverImage
                  src={currentChar.coverUrl}
                  alt={currentChar.name}
                  title={currentChar.name}
                  width={200}
                  coverFit={currentChar.coverFit ?? 'cover-top'}
                  aspectRatio="3 / 4"
                  showTitleOnFallback={false}
                  className="w-16 shrink-0 rounded-xl shadow-xs"
                />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    {currentEntry.section && (
                      <span
                        className="rounded-md px-1.5 py-0.5 text-[10px] font-extrabold"
                        style={{
                          backgroundColor: currentEntry.section.color ?? '#6366F1',
                          color: getReadableBadgeText(currentEntry.section.color ?? '#6366F1'),
                        }}
                      >
                        {currentEntry.section.label}
                      </span>
                    )}
                    <h3 className="truncate text-sm font-bold sm:text-base">{currentChar.name}</h3>
                  </div>
                  <div
                    className="flex flex-wrap items-center gap-2 text-[11px]"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {currentChar.originalName && (
                      <span className="truncate">{currentChar.originalName}</span>
                    )}
                    {currentChar.bangumiId && currentChar.bangumiId > 0 ? (
                      <span className="rounded bg-emerald-500/12 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                        BGM #{currentChar.bangumiId}
                      </span>
                    ) : (
                      <span
                        className="rounded border px-1.5 py-0.5 text-[10px]"
                        style={{ borderColor: 'var(--border-subtle)' }}
                      >
                        无 Bangumi ID（将按名检索）
                      </span>
                    )}
                  </div>
                  {linkedAnimeName && (
                    <div
                      className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      <Link2 className="h-3 w-3" aria-hidden="true" />
                      <span>已关联站内：{linkedAnimeName}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* 手动输入出处作品 */}
              <div className="space-y-1.5">
                <label
                  htmlFor="batch-char-source-input"
                  className="block text-xs font-semibold"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  手动填写出处作品
                </label>
                <input
                  id="batch-char-source-input"
                  type="text"
                  value={manualSourceWork}
                  onChange={(event) => setManualSourceWork(event.target.value)}
                  placeholder="例如：葬送的芙莉莲"
                  aria-label="出处作品"
                  disabled={autoRunning}
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none transition-colors focus:border-[var(--accent)] disabled:opacity-55"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-surface-hover)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              {/* Bangumi 候选出处检测 */}
              <div
                className="space-y-2.5 rounded-2xl border p-3.5"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold">
                    <Sparkles
                      className="h-3.5 w-3.5"
                      style={{ color: 'var(--accent)' }}
                      aria-hidden="true"
                    />
                    <span>Bangumi 候选出处作品</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleDetectCurrent}
                    disabled={detectLoading || autoRunning}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-opacity hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-45"
                    style={{
                      borderColor: 'var(--accent)',
                      color: 'var(--accent)',
                    }}
                  >
                    {detectLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{detectLoading ? '检测中...' : '检测当前角色'}</span>
                  </button>
                </div>

                {detectError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-300"
                  >
                    {detectError}
                  </div>
                )}

                {detectFetched && !detectLoading && !detectError && candidates.length === 0 && (
                  <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                    未检测到关联作品，可手动输入出处或跳过。
                  </p>
                )}

                {candidates.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      点击候选胶囊一键写入出处并自动进入下一位（带 ✓ 表示命中站内番剧库）：
                    </p>
                    <div className="flex flex-wrap gap-1.5" role="group" aria-label="候选出处作品">
                      {candidates.map((subject) => {
                        const matchedAnimeId = matchCatalogAnimeBySubject(
                          data.catalog.anime,
                          subject,
                        );
                        const typeLabel = formatSubjectType(subject.type);
                        return (
                          <button
                            key={subject.bangumiId}
                            type="button"
                            disabled={autoRunning}
                            onClick={() => handleSelectCandidate(subject)}
                            title={matchedAnimeId ? '命中站内番剧库，将同步关联' : undefined}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition-all hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
                            style={{
                              borderColor: 'var(--border-subtle)',
                              backgroundColor: 'var(--bg-canvas)',
                              color: 'var(--text-primary)',
                            }}
                          >
                            <span
                              className="text-[10px] font-medium"
                              style={{ color: 'var(--text-secondary)' }}
                            >
                              {subject.staff ? `${typeLabel}·${subject.staff}` : typeLabel}
                            </span>
                            <span>{subject.name}</span>
                            {matchedAnimeId && (
                              <span
                                className="text-[10px] font-bold"
                                style={{ color: 'var(--accent)' }}
                              >
                                ✓
                              </span>
                            )}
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
              <p className="text-sm font-semibold">该队列条目已不在站内角色库中</p>
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                可能已在其他操作中被删除（ID：{currentEntry.id}）。可跳过此项继续后续补全。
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
                onClick={handleSaveManual}
                disabled={autoRunning || !currentChar}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-5 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                <span>保存并下一位</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function BatchCharacterSourceModal({
  open,
  onClose,
  initialFilter = 'missing',
}: BatchCharacterSourceModalProps) {
  const { isHydrating } = useAppStore();
  if (!open || typeof document === 'undefined') return null;
  return (
    <BatchCharacterSourceSession
      key={isHydrating ? 'hydrating' : 'ready'}
      onClose={onClose}
      initialFilter={initialFilter}
    />
  );
}
