import type {
  AnimeBentoData,
  AnimeEntity,
  AnimeTierGroup,
  CharacterEntity,
  CharacterSectionGroup,
  VoiceActorEntity,
} from '../types/schema';
import { normalizeBangumiImageUrl, resolveCoverSrc } from '../services/bangumi';
import { isSafeImageUrl } from './imageCompress';
import { MAX_CANVAS_PIXELS, computeSafeCanvasScale } from './rankingCanvasExport';

export const POSTER_LOGICAL_WIDTH = 1080;
export const POSTER_MAX_TOP_ANIME = 12;
export const POSTER_ANIME_COLUMNS = 4;
export const POSTER_MAX_CHARACTERS = 8;
export const POSTER_FILENAME = 'animebento-profile.png';

const DEFAULT_IMAGE_TIMEOUT_MS = 5000;
const CARD_RADIUS = 28;
const OUTER_PAD_X = 36;
const OUTER_PAD_TOP = 36;
const OUTER_PAD_BOTTOM = 30;
const SECTION_GAP = 26;
const SECTION_PAD_X = 28;
const SECTION_PAD_Y = 26;
const CONTENT_WIDTH = POSTER_LOGICAL_WIDTH - OUTER_PAD_X * 2;
const INNER_WIDTH = CONTENT_WIDTH - SECTION_PAD_X * 2;

const HERO_AVATAR_SIZE = 124;
const HERO_STAT_HEIGHT = 82;
const HERO_STAT_GAP = 14;

const ANIME_HEADER_HEIGHT = 48;
const ANIME_CARD_GAP = 18;
const ANIME_CARD_WIDTH = Math.floor(
  (INNER_WIDTH - ANIME_CARD_GAP * (POSTER_ANIME_COLUMNS - 1)) / POSTER_ANIME_COLUMNS,
);
const ANIME_COVER_HEIGHT = Math.round(ANIME_CARD_WIDTH * 1.32);
const ANIME_TITLE_BAR_HEIGHT = 64;
const ANIME_CARD_HEIGHT = ANIME_COVER_HEIGHT + ANIME_TITLE_BAR_HEIGHT;
const ANIME_EMPTY_HEIGHT = 96;

const CHAR_HEADER_HEIGHT = 48;
const CHAR_BADGE_DIAMETER = 96;
const CHAR_LABEL_HEIGHT = 46;
const CHAR_EMPTY_HEIGHT = 92;

const FOOTER_HEIGHT = 56;

const FONT_STACK =
  "'Inter', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', system-ui, sans-serif";

const FALLBACK_BG_LIGHT = ['#ffe4e6', '#e0f2fe', '#fef3c7', '#dcfce7', '#f3e8ff', '#ffedd5'];
const FALLBACK_BG_DARK = ['#3f1d2e', '#1e3a5f', '#422006', '#14332a', '#2e1b4d', '#431e14'];

export interface BentoPosterExportOptions {
  desiredScale?: number;
  imageTimeoutMs?: number;
  imageProxyPrefix?: string;
  themeMode?: 'light' | 'dark';
  exportDate?: string;
  fetchImpl?: typeof fetch;
}

export interface PosterAnimeCardItem {
  id: string;
  name: string;
  coverUrl?: string;
  review?: string;
  remark?: string;
  badgeText?: string;
  coverFit?: AnimeEntity['coverFit'];
}

export interface PosterCharacterBadgeItem {
  id: string;
  name: string;
  sourceWork?: string;
  coverUrl?: string;
  coverFit?: CharacterEntity['coverFit'];
}

export interface PosterStatItem {
  label: string;
  value: number;
}

export interface BentoPosterLayout {
  logicalWidth: number;
  logicalHeight: number;
  contentX: number;
  contentWidth: number;
  hero: {
    y: number;
    height: number;
    otakuAge: number;
    bioLines: number;
    chipRowCount: number;
    favoriteVoiceActors: VoiceActorEntity[];
    tags: string[];
    stats: PosterStatItem[];
  };
  topAnime: {
    y: number;
    height: number;
    tier: AnimeTierGroup | null;
    items: PosterAnimeCardItem[];
    totalCount: number;
    overflowCount: number;
    rows: number;
    cardWidth: number;
    cardHeight: number;
    coverHeight: number;
    gap: number;
    gridOffsetX: number;
  };
  characters: {
    y: number;
    height: number;
    section: CharacterSectionGroup | null;
    items: PosterCharacterBadgeItem[];
    totalCount: number;
    overflowCount: number;
    badgeDiameter: number;
  };
  footer: {
    y: number;
    height: number;
  };
}

export interface CropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

interface PosterPalette {
  bgStart: string;
  bgMid: string;
  bgEnd: string;
  dotColor: string;
  surface: string;
  surfaceSoft: string;
  innerHighlight: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentSoft: string;
  accentBorder: string;
}

/**
 * 纯数学 cover 裁切矩形计算：
 * - `alignTop = true` 时执行顶部对齐保头裁切（竖图 `sy = 0`，避免切掉人物头部）；
 * - `alignTop = false` 时执行居中裁切。
 */
export function computeCoverCropRect(
  srcWidth: number,
  srcHeight: number,
  dstWidth: number,
  dstHeight: number,
  alignTop: boolean,
): CropRect {
  const safeSrcW = Math.max(1, srcWidth);
  const safeSrcH = Math.max(1, srcHeight);
  const safeDstW = Math.max(1, dstWidth);
  const safeDstH = Math.max(1, dstHeight);

  const srcRatio = safeSrcW / safeSrcH;
  const dstRatio = safeDstW / safeDstH;

  if (srcRatio > dstRatio) {
    const sw = safeSrcH * dstRatio;
    const sx = (safeSrcW - sw) / 2;
    return { sx, sy: 0, sw, sh: safeSrcH };
  }

  const sh = safeSrcW / dstRatio;
  const sy = alignTop ? 0 : (safeSrcH - sh) / 2;
  return { sx: 0, sy, sw: safeSrcW, sh };
}

function estimateBioLines(bio: string): number {
  const trimmed = bio.trim();
  if (!trimmed) return 0;
  // 按中文等宽字符 conservatively 估算每行约 36 字，最多展示 3 行
  const roughUnits = Array.from(trimmed).reduce(
    (sum, ch) => sum + (ch.charCodeAt(0) > 127 ? 1 : 0.55),
    0,
  );
  return Math.min(3, Math.max(1, Math.ceil(roughUnits / 36)));
}

function estimateChipRows(vaCount: number, tagCount: number): number {
  const total = vaCount + tagCount;
  if (total === 0) return 0;
  return Math.min(3, Math.ceil(total / 5));
}

function collectPosterStats(data: AnimeBentoData): {
  stats: PosterStatItem[];
  topTier: AnimeTierGroup | null;
} {
  const watchedIds = new Set<string>();
  for (const tier of data.animeTierWall.tiers) {
    for (const entry of tier.entries) {
      watchedIds.add(entry.animeId);
    }
  }
  for (const entry of data.watchStatus.watching) {
    watchedIds.add(entry.animeId);
  }

  const topTier = data.animeTierWall.tiers[0] ?? null;
  const topTierIds = new Set((topTier?.entries ?? []).map((entry) => entry.animeId));

  const charIds = new Set<string>();
  for (const section of data.characterWall.sections) {
    for (const entry of section.entries) {
      charIds.add(entry.characterId);
    }
  }

  return {
    topTier,
    stats: [
      { label: '总阅番', value: watchedIds.size },
      { label: topTier ? `最高档数 (${topTier.label})` : '最高档数', value: topTierIds.size },
      { label: '在看', value: data.watchStatus.watching.length },
      { label: '本命角色', value: charIds.size },
    ],
  };
}

/**
 * 纯函数计算 Bento 主页概览海报的逻辑尺寸与四大分区布局（便于无 DOM 单元测试）。
 */
export function computeBentoPosterLayout(
  data: AnimeBentoData,
  currentYear = new Date().getFullYear(),
): BentoPosterLayout {
  const otakuAge = Math.max(1, currentYear - (data.profile.otakuSinceYear || currentYear));
  const favoriteVoiceActors = data.profile.favoriteVoiceActorIds
    .map((id) => data.catalog.voiceActors[id])
    .filter((va): va is VoiceActorEntity => Boolean(va));
  const tags = (data.profile.tags ?? []).map((tag) => tag.trim()).filter(Boolean).slice(0, 8);
  const { stats, topTier } = collectPosterStats(data);

  const bioLines = estimateBioLines(data.profile.bio || '');
  const chipRowCount = estimateChipRows(favoriteVoiceActors.length, tags.length);

  const heroHeaderContentHeight = Math.max(
    HERO_AVATAR_SIZE,
    54 + (bioLines > 0 ? bioLines * 24 + 10 : 0) + (chipRowCount > 0 ? chipRowCount * 32 + 8 : 0),
  );
  const heroHeight = SECTION_PAD_Y * 2 + heroHeaderContentHeight + 24 + HERO_STAT_HEIGHT;

  // 最高档精选番剧区：固定取 animeTierWall.tiers[0]，最多展示 12 部（4 列）
  const rawTopEntries = topTier?.entries ?? [];
  const validTopItems: PosterAnimeCardItem[] = [];
  const seenAnime = new Set<string>();
  for (const entry of rawTopEntries) {
    if (seenAnime.has(entry.animeId)) continue;
    seenAnime.add(entry.animeId);
    const entity = data.catalog.anime[entry.animeId];
    if (!entity) continue;
    validTopItems.push({
      id: entity.id,
      name: entity.name,
      coverUrl: entity.coverUrl,
      review: entry.review?.trim() || undefined,
      remark: entry.remark?.trim() || undefined,
      badgeText: entity.customBadge?.trim() || entity.mediaFormat || undefined,
      coverFit: entity.coverFit,
    });
  }
  const topAnimeItems = validTopItems.slice(0, POSTER_MAX_TOP_ANIME);
  const topAnimeOverflow = Math.max(0, validTopItems.length - POSTER_MAX_TOP_ANIME);
  const animeRows =
    topAnimeItems.length === 0 ? 0 : Math.ceil(topAnimeItems.length / POSTER_ANIME_COLUMNS);
  const animeGridBodyHeight =
    animeRows === 0
      ? ANIME_EMPTY_HEIGHT
      : animeRows * ANIME_CARD_HEIGHT + (animeRows - 1) * ANIME_CARD_GAP;
  const topAnimeHeight = SECTION_PAD_Y * 2 + ANIME_HEADER_HEIGHT + 14 + animeGridBodyHeight;
  const usedGridWidth =
    POSTER_ANIME_COLUMNS * ANIME_CARD_WIDTH + (POSTER_ANIME_COLUMNS - 1) * ANIME_CARD_GAP;
  const gridOffsetX = OUTER_PAD_X + SECTION_PAD_X + Math.floor((INNER_WIDTH - usedGridWidth) / 2);

  // 本命角色徽章带：固定取 characterWall.sections[0]，最多展示 8 位圆形吧唧
  const topSection = data.characterWall.sections[0] ?? null;
  const validCharItems: PosterCharacterBadgeItem[] = [];
  const seenChars = new Set<string>();
  for (const entry of topSection?.entries ?? []) {
    if (seenChars.has(entry.characterId)) continue;
    seenChars.add(entry.characterId);
    const entity = data.catalog.characters[entry.characterId];
    if (!entity) continue;
    validCharItems.push({
      id: entity.id,
      name: entity.name,
      sourceWork: entity.sourceWork?.trim() || undefined,
      coverUrl: entity.coverUrl,
      coverFit: entity.coverFit,
    });
  }
  const charItems = validCharItems.slice(0, POSTER_MAX_CHARACTERS);
  const charOverflow = Math.max(0, validCharItems.length - POSTER_MAX_CHARACTERS);
  const charBodyHeight =
    charItems.length === 0 ? CHAR_EMPTY_HEIGHT : CHAR_BADGE_DIAMETER + 14 + CHAR_LABEL_HEIGHT;
  const charactersHeight = SECTION_PAD_Y * 2 + CHAR_HEADER_HEIGHT + 16 + charBodyHeight;

  const heroY = OUTER_PAD_TOP;
  const topAnimeY = heroY + heroHeight + SECTION_GAP;
  const charactersY = topAnimeY + topAnimeHeight + SECTION_GAP;
  const footerY = charactersY + charactersHeight + SECTION_GAP;
  const logicalHeight = footerY + FOOTER_HEIGHT + OUTER_PAD_BOTTOM;

  return {
    logicalWidth: POSTER_LOGICAL_WIDTH,
    logicalHeight,
    contentX: OUTER_PAD_X,
    contentWidth: CONTENT_WIDTH,
    hero: {
      y: heroY,
      height: heroHeight,
      otakuAge,
      bioLines,
      chipRowCount,
      favoriteVoiceActors,
      tags,
      stats,
    },
    topAnime: {
      y: topAnimeY,
      height: topAnimeHeight,
      tier: topTier,
      items: topAnimeItems,
      totalCount: validTopItems.length,
      overflowCount: topAnimeOverflow,
      rows: animeRows,
      cardWidth: ANIME_CARD_WIDTH,
      cardHeight: ANIME_CARD_HEIGHT,
      coverHeight: ANIME_COVER_HEIGHT,
      gap: ANIME_CARD_GAP,
      gridOffsetX,
    },
    characters: {
      y: charactersY,
      height: charactersHeight,
      section: topSection,
      items: charItems,
      totalCount: validCharItems.length,
      overflowCount: charOverflow,
      badgeDiameter: CHAR_BADGE_DIAMETER,
    },
    footer: {
      y: footerY,
      height: FOOTER_HEIGHT,
    },
  };
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  const trimmed = text.trim();
  if (!trimmed) return '';
  if (ctx.measureText(trimmed).width <= maxWidth) return trimmed;
  const chars = Array.from(trimmed);
  let result = '';
  for (const ch of chars) {
    const next = result + ch;
    if (ctx.measureText(`${next}…`).width > maxWidth) {
      return result ? `${result}…` : '…';
    }
    result = next;
  }
  return result;
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const chars = Array.from(text.trim());
  if (chars.length === 0 || maxLines <= 0) return [];

  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];
    const candidate = current + ch;
    if (ctx.measureText(candidate).width <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      if (lines.length === maxLines - 1) {
        const rest = chars.slice(i).join('');
        lines.push(truncateText(ctx, rest, maxWidth));
        return lines;
      }
      current = ch;
    }
  }

  if (current) {
    lines.push(truncateText(ctx, current, maxWidth));
  }
  return lines;
}

function hashSeed(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function isSafeAccentHex(color?: string): string {
  const trimmed = color?.trim();
  if (trimmed && /^#[0-9a-fA-F]{6}$/.test(trimmed)) {
    return trimmed;
  }
  if (trimmed && /^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`;
  }
  return '#e11d48';
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = isSafeAccentHex(hex).slice(1);
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function drawCroppedImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  width: number,
  height: number,
  alignTop: boolean,
): void {
  const srcW = img.naturalWidth || img.width || width;
  const srcH = img.naturalHeight || img.height || height;
  if (srcW <= 0 || srcH <= 0) return;

  const { sx, sy, sw, sh } = computeCoverCropRect(srcW, srcH, width, height, alignTop);
  ctx.drawImage(img, sx, sy, sw, sh, x, y, width, height);
}

function loadHtmlImage(src: string, timeoutMs: number): Promise<HTMLImageElement> {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    let settled = false;

    const timer = globalThis.setTimeout(() => {
      if (settled) return;
      settled = true;
      img.onload = null;
      img.onerror = null;
      reject(new Error('图片解码超时'));
    }, timeoutMs);

    img.onload = () => {
      if (settled) return;
      settled = true;
      globalThis.clearTimeout(timer);
      resolve(img);
    };

    img.onerror = () => {
      if (settled) return;
      settled = true;
      globalThis.clearTimeout(timer);
      reject(new Error('图片解码失败'));
    };

    img.src = src;
  });
}

async function fetchImageAsObjectUrl(
  url: string,
  timeoutMs: number,
  fetchImpl: typeof fetch,
): Promise<string> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  try {
    const init: RequestInit = {
      signal: controller.signal,
      ...(/^https?:\/\//i.test(url) ? { mode: 'cors' } : {}),
    };
    const res = await fetchImpl(url, init);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  } finally {
    globalThis.clearTimeout(timer);
  }
}

interface ImagePreloadEntry {
  key: string;
  url?: string;
}

async function preloadPosterImages(
  entries: ImagePreloadEntry[],
  options: BentoPosterExportOptions,
): Promise<{
  images: Map<string, HTMLImageElement>;
  objectUrls: string[];
}> {
  const images = new Map<string, HTMLImageElement>();
  const objectUrls: string[] = [];
  const timeoutMs = options.imageTimeoutMs ?? DEFAULT_IMAGE_TIMEOUT_MS;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const proxyPrefix = options.imageProxyPrefix?.trim() || undefined;

  await Promise.all(
    entries.map(async ({ key, url }) => {
      const rawUrl = url?.trim();
      if (!rawUrl || !isSafeImageUrl(rawUrl)) return;

      if (/^data:image\//i.test(rawUrl)) {
        try {
          const img = await loadHtmlImage(rawUrl, timeoutMs);
          images.set(key, img);
        } catch {
          // 单图解码失败静默降级为文字兜底卡
        }
        return;
      }

      const resolvedUrl = resolveCoverSrc(rawUrl, 400, proxyPrefix);
      const fallbackDirectUrl = normalizeBangumiImageUrl(rawUrl, 400);
      const candidates = [resolvedUrl];
      if (fallbackDirectUrl && fallbackDirectUrl !== resolvedUrl) {
        candidates.push(fallbackDirectUrl);
      }

      for (const candidate of candidates) {
        try {
          const objectUrl = await fetchImageAsObjectUrl(candidate, timeoutMs, fetchImpl);
          objectUrls.push(objectUrl);
          const img = await loadHtmlImage(objectUrl, timeoutMs);
          images.set(key, img);
          return;
        } catch {
          // 单图失败静默尝试下一个候选或降级为兜底卡
        }
      }
    }),
  );

  return { images, objectUrls };
}

function getPosterPalette(isDark: boolean, accent: string): PosterPalette {
  if (isDark) {
    return {
      bgStart: '#0b1120',
      bgMid: '#131834',
      bgEnd: '#1e1b4b',
      dotColor: 'rgba(148, 163, 184, 0.14)',
      surface: 'rgba(22, 32, 54, 0.74)',
      surfaceSoft: 'rgba(15, 23, 42, 0.62)',
      innerHighlight: 'rgba(255, 255, 255, 0.06)',
      border: 'rgba(148, 163, 184, 0.24)',
      textPrimary: '#f8fafc',
      textSecondary: '#cbd5e1',
      textMuted: '#94a3b8',
      accent,
      accentSoft: hexToRgba(accent, 0.2),
      accentBorder: hexToRgba(accent, 0.55),
    };
  }
  return {
    bgStart: '#f8fafc',
    bgMid: '#f1f5ff',
    bgEnd: '#fdf2f8',
    dotColor: 'rgba(100, 116, 139, 0.14)',
    surface: 'rgba(255, 255, 255, 0.78)',
    surfaceSoft: 'rgba(248, 250, 252, 0.84)',
    innerHighlight: 'rgba(255, 255, 255, 0.92)',
    border: 'rgba(15, 23, 42, 0.09)',
    textPrimary: '#0f172a',
    textSecondary: '#475569',
    textMuted: '#64748b',
    accent,
    accentSoft: hexToRgba(accent, 0.12),
    accentBorder: hexToRgba(accent, 0.42),
  };
}

function drawSubtleDotMatrix(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  color: string,
): void {
  const step = 32;
  const r = 1.2;
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let y = 16; y < height; y += step) {
    for (let x = 16; x < width; x += step) {
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, Math.PI * 2);
    }
  }
  ctx.fill();
  ctx.restore();
}

function drawAmbientOrb(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  color: string,
): void {
  ctx.save();
  if (typeof ctx.createRadialGradient === 'function') {
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    grad.addColorStop(0, color);
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = color;
  }
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawGlassCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
  palette: PosterPalette,
  isDark: boolean,
): void {
  ctx.save();
  ctx.shadowColor = isDark ? 'rgba(0, 0, 0, 0.36)' : 'rgba(15, 23, 42, 0.08)';
  ctx.shadowBlur = isDark ? 28 : 24;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 10;
  drawRoundedRectPath(ctx, x, y, width, height, radius);
  ctx.fillStyle = palette.surface;
  ctx.fill();
  ctx.restore();

  // 1px 细描边
  ctx.save();
  drawRoundedRectPath(ctx, x, y, width, height, radius);
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  // 内缘微弱高光
  if (width > 4 && height > 4) {
    drawRoundedRectPath(ctx, x + 1, y + 1, width - 2, height - 2, Math.max(0, radius - 1));
    ctx.strokeStyle = palette.innerHighlight;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.restore();
}

function drawPill(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  height: number,
  options: {
    fill: string;
    stroke?: string;
    textColor: string;
    font: string;
    padX?: number;
  },
): number {
  const padX = options.padX ?? 12;
  ctx.font = options.font;
  const textWidth = ctx.measureText(text).width;
  const pillWidth = Math.ceil(textWidth + padX * 2);

  drawRoundedRectPath(ctx, x, y, pillWidth, height, height / 2);
  ctx.fillStyle = options.fill;
  ctx.fill();
  if (options.stroke) {
    ctx.strokeStyle = options.stroke;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  ctx.fillStyle = options.textColor;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + padX, y + height / 2 + 0.5);

  return pillWidth;
}

/**
 * 纯原生 HTML5 Canvas 2D 渲染精致 Bento 卡片风个人主页分享海报（固定逻辑宽 1080px，严守 16M 像素上限）。
 */
export async function renderBentoPosterToCanvas(
  data: AnimeBentoData,
  options: BentoPosterExportOptions = {},
): Promise<HTMLCanvasElement> {
  const exportDate = options.exportDate ?? new Date().toISOString().slice(0, 10);
  const currentYear = Number.parseInt(exportDate.slice(0, 4), 10) || new Date().getFullYear();
  const layout = computeBentoPosterLayout(data, currentYear);

  const safeScale = computeSafeCanvasScale(
    layout.logicalWidth,
    layout.logicalHeight,
    options.desiredScale ?? 2,
  );
  const pixelWidth = Math.round(layout.logicalWidth * safeScale);
  const pixelHeight = Math.round(layout.logicalHeight * safeScale);

  if (pixelWidth * pixelHeight > MAX_CANVAS_PIXELS) {
    throw new Error(
      `海报尺寸超出浏览器安全像素上限（${pixelWidth}×${pixelHeight}），请减少展示条目后重试。`,
    );
  }

  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // 忽略字体就绪异常，继续使用系统字体回退
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = pixelWidth;
  canvas.height = pixelHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('当前浏览器不支持 Canvas 2D 渲染，无法导出主页海报');
  }

  const preloadEntries: ImagePreloadEntry[] = [];
  if (data.profile.avatarUrl) {
    preloadEntries.push({ key: 'avatar', url: data.profile.avatarUrl });
  }
  for (const item of layout.topAnime.items) {
    if (item.coverUrl) {
      preloadEntries.push({ key: `anime:${item.id}`, url: item.coverUrl });
    }
  }
  for (const item of layout.characters.items) {
    if (item.coverUrl) {
      preloadEntries.push({ key: `char:${item.id}`, url: item.coverUrl });
    }
  }

  const { images, objectUrls } = await preloadPosterImages(preloadEntries, {
    ...options,
    imageProxyPrefix: options.imageProxyPrefix ?? data.meta.imageProxyPrefix,
  });

  try {
    ctx.scale(safeScale, safeScale);
    const isDark = (options.themeMode ?? data.theme.mode) === 'dark';
    const accent = isSafeAccentHex(data.theme.accentColor);
    const palette = getPosterPalette(isDark, accent);

    // 柔和浅/深渐变背景
    const bgGradient = ctx.createLinearGradient(0, 0, layout.logicalWidth, layout.logicalHeight);
    bgGradient.addColorStop(0, palette.bgStart);
    bgGradient.addColorStop(0.52, palette.bgMid);
    bgGradient.addColorStop(1, palette.bgEnd);
    ctx.fillStyle = bgGradient;
    ctx.fillRect(0, 0, layout.logicalWidth, layout.logicalHeight);

    // 微弱点阵氛围与光晕
    drawSubtleDotMatrix(ctx, layout.logicalWidth, layout.logicalHeight, palette.dotColor);
    drawAmbientOrb(ctx, layout.logicalWidth - 110, 90, 320, hexToRgba(accent, isDark ? 0.22 : 0.14));
    drawAmbientOrb(
      ctx,
      110,
      Math.max(460, layout.logicalHeight * 0.56),
      290,
      isDark ? 'rgba(99, 102, 241, 0.16)' : 'rgba(99, 102, 241, 0.11)',
    );
    drawAmbientOrb(
      ctx,
      layout.logicalWidth - 140,
      layout.logicalHeight - 120,
      260,
      hexToRgba(accent, isDark ? 0.12 : 0.08),
    );

    // ==================== 1. Hero 名片卡 ====================
    const heroX = layout.contentX;
    const heroY = layout.hero.y;
    const heroW = layout.contentWidth;
    const heroH = layout.hero.height;

    drawGlassCard(ctx, heroX, heroY, heroW, heroH, CARD_RADIUS, palette, isDark);

    // 顶部细强调渐变条
    ctx.save();
    drawRoundedRectPath(ctx, heroX, heroY, heroW, heroH, CARD_RADIUS);
    ctx.clip();
    const topBarGrad = ctx.createLinearGradient(heroX, heroY, heroX + heroW, heroY);
    topBarGrad.addColorStop(0, accent);
    topBarGrad.addColorStop(0.65, hexToRgba(accent, 0.65));
    topBarGrad.addColorStop(1, isDark ? 'rgba(99, 102, 241, 0.45)' : 'rgba(99, 102, 241, 0.28)');
    ctx.fillStyle = topBarGrad;
    ctx.fillRect(heroX, heroY, heroW, 5);
    ctx.restore();

    // 头像圆框
    const avatarCx = heroX + SECTION_PAD_X + HERO_AVATAR_SIZE / 2;
    const avatarCy = heroY + SECTION_PAD_Y + HERO_AVATAR_SIZE / 2 + 4;
    const avatarR = HERO_AVATAR_SIZE / 2;

    ctx.save();
    ctx.beginPath();
    ctx.arc(avatarCx, avatarCy, avatarR + 5, 0, Math.PI * 2);
    ctx.fillStyle = palette.accentSoft;
    ctx.fill();
    ctx.strokeStyle = hexToRgba(accent, 0.8);
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.restore();

    const avatarImg = images.get('avatar');
    ctx.save();
    ctx.beginPath();
    ctx.arc(avatarCx, avatarCy, avatarR, 0, Math.PI * 2);
    ctx.clip();
    if (avatarImg) {
      drawCroppedImage(
        ctx,
        avatarImg,
        avatarCx - avatarR,
        avatarCy - avatarR,
        HERO_AVATAR_SIZE,
        HERO_AVATAR_SIZE,
        true,
      );
    } else {
      const fallbackList = isDark ? FALLBACK_BG_DARK : FALLBACK_BG_LIGHT;
      ctx.fillStyle = fallbackList[hashSeed(data.profile.nickname) % fallbackList.length];
      ctx.fillRect(avatarCx - avatarR, avatarCy - avatarR, HERO_AVATAR_SIZE, HERO_AVATAR_SIZE);
      const initial = Array.from(data.profile.nickname.trim())[0]?.toUpperCase() || 'A';
      ctx.fillStyle = palette.textPrimary;
      ctx.font = `800 46px ${FONT_STACK}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(initial, avatarCx, avatarCy + 2);
    }
    ctx.restore();

    // 昵称 + 宅龄徽章
    const infoX = heroX + SECTION_PAD_X + HERO_AVATAR_SIZE + 28;
    const infoMaxW = heroW - SECTION_PAD_X * 2 - HERO_AVATAR_SIZE - 28;
    let infoCursorY = heroY + SECTION_PAD_Y + 6;

    const nicknameFont = `800 34px ${FONT_STACK}`;
    const badgeLabel = `${data.profile.otakuSinceYear} 入宅 · 宅龄 ${layout.hero.otakuAge} 年`;
    ctx.font = `700 14px ${FONT_STACK}`;
    const badgeEstW = ctx.measureText(badgeLabel).width + 26;
    ctx.font = nicknameFont;
    ctx.fillStyle = palette.textPrimary;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const nicknameText = truncateText(
      ctx,
      data.profile.nickname || '二次元同好',
      infoMaxW - badgeEstW - 18,
    );
    ctx.fillText(nicknameText, infoX, infoCursorY);
    const nickW = ctx.measureText(nicknameText).width;

    drawPill(
      ctx,
      badgeLabel,
      Math.min(infoX + nickW + 16, infoX + infoMaxW - badgeEstW),
      infoCursorY + 6,
      28,
      {
        fill: accent,
        textColor: '#ffffff',
        font: `700 14px ${FONT_STACK}`,
        padX: 13,
      },
    );
    infoCursorY += 48;

    // 个人简介
    if (data.profile.bio?.trim()) {
      ctx.font = `500 16px ${FONT_STACK}`;
      ctx.fillStyle = palette.textSecondary;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      const bioLines = wrapTextLines(ctx, data.profile.bio, infoMaxW, 3);
      bioLines.forEach((line, idx) => {
        ctx.fillText(line, infoX, infoCursorY + idx * 24);
      });
      infoCursorY += bioLines.length * 24 + 10;
    }

    // 声优与个人标签胶囊
    const chipItems: Array<{ label: string; highlight: boolean }> = [
      ...layout.hero.favoriteVoiceActors.map((va) => ({
        label: `声优控 · ${va.name}`,
        highlight: true,
      })),
      ...layout.hero.tags.map((tag) => ({
        label: tag,
        highlight: false,
      })),
    ];

    if (chipItems.length > 0) {
      let chipX = infoX;
      let chipY = infoCursorY;
      let rowsUsed = 1;
      const chipHeight = 26;
      const chipGap = 8;

      for (const chip of chipItems) {
        const font = chip.highlight ? `700 13px ${FONT_STACK}` : `500 13px ${FONT_STACK}`;
        ctx.font = font;
        const text = truncateText(ctx, chip.label, 220);
        const estWidth = Math.ceil(ctx.measureText(text).width + 22);
        if (chipX > infoX && chipX + estWidth > infoX + infoMaxW) {
          rowsUsed += 1;
          if (rowsUsed > 3) break;
          chipX = infoX;
          chipY += chipHeight + 6;
        }
        const drawnW = drawPill(ctx, text, chipX, chipY, chipHeight, {
          fill: chip.highlight ? palette.accentSoft : palette.surfaceSoft,
          stroke: chip.highlight ? palette.accentBorder : palette.border,
          textColor: chip.highlight ? palette.textPrimary : palette.textSecondary,
          font,
          padX: 11,
        });
        chipX += drawnW + chipGap;
      }
    }

    // 4 项 Bento 统计小卡
    const statsY = heroY + heroH - SECTION_PAD_Y - HERO_STAT_HEIGHT;
    const statW = Math.floor(
      (INNER_WIDTH - HERO_STAT_GAP * (layout.hero.stats.length - 1)) / layout.hero.stats.length,
    );
    layout.hero.stats.forEach((stat, idx) => {
      const sx = heroX + SECTION_PAD_X + idx * (statW + HERO_STAT_GAP);
      drawRoundedRectPath(ctx, sx, statsY, statW, HERO_STAT_HEIGHT, 18);
      ctx.fillStyle = palette.surfaceSoft;
      ctx.fill();
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 1;
      ctx.stroke();

      // 左侧柔和竖条强调色
      drawRoundedRectPath(ctx, sx + 14, statsY + 20, 4, HERO_STAT_HEIGHT - 40, 2);
      ctx.fillStyle = hexToRgba(accent, 0.85);
      ctx.fill();

      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = palette.textPrimary;
      ctx.font = `800 28px ${FONT_STACK}`;
      ctx.fillText(String(stat.value), sx + 30, statsY + 14);

      ctx.fillStyle = palette.textSecondary;
      ctx.font = `600 13px ${FONT_STACK}`;
      ctx.fillText(truncateText(ctx, stat.label, statW - 42), sx + 30, statsY + 50);
    });

    // ==================== 2. Top 精选番剧卡 ====================
    const animeX = layout.contentX;
    const animeY = layout.topAnime.y;
    const animeW = layout.contentWidth;
    const animeH = layout.topAnime.height;
    const tierColor = isSafeAccentHex(layout.topAnime.tier?.color || accent);

    drawGlassCard(ctx, animeX, animeY, animeW, animeH, CARD_RADIUS, palette, isDark);

    // 分区标题
    drawRoundedRectPath(ctx, animeX + SECTION_PAD_X, animeY + SECTION_PAD_Y + 6, 6, 26, 3);
    ctx.fillStyle = tierColor;
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = palette.textPrimary;
    ctx.font = `800 22px ${FONT_STACK}`;
    const tierTitle = layout.topAnime.tier
      ? `${layout.topAnime.tier.label} Top 精选番剧`
      : 'Top 精选番剧';
    ctx.fillText(tierTitle, animeX + SECTION_PAD_X + 18, animeY + SECTION_PAD_Y + 19);
    const tierTitleWidth = ctx.measureText(tierTitle).width;

    if (layout.topAnime.tier?.subtitle?.trim()) {
      ctx.font = `500 14px ${FONT_STACK}`;
      ctx.fillStyle = palette.textMuted;
      ctx.fillText(
        truncateText(ctx, layout.topAnime.tier.subtitle, 280),
        animeX + SECTION_PAD_X + 18 + tierTitleWidth + 14,
        animeY + SECTION_PAD_Y + 20,
      );
    }

    // 右上角数量 / +N 部 胶囊
    const countLabel = `共 ${layout.topAnime.totalCount} 部`;
    let rightCursorX = animeX + animeW - SECTION_PAD_X;
    if (layout.topAnime.overflowCount > 0) {
      const overText = `+${layout.topAnime.overflowCount} 部`;
      const overFont = `700 13px ${FONT_STACK}`;
      ctx.font = overFont;
      const overW = Math.ceil(ctx.measureText(overText).width + 24);
      rightCursorX -= overW;
      drawPill(ctx, overText, rightCursorX, animeY + SECTION_PAD_Y + 6, 26, {
        fill: hexToRgba(tierColor, isDark ? 0.25 : 0.14),
        stroke: hexToRgba(tierColor, 0.5),
        textColor: isDark ? '#f8fafc' : tierColor,
        font: overFont,
        padX: 12,
      });
      rightCursorX -= 8;
    }
    const countFont = `600 13px ${FONT_STACK}`;
    ctx.font = countFont;
    const countW = Math.ceil(ctx.measureText(countLabel).width + 22);
    rightCursorX -= countW;
    drawPill(ctx, countLabel, rightCursorX, animeY + SECTION_PAD_Y + 6, 26, {
      fill: palette.surfaceSoft,
      stroke: palette.border,
      textColor: palette.textSecondary,
      font: countFont,
      padX: 11,
    });

    const animeGridStartY = animeY + SECTION_PAD_Y + ANIME_HEADER_HEIGHT + 14;
    if (layout.topAnime.items.length === 0) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = palette.textMuted;
      ctx.font = `500 16px ${FONT_STACK}`;
      ctx.fillText('暂无最高档番剧记录', animeX + animeW / 2, animeGridStartY + ANIME_EMPTY_HEIGHT / 2);
    } else {
      layout.topAnime.items.forEach((item, idx) => {
        const col = idx % POSTER_ANIME_COLUMNS;
        const row = Math.floor(idx / POSTER_ANIME_COLUMNS);
        const cx = layout.topAnime.gridOffsetX + col * (layout.topAnime.cardWidth + layout.topAnime.gap);
        const cy = animeGridStartY + row * (layout.topAnime.cardHeight + layout.topAnime.gap);
        const cw = layout.topAnime.cardWidth;
        const ch = layout.topAnime.cardHeight;
        const coverH = layout.topAnime.coverHeight;

        ctx.save();
        ctx.shadowColor = isDark ? 'rgba(0, 0, 0, 0.28)' : 'rgba(15, 23, 42, 0.06)';
        ctx.shadowBlur = 14;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 5;
        drawRoundedRectPath(ctx, cx, cy, cw, ch, 18);
        ctx.fillStyle = palette.surfaceSoft;
        ctx.fill();
        ctx.restore();

        ctx.save();
        drawRoundedRectPath(ctx, cx, cy, cw, ch, 18);
        ctx.clip();

        const loadedImg = images.get(`anime:${item.id}`);
        if (loadedImg) {
          drawCroppedImage(ctx, loadedImg, cx, cy, cw, coverH, item.coverFit === 'cover-top');
        } else {
          const paletteList = isDark ? FALLBACK_BG_DARK : FALLBACK_BG_LIGHT;
          ctx.fillStyle = paletteList[hashSeed(item.name) % paletteList.length];
          ctx.fillRect(cx, cy, cw, coverH);

          ctx.beginPath();
          ctx.arc(cx + 18, cy + 18, 6, 0, Math.PI * 2);
          ctx.fillStyle = tierColor;
          ctx.fill();

          const monogram = Array.from(item.name.trim()).slice(0, 2).join('').toUpperCase();
          ctx.fillStyle = isDark ? '#f8fafc' : '#1e293b';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.font = `800 42px ${FONT_STACK}`;
          ctx.fillText(monogram || 'AB', cx + cw / 2, cy + coverH / 2 - 12);

          ctx.fillStyle = isDark ? '#cbd5e1' : '#475569';
          ctx.font = `600 13px ${FONT_STACK}`;
          const hintLines = wrapTextLines(ctx, item.name, cw - 28, 2);
          hintLines.forEach((line, lIdx) => {
            ctx.fillText(line, cx + cw / 2, cy + coverH / 2 + 28 + lIdx * 18);
          });
        }

        if (item.badgeText) {
          const bFont = `700 11px ${FONT_STACK}`;
          ctx.font = bFont;
          const bText = truncateText(ctx, item.badgeText, 92);
          const bW = Math.ceil(ctx.measureText(bText).width + 16);
          drawPill(ctx, bText, cx + cw - bW - 8, cy + 8, 22, {
            fill: 'rgba(15, 23, 42, 0.72)',
            textColor: '#ffffff',
            font: bFont,
            padX: 8,
          });
        }

        // 底部标题与评语/备注条（绝不重叠）
        ctx.fillStyle = isDark ? 'rgba(15, 23, 42, 0.88)' : 'rgba(255, 255, 255, 0.92)';
        ctx.fillRect(cx, cy + coverH, cw, ch - coverH);

        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = palette.textPrimary;
        ctx.font = `700 14px ${FONT_STACK}`;
        const teaserText = item.review || item.remark;
        if (teaserText) {
          ctx.fillText(truncateText(ctx, item.name, cw - 20), cx + 10, cy + coverH + 11);
          ctx.fillStyle = palette.textMuted;
          ctx.font = `500 12px ${FONT_STACK}`;
          ctx.fillText(truncateText(ctx, teaserText, cw - 20), cx + 10, cy + coverH + 35);
        } else {
          const lines = wrapTextLines(ctx, item.name, cw - 20, 2);
          lines.forEach((line, lIdx) => {
            ctx.fillText(line, cx + 10, cy + coverH + 12 + lIdx * 20);
          });
        }

        ctx.restore();

        // 卡片 1px 细描边
        drawRoundedRectPath(ctx, cx, cy, cw, ch, 18);
        ctx.strokeStyle = palette.border;
        ctx.lineWidth = 1;
        ctx.stroke();
      });
    }

    // ==================== 3. 本命角色徽章卡 ====================
    const charX = layout.contentX;
    const charY = layout.characters.y;
    const charW = layout.contentWidth;
    const charH = layout.characters.height;
    const sectionAccent = isSafeAccentHex(layout.characters.section?.color || accent);

    drawGlassCard(ctx, charX, charY, charW, charH, CARD_RADIUS, palette, isDark);

    drawRoundedRectPath(ctx, charX + SECTION_PAD_X, charY + SECTION_PAD_Y + 6, 6, 26, 3);
    ctx.fillStyle = sectionAccent;
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = palette.textPrimary;
    ctx.font = `800 22px ${FONT_STACK}`;
    const charTitle = layout.characters.section
      ? `${layout.characters.section.label} 本命角色徽章`
      : '本命角色徽章';
    ctx.fillText(charTitle, charX + SECTION_PAD_X + 18, charY + SECTION_PAD_Y + 19);

    let charRightX = charX + charW - SECTION_PAD_X;
    if (layout.characters.overflowCount > 0) {
      const overText = `+${layout.characters.overflowCount} 位`;
      const overFont = `700 13px ${FONT_STACK}`;
      ctx.font = overFont;
      const overW = Math.ceil(ctx.measureText(overText).width + 24);
      charRightX -= overW;
      drawPill(ctx, overText, charRightX, charY + SECTION_PAD_Y + 6, 26, {
        fill: hexToRgba(sectionAccent, isDark ? 0.25 : 0.14),
        stroke: hexToRgba(sectionAccent, 0.5),
        textColor: isDark ? '#f8fafc' : sectionAccent,
        font: overFont,
        padX: 12,
      });
      charRightX -= 8;
    }
    const charCountText = `共 ${layout.characters.totalCount} 位`;
    const charCountFont = `600 13px ${FONT_STACK}`;
    ctx.font = charCountFont;
    const charCountW = Math.ceil(ctx.measureText(charCountText).width + 22);
    charRightX -= charCountW;
    drawPill(ctx, charCountText, charRightX, charY + SECTION_PAD_Y + 6, 26, {
      fill: palette.surfaceSoft,
      stroke: palette.border,
      textColor: palette.textSecondary,
      font: charCountFont,
      padX: 11,
    });

    const charBodyStartY = charY + SECTION_PAD_Y + CHAR_HEADER_HEIGHT + 16;
    if (layout.characters.items.length === 0) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = palette.textMuted;
      ctx.font = `500 16px ${FONT_STACK}`;
      ctx.fillText('暂无本命角色记录', charX + charW / 2, charBodyStartY + CHAR_EMPTY_HEIGHT / 2);
    } else {
      const slotCount = layout.characters.items.length;
      const slotWidth = INNER_WIDTH / Math.max(1, slotCount);
      const radius = layout.characters.badgeDiameter / 2;

      layout.characters.items.forEach((item, idx) => {
        const cx = charX + SECTION_PAD_X + slotWidth * idx + slotWidth / 2;
        const cy = charBodyStartY + radius;

        // 吧唧外环
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, radius + 4, 0, Math.PI * 2);
        ctx.fillStyle = palette.surfaceSoft;
        ctx.fill();
        ctx.strokeStyle = hexToRgba(sectionAccent, 0.72);
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.restore();

        // 圆形裁剪 + 强制顶部对齐保头裁切 alignTop = true
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.clip();

        const loadedImg = images.get(`char:${item.id}`);
        if (loadedImg) {
          drawCroppedImage(
            ctx,
            loadedImg,
            cx - radius,
            cy - radius,
            layout.characters.badgeDiameter,
            layout.characters.badgeDiameter,
            true,
          );
        } else {
          const paletteList = isDark ? FALLBACK_BG_DARK : FALLBACK_BG_LIGHT;
          ctx.fillStyle = paletteList[hashSeed(item.name) % paletteList.length];
          ctx.fillRect(
            cx - radius,
            cy - radius,
            layout.characters.badgeDiameter,
            layout.characters.badgeDiameter,
          );

          const initial = Array.from(item.name.trim()).slice(0, 1).join('').toUpperCase() || '角';
          ctx.fillStyle = isDark ? '#f8fafc' : '#1e293b';
          ctx.font = `800 32px ${FONT_STACK}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(initial, cx, cy + 2);
        }

        // 轻柔吧唧光泽弧线
        if (typeof ctx.ellipse === 'function') {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
          ctx.beginPath();
          ctx.ellipse(
            cx - radius * 0.25,
            cy - radius * 0.45,
            radius * 0.55,
            radius * 0.28,
            -0.35,
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
        ctx.restore();

        // 角色名与作品来源
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillStyle = palette.textPrimary;
        ctx.font = `700 13px ${FONT_STACK}`;
        ctx.fillText(truncateText(ctx, item.name, Math.max(82, slotWidth - 10)), cx, cy + radius + 12);

        if (item.sourceWork) {
          ctx.fillStyle = palette.textMuted;
          ctx.font = `500 11px ${FONT_STACK}`;
          ctx.fillText(
            truncateText(ctx, item.sourceWork, Math.max(82, slotWidth - 10)),
            cx,
            cy + radius + 30,
          );
        }
      });
    }

    // ==================== 4. 页脚水印条 ====================
    drawGlassCard(
      ctx,
      layout.contentX,
      layout.footer.y,
      layout.contentWidth,
      layout.footer.height,
      CARD_RADIUS,
      palette,
      isDark,
    );

    const appVersion = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '1.3.0';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = palette.textMuted;
    ctx.font = `600 14px ${FONT_STACK}`;
    const siteTitle = data.meta.title?.trim() || 'AnimeBento';
    ctx.fillText(
      `${siteTitle} · Made with AnimeBento v${appVersion} · ${exportDate}`,
      layout.logicalWidth / 2,
      layout.footer.y + layout.footer.height / 2,
    );

    return canvas;
  } finally {
    for (const objectUrl of objectUrls) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

/**
 * 导出 Bento 主页概览海报为 PNG 文件并触发下载（animebento-profile.png）。
 */
export async function exportBentoPosterAsPng(
  data: AnimeBentoData,
  options: BentoPosterExportOptions = {},
): Promise<void> {
  const canvas = await renderBentoPosterToCanvas(data, options);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (result) {
          resolve(result);
        } else {
          reject(new Error('导出 PNG 失败：浏览器未能生成图片数据'));
        }
      },
      'image/png',
    );
  });

  const downloadUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  try {
    anchor.href = downloadUrl;
    anchor.download = POSTER_FILENAME;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
  } finally {
    if (anchor.parentNode) {
      anchor.parentNode.removeChild(anchor);
    }
    window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
  }
}
