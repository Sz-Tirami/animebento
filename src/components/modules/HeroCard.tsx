import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  CalendarHeart,
  Download,
  Heart,
  Loader2,
  Mic2,
  PlayCircle,
  Sparkles,
  Star,
  Tv,
} from 'lucide-react';
import { type BentoSpan } from '../../types/schema';
import { useAppStore } from '../../store/useAppStore';
import { CoverImage } from '../common/CoverImage';

const QUOTE_DISPLAY_MS = 3500;
const POSTER_FEEDBACK_MS = 3500;

export interface HeroCardProps {
  headerAction?: ReactNode;
  span?: BentoSpan;
}

export function HeroCard({ headerAction, span = 'full' }: HeroCardProps) {
  const { data } = useAppStore();
  const { profile, catalog, animeTierWall, characterWall, watchStatus } = data;

  const otakuAge = Math.max(1, new Date().getFullYear() - profile.otakuSinceYear);

  const avatarQuotes = useMemo(
    () => (profile.avatarQuotes ?? []).map((q) => q.trim()).filter(Boolean),
    [profile.avatarQuotes],
  );
  const hasQuotes = avatarQuotes.length > 0;

  const [activeQuote, setActiveQuote] = useState<string | null>(null);
  const [isExportingPoster, setIsExportingPoster] = useState(false);
  const [posterFeedback, setPosterFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);
  const lastQuoteIndexRef = useRef<number>(-1);
  const quoteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (quoteTimerRef.current !== null) {
        clearTimeout(quoteTimerRef.current);
        quoteTimerRef.current = null;
      }
      if (feedbackTimerRef.current !== null) {
        clearTimeout(feedbackTimerRef.current);
        feedbackTimerRef.current = null;
      }
    };
  }, []);

  const showPosterFeedback = (kind: 'success' | 'error', text: string) => {
    if (!mountedRef.current) return;
    setPosterFeedback({ kind, text });
    if (feedbackTimerRef.current !== null) {
      clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = setTimeout(() => {
      if (mountedRef.current) {
        setPosterFeedback(null);
      }
      feedbackTimerRef.current = null;
    }, POSTER_FEEDBACK_MS);
  };

  const handleExportPoster = async () => {
    if (isExportingPoster) return;
    setIsExportingPoster(true);
    setPosterFeedback(null);
    if (feedbackTimerRef.current !== null) {
      clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = null;
    }

    try {
      const { exportBentoPosterAsPng } = await import('../../utils/bentoPosterExport');
      const activeThemeMode: 'light' | 'dark' =
        typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark'
          ? 'dark'
          : 'light';
      await exportBentoPosterAsPng(data, { themeMode: activeThemeMode });
      showPosterFeedback('success', '主页海报已生成并开始下载（animebento-profile.png）');
    } catch (error) {
      const message = error instanceof Error ? error.message : '海报导出失败，请稍后重试';
      showPosterFeedback('error', `导出失败：${message}`);
    } finally {
      if (mountedRef.current) {
        setIsExportingPoster(false);
      }
    }
  };

  const triggerAvatarQuote = () => {
    if (avatarQuotes.length === 0) return;

    let nextIndex = 0;
    if (avatarQuotes.length > 1) {
      const prevIdx = lastQuoteIndexRef.current;
      if (prevIdx >= 0 && prevIdx < avatarQuotes.length) {
        const offset = 1 + Math.floor(Math.random() * (avatarQuotes.length - 1));
        nextIndex = (prevIdx + offset) % avatarQuotes.length;
      } else {
        nextIndex = Math.floor(Math.random() * avatarQuotes.length);
      }
    }

    lastQuoteIndexRef.current = nextIndex;
    setActiveQuote(avatarQuotes[nextIndex]);

    if (quoteTimerRef.current !== null) {
      clearTimeout(quoteTimerRef.current);
    }
    quoteTimerRef.current = setTimeout(() => {
      setActiveQuote(null);
      quoteTimerRef.current = null;
    }, QUOTE_DISPLAY_MS);
  };

  const visibleQuote = hasQuotes ? activeQuote : null;

  const favoriteVoiceActors = useMemo(
    () =>
      profile.favoriteVoiceActorIds
        .map((id) => catalog.voiceActors[id])
        .filter((va): va is NonNullable<typeof va> => Boolean(va)),
    [profile.favoriteVoiceActorIds, catalog.voiceActors],
  );

  const stats = useMemo(() => {
    const watchedIds = new Set<string>();
    for (const tier of animeTierWall.tiers) {
      for (const entry of tier.entries) {
        watchedIds.add(entry.animeId);
      }
    }
    for (const entry of watchStatus.watching) {
      watchedIds.add(entry.animeId);
    }

    const topTier = animeTierWall.tiers[0];
    const topTierIds = new Set((topTier?.entries ?? []).map((entry) => entry.animeId));

    const charIds = new Set<string>();
    for (const section of characterWall.sections) {
      for (const entry of section.entries) {
        charIds.add(entry.characterId);
      }
    }

    return [
      {
        label: '总阅番',
        value: watchedIds.size,
        icon: Tv,
      },
      {
        label: topTier ? `${topTier.label} 神作` : '顶级神作',
        value: topTierIds.size,
        icon: Star,
      },
      {
        label: '在看',
        value: watchStatus.watching.length,
        icon: PlayCircle,
      },
      {
        label: '推的角色',
        value: charIds.size,
        icon: Heart,
      },
    ];
  }, [animeTierWall, characterWall, watchStatus]);

  const isCompact = span === 'half';

  const avatarFrame = (
    <div
      className="rounded-full p-1 shadow-md"
      style={{
        background: 'linear-gradient(135deg, var(--accent) 0%, rgba(255,255,255,0.4) 100%)',
      }}
    >
      <CoverImage
        src={profile.avatarUrl}
        alt={profile.nickname}
        title={profile.nickname}
        width={800}
        shape="circle"
        showTitleOnFallback={false}
        className={`${isCompact ? 'h-20 w-20' : 'h-24 w-24 sm:h-28 sm:w-28'} border-2 border-white/80`}
      />
    </div>
  );

  return (
    <section
      className="bento-surface relative flex h-full flex-col justify-between gap-5 p-5 sm:p-6"
      data-module="hero"
    >
      {/* 柔和氛围光斑点缀（单独裁切，避免遮挡头像上方台词气泡） */}
      <div
        className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
        aria-hidden="true"
      >
        <div
          className="absolute -top-20 -right-16 h-48 w-48 rounded-full opacity-15 blur-3xl"
          style={{ backgroundColor: 'var(--accent)' }}
        />
      </div>

      <div className="relative flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleExportPoster}
              disabled={isExportingPoster}
              data-testid="export-bento-poster-btn"
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-60"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface-hover)',
                color: 'var(--text-primary)',
              }}
              title="使用原生 Canvas 2D 导出个人主页概览 PNG 海报"
            >
              {isExportingPoster ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" style={{ color: 'var(--accent)' }} />
              ) : (
                <Download className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
              )}
              <span>{isExportingPoster ? '导出中…' : '导出主页海报'}</span>
            </button>
            {headerAction}
          </div>

          {posterFeedback && (
            <button
              type="button"
              role={posterFeedback.kind === 'error' ? 'alert' : 'status'}
              data-testid="poster-export-feedback"
              onClick={() => {
                if (feedbackTimerRef.current !== null) {
                  clearTimeout(feedbackTimerRef.current);
                  feedbackTimerRef.current = null;
                }
                setPosterFeedback(null);
              }}
              className={`cursor-pointer self-end rounded-xl border px-3 py-1.5 text-left text-xs font-medium shadow-xs transition-opacity hover:opacity-85 ${
                posterFeedback.kind === 'error'
                  ? 'border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-300'
                  : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              }`}
              title="点击关闭提示"
            >
              {posterFeedback.text}
            </button>
          )}
        </div>

        <div
          className={`flex gap-5 ${
            isCompact ? 'flex-col items-start' : 'flex-col sm:flex-row sm:items-center'
          }`}
        >
          <div className="relative shrink-0">
            {visibleQuote && (
              <div
                role="status"
                aria-live="polite"
                data-testid="avatar-quote-bubble"
                className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-2.5 w-max max-w-56 -translate-x-1/2 rounded-2xl border px-3 py-1.5 text-xs font-medium leading-snug shadow-lg backdrop-blur-md transition-opacity sm:left-0 sm:translate-x-0"
                style={{
                  borderColor: 'color-mix(in srgb, var(--accent) 45%, transparent)',
                  backgroundColor: 'var(--bg-surface-hover)',
                  color: 'var(--text-primary)',
                }}
              >
                <span>{visibleQuote}</span>
                <span
                  aria-hidden="true"
                  className="absolute -bottom-1.5 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rotate-45 border-r border-b sm:left-10 sm:translate-x-0"
                  style={{
                    borderColor: 'color-mix(in srgb, var(--accent) 45%, transparent)',
                    backgroundColor: 'var(--bg-surface-hover)',
                  }}
                />
              </div>
            )}

            {hasQuotes ? (
              <button
                type="button"
                onClick={triggerAvatarQuote}
                aria-label={`点击查看 ${profile.nickname} 的名台词`}
                className="cursor-pointer rounded-full transition-transform hover:scale-[1.03] focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:outline-none active:scale-95"
              >
                {avatarFrame}
              </button>
            ) : (
              avatarFrame
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                className="text-2xl font-extrabold tracking-tight sm:text-3xl"
                style={{ color: 'var(--text-primary)' }}
              >
                {profile.nickname}
              </h2>
              <span
                className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold text-white shadow-xs"
                style={{ backgroundColor: 'var(--accent)' }}
                data-testid="otaku-age-badge"
              >
                <CalendarHeart className="h-3.5 w-3.5" />
                <span>
                  {profile.otakuSinceYear} 入宅 · 宅龄 {otakuAge} 年
                </span>
              </span>
            </div>

            {profile.bio && (
              <p
                className="max-w-2xl text-sm leading-relaxed"
                style={{ color: 'var(--text-secondary)' }}
              >
                {profile.bio}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {favoriteVoiceActors.map((va) => (
                <span
                  key={va.id}
                  className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold shadow-2xs"
                  style={{
                    borderColor: 'var(--accent)',
                    color: 'var(--text-primary)',
                    backgroundColor: 'var(--bg-surface-hover)',
                  }}
                  title={
                    va.representativeRoles?.length
                      ? `代表作：${va.representativeRoles.join(' / ')}`
                      : va.note
                  }
                >
                  <Mic2 className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
                  <span>声优控 · {va.name}</span>
                </span>
              ))}

              {profile.tags?.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <Sparkles className="h-3 w-3 opacity-75" />
                  <span>{tag}</span>
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div
        className={`relative grid gap-2.5 ${
          isCompact ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-4'
        }`}
      >
        {stats.map(({ label, value, icon: Icon }) => (
          <div
            key={label}
            className="flex items-center gap-3 rounded-2xl border px-3.5 py-2.5 transition-colors"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface-hover)',
            }}
          >
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--accent) 14%, transparent)',
                color: 'var(--accent)',
              }}
              aria-hidden="true"
            >
              <Icon className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <div
                className="text-lg leading-tight font-extrabold tabular-nums"
                style={{ color: 'var(--text-primary)' }}
              >
                {value}
              </div>
              <div className="truncate text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                {label}
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
