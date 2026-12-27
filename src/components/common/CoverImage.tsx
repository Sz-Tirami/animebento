import { useMemo, useState } from 'react';
import type { CoverFitMode } from '../../types/schema';
import {
  normalizeBangumiImageUrl,
  resolveCoverSrc,
  type BangumiImageWidth,
} from '../../services/bangumi';
import { useOptionalImageProxyPrefix } from '../../store/useAppStore';
import { isSafeImageUrl } from '../../utils/imageCompress';

export type { BangumiImageWidth };

export interface CoverImageProps {
  src?: string;
  alt: string;
  title?: string;
  subtitle?: string;
  width?: BangumiImageWidth;
  coverFit?: CoverFitMode;
  className?: string;
  imgClassName?: string;
  fallbackClassName?: string;
  aspectRatio?: string;
  shape?: 'rect' | 'rounded' | 'circle';
  showTitleOnFallback?: boolean;
  imageProxyPrefix?: string;
}

const COVER_FIT_CLASS_MAP: Record<CoverFitMode, string> = {
  'cover-top': 'object-cover object-top',
  'cover-center': 'object-cover object-center',
  contain: 'object-contain',
};

interface FallbackPalette {
  background: string;
  foreground: string;
  badgeBg: string;
}

const FALLBACK_PALETTES: readonly FallbackPalette[] = [
  {
    background: 'linear-gradient(135deg, #ffe4e6 0%, #fecdd3 48%, #e0e7ff 100%)',
    foreground: '#881337',
    badgeBg: 'rgba(255, 255, 255, 0.58)',
  },
  {
    background: 'linear-gradient(135deg, #e0f2fe 0%, #bae6fd 50%, #ddd6fe 100%)',
    foreground: '#0c4a6e',
    badgeBg: 'rgba(255, 255, 255, 0.6)',
  },
  {
    background: 'linear-gradient(135deg, #fef3c7 0%, #fde68a 48%, #fed7aa 100%)',
    foreground: '#78350f',
    badgeBg: 'rgba(255, 255, 255, 0.58)',
  },
  {
    background: 'linear-gradient(135deg, #dcfce7 0%, #bbf7d0 50%, #a5f3fc 100%)',
    foreground: '#14532d',
    badgeBg: 'rgba(255, 255, 255, 0.58)',
  },
  {
    background: 'linear-gradient(135deg, #f3e8ff 0%, #e9d5ff 50%, #fbcfe8 100%)',
    foreground: '#581c87',
    badgeBg: 'rgba(255, 255, 255, 0.6)',
  },
  {
    background: 'linear-gradient(135deg, #ffedd5 0%, #fed7aa 48%, #fecaca 100%)',
    foreground: '#7c2d12',
    badgeBg: 'rgba(255, 255, 255, 0.6)',
  },
  {
    background: 'linear-gradient(135deg, #e0e7ff 0%, #c7d2fe 50%, #fce7f3 100%)',
    foreground: '#312e81',
    badgeBg: 'rgba(255, 255, 255, 0.62)',
  },
  {
    background: 'linear-gradient(135deg, #ccfbf1 0%, #99f6e4 50%, #bfdbfe 100%)',
    foreground: '#134e4a',
    badgeBg: 'rgba(255, 255, 255, 0.6)',
  },
] as const;

function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function getDeterministicPalette(seed: string): FallbackPalette {
  const index = hashString(seed.trim() || 'AnimeBento') % FALLBACK_PALETTES.length;
  return FALLBACK_PALETTES[index] ?? FALLBACK_PALETTES[0];
}

export function normalizeCoverUrl(rawUrl: string, width: BangumiImageWidth = 400): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (/^public\//i.test(trimmed)) {
    return `./${trimmed.slice('public/'.length)}`;
  }
  return normalizeBangumiImageUrl(trimmed, width);
}

function getInitialGlyph(text: string): string {
  const cleaned = text.trim();
  if (!cleaned) return 'AB';
  const chars = Array.from(cleaned);
  return chars.slice(0, 2).join('').toUpperCase();
}

export function CoverImage({
  src,
  alt,
  title,
  subtitle,
  width = 400,
  coverFit = 'cover-center',
  className = '',
  imgClassName = '',
  fallbackClassName = '',
  aspectRatio,
  shape = 'rounded',
  showTitleOnFallback = true,
  imageProxyPrefix,
}: CoverImageProps) {
  const ctxProxyPrefix = useOptionalImageProxyPrefix();
  const effectiveProxyPrefix = imageProxyPrefix ?? ctxProxyPrefix;
  const [fallbackSrcKey, setFallbackSrcKey] = useState<string | null>(null);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  const { directUrl, proxiedUrl } = useMemo(() => {
    if (!src || !isSafeImageUrl(src)) return { directUrl: '', proxiedUrl: '' };
    const normalized = normalizeCoverUrl(src, width);
    if (!isSafeImageUrl(normalized)) return { directUrl: '', proxiedUrl: '' };
    return {
      directUrl: normalized,
      proxiedUrl: resolveCoverSrc(normalized, width, effectiveProxyPrefix),
    };
  }, [src, width, effectiveProxyPrefix]);

  const isProxied = Boolean(directUrl) && proxiedUrl !== directUrl;
  const requestKey = `${proxiedUrl}|${directUrl}`;
  const usingFallback = isProxied && fallbackSrcKey === requestKey;
  const resolvedUrl = usingFallback ? directUrl : proxiedUrl;
  const isHttpUrl = /^https?:\/\//i.test(resolvedUrl);
  const showImage = Boolean(resolvedUrl) && failedUrl !== resolvedUrl;

  const handleImgError = () => {
    if (isProxied && !usingFallback) {
      setFallbackSrcKey(requestKey);
      return;
    }
    setFailedUrl(resolvedUrl);
  };

  const shapeClass =
    shape === 'circle' ? 'rounded-full' : shape === 'rounded' ? 'rounded-xl' : 'rounded-none';
  const fitClass = COVER_FIT_CLASS_MAP[coverFit] ?? COVER_FIT_CLASS_MAP['cover-center'];

  const displayTitle = title ?? alt;
  const palette = useMemo(() => getDeterministicPalette(displayTitle), [displayTitle]);

  return (
    <div
      className={`relative overflow-hidden ${shapeClass} ${className}`}
      style={aspectRatio ? { aspectRatio } : undefined}
    >
      {showImage ? (
        <img
          src={resolvedUrl}
          alt={alt}
          crossOrigin={isHttpUrl ? 'anonymous' : undefined}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={handleImgError}
          className={`h-full w-full ${fitClass} ${imgClassName}`}
        />
      ) : (
        <div
          role="img"
          aria-label={alt}
          data-testid="cover-fallback"
          className={`flex h-full w-full flex-col items-center justify-center p-2 text-center select-none ${fallbackClassName}`}
          style={{
            background: palette.background,
            color: palette.foreground,
          }}
        >
          <span
            className={`flex items-center justify-center font-bold tracking-tight ${
              shape === 'circle'
                ? 'h-full w-full text-sm'
                : 'mb-1.5 rounded-lg px-2 py-0.5 text-lg leading-none shadow-xs'
            }`}
            style={
              shape === 'circle'
                ? undefined
                : {
                    backgroundColor: palette.badgeBg,
                  }
            }
          >
            {getInitialGlyph(displayTitle)}
          </span>
          {showTitleOnFallback && shape !== 'circle' && (
            <>
              <span className="line-clamp-2 text-[11px] leading-tight font-semibold">
                {displayTitle}
              </span>
              {subtitle && (
                <span className="mt-0.5 line-clamp-1 text-[10px] opacity-75">{subtitle}</span>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
