import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Archive,
  Bookmark,
  CalendarDays,
  Clock,
  Flame,
  List,
  Loader2,
  PlayCircle,
  Sparkles,
} from 'lucide-react';
import type { AiringDay, WatchingEntry } from '../../types/schema';
import { useAppStore } from '../../store/useAppStore';
import { fetchAiringWeekdayHint } from '../../services/bangumi';
import { isSafeImageUrl } from '../../utils/imageCompress';
import { CoverImage } from '../common/CoverImage';

export interface WatchStatusCardProps {
  headerAction?: ReactNode;
  onArchiveClick?: (animeId: string) => void;
}

const WEEKDAY_ORDER: readonly AiringDay[] = [1, 2, 3, 4, 5, 6, 0] as const;

const WEEKDAY_LABELS: Readonly<Record<AiringDay, string>> = {
  0: '周日',
  1: '周一',
  2: '周二',
  3: '周三',
  4: '周四',
  5: '周五',
  6: '周六',
};

const AIRING_TIME_RE = /^([01]?\d|2[0-3]):[0-5]\d$/;

interface WeekdayFeedback {
  kind: 'ok' | 'info' | 'error';
  text: string;
}

function isAbortError(error: unknown): boolean {
  return (
    (typeof DOMException === 'function' &&
      error instanceof DOMException &&
      error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError')
  );
}

function hasValidCover(coverUrl?: string): boolean {
  return Boolean(coverUrl && coverUrl.trim() && isSafeImageUrl(coverUrl));
}

function sortByAiringTime(entries: WatchingEntry[]): WatchingEntry[] {
  return [...entries].sort((a, b) => {
    const timeA = a.airingTime ?? '';
    const timeB = b.airingTime ?? '';
    if (!timeA && !timeB) return 0;
    if (!timeA) return 1;
    if (!timeB) return -1;
    return timeA.localeCompare(timeB);
  });
}

export function WatchStatusCard({ headerAction, onArchiveClick }: WatchStatusCardProps) {
  const { data, isEditMode, updateWatchingEntry } = useAppStore();
  const { watchStatus, catalog } = data;
  const { watching, planToWatch } = watchStatus;

  const [watchingView, setWatchingView] = useState<'list' | 'schedule'>('list');
  const [fetchingMap, setFetchingMap] = useState<Record<string, boolean>>({});
  const [prevEditMode, setPrevEditMode] = useState(isEditMode);
  if (isEditMode !== prevEditMode) {
    setPrevEditMode(isEditMode);
    if (!isEditMode) {
      setFetchingMap({});
    }
  }
  const [feedbackMap, setFeedbackMap] = useState<Record<string, WeekdayFeedback>>({});
  const abortControllersRef = useRef<Map<string, AbortController>>(new Map());
  const isMountedRef = useRef(true);

  const abortAllRequests = () => {
    for (const controller of abortControllersRef.current.values()) {
      controller.abort();
    }
    abortControllersRef.current.clear();
  };

  // 组件卸载时中止所有在途放送星期请求
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      abortAllRequests();
    };
  }, []);

  // 退出编辑态时中止所有在途请求
  useEffect(() => {
    if (!isEditMode) {
      abortAllRequests();
    }
  }, [isEditMode]);

  // 纯离线本地星期计算，绝不在浏览主页时自动联网
  const todayDay = new Date().getDay() as AiringDay;

  const scheduleGroups = useMemo(() => {
    const byDay = new Map<AiringDay, WatchingEntry[]>();
    for (const day of WEEKDAY_ORDER) {
      byDay.set(day, []);
    }
    const unscheduled: WatchingEntry[] = [];

    for (const entry of watching) {
      if (
        typeof entry.airingDay === 'number' &&
        Number.isInteger(entry.airingDay) &&
        entry.airingDay >= 0 &&
        entry.airingDay <= 6
      ) {
        const list = byDay.get(entry.airingDay as AiringDay);
        if (list) {
          list.push(entry);
        } else {
          unscheduled.push(entry);
        }
      } else {
        unscheduled.push(entry);
      }
    }

    return {
      days: WEEKDAY_ORDER.map((day) => ({
        day,
        label: WEEKDAY_LABELS[day],
        isToday: day === todayDay,
        entries: sortByAiringTime(byDay.get(day) ?? []),
      })),
      unscheduled,
    };
  }, [todayDay, watching]);

  const handleFetchWeekday = (animeId: string, bangumiId?: number) => {
    if (!bangumiId) return;

    const prevController = abortControllersRef.current.get(animeId);
    if (prevController) {
      prevController.abort();
      abortControllersRef.current.delete(animeId);
    }

    const controller = new AbortController();
    abortControllersRef.current.set(animeId, controller);
    setFetchingMap((prev) => ({ ...prev, [animeId]: true }));
    setFeedbackMap((prev) => {
      const next = { ...prev };
      delete next[animeId];
      return next;
    });

    void fetchAiringWeekdayHint(bangumiId, controller.signal)
      .then((hint) => {
        if (controller.signal.aborted || !isMountedRef.current) return;
        abortControllersRef.current.delete(animeId);
        setFetchingMap((prev) => ({ ...prev, [animeId]: false }));

        if (hint.airingDay !== undefined) {
          updateWatchingEntry(animeId, { airingDay: hint.airingDay });
          const sourceLabel = hint.source === 'calendar' ? '当季放送表' : '首播日期参考';
          setFeedbackMap((prev) => ({
            ...prev,
            [animeId]: {
              kind: 'ok',
              text: `已设为${WEEKDAY_LABELS[hint.airingDay as AiringDay]}（${sourceLabel}）`,
            },
          }));
        } else {
          setFeedbackMap((prev) => ({
            ...prev,
            [animeId]: {
              kind: 'info',
              text: hint.note || '未找到放送星期，请手动选择',
            },
          }));
        }
      })
      .catch((error: unknown) => {
        if (isAbortError(error) || controller.signal.aborted || !isMountedRef.current) return;
        abortControllersRef.current.delete(animeId);
        setFetchingMap((prev) => ({ ...prev, [animeId]: false }));
        setFeedbackMap((prev) => ({
          ...prev,
          [animeId]: {
            kind: 'error',
            text: error instanceof Error ? `拉取失败：${error.message}` : '拉取失败，请手动选择',
          },
        }));
      });
  };

  const renderInlineEditor = (entry: WatchingEntry, title: string, bangumiId?: number) => {
    const isFetching = Boolean(fetchingMap[entry.animeId]);
    const feedback = feedbackMap[entry.animeId];

    return (
      <div
        className="mt-2 space-y-2 border-t pt-2"
        style={{ borderColor: 'var(--border-subtle)' }}
        data-testid={`watching-inline-editor-${entry.animeId}`}
      >
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={entry.progress ?? ''}
            onChange={(event) => {
              const nextProgress = event.target.value;
              updateWatchingEntry(entry.animeId, {
                progress: nextProgress || undefined,
              });
            }}
            placeholder="进度（如 第 6 话）"
            aria-label={`${title} 观看进度`}
            className="w-28 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-[11px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
          />

          <select
            value={entry.airingDay === undefined ? '' : String(entry.airingDay)}
            onChange={(event) => {
              const raw = event.target.value;
              updateWatchingEntry(entry.animeId, {
                airingDay: raw === '' ? undefined : (Number(raw) as AiringDay),
              });
            }}
            aria-label={`${title} 更新星期`}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-[11px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
          >
            <option value="">未排期</option>
            {WEEKDAY_ORDER.map((day) => (
              <option key={day} value={String(day)}>
                {WEEKDAY_LABELS[day]}
              </option>
            ))}
          </select>

          <input
            type="time"
            value={entry.airingTime ?? ''}
            onChange={(event) => {
              const raw = event.target.value.trim();
              if (!raw) {
                updateWatchingEntry(entry.animeId, { airingTime: undefined });
              } else if (AIRING_TIME_RE.test(raw)) {
                updateWatchingEntry(entry.animeId, { airingTime: raw });
              }
            }}
            aria-label={`${title} 更新时间`}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-[11px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
          />

          <button
            type="button"
            disabled={!bangumiId || isFetching}
            onClick={() => handleFetchWeekday(entry.animeId, bangumiId)}
            title={bangumiId ? '主动查询 Bangumi 放送星期参考' : '请先绑定 Bangumi ID'}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-opacity hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-45"
            style={{
              borderColor: 'var(--accent)',
              color: 'var(--accent)',
            }}
          >
            {isFetching ? (
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="h-3 w-3" aria-hidden="true" />
            )}
            <span>{isFetching ? '查询中...' : '自动拉取星期'}</span>
          </button>
        </div>

        {feedback && (
          <div
            role={feedback.kind === 'error' ? 'alert' : 'status'}
            className={`text-[11px] font-medium ${
              feedback.kind === 'ok'
                ? 'text-emerald-600 dark:text-emerald-400'
                : feedback.kind === 'error'
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-[var(--text-secondary)]'
            }`}
          >
            {feedback.text}
          </div>
        )}
      </div>
    );
  };

  const renderWatchingItem = (entry: WatchingEntry, showWeekdayPill: boolean) => {
    const anime = catalog.anime[entry.animeId];
    const title = anime?.name ?? entry.animeId;
    const hasDay =
      typeof entry.airingDay === 'number' &&
      Number.isInteger(entry.airingDay) &&
      entry.airingDay >= 0 &&
      entry.airingDay <= 6;

    return (
      <li
        key={entry.animeId}
        className="rounded-2xl border p-2.5 transition-colors"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface-hover)',
        }}
      >
        <div className="flex items-center gap-3">
          <CoverImage
            src={anime?.coverUrl}
            alt={title}
            title={title}
            width={200}
            coverFit={anime?.coverFit ?? 'cover-center'}
            aspectRatio="3 / 4"
            showTitleOnFallback={false}
            className="w-10 shrink-0 rounded-lg"
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className="truncate text-sm font-semibold"
                style={{ color: 'var(--text-primary)' }}
              >
                {title}
              </span>
              {entry.progress && (
                <span
                  className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                  style={{
                    backgroundColor: 'color-mix(in srgb, var(--accent) 14%, transparent)',
                    color: 'var(--accent)',
                  }}
                >
                  {entry.progress}
                </span>
              )}
              {showWeekdayPill && hasDay && (
                <span
                  className="inline-flex items-center gap-0.5 rounded-full border px-1.5 py-0.5 text-[10px] font-medium"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <Clock className="h-2.5 w-2.5" aria-hidden="true" />
                  {WEEKDAY_LABELS[entry.airingDay as AiringDay]}
                  {entry.airingTime ? ` ${entry.airingTime}` : ''}
                </span>
              )}
              {!showWeekdayPill && entry.airingTime && (
                <span
                  className="inline-flex items-center gap-0.5 rounded-full border px-1.5 py-0.5 text-[10px] font-medium tabular-nums"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <Clock className="h-2.5 w-2.5" aria-hidden="true" />
                  {entry.airingTime}
                </span>
              )}
            </div>
            {entry.note && (
              <p
                className="mt-0.5 line-clamp-1 text-[11px]"
                style={{ color: 'var(--text-secondary)' }}
              >
                {entry.note}
              </p>
            )}
          </div>

          {onArchiveClick && (
            <button
              type="button"
              onClick={() => onArchiveClick(entry.animeId)}
              aria-label={`归档 ${title}`}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-all hover:opacity-85"
              style={{
                borderColor: 'var(--accent)',
                color: 'var(--accent)',
              }}
            >
              <Archive className="h-3 w-3" />
              <span>归档</span>
            </button>
          )}
        </div>

        {isEditMode && renderInlineEditor(entry, title, anime?.bangumiId)}
      </li>
    );
  };

  return (
    <section
      className="bento-surface flex h-full flex-col gap-4 p-5 sm:p-6"
      data-module="watchStatus"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white"
            style={{ backgroundColor: 'var(--accent)' }}
            aria-hidden="true"
          >
            <PlayCircle className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-base font-bold tracking-tight sm:text-lg">追番状态栏</h2>
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              在看 {watching.length} 部 · 待看 {planToWatch.length} 部
            </p>
          </div>
        </div>
        {headerAction}
      </div>

      <div className="flex flex-col gap-4">
        {/* 正在追番 */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold">
              <PlayCircle className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
              <span>正在追番</span>
              <span
                className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--accent) 14%, transparent)',
                  color: 'var(--accent)',
                }}
              >
                {watching.length}
              </span>
            </div>

            <div
              className="inline-flex rounded-full border p-0.5"
              style={{ borderColor: 'var(--border-subtle)' }}
              role="group"
              aria-label="正在追番视图切换"
            >
              <button
                type="button"
                onClick={() => setWatchingView('list')}
                aria-pressed={watchingView === 'list'}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-all"
                style={{
                  backgroundColor: watchingView === 'list' ? 'var(--accent)' : 'transparent',
                  color: watchingView === 'list' ? '#ffffff' : 'var(--text-secondary)',
                }}
              >
                <List className="h-3 w-3" aria-hidden="true" />
                <span>追番列表</span>
              </button>
              <button
                type="button"
                onClick={() => setWatchingView('schedule')}
                aria-pressed={watchingView === 'schedule'}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-all"
                style={{
                  backgroundColor: watchingView === 'schedule' ? 'var(--accent)' : 'transparent',
                  color: watchingView === 'schedule' ? '#ffffff' : 'var(--text-secondary)',
                }}
              >
                <CalendarDays className="h-3 w-3" aria-hidden="true" />
                <span>周番时间表</span>
              </button>
            </div>
          </div>

          {watching.length === 0 ? (
            <div
              className="rounded-xl border border-dashed px-3 py-4 text-center text-xs"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
            >
              当前没有正在追的番剧
            </div>
          ) : watchingView === 'list' ? (
            <ul className="space-y-2">
              {watching.map((entry) => renderWatchingItem(entry, true))}
            </ul>
          ) : (
            <div className="space-y-2.5" data-testid="weekly-schedule-view">
              {scheduleGroups.days.map((group) => (
                <div
                  key={group.day}
                  data-weekday={group.day}
                  data-today={group.isToday ? 'true' : undefined}
                  className="rounded-2xl border p-2.5 transition-colors"
                  style={{
                    borderColor: group.isToday ? 'var(--accent)' : 'var(--border-subtle)',
                    backgroundColor: group.isToday
                      ? 'color-mix(in srgb, var(--accent) 8%, transparent)'
                      : 'var(--bg-surface)',
                  }}
                >
                  <div className="mb-1.5 flex items-center gap-2">
                    <span
                      className="rounded-lg px-2 py-0.5 text-[11px] font-bold"
                      style={{
                        backgroundColor: group.isToday
                          ? 'var(--accent)'
                          : 'var(--bg-surface-hover)',
                        color: group.isToday ? '#ffffff' : 'var(--text-primary)',
                      }}
                    >
                      {group.label}
                    </span>
                    {group.isToday && (
                      <span
                        className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                        style={{
                          backgroundColor: 'color-mix(in srgb, var(--accent) 18%, transparent)',
                          color: 'var(--accent)',
                        }}
                      >
                        今日更新
                      </span>
                    )}
                    <span
                      className="ml-auto text-[10px] font-medium tabular-nums"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {group.entries.length} 部
                    </span>
                  </div>

                  {group.entries.length === 0 ? (
                    <p
                      className="px-1 py-1 text-[11px]"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {group.isToday ? '今日暂无排期更新' : '无排期'}
                    </p>
                  ) : (
                    <ul className="space-y-1.5">
                      {group.entries.map((entry) => renderWatchingItem(entry, false))}
                    </ul>
                  )}
                </div>
              ))}

              {scheduleGroups.unscheduled.length > 0 && (
                <div
                  data-weekday="unscheduled"
                  className="rounded-2xl border border-dashed p-2.5"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-surface)',
                  }}
                >
                  <div className="mb-1.5 flex items-center gap-2">
                    <span
                      className="rounded-lg px-2 py-0.5 text-[11px] font-bold"
                      style={{
                        backgroundColor: 'var(--bg-surface-hover)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      未排期
                    </span>
                    <span
                      className="ml-auto text-[10px] font-medium tabular-nums"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {scheduleGroups.unscheduled.length} 部
                    </span>
                  </div>
                  <ul className="space-y-1.5">
                    {scheduleGroups.unscheduled.map((entry) => renderWatchingItem(entry, false))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 待看清单 */}
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-bold">
            <Bookmark className="h-3.5 w-3.5" style={{ color: 'var(--text-secondary)' }} />
            <span>待看清单</span>
            <span
              className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums"
              style={{
                border: '1px solid var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              {planToWatch.length}
            </span>
          </div>

          {planToWatch.length === 0 ? (
            <div
              className="rounded-xl border border-dashed px-3 py-4 text-center text-xs"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
            >
              待看清单为空
            </div>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {planToWatch.map((entry) => {
                const anime = catalog.anime[entry.animeId];
                const title = anime?.name ?? entry.animeId;
                const isHigh = entry.priority === 'high';
                const showPoster = hasValidCover(anime?.coverUrl);

                if (showPoster) {
                  return (
                    <li
                      key={entry.animeId}
                      data-testid={`plan-poster-${entry.animeId}`}
                      className="flex max-w-56 items-center gap-2.5 rounded-2xl border p-2 transition-colors"
                      style={{
                        borderColor: isHigh ? 'var(--accent)' : 'var(--border-subtle)',
                        backgroundColor: 'var(--bg-surface-hover)',
                        color: 'var(--text-primary)',
                      }}
                      title={entry.note || undefined}
                    >
                      <CoverImage
                        src={anime?.coverUrl}
                        alt={title}
                        title={title}
                        width={200}
                        coverFit={anime?.coverFit ?? 'cover-center'}
                        aspectRatio="3 / 4"
                        showTitleOnFallback={false}
                        className="w-10 shrink-0 rounded-lg"
                      />
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1">
                          {isHigh && (
                            <span
                              className="inline-flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold text-white"
                              style={{ backgroundColor: 'var(--accent)' }}
                            >
                              <Flame className="h-2.5 w-2.5" />
                              高优
                            </span>
                          )}
                          <span className="truncate text-xs font-semibold">{title}</span>
                        </div>
                        {entry.note && (
                          <p
                            className="line-clamp-1 text-[10px]"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            {entry.note}
                          </p>
                        )}
                      </div>
                    </li>
                  );
                }

                return (
                  <li
                    key={entry.animeId}
                    data-testid={`plan-pill-${entry.animeId}`}
                    className="inline-flex max-w-full items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs"
                    style={{
                      borderColor: isHigh ? 'var(--accent)' : 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-surface-hover)',
                      color: 'var(--text-primary)',
                    }}
                    title={entry.note || undefined}
                  >
                    {isHigh && (
                      <span
                        className="inline-flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold text-white"
                        style={{ backgroundColor: 'var(--accent)' }}
                      >
                        <Flame className="h-2.5 w-2.5" />
                        高优
                      </span>
                    )}
                    <span className="truncate font-medium">{title}</span>
                    {entry.note && (
                      <span
                        className="hidden max-w-32 truncate text-[10px] sm:inline"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        · {entry.note}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}