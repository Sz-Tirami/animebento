import { useMemo, useState, type ReactNode } from 'react';
import { BookMarked, Calendar, MessageSquareQuote, Settings2 } from 'lucide-react';
import type { AnnualWatchLogEntry, AnimeTierGroup } from '../../types/schema';
import { useAppStore } from '../../store/useAppStore';
import { CoverImage } from '../common/CoverImage';
import { ModalShell } from '../common/ModalShell';

const DEFAULT_WATCH_LOG_YEAR = '2027';
const YEAR_RE = /^\d{4}$/;

export interface AnnualWatchLogCardProps {
  headerAction?: ReactNode;
  onOpenEditor?: () => void;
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

function collectYears(logs: readonly AnnualWatchLogEntry[]): string[] {
  const set = new Set<string>([DEFAULT_WATCH_LOG_YEAR, String(new Date().getFullYear())]);
  for (const entry of logs) {
    if (YEAR_RE.test(entry.year)) {
      set.add(entry.year);
    }
  }
  return Array.from(set).sort((a, b) => Number(b) - Number(a));
}

function resolveTier(
  tiers: readonly AnimeTierGroup[],
  tierId: string,
): { label: string; color: string } {
  const matched = tiers.find((tier) => tier.id === tierId);
  if (matched) {
    return { label: matched.label, color: matched.color };
  }
  return { label: tierId, color: '#6366F1' };
}

export function AnnualWatchLogCard({ headerAction, onOpenEditor }: AnnualWatchLogCardProps) {
  const { data, isEditMode } = useAppStore();
  const logs = useMemo(() => data.annualWatchLogs ?? [], [data.annualWatchLogs]);
  const tiers = data.animeTierWall.tiers;
  const catalogAnime = data.catalog.anime;

  const availableYears = useMemo(() => collectYears(logs), [logs]);
  const defaultYear = availableYears[0] ?? DEFAULT_WATCH_LOG_YEAR;
  const [selectedYear, setSelectedYear] = useState<string>(defaultYear);
  const [detailEntry, setDetailEntry] = useState<AnnualWatchLogEntry | null>(null);

  const activeYear = availableYears.includes(selectedYear) ? selectedYear : defaultYear;

  const yearLogs = useMemo(
    () => logs.filter((entry) => entry.year === activeYear),
    [logs, activeYear],
  );

  const tierStats = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of yearLogs) {
      counts.set(entry.tierId, (counts.get(entry.tierId) ?? 0) + 1);
    }
    const items: Array<{ id: string; label: string; color: string; count: number }> = [];
    const seen = new Set<string>();
    for (const tier of tiers) {
      const count = counts.get(tier.id) ?? 0;
      if (count > 0) {
        items.push({ id: tier.id, label: tier.label, color: tier.color, count });
        seen.add(tier.id);
      }
    }
    for (const [tierId, count] of counts.entries()) {
      if (!seen.has(tierId) && count > 0) {
        items.push({ id: tierId, label: tierId, color: '#6366F1', count });
      }
    }
    return items;
  }, [yearLogs, tiers]);

  const detailAnime = detailEntry ? catalogAnime[detailEntry.animeId] : undefined;
  const detailTier = detailEntry ? resolveTier(tiers, detailEntry.tierId) : undefined;

  return (
    <section
      className="bento-surface flex flex-col gap-4 p-5 sm:p-6"
      data-module="annualWatchLog"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white"
            style={{ backgroundColor: 'var(--accent)' }}
            aria-hidden="true"
          >
            <BookMarked className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-base font-bold tracking-tight sm:text-lg">年度追番志</h2>
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              {yearLogs.length > 0
                ? `${activeYear} 年已记录 ${yearLogs.length} 部追番足迹`
                : `按年份归档追番记录，留存季度与观后感想`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isEditMode && onOpenEditor && (
            <button
              type="button"
              onClick={onOpenEditor}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-opacity hover:opacity-85"
              style={{
                borderColor: 'var(--accent)',
                backgroundColor: 'color-mix(in srgb, var(--accent) 12%, transparent)',
                color: 'var(--accent)',
              }}
            >
              <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>管理追番志</span>
            </button>
          )}
          {headerAction}
        </div>
      </div>

      {/* 年份切换胶囊 */}
      <div
        className="flex flex-wrap items-center gap-1.5"
        role="tablist"
        aria-label="追番年份切换"
      >
        {availableYears.map((year) => {
          const isActive = year === activeYear;
          return (
            <button
              key={year}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setSelectedYear(year)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition-all hover:opacity-90"
              style={{
                backgroundColor: isActive ? 'var(--accent)' : 'transparent',
                color: isActive ? '#ffffff' : 'var(--text-secondary)',
                border: `1px solid ${isActive ? 'var(--accent)' : 'var(--border-subtle)'}`,
              }}
            >
              <Calendar className="h-3 w-3" aria-hidden="true" />
              <span>{year}</span>
            </button>
          );
        })}
      </div>

      {/* 本年统计条 */}
      <div
        className="flex flex-wrap items-center gap-2 rounded-2xl border px-3.5 py-2.5 text-xs"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface-hover)',
          color: 'var(--text-secondary)',
        }}
        data-testid="watch-log-stats"
      >
        <span className="font-medium">
          本年已记录{' '}
          <strong className="font-bold" style={{ color: 'var(--text-primary)' }}>
            {yearLogs.length}
          </strong>{' '}
          部
        </span>

        {tierStats.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {tierStats.map((stat) => (
              <span
                key={stat.id}
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                style={{
                  backgroundColor: stat.color,
                  color: getReadableBadgeText(stat.color),
                }}
                data-testid={`watch-log-tier-stat-${stat.id}`}
              >
                <span>{stat.label}</span>
                <span className="opacity-90">{stat.count}</span>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* 空状态 / 条目列表 */}
      {yearLogs.length === 0 ? (
        <div
          className="rounded-2xl border border-dashed px-4 py-8 text-center text-xs"
          style={{
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-secondary)',
          }}
        >
          {isEditMode
            ? `${activeYear} 年暂无追番记录，点击右上角「管理追番志」即可新增记录。`
            : `${activeYear} 年暂无追番记录，敬请期待更新。`}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {yearLogs.map((entry) => {
            const anime = catalogAnime[entry.animeId];
            const title = anime?.name ?? entry.animeId;
            const tier = resolveTier(tiers, entry.tierId);
            const hasReview = Boolean(entry.review?.trim());

            return (
              <button
                key={entry.id}
                type="button"
                onClick={() => setDetailEntry(entry)}
                className="group flex h-full cursor-pointer gap-3 rounded-2xl border p-3 text-left transition-all hover:-translate-y-0.5 hover:shadow-md"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface-hover)',
                }}
              >
                <CoverImage
                  src={anime?.coverUrl}
                  alt={title}
                  title={title}
                  subtitle={entry.season ?? entry.year}
                  width={400}
                  aspectRatio="3 / 4"
                  className="w-20 shrink-0 shadow-xs sm:w-22"
                />

                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <div
                    className="line-clamp-2 text-sm leading-snug font-bold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {title}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {entry.season && (
                      <span
                        className="rounded-full border px-2 py-0.5 text-[10px] font-medium"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        {entry.season}
                      </span>
                    )}
                    <span
                      className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                      style={{
                        backgroundColor: tier.color,
                        color: getReadableBadgeText(tier.color),
                      }}
                    >
                      {tier.label}
                    </span>
                  </div>

                  {hasReview ? (
                    <div
                      className="mt-auto flex items-start gap-1 pt-1 text-[11px] leading-relaxed"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <MessageSquareQuote
                        className="mt-0.5 h-3 w-3 shrink-0 opacity-65"
                        aria-hidden="true"
                      />
                      <p className="line-clamp-3">{entry.review}</p>
                    </div>
                  ) : (
                    <p
                      className="mt-auto pt-1 text-[11px] opacity-60"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      点击查看详情
                    </p>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* 观后感想全文弹窗 */}
      <ModalShell
        open={detailEntry !== null}
        onClose={() => setDetailEntry(null)}
        title={detailAnime?.name ?? detailEntry?.animeId}
        subtitle={
          detailEntry
            ? `${detailEntry.year} 年追番记录${
                detailEntry.season ? ` · ${detailEntry.season}` : ''
              }${detailAnime?.originalName ? ` · ${detailAnime.originalName}` : ''}`
            : undefined
        }
        maxWidthClassName="max-w-md"
        testId="watch-log-detail-modal"
      >
        {detailEntry && detailTier && (
          <div className="flex flex-col gap-4 sm:flex-row">
            <CoverImage
              src={detailAnime?.coverUrl}
              alt={detailAnime?.name ?? detailEntry.animeId}
              title={detailAnime?.name ?? detailEntry.animeId}
              subtitle={detailEntry.season ?? detailEntry.year}
              width={800}
              aspectRatio="3 / 4"
              className="mx-auto w-32 shrink-0 sm:mx-0 sm:w-36"
            />
            <div className="min-w-0 flex-1 space-y-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className="rounded-full px-2.5 py-0.5 text-xs font-bold"
                  style={{
                    backgroundColor: detailTier.color,
                    color: getReadableBadgeText(detailTier.color),
                  }}
                >
                  {detailTier.label}
                </span>
                {detailEntry.season && (
                  <span
                    className="rounded-full border px-2.5 py-0.5 text-xs font-medium"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {detailEntry.season}
                  </span>
                )}
              </div>

              <div className="space-y-1">
                <div
                  className="text-[11px] font-semibold"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  观后感想
                </div>
                <p
                  className="rounded-xl border p-3 text-sm leading-relaxed whitespace-pre-wrap"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-surface)',
                    color: detailEntry.review?.trim()
                      ? 'var(--text-primary)'
                      : 'var(--text-secondary)',
                  }}
                >
                  {detailEntry.review?.trim() || '暂未填写观后感想。'}
                </p>
              </div>
            </div>
          </div>
        )}
      </ModalShell>
    </section>
  );
}
