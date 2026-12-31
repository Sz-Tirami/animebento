import console from 'node:console';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const LAIN_BGM_PIC_RE = /^https?:\/\/lain\.bgm\.tv\/(?:r\/\d+\/)?pic\/([^?#\\]+)$/i;
const ALLOWED_IMAGE_CONTENT_TYPE_RE = /^image\/(jpeg|jpg|png|webp|gif|avif)(?:\s*;|$)/i;
const MAX_CONCURRENCY = 4;
const REQUEST_TIMEOUT_MS = 10_000;
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const ALLOWED_EXTS = ['webp', 'jpg', 'png', 'gif', 'avif'];

function parseArgs(argv) {
  const opts = {
    input: 'public/data.json',
    outDir: 'public/covers',
    width: 400,
    dryRun: false,
    force: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      opts.dryRun = true;
    } else if (arg === '--force') {
      opts.force = true;
    } else if (arg === '--input' || arg === '--out-dir' || arg === '--width') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) {
        throw new Error(`${arg} 缺少有效参数值`);
      }
      i += 1;
      if (arg === '--input') {
        opts.input = value;
      } else if (arg === '--out-dir') {
        opts.outDir = value;
      } else {
        if (!/^(400|600)$/.test(value.trim())) {
          throw new Error(`--width 仅支持 400 或 600，当前值: ${value}`);
        }
        opts.width = Number.parseInt(value, 10);
      }
    } else {
      throw new Error(`未知或缺少参数值的选项: ${arg}`);
    }
  }

  return opts;
}

function normalizeBgmUrl(rawUrl, width) {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  const match = trimmed.match(LAIN_BGM_PIC_RE);
  if (!match) return null;
  const picPath = match[1];
  if (picPath.includes('..') || /[?#\\]/.test(picPath)) return null;
  return `https://lain.bgm.tv/r/${width}/pic/${picPath}`;
}

function hashUrl(url) {
  return crypto.createHash('sha1').update(url).digest('hex').slice(0, 12);
}

export function extFromContentType(contentType) {
  const lower = String(contentType || '').split(';')[0].trim().toLowerCase();
  if (lower === 'image/webp') return 'webp';
  if (lower === 'image/png') return 'png';
  if (lower === 'image/gif') return 'gif';
  if (lower === 'image/avif') return 'avif';
  if (lower === 'image/jpeg' || lower === 'image/jpg') return 'jpg';
  return null;
}

export function extFromUrl(url) {
  try {
    const pathname = new globalThis.URL(url).pathname.toLowerCase();
    if (pathname.endsWith('.webp')) return 'webp';
    if (pathname.endsWith('.png')) return 'png';
    if (pathname.endsWith('.gif')) return 'gif';
    if (pathname.endsWith('.avif')) return 'avif';
    if (pathname.endsWith('.jpeg') || pathname.endsWith('.jpg')) return 'jpg';
  } catch {
    // ignore invalid URL
  }
  return 'jpg';
}

export function resolvePublicPrefix(outDir, baseDir = process.cwd()) {
  const publicDir = path.resolve(baseDir, 'public');
  const resolvedOutDir = path.resolve(baseDir, outDir);
  const rel = path.relative(publicDir, resolvedOutDir);
  if (rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) {
    throw new Error(`--out-dir 必须位于 public/ 目录内，当前值超出 public/: ${outDir}`);
  }
  if (!rel) return '';
  return rel.split(path.sep).filter(Boolean).join('/');
}

export function collectTargets(data, width) {
  const refs = [];
  const pushRef = (obj, key) => {
    if (!obj || typeof obj !== 'object') return;
    const normalized = normalizeBgmUrl(obj[key], width);
    if (normalized) {
      refs.push({ obj, key, normalized });
    }
  };

  if (data?.profile && typeof data.profile === 'object') {
    pushRef(data.profile, 'avatarUrl');
  }

  if (data?.theme?.backgroundType === 'image') {
    pushRef(data.theme, 'backgroundValue');
  }

  if (data?.catalog?.anime && typeof data.catalog.anime === 'object') {
    for (const item of Object.values(data.catalog.anime)) {
      pushRef(item, 'coverUrl');
    }
  }

  if (data?.catalog?.characters && typeof data.catalog.characters === 'object') {
    for (const item of Object.values(data.catalog.characters)) {
      pushRef(item, 'coverUrl');
    }
  }

  if (data?.catalog?.voiceActors && typeof data.catalog.voiceActors === 'object') {
    for (const item of Object.values(data.catalog.voiceActors)) {
      pushRef(item, 'coverUrl');
    }
  }

  if (Array.isArray(data?.rankings?.boards)) {
    for (const board of data.rankings.boards) {
      if (board?.items && typeof board.items === 'object') {
        for (const item of Object.values(board.items)) {
          pushRef(item, 'coverUrl');
        }
      }
    }
  }

  return refs;
}

async function findExistingFile(outDir, hash) {
  for (const ext of ALLOWED_EXTS) {
    const filename = `${hash}.${ext}`;
    const fullPath = path.join(outDir, filename);
    try {
      const stat = await fs.stat(fullPath);
      if (stat.isFile() && stat.size > 0) {
        return filename;
      }
    } catch {
      // file does not exist
    }
  }
  return null;
}

async function readResponseBytesWithLimit(res, maxBytes) {
  const contentLengthHeader = res.headers.get('content-length');
  if (contentLengthHeader) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      void res.body?.cancel();
      throw new Error(`图片体积超过上限（${Math.round(maxBytes / (1024 * 1024))}MB）`);
    }
  }

  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader();
    const chunks = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel();
          throw new Error(`图片体积超过上限（${Math.round(maxBytes / (1024 * 1024))}MB）`);
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return merged;
  }

  const buffer = new Uint8Array(await res.arrayBuffer());
  if (buffer.byteLength > maxBytes) {
    throw new Error(`图片体积超过上限（${Math.round(maxBytes / (1024 * 1024))}MB）`);
  }
  return buffer;
}

export async function downloadCover(url, hash, outDir, maxBytes = MAX_IMAGE_BYTES) {
  const controller = new globalThis.AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let tmpPath = '';

  try {
    const res = await globalThis.fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'image/*' },
      redirect: 'error',
    });

    if (!res.ok) {
      void res.body?.cancel();
      throw new Error(`HTTP ${res.status}`);
    }

    const contentType = res.headers.get('content-type') || '';
    if (!ALLOWED_IMAGE_CONTENT_TYPE_RE.test(contentType.trim())) {
      void res.body?.cancel();
      throw new Error(`非位图图片响应: ${contentType || '(空)'}`);
    }

    const buffer = await readResponseBytesWithLimit(res, maxBytes);
    if (buffer.byteLength === 0) {
      throw new Error('响应内容为空');
    }

    const ext = extFromContentType(contentType) || extFromUrl(url);
    const filename = `${hash}.${ext}`;
    const destPath = path.join(outDir, filename);
    tmpPath = `${destPath}.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;

    await fs.writeFile(tmpPath, buffer);
    await fs.rename(tmpPath, destPath);
    tmpPath = '';
    return filename;
  } finally {
    globalThis.clearTimeout(timer);
    if (tmpPath) {
      await fs.unlink(tmpPath).catch(() => {});
    }
  }
}

async function runPool(items, concurrency, worker) {
  let cursor = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      await worker(items[index], index);
    }
  });
  await Promise.all(runners);
}

export { parseArgs, normalizeBgmUrl, hashUrl };

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const publicPrefix = resolvePublicPrefix(opts.outDir, process.cwd());
  const inputPath = path.resolve(process.cwd(), opts.input);
  const outDir = path.resolve(process.cwd(), opts.outDir);

  const rawText = await fs.readFile(inputPath, 'utf8');
  const data = JSON.parse(rawText);
  const refs = collectTargets(data, opts.width);
  const uniqueUrls = [...new Set(refs.map((r) => r.normalized))];

  if (uniqueUrls.length === 0) {
    console.log(`[sync-covers] 未发现 lain.bgm.tv 图片链接（input=${opts.input}）`);
    return;
  }

  if (!opts.dryRun) {
    await fs.mkdir(outDir, { recursive: true });
  }

  const urlToFilename = new Map();
  let cachedCount = 0;
  let downloadedCount = 0;
  let pendingCount = 0;
  let failedCount = 0;

  const jobs = [];
  for (const url of uniqueUrls) {
    const hash = hashUrl(url);
    if (!opts.force) {
      const existing = await findExistingFile(outDir, hash);
      if (existing) {
        urlToFilename.set(url, existing);
        cachedCount += 1;
        continue;
      }
    }
    if (opts.dryRun) {
      pendingCount += 1;
      continue;
    }
    jobs.push({ url, hash });
  }

  if (!opts.dryRun && jobs.length > 0) {
    await runPool(jobs, MAX_CONCURRENCY, async ({ url, hash }) => {
      try {
        const filename = await downloadCover(url, hash, outDir);
        urlToFilename.set(url, filename);
        downloadedCount += 1;
      } catch (err) {
        failedCount += 1;
        const message = err instanceof Error ? err.message : String(err);
        console.warn(`[sync-covers] 下载失败，保留原链: ${url} (${message})`);
      }
    });
  }

  let updatedRefs = 0;
  if (!opts.dryRun) {
    for (const ref of refs) {
      const filename = urlToFilename.get(ref.normalized);
      if (!filename) continue;
      const nextValue = publicPrefix ? `${publicPrefix}/${filename}` : `./${filename}`;
      if (ref.obj[ref.key] !== nextValue) {
        ref.obj[ref.key] = nextValue;
        updatedRefs += 1;
      }
    }

    if (updatedRefs > 0) {
      let inputTmpPath = `${inputPath}.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
      try {
        await fs.writeFile(inputTmpPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
        await fs.rename(inputTmpPath, inputPath);
        inputTmpPath = '';
      } finally {
        if (inputTmpPath) {
          await fs.unlink(inputTmpPath).catch(() => {});
        }
      }
    }
  }

  if (opts.dryRun) {
    console.log(
      `[sync-covers] dry-run 完成：扫描 ${refs.length} 处（唯一 ${uniqueUrls.length}），已存在 ${cachedCount}，待下载 ${pendingCount}（未落盘、未改写 ${opts.input}）`,
    );
  } else {
    console.log(
      `[sync-covers] 完成：扫描 ${refs.length} 处（唯一 ${uniqueUrls.length}），命中缓存 ${cachedCount}，新下载 ${downloadedCount}，失败 ${failedCount}，回写 ${updatedRefs} 处`,
    );
  }
}

const isDirectExecution =
  typeof process.argv[1] === 'string' && path.resolve(process.argv[1]) === __filename;

if (isDirectExecution) {
  main().catch((err) => {
    console.error(`[sync-covers] 错误: ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  });
}
