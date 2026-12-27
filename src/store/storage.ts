import type { AnimeBentoData } from '../types/schema';
import { normalizeAnimeBentoData, serializeAnimeBentoData } from '../data/migrate';

export type StorageScope = 'local' | 'session';

export const STORAGE_NAMES = {
  draft: 'draft:v1',
  sandbox: 'sandbox:v1',
  bgmCache: 'bgm_cache:v1',
  ghPat: 'gh_pat',
} as const;

function getPathname(): string {
  if (typeof window === 'undefined') return '/';
  return window.location.pathname || '/';
}

/**
 * 统一生成按 pathname 隔离的存储 Key，防 GitHub Pages 同源子路径冲突。
 */
export function getStorageKey(name: string): string {
  return `animebento:${getPathname()}:${name}`;
}

function getStorageArea(scope: StorageScope): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return scope === 'local' ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

export function readRawStorageItem(scope: StorageScope, name: string): string | null {
  const area = getStorageArea(scope);
  if (!area) return null;
  try {
    return area.getItem(getStorageKey(name));
  } catch {
    return null;
  }
}

export function writeRawStorageItem(scope: StorageScope, name: string, value: string): boolean {
  const area = getStorageArea(scope);
  if (!area) return false;
  try {
    area.setItem(getStorageKey(name), value);
    return true;
  } catch {
    // 处理 QuotaExceededError / 隐私模式禁用存储等异常，不崩溃
    return false;
  }
}

export function removeStorageItem(scope: StorageScope, name: string): void {
  const area = getStorageArea(scope);
  if (!area) return;
  try {
    area.removeItem(getStorageKey(name));
  } catch {
    // 忽略移除异常
  }
}

export function readJsonStorage<T>(scope: StorageScope, name: string): T | null {
  const raw = readRawStorageItem(scope, name);
  if (raw === null) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function writeJsonStorage<T>(scope: StorageScope, name: string, value: T): boolean {
  try {
    return writeRawStorageItem(scope, name, JSON.stringify(value));
  } catch {
    return false;
  }
}

/** 读取并校验站长本地草稿（localStorage）。损坏或版本不符时安全返回 null。 */
export function readDraft(): AnimeBentoData | null {
  const parsed = readJsonStorage<unknown>('local', STORAGE_NAMES.draft);
  if (parsed === null) return null;
  try {
    return normalizeAnimeBentoData(parsed);
  } catch {
    return null;
  }
}

/** 以确定性白名单序列化写入站长本地草稿（localStorage），绝不写入 PAT 或脏字段。 */
export function writeDraft(data: AnimeBentoData): boolean {
  try {
    const serialized = serializeAnimeBentoData(data);
    return writeRawStorageItem('local', STORAGE_NAMES.draft, serialized);
  } catch {
    return false;
  }
}

export function clearDraft(): void {
  removeStorageItem('local', STORAGE_NAMES.draft);
}

/** 访客「从夯到拉」试玩沙盒（localStorage）。 */
export function readSandbox<T = unknown>(): T | null {
  return readJsonStorage<T>('local', STORAGE_NAMES.sandbox);
}

export function writeSandbox<T>(value: T): boolean {
  return writeJsonStorage('local', STORAGE_NAMES.sandbox, value);
}

export function clearSandbox(): void {
  removeStorageItem('local', STORAGE_NAMES.sandbox);
}

/** Bangumi 搜索会话缓存（sessionStorage）。 */
export function readBgmCache<T = unknown>(): T | null {
  return readJsonStorage<T>('session', STORAGE_NAMES.bgmCache);
}

export function writeBgmCache<T>(value: T): boolean {
  return writeJsonStorage('session', STORAGE_NAMES.bgmCache, value);
}

export function clearBgmCache(): void {
  removeStorageItem('session', STORAGE_NAMES.bgmCache);
}

/** GitHub Fine-Grained PAT（严格仅限 sessionStorage 会话内存，绝不写入 localStorage）。 */
export function readGitHubPat(): string | null {
  const pat = readRawStorageItem('session', STORAGE_NAMES.ghPat);
  if (!pat) return null;
  const trimmed = pat.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function writeGitHubPat(pat: string): boolean {
  const trimmed = pat.trim();
  if (!trimmed) {
    clearGitHubPat();
    return true;
  }
  return writeRawStorageItem('session', STORAGE_NAMES.ghPat, trimmed);
}

export function clearGitHubPat(): void {
  removeStorageItem('session', STORAGE_NAMES.ghPat);
}
