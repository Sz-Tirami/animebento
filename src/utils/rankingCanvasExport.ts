import type { RankingBoard, RankingItem, RankingTierDef } from '../types/schema';
import { normalizeBangumiImageUrl } from '../services/bangumi';
import { isSafeImageUrl } from './imageCompress';

/**
 * iOS Safari Canvas 面积硬上限（16,777,216 像素，留余量取 16,000,000）。
 */
export const MAX_CANVAS_PIXELS = 16_000_000;

export const RANKING_CANVAS_LOGICAL_WIDTH = 1080;

const DEFAULT_IMAGE_TIMEOUT_MS = 5000;
const OUTER_PAD_X = 32;
const OUTER_PAD_TOP = 32;
const OUTER_PAD_BOTTOM = 24;
const HEADER_BASE_HEIGHT = 86;
const HEADER_SUBTITLE_EXTRA = 28;
const HEADER_GAP = 18;
const TIER_LABEL_WIDTH = 156;
const TIER_INNER_PAD = 12;
const TIER_GAP = 12;
const CARD_WIDTH = 126;
const CARD_HEIGHT = 172;
const CARD_IMAGE_HEIGHT = 124;
const CARD_GAP = 10;
const EMPTY_TIER_HEIGHT = 92;
const FOOTER_HEIGHT = 56;
const FONT_STACK =
  "'Inter', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', system-ui, sans-serif";

export interface RankingExportOptions {
  desiredScale?: number;
  imageProxyPrefix?: string;
  watermark?: string;
  imageTimeoutMs?: number;
  themeMode?: 'light' | 'dark';
  fetchImpl?: typeof fetch;
}

export interface RankingBoardTierLayout {
  tier: RankingTierDef;
  items: RankingItem[];
  y: number;
  height: number;
  rows: number;
}

export interface RankingBoardLayout {
  logicalWidth: number;
  logicalHeight: number;
  headerHeight: number;
  cardsPerRow: number;
  contentStartX: number;
  contentWidth: number;
  tiers: RankingBoardTierLayout[];
  footerY: number;
}

/**
 * 计算不超过 MAX_CANVAS_PIXELS 的安全缩放倍率（保留 1 位小数，下限 0.5）。
 */
export function computeSafeCanvasScale(
  logicalWidth: number,
  logicalHeight: number,
  desiredScale = 2,
): number {
  const area = Math.max(1, logicalWidth * logicalHeight);
  const maxSafe = Math.floor(Math.sqrt(MAX_CANVAS_PIXELS / area) * 10) / 10;
  return Math.max(0.5, Math.min(desiredScale, maxSafe));
}

export function slugifyBoardTitle(title: string): string {
  const cleaned = title
    .trim()
    .toLowerCase()
    .replace(/[<>:"/\\|?*]+/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'animebento-ranking';
}

export function computeRankingBoardLayout(board: RankingBoard): RankingBoardLayout {
  const logicalWidth = RANKING_CANVAS_LOGICAL_WIDTH;
  const headerHeight = board.subtitle?.trim()
    ? HEADER_BASE_HEIGHT + HEADER_SUBTITLE_EXTRA
    : HEADER_BASE_HEIGHT;

  const contentStartX = OUTER_PAD_X + TIER_LABEL_WIDTH + TIER_INNER_PAD;
  const contentWidth = logicalWidth - OUTER_PAD_X * 2 - TIER_LABEL_WIDTH - TIER_INNER_PAD * 2;
  const cardsPerRow = Math.max(1, Math.floor((contentWidth + CARD_GAP) / (CARD_WIDTH + CARD_GAP)));

  let cursorY = OUTER_PAD_TOP + headerHeight + HEADER_GAP;
  const tiers: RankingBoardTierLayout[] = [];

  for (const tier of board.tiers) {
    const items = tier.itemIds
      .map((id) => board.items[id])
      .filter((item): item is RankingItem => Boolean(item));
    const rows = items.length === 0 ? 0 : Math.ceil(items.length / cardsPerRow);
    const height =
      rows === 0
        ? EMPTY_TIER_HEIGHT
        : Math.max(
            EMPTY_TIER_HEIGHT,
            TIER_INNER_PAD * 2 + rows * CARD_HEIGHT + (rows - 1) * CARD_GAP,
          );

    tiers.push({
      tier,
      items,
      y: cursorY,
      height,
      rows,
    });

    cursorY += height + TIER_GAP;
  }

  const footerY = tiers.length > 0 ? cursorY - TIER_GAP + 14 : cursorY + 14;
  const logicalHeight = footerY + FOOTER_HEIGHT + OUTER_PAD_BOTTOM;

  return {
    logicalWidth,
    logicalHeight,
    headerHeight,
    cardsPerRow,
    contentStartX,
    contentWidth,
    tiers,
    footerY,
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

function drawCoverImageCropped(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  width: number,
  height: number,
): void {
  const srcW = img.naturalWidth || img.width || width;
  const srcH = img.naturalHeight || img.height || height;
  if (srcW <= 0 || srcH <= 0) return;

  const srcRatio = srcW / srcH;
  const dstRatio = width / height;

  let sx = 0;
  let sy = 0;
  let sw = srcW;
  let sh = srcH;

  if (srcRatio > dstRatio) {
    sw = srcH * dstRatio;
    sx = (srcW - sw) / 2;
  } else {
    sh = srcW / dstRatio;
    sy = (srcH - sh) / 2;
  }

  ctx.drawImage(img, sx, sy, sw, sh, x, y, width, height);
}

function hashSeed(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

const FALLBACK_BG_LIGHT = ['#ffe4e6', '#e0f2fe', '#fef3c7', '#dcfce7', '#f3e8ff', '#ffedd5'];
const FALLBACK_BG_DARK = ['#3f1d2e', '#1e3a5f', '#422006', '#14332a', '#2e1b4d', '#431e14'];

function isBangumiHost(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.hostname.toLowerCase() === 'lain.bgm.tv';
  } catch {
    return false;
  }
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
    const res = await fetchImpl(url, { mode: 'cors', signal: controller.signal });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  } finally {
    globalThis.clearTimeout(timer);
  }
}

async function preloadBoardImages(
  board: RankingBoard,
  options: RankingExportOptions,
): Promise<{
  images: Map<string, HTMLImageElement>;
  objectUrls: string[];
}> {
  const images = new Map<string, HTMLImageElement>();
  const objectUrls: string[] = [];
  const timeoutMs = options.imageTimeoutMs ?? DEFAULT_IMAGE_TIMEOUT_MS;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const proxyPrefix = options.imageProxyPrefix?.trim() || '';

  const uniqueItems: RankingItem[] = [];
  const seenIds = new Set<string>();
  for (const tier of board.tiers) {
    for (const itemId of tier.itemIds) {
      if (seenIds.has(itemId)) continue;
      seenIds.add(itemId);
      const item = board.items[itemId];
      if (item?.coverUrl) {
        uniqueItems.push(item);
      }
    }
  }

  await Promise.all(
    uniqueItems.map(async (item) => {
      const rawUrl = item.coverUrl?.trim();
      if (!rawUrl || !isSafeImageUrl(rawUrl)) return;

      if (/^data:image\//i.test(rawUrl)) {
        try {
          const img = await loadHtmlImage(rawUrl, timeoutMs);
          images.set(item.id, img);
        } catch {
          // 单图失败静默降级为文字兜底卡
        }
        return;
      }

      const normalizedUrl = normalizeBangumiImageUrl(rawUrl, 400);
      const candidateUrls = [normalizedUrl];
      if (
        proxyPrefix &&
        /^https?:\/\//i.test(normalizedUrl) &&
        !isBangumiHost(normalizedUrl)
      ) {
        candidateUrls.push(`${proxyPrefix}${encodeURIComponent(normalizedUrl)}`);
      }

      for (const candidate of candidateUrls) {
        try {
          const objectUrl = await fetchImageAsObjectUrl(candidate, timeoutMs, fetchImpl);
          objectUrls.push(objectUrl);
          const img = await loadHtmlImage(objectUrl, timeoutMs);
          images.set(item.id, img);
          return;
        } catch {
          // 尝试下一个候选（若有代理）或降级为兜底卡
        }
      }
    }),
  );

  return { images, objectUrls };
}

function getPalette(isDark: boolean) {
  if (isDark) {
    return {
      canvasBgStart: '#0f172a',
      canvasBgEnd: '#1e1b4b',
      surface: '#1e293b',
      surfaceBorder: 'rgba(148, 163, 184, 0.24)',
      cardBg: '#0f172a',
      cardBorder: 'rgba(148, 163, 184, 0.26)',
      textPrimary: '#f8fafc',
      textSecondary: '#cbd5e1',
      textMuted: '#94a3b8',
      emptyText: '#64748b',
      roastText: '#fbbf24',
    };
  }
  return {
    canvasBgStart: '#f8fafc',
    canvasBgEnd: '#eef2ff',
    surface: '#ffffff',
    surfaceBorder: 'rgba(15, 23, 42, 0.12)',
    cardBg: '#ffffff',
    cardBorder: 'rgba(15, 23, 42, 0.12)',
    textPrimary: '#0f172a',
    textSecondary: '#475569',
    textMuted: '#64748b',
    emptyText: '#94a3b8',
    roastText: '#be123c',
  };
}

/**
 * 纯原生 Canvas 2D 渲染排行板（固定逻辑宽 1080px，动态计算高度，严格执行像素上限保护）。
 */
export async function renderRankingBoardToCanvas(
  board: RankingBoard,
  options: RankingExportOptions = {},
): Promise<HTMLCanvasElement> {
  const layout = computeRankingBoardLayout(board);
  const desiredScale = options.desiredScale ?? 2;
  const safeScale = computeSafeCanvasScale(
    layout.logicalWidth,
    layout.logicalHeight,
    desiredScale,
  );

  const pixelWidth = Math.round(layout.logicalWidth * safeScale);
  const pixelHeight = Math.round(layout.logicalHeight * safeScale);

  if (pixelWidth * pixelHeight > MAX_CANVAS_PIXELS) {
    throw new Error(
      `榜单过长（逻辑尺寸 ${layout.logicalWidth}×${layout.logicalHeight}px），即使缩放至 0.5x 仍超过浏览器安全像素上限（16,000,000 像素），建议拆分为多张榜单后再导出。`,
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
    throw new Error('当前浏览器不支持 Canvas 2D 渲染，无法导出长图');
  }

  const { images, objectUrls } = await preloadBoardImages(board, options);

  try {
    ctx.scale(safeScale, safeScale);
    const isDark = options.themeMode === 'dark';
    const palette = getPalette(isDark);

    // 整体背景渐变
    const bgGradient = ctx.createLinearGradient(0, 0, layout.logicalWidth, layout.logicalHeight);
    bgGradient.addColorStop(0, palette.canvasBgStart);
    bgGradient.addColorStop(1, palette.canvasBgEnd);
    ctx.fillStyle = bgGradient;
    ctx.fillRect(0, 0, layout.logicalWidth, layout.logicalHeight);

    // 顶部标题卡
    const cardOuterWidth = layout.logicalWidth - OUTER_PAD_X * 2;
    drawRoundedRectPath(ctx, OUTER_PAD_X, OUTER_PAD_TOP, cardOuterWidth, layout.headerHeight, 20);
    ctx.fillStyle = palette.surface;
    ctx.fill();
    ctx.strokeStyle = palette.surfaceBorder;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // 标题左侧装饰色条
    drawRoundedRectPath(ctx, OUTER_PAD_X + 20, OUTER_PAD_TOP + 22, 6, layout.headerHeight - 44, 3);
    ctx.fillStyle = board.tiers[0]?.color || '#E11D48';
    ctx.fill();

    // 标题与副标题
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillStyle = palette.textPrimary;
    ctx.font = `800 32px ${FONT_STACK}`;
    const titleText = truncateText(ctx, board.title || '未命名排行板', cardOuterWidth - 220);
    ctx.fillText(titleText, OUTER_PAD_X + 42, OUTER_PAD_TOP + 20);

    if (board.subtitle?.trim()) {
      ctx.fillStyle = palette.textSecondary;
      ctx.font = `500 17px ${FONT_STACK}`;
      const subText = truncateText(ctx, board.subtitle, cardOuterWidth - 220);
      ctx.fillText(subText, OUTER_PAD_X + 42, OUTER_PAD_TOP + 66);
    }

    // 右上角统计徽章
    const rankedCount = board.tiers.reduce(
      (sum, tier) => sum + tier.itemIds.filter((id) => Boolean(board.items[id])).length,
      0,
    );
    ctx.textAlign = 'right';
    ctx.fillStyle = palette.textMuted;
    ctx.font = `600 15px ${FONT_STACK}`;
    ctx.fillText(
      `${board.tiers.length} 档 · ${rankedCount} 项`,
      OUTER_PAD_X + cardOuterWidth - 24,
      OUTER_PAD_TOP + 30,
    );

    const dateLabel = board.updatedAt
      ? board.updatedAt.slice(0, 10)
      : new Date().toISOString().slice(0, 10);
    ctx.font = `500 13px ${FONT_STACK}`;
    ctx.fillText(dateLabel, OUTER_PAD_X + cardOuterWidth - 24, OUTER_PAD_TOP + 54);

    // 各档位行渲染
    for (const row of layout.tiers) {
      const { tier, items, y, height } = row;

      // 行外容器
      drawRoundedRectPath(ctx, OUTER_PAD_X, y, cardOuterWidth, height, 18);
      ctx.fillStyle = palette.surface;
      ctx.fill();
      ctx.strokeStyle = palette.surfaceBorder;
      ctx.lineWidth = 1.25;
      ctx.stroke();

      // 左侧档位色块（裁剪圆角）
      ctx.save();
      drawRoundedRectPath(ctx, OUTER_PAD_X, y, cardOuterWidth, height, 18);
      ctx.clip();
      ctx.fillStyle = tier.color || '#9CA3AF';
      ctx.fillRect(OUTER_PAD_X, y, TIER_LABEL_WIDTH, height);
      ctx.restore();

      // 档位文字（自动换行居中）
      ctx.fillStyle = tier.textColor || '#1F2937';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const labelLen = Array.from(tier.label || '').length;
      const fontSize = labelLen <= 2 ? 32 : labelLen <= 4 ? 24 : 18;
      ctx.font = `800 ${fontSize}px ${FONT_STACK}`;
      const labelLines = wrapTextLines(ctx, tier.label || '档位', TIER_LABEL_WIDTH - 20, 2);
      const lineStep = fontSize * 1.25;
      const startTextY = y + height / 2 - ((labelLines.length - 1) * lineStep) / 2;
      labelLines.forEach((line, idx) => {
        ctx.fillText(line, OUTER_PAD_X + TIER_LABEL_WIDTH / 2, startTextY + idx * lineStep);
      });

      // 右侧条目卡片
      if (items.length === 0) {
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = palette.emptyText;
        ctx.font = `500 16px ${FONT_STACK}`;
        ctx.fillText('暂无条目', layout.contentStartX + 12, y + height / 2);
        continue;
      }

      items.forEach((item, index) => {
        const col = index % layout.cardsPerRow;
        const rowIndex = Math.floor(index / layout.cardsPerRow);
        const cardX = layout.contentStartX + col * (CARD_WIDTH + CARD_GAP);
        const cardY = y + TIER_INNER_PAD + rowIndex * (CARD_HEIGHT + CARD_GAP);

        // 卡片阴影边框底
        drawRoundedRectPath(ctx, cardX, cardY, CARD_WIDTH, CARD_HEIGHT, 12);
        ctx.fillStyle = palette.cardBg;
        ctx.fill();
        ctx.strokeStyle = palette.cardBorder;
        ctx.lineWidth = 1;
        ctx.stroke();

        // 封面区域裁剪
        ctx.save();
        drawRoundedRectPath(ctx, cardX, cardY, CARD_WIDTH, CARD_HEIGHT, 12);
        ctx.clip();

        const loadedImg = images.get(item.id);
        if (loadedImg) {
          drawCoverImageCropped(ctx, loadedImg, cardX, cardY, CARD_WIDTH, CARD_IMAGE_HEIGHT);
        } else {
          // 优雅文字兜底卡（带档位色点与条目简称）
          const paletteList = isDark ? FALLBACK_BG_DARK : FALLBACK_BG_LIGHT;
          const bgFill = paletteList[hashSeed(item.label) % paletteList.length];
          ctx.fillStyle = bgFill;
          ctx.fillRect(cardX, cardY, CARD_WIDTH, CARD_IMAGE_HEIGHT);

          // 档位色点
          ctx.beginPath();
          ctx.arc(cardX + 14, cardY + 14, 5, 0, Math.PI * 2);
          ctx.fillStyle = tier.color || '#E11D48';
          ctx.fill();

          // 居中简称
          const shortChars = Array.from(item.label.trim()).slice(0, 2).join('').toUpperCase();
          ctx.fillStyle = isDark ? '#f8fafc' : '#1e293b';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.font = `800 28px ${FONT_STACK}`;
          ctx.fillText(shortChars || 'AB', cardX + CARD_WIDTH / 2, cardY + CARD_IMAGE_HEIGHT / 2 - 4);

          ctx.font = `600 11px ${FONT_STACK}`;
          ctx.fillStyle = isDark ? '#cbd5e1' : '#475569';
          const hintLines = wrapTextLines(ctx, item.label, CARD_WIDTH - 16, 1);
          if (hintLines[0]) {
            ctx.fillText(hintLines[0], cardX + CARD_WIDTH / 2, cardY + CARD_IMAGE_HEIGHT - 16);
          }
        }

        // 底部标题与单条锐评条
        ctx.fillStyle = palette.surface;
        ctx.fillRect(cardX, cardY + CARD_IMAGE_HEIGHT, CARD_WIDTH, CARD_HEIGHT - CARD_IMAGE_HEIGHT);

        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = palette.textPrimary;
        ctx.font = `700 13px ${FONT_STACK}`;

        if (item.roast?.trim()) {
          const nameLine = truncateText(ctx, item.label, CARD_WIDTH - 14);
          ctx.fillText(nameLine, cardX + 7, cardY + CARD_IMAGE_HEIGHT + 7);

          ctx.fillStyle = palette.roastText;
          ctx.font = `500 11px ${FONT_STACK}`;
          const roastLine = truncateText(ctx, item.roast, CARD_WIDTH - 14);
          ctx.fillText(roastLine, cardX + 7, cardY + CARD_IMAGE_HEIGHT + 27);
        } else {
          const nameLines = wrapTextLines(ctx, item.label, CARD_WIDTH - 14, 2);
          nameLines.forEach((line, lineIdx) => {
            ctx.fillText(line, cardX + 7, cardY + CARD_IMAGE_HEIGHT + 7 + lineIdx * 17);
          });
        }

        ctx.restore();
      });
    }

    // 底部水印
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = palette.textMuted;
    ctx.font = `600 14px ${FONT_STACK}`;
    const watermark = options.watermark ?? 'Generated by AnimeBento · 原生 Canvas 2D 导出';
    ctx.fillText(watermark, layout.logicalWidth / 2, layout.footerY + FOOTER_HEIGHT / 2);

    return canvas;
  } finally {
    for (const objectUrl of objectUrls) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

/**
 * 导出排行板为 PNG 长图并触发浏览器下载，下载后立即释放 Blob URL。
 */
export async function exportRankingBoardAsPng(
  board: RankingBoard,
  options: RankingExportOptions = {},
): Promise<void> {
  const canvas = await renderRankingBoardToCanvas(board, options);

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
    anchor.download = `${slugifyBoardTitle(board.title)}.png`;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
  } finally {
    if (anchor.parentNode) {
      anchor.parentNode.removeChild(anchor);
    }
    URL.revokeObjectURL(downloadUrl);
  }
}
