export const DEFAULT_IMAGE_WARN_BYTES = 120 * 1024;

export interface CompressImageOptions {
  /** 最大输出宽度（像素），默认 600 */
  maxWidth?: number;
  /** 编码质量（0.1–1），默认 0.82 */
  quality?: number;
  /** 体积预警阈值（字节），默认 120KB */
  warnBytes?: number;
}

export interface CompressImageResult {
  dataUrl: string;
  byteSize: number;
  warning?: string;
}

const SAFE_DATA_IMAGE_RE = /^data:image\/(webp|png|jpeg|gif);base64,[A-Za-z0-9+/=]+$/i;
const SAFE_DOT_RELATIVE_RE = /^\.\/[^\s\\<>'"]+$/;
const SAFE_IMAGES_RELATIVE_RE = /^(?:public\/)?(?:images|covers)\/[^\s\\<>'"]+$/i;
const SAFE_AUDIO_RELATIVE_RE = /^(?:public\/)?audio\/[^\s\\<>'"]+$/i;
const TWIKOO_ENVID_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]{2,80}$/;
const GISCUS_REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

function hasParentTraversal(pathValue: string): boolean {
  const pathOnly = pathValue.split(/[?#]/, 1)[0];
  return pathOnly.split('/').some((segment) => segment === '..');
}

/**
 * 严格校验图片 URL 安全性：
 * - 允许 https://、http://、相对路径（./...、images/...、public/images/...）、
 *   以及 data:image/(webp|png|jpeg|gif);base64,...
 * - 拒绝 javascript:、vbscript:、data:text/html、data:image/svg+xml 及其他非法协议
 */
export function isSafeImageUrl(url: string): boolean {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || hasControlChars(trimmed)) return false;

  if (/^data:/i.test(trimmed)) {
    return SAFE_DATA_IMAGE_RE.test(trimmed);
  }

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      return (
        (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
        parsed.hostname.length > 0
      );
    } catch {
      return false;
    }
  }

  if (SAFE_DOT_RELATIVE_RE.test(trimmed)) {
    return !hasParentTraversal(trimmed);
  }

  if (SAFE_IMAGES_RELATIVE_RE.test(trimmed)) {
    return !hasParentTraversal(trimmed) && !/%2e/i.test(trimmed);
  }

  return false;
}

/**
 * 严格校验音频等静态媒体 URL 安全性（专供 bgm.tracks[].url）：
 * - 允许 https://、http://、相对路径（./...、audio/...、public/audio/...）
 * - 拒绝 javascript:、vbscript:、data:、blob: 及其他非法协议或路径穿越
 */
export function isSafeMediaUrl(url: string): boolean {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || hasControlChars(trimmed)) return false;

  if (/^(?:javascript|vbscript|data|blob):/i.test(trimmed)) {
    return false;
  }

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      return (
        (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
        parsed.hostname.length > 0
      );
    } catch {
      return false;
    }
  }

  if (SAFE_DOT_RELATIVE_RE.test(trimmed)) {
    return !hasParentTraversal(trimmed);
  }

  if (SAFE_AUDIO_RELATIVE_RE.test(trimmed)) {
    return !hasParentTraversal(trimmed);
  }

  return false;
}

/**
 * 严格校验 HTTPS 服务地址安全性（专供 guestbook.serverUrl 在 Waline 场景）：
 * - 允许 https://... 以及本地调试 http://localhost / http://127.0.0.1
 * - 拒绝其余 http://、javascript:、data:、空串或非法 URL
 */
export function isSafeHttpsUrl(url: string): boolean {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || hasControlChars(trimmed)) return false;

  if (!/^https?:\/\//i.test(trimmed)) {
    return false;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.hostname.length === 0) return false;
    if (parsed.protocol === 'https:') return true;
    if (parsed.protocol === 'http:') {
      return parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * 清洗 Bangumi 图片反代前缀：
 * - 仅放行以单 '/' 开头的安全相对路径（拒绝 '//'、'..'、'?'、'#'、'\\'、空白及编码穿越）
 *   或通过 isSafeHttpsUrl 的 https://（及 localhost）地址
 * - 剥离末尾多余 '/'；非法值返回 undefined
 */
export function sanitizeImageProxyPrefix(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed || hasControlChars(trimmed) || /\s|[\\?#]/.test(trimmed)) return undefined;
  const cleaned = trimmed.replace(/\/+$/, '');
  if (!cleaned) return undefined;
  if (cleaned.startsWith('/')) {
    if (cleaned.startsWith('//') || hasParentTraversal(cleaned) || /%(?:25|2e|2f|5c)/i.test(cleaned)) {
      return undefined;
    }
    return cleaned;
  }
  if (!isSafeHttpsUrl(cleaned)) return undefined;
  try {
    const parsed = new URL(cleaned);
    if (parsed.username || parsed.password || parsed.search || parsed.hash) return undefined;
    if (hasParentTraversal(parsed.pathname)) return undefined;
  } catch {
    return undefined;
  }
  return cleaned;
}

/**
 * 校验 Twikoo 目标值：放行 isSafeHttpsUrl 或合法 CloudBase 纯标识符 envId。
 * 拒绝 javascript: / vbscript: / data: 及非本地 http://。
 */
export function isSafeTwikooTarget(value: string): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || hasControlChars(trimmed)) return false;
  if (/^(?:javascript|vbscript|data):/i.test(trimmed)) return false;
  if (/^https?:\/\//i.test(trimmed)) {
    return isSafeHttpsUrl(trimmed);
  }
  if (trimmed.includes(':')) return false;
  return TWIKOO_ENVID_RE.test(trimmed);
}

/** 校验 Giscus 仓库格式（owner/repo）。 */
export function isValidGiscusRepo(repo: string): boolean {
  if (typeof repo !== 'string') return false;
  return GISCUS_REPO_RE.test(repo.trim());
}

/**
 * 规范化本地图片路径提示：若用户粘贴了前导 `public/images/...`，自动去掉 `public/` 并标记提示。
 */
export function normalizeLocalImageHint(url: string): {
  url: string;
  strippedPublicPrefix: boolean;
} {
  const trimmed = url.trim();
  const match = trimmed.match(/^(?:\.\/|\/)?public\/(images\/.+)$/i);
  if (match) {
    return {
      url: match[1],
      strippedPublicPrefix: true,
    };
  }
  return {
    url: trimmed,
    strippedPublicPrefix: false,
  };
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('读取图片文件失败'));
      }
    };
    reader.onerror = () => reject(new Error('读取图片文件失败'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('图片解码失败，请更换有效图片文件'));
    img.src = src;
  });
}

function measureUtf8Bytes(value: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(value).length;
  }
  return value.length;
}

/**
 * 使用 HTML5 Canvas 将本地上传图片等比压缩为 WebP DataURL（不支持时自动降级 JPEG）。
 * 当输出体积超过 warnBytes（默认 120KB）时返回中文 warning 建议改放 public/images/。
 */
export async function compressImageToWebP(
  file: File,
  options: CompressImageOptions = {},
): Promise<CompressImageResult> {
  if (!file || typeof file.type !== 'string' || !file.type.startsWith('image/')) {
    throw new Error('请选择有效的图片文件（PNG / JPG / WebP / GIF）');
  }
  if (file.type.toLowerCase() === 'image/svg+xml') {
    throw new Error('出于安全考虑，不支持上传 SVG 图片');
  }

  const maxWidth =
    typeof options.maxWidth === 'number' && options.maxWidth > 0 ? options.maxWidth : 600;
  const rawQuality = typeof options.quality === 'number' ? options.quality : 0.82;
  const quality = Math.max(0.1, Math.min(1, rawQuality));
  const warnBytes =
    typeof options.warnBytes === 'number' && options.warnBytes > 0
      ? options.warnBytes
      : DEFAULT_IMAGE_WARN_BYTES;

  const sourceDataUrl = await readFileAsDataUrl(file);
  const img = await loadImageElement(sourceDataUrl);

  const naturalWidth = img.naturalWidth || img.width;
  const naturalHeight = img.naturalHeight || img.height;
  if (naturalWidth <= 0 || naturalHeight <= 0) {
    throw new Error('无法识别图片尺寸');
  }

  const scale = naturalWidth > maxWidth ? maxWidth / naturalWidth : 1;
  const targetWidth = Math.max(1, Math.round(naturalWidth * scale));
  const targetHeight = Math.max(1, Math.round(naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('当前浏览器不支持 Canvas 图片压缩');
  }
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  let dataUrl = canvas.toDataURL('image/webp', quality);
  if (!dataUrl.startsWith('data:image/webp')) {
    dataUrl = canvas.toDataURL('image/jpeg', quality);
  }

  const byteSize = measureUtf8Bytes(dataUrl);
  const warning =
    byteSize > warnBytes
      ? `压缩后体积约 ${(byteSize / 1024).toFixed(1)} KB（超过 ${(warnBytes / 1024).toFixed(0)} KB 建议值），建议将图片放入仓库 public/images/ 目录并用相对路径引用，避免 data.json 膨胀。`
      : undefined;

  return { dataUrl, byteSize, warning };
}
