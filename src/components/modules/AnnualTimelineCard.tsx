import { useRef, useState, type ReactNode } from 'react';
import { CalendarRange, MessageSquareQuote } from 'lucide-react';
import type { AnnualAnimeEntry } from '../../types/schema';
import { useAppStore } from '../../store/useAppStore';
import { CoverImage } from '../common/CoverImage';
import { ModalShell } from '../common/ModalShell';

export interface AnnualTimelineCardProps {
  headerAction?: ReactNode;
}

export function AnnualTimelineCard({ headerAction }: AnnualTimelineCardProps) {
  const { data } = useAppStore();
  const { annualAnime, catalog } = data;

  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [selectedEntry, setSelectedEntry] = useState<AnnualAnimeEntry | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleJumpToYear = (index: number) => {
    setActiveIndex(index);
    const el = itemRefs.current[index];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  };

  const selectedAnime = selectedEntry ? catalog.anime[selectedEntry.animeId] : undefined;

  return (
    <section
      className="bento-surface flex flex-col gap-4 p-5 sm:p-6"
      data-module="annualTimeline"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white"
            style={{ backgroundColor: 'var(--accent)' }}
            aria-hidden="true"
          >
            <CalendarRange className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-base font-bold tracking-tight sm:text-lg">年度动画时间轴</h2>
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              {annualAnime.length > 0
                ? `横跨 ${annualAnime.length} 个年度节点的代表作记忆`
                : '暂未添加年度代表作'}
            </p>
          </div>
        </div>
        {headerAction}
      </div>

      {annualAnime.length === 0 ? (
        <div
          className="rounded-2xl border border-dashed px-4 py-8 text-center text-xs"
          style={{
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-secondary)',
          }}
        >
          还没有年度动画记录，进入「DIY 编辑模式」即可添加你的年度代表作。
        </div>
      ) : (
        <>
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="tablist"
            aria-label="年份快捷定位"
          >
            {annualAnime.map((entry, idx) => {
              const isActive = idx === activeIndex;
              return (
                <button
                  key={`${entry.year}-${entry.animeId}`}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => handleJumpToYear(idx)}
                  className="cursor-pointer rounded-full px-3 py-1 text-xs font-semibold transition-all hover:opacity-90"
                  style={{
                    backgroundColor: isActive ? 'var(--accent)' : 'transparent',
                    color: isActive ? '#ffffff' : 'var(--text-secondary)',
                    border: `1px solid ${isActive ? 'var(--accent)' : 'var(--border-subtle)'}`,
                  }}
                >
                  {entry.year}
                </button>
              );
            })}
          </div>

          <div className="relative overflow-x-auto pb-2 [scrollbar-width:thin]">
            <div className="relative flex min-w-max snap-x snap-mandatory gap-3.5 pt-2 pb-1">
              {annualAnime.map((entry, idx) => {
                const anime = catalog.anime[entry.animeId];
                const title = anime?.name ?? entry.animeId;
                const isActive = idx === activeIndex;

                return (
                  <button
                    key={`${entry.year}-${entry.animeId}-${idx}`}
                    ref={(node) => {
                      itemRefs.current[idx] = node;
                    }}
                    type="button"
                    onClick={() => {
                      setActiveIndex(idx);
                      setSelectedEntry(entry);
                    }}
                    className="group relative flex w-36 shrink-0 cursor-pointer snap-center flex-col gap-2.5 rounded-2xl border p-2.5 text-left transition-all hover:-translate-y-0.5 hover:shadow-md sm:w-40"
                    style={{
                      borderColor: isActive ? 'var(--accent)' : 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-surface-hover)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold"
                        style={{
                          backgroundColor: isActive
                            ? 'var(--accent)'
                            : 'color-mix(in srgb, var(--accent) 14%, transparent)',
                          color: isActive ? '#ffffff' : 'var(--accent)',
                        }}
                      >
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: isActive ? '#ffffff' : 'var(--accent)' }}
                          aria-hidden="true"
                        />
                        {entry.year}
                      </span>
                      {entry.comment && (
                        <MessageSquareQuote
                          className="h-3.5 w-3.5 shrink-0 opacity-60"
                          style={{ color: 'var(--text-secondary)' }}
                          aria-hidden="true"
                        />
                      )}
                    </div>

                    <CoverImage
                      src={anime?.coverUrl}
                      alt={title}
                      title={title}
                      subtitle={entry.year}
                      width={400}
                      aspectRatio="3 / 4"
                      className="w-full shadow-xs"
                    />

                    <div className="min-w-0 space-y-1">
                      <div
                        className="line-clamp-2 text-xs leading-snug font-bold"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {title}
                      </div>
                      {entry.comment && (
                        <p
                          className="line-clamp-2 text-[11px] leading-snug"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          {entry.comment}
                        </p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}

      <ModalShell
        open={selectedEntry !== null}
        onClose={() => setSelectedEntry(null)}
        title={selectedAnime?.name ?? selectedEntry?.animeId}
        subtitle={
          selectedEntry
            ? `${selectedEntry.year} 年度代表作${
                selectedAnime?.originalName ? ` · ${selectedAnime.originalName}` : ''
              }`
            : undefined
        }
        maxWidthClassName="max-w-md"
      >
        {selectedEntry && (
          <div className="flex flex-col gap-4 sm:flex-row">
            <CoverImage
              src={selectedAnime?.coverUrl}
              alt={selectedAnime?.name ?? selectedEntry.animeId}
              title={selectedAnime?.name ?? selectedEntry.animeId}
              subtitle={selectedEntry.year}
              width={800}
              aspectRatio="3 / 4"
              className="mx-auto w-36 shrink-0 sm:mx-0"
            />
            <div className="min-w-0 flex-1 space-y-3">
              {selectedAnime?.aliases && selectedAnime.aliases.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    别名
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedAnime.aliases.map((alias) => (
                      <span
                        key={alias}
                        className="rounded-full border px-2 py-0.5 text-[11px]"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        {alias}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <div className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                  追番短评
                </div>
                <p
                  className="rounded-xl border p-3 text-sm leading-relaxed"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-surface)',
                    color: selectedEntry.comment ? 'var(--text-primary)' : 'var(--text-secondary)',
                  }}
                >
                  {selectedEntry.comment || '暂未填写当年追番短评。'}
                </p>
              </div>
            </div>
          </div>
        )}
      </ModalShell>
    </section>
  );
}
