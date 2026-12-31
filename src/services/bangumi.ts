import type { AiringDay, AnimeEntity, BangumiSearchCategory } from '../types/schema';
import { readBgmCache, writeBgmCache } from '../store/storage';
import { sanitizeImageProxyPrefix } from '../utils/imageCompress';

export type BangumiImageWidth = 100 | 200 | 400 | 600 | 800 | 1200;

export interface BangumiSearchResult {
  bangumiId: number;
  name: string;
  originalName?: string;
  coverUrl?: string;
  year?: number;
  summary?: string;
}

export interface BangumiRelationItem {
  bangumiId: number;
  relation: string;
  name: string;
  originalName?: string;
  coverUrl?: string;
  type: number;
}

export interface BangumiCharacterSubject {
  bangumiId: number;
  name: string;
  originalName?: string;
  /** Bangumi subject type: 1=书籍, 2=动画, 3=音乐, 4=游戏, 6=三次元 */
  type: number;
  /** 角色担当，如 "主角" / "配角" / "客串" */
  staff?: string;
  coverUrl?: string;
}

export interface AiringWeekdayHint {
  airingDay?: AiringDay;
  source: 'calendar' | 'airDate' | 'none';
  note?: string;
}

interface BangumiImages {
  large?: string;
  common?: string;
  medium?: string;
  small?: string;
  grid?: string;
}

interface BangumiInfoboxItem {
  key?: unknown;
  value?: unknown;
}

interface BangumiRawItem {
  id?: unknown;
  name?: unknown;
  name_cn?: unknown;
  summary?: unknown;
  date?: unknown;
  images?: BangumiImages;
  infobox?: BangumiInfoboxItem[];
}

interface BangumiRawRelationItem {
  id?: unknown;
  type?: unknown;
  relation?: unknown;
  name?: unknown;
  name_cn?: unknown;
  images?: BangumiImages;
}

interface BangumiCalendarEntry {
  weekday?: {
    id?: unknown;
  };
  items?: Array<{ id?: unknown }>;
}

interface BangumiSearchResponse {
  data?: unknown;
}

/**
 * 契约硬红线：仅允许发送 CORS 白名单内的标准头，严禁添加任何非白名单自定义请求头。
 */
const BANGUMI_POST_HEADERS: Readonly<Record<string, string>> = {
  'Content-Type': 'application/json',
  Accept: 'application/json',
};

const BANGUMI_GET_HEADERS: Readonly<Record<string, string>> = {
  Accept: 'application/json',
};

const RETRY_DELAYS_MS: readonly number[] = [1000, 2500];
const MAX_RETRIES = 2;
const MAX_SESSION_CACHE_ENTRIES = 60;
const MAX_SUBJECT_TAGS = 12;

const LAIN_BGM_PIC_RE = /^https?:\/\/lain\.bgm\.tv\/(?:r\/\d+\/)?pic\/(.+)$/i;
const SAFE_BGM_PIC_PATH_RE = /^[a-zA-Z0-9._\-/]+$/;

function stripQueryAndHash(path: string): string {
  return path.replace(/[?#].*$/, '');
}

function isSafeBgmPicPath(picPath: string): boolean {
  if (!picPath || !SAFE_BGM_PIC_PATH_RE.test(picPath)) return false;
  return !picPath.split('/').some((seg) => seg === '' || seg === '.' || seg === '..');
}

const YEAR_TAG_RE = /^\d{4}(\.\d+)?年?$/;
const YEAR_MONTH_TAG_RE = /^\d{4}年\d{1,2}月(番)?$/;

const NOISE_TAG_SET = new Set([
  'tv',
  'tv动画',
  '电视动画',
  '剧场版',
  '剧场',
  '动画电影',
  '电影',
  'ova',
  'oad',
  'ona',
  'web',
  'web动画',
  '网络动画',
  '网络',
  'sp',
  '日本',
  '日本动画',
  '中国',
  '国产',
  '欧美',
  '韩国',
  '美国',
  '漫画改',
  '漫改',
  '轻小说改',
  '轻改',
  '小说改',
  '游戏改',
  '游改',
  '原创',
  '动画',
  '未确定',
  '续作',
  '续集',
  '前传',
  '番外',
  '总集篇',
  '长篇',
  '短篇',
  '短片',
  '泡面番',
  '补完',
  '新番',
  '未播出',
  '完结',
  '已完结',
  '连载中',
  '其他',
  '无',
  '暂无',
  '待定',
]);

const RELATION_PRIORITY: Readonly<Record<string, number>> = {
  续集: 0,
  前传: 1,
  番外篇: 2,
  主线故事: 3,
  衍生: 4,
  不同演绎: 5,
};

const memoryCache = new Map<string, BangumiSearchResult[]>();
const relationsMemoryCache = new Map<number, BangumiRelationItem[]>();
const tagsMemoryCache = new Map<number, string[]>();
const characterSubjectsMemoryCache = new Map<number, BangumiCharacterSubject[]>();
let calendarMemoryCache: Map<number, AiringDay> | null = null;

/**
 * 将 lain.bgm.tv 原图或任意尺寸缩放图统一改写为带 CORS 响应头的 `/r/{width}/pic/...` 地址。
 * 非 lain.bgm.tv 外链保持原样返回。
 */
export function normalizeBangumiImageUrl(
  url: string,
  width: BangumiImageWidth = 400,
): string {
  const trimmed = url.trim();
  if (!trimmed) return '';
  const match = trimmed.match(LAIN_BGM_PIC_RE);
  if (match) {
    const picPath = stripQueryAndHash(match[1]);
    if (!picPath || /(\.\.|\\|%2e|%5c)/i.test(picPath)) return trimmed;
    return `https://lain.bgm.tv/r/${width}/pic/${picPath}`;
  }
  return trimmed;
}

/**
 * 解析封面最终渲染地址：
 * - 相对路径、data:、blob: 及非 lain.bgm.tv 外链原样直通
 * - lain.bgm.tv 地址先剥离 query/hash 并归一化为 /r/{width}/pic/...，校验路径字符安全后在配置了合法反代前缀时重写为反代路径
 */
export function resolveCoverSrc(
  src: string,
  width: BangumiImageWidth = 400,
  imageProxyPrefix?: string,
): string {
  const trimmed = src.trim();
  if (!trimmed || /^(?:data:|blob:)/i.test(trimmed)) return trimmed;
  const match = trimmed.match(LAIN_BGM_PIC_RE);
  if (!match) return trimmed;
  const picPath = stripQueryAndHash(match[1]);
  if (!picPath || /(\.\.|\\|%2e|%5c)/i.test(picPath)) return trimmed;
  const normalizedDirect = `https://lain.bgm.tv/r/${width}/pic/${picPath}`;
  if (!isSafeBgmPicPath(picPath)) return normalizedDirect;
  const cleanPrefix = sanitizeImageProxyPrefix(imageProxyPrefix);
  if (!cleanPrefix) return normalizedDirect;
  return `${cleanPrefix}/r/${width}/pic/${picPath}`;
}

/** 清空全部内存缓存（搜索结果、关联条目、标签建议、放送表，主要供单元测试隔离使用）。 */
export function clearBangumiMemoryCache(): void {
  memoryCache.clear();
  relationsMemoryCache.clear();
  tagsMemoryCache.clear();
  characterSubjectsMemoryCache.clear();
  calendarMemoryCache = null;
}

function buildCacheKey(category: BangumiSearchCategory, keyword: string): string {
  return `${category}:${keyword.trim().toLowerCase()}`;
}

function buildRelationsCacheKey(bangumiId: number): string {
  return `relations:${bangumiId}`;
}

function buildTagsCacheKey(bangumiId: number): string {
  return `tags:${bangumiId}`;
}

function cloneResults(items: BangumiSearchResult[]): BangumiSearchResult[] {
  return items.map((item) => ({ ...item }));
}

function cloneRelations(items: BangumiRelationItem[]): BangumiRelationItem[] {
  return items.map((item) => ({ ...item }));
}

function readSessionCacheArray(key: string): unknown[] | null {
  const sessionMap = readBgmCache<Record<string, unknown>>();
  if (!sessionMap || typeof sessionMap !== 'object' || Array.isArray(sessionMap)) {
    return null;
  }
  const entry = sessionMap[key];
  return Array.isArray(entry) ? entry : null;
}

function writeSessionCacheArray(key: string, items: unknown[]): void {
  const rawExisting = readBgmCache<Record<string, unknown>>();
  const nextStore: Record<string, unknown[]> = {};
  if (rawExisting && typeof rawExisting === 'object' && !Array.isArray(rawExisting)) {
    for (const [k, v] of Object.entries(rawExisting)) {
      if (k !== key && Array.isArray(v)) {
        nextStore[k] = v;
      }
    }
  }
  nextStore[key] = items;

  const keys = Object.keys(nextStore);
  if (keys.length > MAX_SESSION_CACHE_ENTRIES) {
    const excess = keys.length - MAX_SESSION_CACHE_ENTRIES;
    for (let i = 0; i < excess; i += 1) {
      delete nextStore[keys[i]];
    }
  }
  writeBgmCache(nextStore);
}

function readCachedResults(key: string): BangumiSearchResult[] | null {
  const mem = memoryCache.get(key);
  if (mem) return cloneResults(mem);

  const entry = readSessionCacheArray(key);
  if (!entry) return null;

  const validItems = entry.filter(
    (item): item is BangumiSearchResult =>
      typeof item === 'object' &&
      item !== null &&
      typeof (item as BangumiSearchResult).bangumiId === 'number' &&
      typeof (item as BangumiSearchResult).name === 'string',
  );
  if (validItems.length !== entry.length) return null;

  memoryCache.set(key, cloneResults(validItems));
  return cloneResults(validItems);
}

function writeCachedResults(key: string, items: BangumiSearchResult[]): void {
  const snapshot = cloneResults(items);
  memoryCache.set(key, snapshot);
  writeSessionCacheArray(key, snapshot);
}

function readCachedRelations(bangumiId: number): BangumiRelationItem[] | null {
  const mem = relationsMemoryCache.get(bangumiId);
  if (mem) return cloneRelations(mem);

  const entry = readSessionCacheArray(buildRelationsCacheKey(bangumiId));
  if (!entry) return null;

  const validItems = entry.filter(
    (item): item is BangumiRelationItem =>
      typeof item === 'object' &&
      item !== null &&
      typeof (item as BangumiRelationItem).bangumiId === 'number' &&
      typeof (item as BangumiRelationItem).relation === 'string' &&
      typeof (item as BangumiRelationItem).name === 'string' &&
      typeof (item as BangumiRelationItem).type === 'number',
  );
  if (validItems.length !== entry.length) return null;

  relationsMemoryCache.set(bangumiId, cloneRelations(validItems));
  return cloneRelations(validItems);
}

function writeCachedRelations(bangumiId: number, items: BangumiRelationItem[]): void {
  const snapshot = cloneRelations(items);
  relationsMemoryCache.set(bangumiId, snapshot);
  writeSessionCacheArray(buildRelationsCacheKey(bangumiId), snapshot);
}

function readCachedTags(bangumiId: number): string[] | null {
  const mem = tagsMemoryCache.get(bangumiId);
  if (mem) return [...mem];

  const entry = readSessionCacheArray(buildTagsCacheKey(bangumiId));
  if (!entry) return null;

  const validTags = entry.filter((item): item is string => typeof item === 'string');
  if (validTags.length !== entry.length) return null;

  tagsMemoryCache.set(bangumiId, [...validTags]);
  return [...validTags];
}

function writeCachedTags(bangumiId: number, tags: string[]): void {
  const snapshot = [...tags];
  tagsMemoryCache.set(bangumiId, snapshot);
  writeSessionCacheArray(buildTagsCacheKey(bangumiId), snapshot);
}

function isNoiseSubjectTag(tag: string): boolean {
  const trimmed = tag.trim();
  if (!trimmed) return true;
  if (YEAR_TAG_RE.test(trimmed) || YEAR_MONTH_TAG_RE.test(trimmed)) return true;
  return NOISE_TAG_SET.has(trimmed.toLowerCase());
}

function createAbortError(): Error {
  if (typeof DOMException === 'function') {
    return new DOMException('请求已取消', 'AbortError');
  }
  const err = new Error('请求已取消');
  err.name = 'AbortError';
  return err;
}

function isAbortError(error: unknown): boolean {
  return (
    (typeof DOMException === 'function' &&
      error instanceof DOMException &&
      error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError')
  );
}

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(createAbortError());
  }
  return new Promise<void>((resolve, reject) => {
    const timer = globalThis.setTimeout(() => {
      cleanup();
      resolve();
    }, ms);

    const onAbort = () => {
      globalThis.clearTimeout(timer);
      cleanup();
      reject(createAbortError());
    };

    const cleanup = () => {
      signal?.removeEventListener('abort', onAbort);
    };

    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function extractChineseNameFromInfobox(infobox?: BangumiInfoboxItem[]): string | undefined {
  if (!Array.isArray(infobox)) return undefined;
  const entry = infobox.find((item) => item?.key === '简体中文名');
  if (entry && typeof entry.value === 'string' && entry.value.trim().length > 0) {
    return entry.value.trim();
  }
  return undefined;
}

function pickRawImage(images?: BangumiImages): string | undefined {
  if (!images || typeof images !== 'object') return undefined;
  const candidates = [images.medium, images.common, images.large, images.small, images.grid];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim().length > 0) {
      return candidate.trim();
    }
  }
  return undefined;
}

function parseYear(rawDate: unknown): number | undefined {
  if (typeof rawDate !== 'string') return undefined;
  const match = rawDate.match(/^(\d{4})/);
  if (!match) return undefined;
  const year = Number.parseInt(match[1], 10);
  if (Number.isNaN(year) || year < 1900 || year > 2100) return undefined;
  return year;
}

function normalizeBangumiItem(raw: unknown): BangumiSearchResult | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as BangumiRawItem;
  if (typeof item.id !== 'number' || !Number.isFinite(item.id)) return null;

  const rawOriginalName = typeof item.name === 'string' ? item.name.trim() : '';
  const rawChineseName =
    typeof item.name_cn === 'string' && item.name_cn.trim().length > 0
      ? item.name_cn.trim()
      : extractChineseNameFromInfobox(item.infobox);

  const displayName = rawChineseName || rawOriginalName;
  if (!displayName) return null;

  const result: BangumiSearchResult = {
    bangumiId: item.id,
    name: displayName,
  };

  if (rawOriginalName && rawOriginalName !== displayName) {
    result.originalName = rawOriginalName;
  }

  const rawCover = pickRawImage(item.images);
  if (rawCover) {
    result.coverUrl = normalizeBangumiImageUrl(rawCover, 400);
  }

  const year = parseYear(item.date);
  if (year !== undefined) {
    result.year = year;
  }

  if (typeof item.summary === 'string' && item.summary.trim().length > 0) {
    result.summary = item.summary.trim();
  }

  return result;
}

function getEndpointAndBody(
  category: BangumiSearchCategory,
  keyword: string,
): { url: string; body: Record<string, unknown> } {
  switch (category) {
    case 'anime':
      return {
        url: 'https://api.bgm.tv/v0/search/subjects?limit=12&offset=0',
        body: { keyword, filter: { type: [2] } },
      };
    case 'book':
      return {
        url: 'https://api.bgm.tv/v0/search/subjects?limit=12&offset=0',
        body: { keyword, filter: { type: [1] } },
      };
    case 'game':
      return {
        url: 'https://api.bgm.tv/v0/search/subjects?limit=12&offset=0',
        body: { keyword, filter: { type: [4] } },
      };
    case 'character':
      return {
        url: 'https://api.bgm.tv/v0/search/characters?limit=12&offset=0',
        body: { keyword },
      };
    case 'voiceActor':
      return {
        url: 'https://api.bgm.tv/v0/search/persons?limit=12&offset=0',
        body: { keyword },
      };
  }
}

async function fetchJsonWithRetry(
  url: string,
  init: Omit<RequestInit, 'signal'>,
  signal?: AbortSignal,
  errorLabel = 'Bangumi 请求',
): Promise<unknown> {
  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    if (signal?.aborted) {
      throw createAbortError();
    }

    let response: Response;
    try {
      response = await fetch(url, {
        ...init,
        signal,
      });
    } catch (error) {
      if (isAbortError(error) || signal?.aborted) {
        throw createAbortError();
      }
      throw error instanceof Error
        ? error
        : new Error('Bangumi 网络请求失败，请检查网络连接');
    }

    if (response.ok) {
      return response.json();
    }

    const isRetryable = response.status === 429 || (response.status >= 500 && response.status < 600);
    lastError = new Error(
      response.status === 429
        ? 'Bangumi 接口请求过于频繁（HTTP 429），请稍后再试'
        : `${errorLabel}失败（HTTP ${response.status}）`,
    );

    if (!isRetryable || attempt >= MAX_RETRIES) {
      throw lastError;
    }

    const delayMs = RETRY_DELAYS_MS[attempt] ?? RETRY_DELAYS_MS[RETRY_DELAYS_MS.length - 1];
    await sleepWithAbort(delayMs, signal);
  }

  throw lastError ?? new Error(`${errorLabel}失败`);
}

function normalizeRelationItem(raw: unknown): BangumiRelationItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as BangumiRawRelationItem;
  if (typeof item.id !== 'number' || !Number.isFinite(item.id)) return null;

  const rawOriginalName = typeof item.name === 'string' ? item.name.trim() : '';
  const rawChineseName = typeof item.name_cn === 'string' ? item.name_cn.trim() : '';
  const displayName = rawChineseName || rawOriginalName;
  if (!displayName) return null;

  const relation =
    typeof item.relation === 'string' && item.relation.trim().length > 0
      ? item.relation.trim()
      : '相关';
  const type = typeof item.type === 'number' && Number.isFinite(item.type) ? item.type : 0;

  const result: BangumiRelationItem = {
    bangumiId: item.id,
    relation,
    name: displayName,
    type,
  };

  if (rawOriginalName && rawOriginalName !== displayName) {
    result.originalName = rawOriginalName;
  }

  const rawCover = pickRawImage(item.images);
  if (rawCover) {
    result.coverUrl = normalizeBangumiImageUrl(rawCover, 400);
  }

  return result;
}

function bangumiWeekdayToAiringDay(weekdayId: unknown): AiringDay | undefined {
  if (typeof weekdayId !== 'number' || !Number.isInteger(weekdayId)) return undefined;
  if (weekdayId === 7) return 0;
  if (weekdayId >= 1 && weekdayId <= 6) return weekdayId as AiringDay;
  return undefined;
}

function parseAirDateToAiringDay(rawDate: unknown): AiringDay | undefined {
  if (typeof rawDate !== 'string') return undefined;
  const match = rawDate.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!match) return undefined;
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return undefined;
  }
  return date.getDay() as AiringDay;
}

async function loadCalendarWeekdayMap(signal?: AbortSignal): Promise<Map<number, AiringDay>> {
  if (calendarMemoryCache !== null) {
    return calendarMemoryCache;
  }

  const json = await fetchJsonWithRetry(
    'https://api.bgm.tv/calendar',
    {
      method: 'GET',
      headers: { ...BANGUMI_GET_HEADERS },
    },
    signal,
    'Bangumi 放送表请求',
  );

  const map = new Map<number, AiringDay>();
  if (Array.isArray(json)) {
    for (const rawGroup of json) {
      if (!rawGroup || typeof rawGroup !== 'object') continue;
      const group = rawGroup as BangumiCalendarEntry;
      const airingDay = bangumiWeekdayToAiringDay(group.weekday?.id);
      if (airingDay === undefined || !Array.isArray(group.items)) continue;
      for (const entry of group.items) {
        if (entry && typeof entry.id === 'number' && Number.isFinite(entry.id)) {
          map.set(entry.id, airingDay);
        }
      }
    }
  }

  calendarMemoryCache = map;
  return map;
}

/**
 * 浏览器直连 Bangumi v0 搜索接口（支持跨媒介分类：动画 / 漫画 / 游戏 / 角色 / 声优）。
 * - 内置内存 + sessionStorage 双层缓存（Key 包含 category 隔离）
 * - 对 429 / 5xx 执行指数退避重试（1000ms -> 2500ms，最多重试 2 次）
 * - 支持通过 AbortSignal 立即取消在途请求与退避等待
 * - 返回结果中的 coverUrl 已规范化为 /r/400/
 */
export async function searchBangumi(
  category: BangumiSearchCategory,
  keyword: string,
  signal?: AbortSignal,
): Promise<BangumiSearchResult[]> {
  const trimmed = keyword.trim();
  if (!trimmed) return [];
  if (signal?.aborted) {
    throw createAbortError();
  }

  const cacheKey = buildCacheKey(category, trimmed);
  const cached = readCachedResults(cacheKey);
  if (cached !== null) {
    return cached;
  }

  const { url, body } = getEndpointAndBody(category, trimmed);
  const json = (await fetchJsonWithRetry(
    url,
    {
      method: 'POST',
      headers: { ...BANGUMI_POST_HEADERS },
      body: JSON.stringify(body),
    },
    signal,
    'Bangumi 搜索请求',
  )) as BangumiSearchResponse;

  const list = Array.isArray(json?.data) ? json.data : [];
  const normalized = list
    .map(normalizeBangumiItem)
    .filter((item): item is BangumiSearchResult => item !== null);
  writeCachedResults(cacheKey, normalized);
  return cloneResults(normalized);
}

/**
 * 获取指定条目的关联作品（续集、前传、番外篇、衍生等）。
 * - 排序优先级：续集 > 前传 > 番外篇 > 主线故事 > 衍生 > 不同演绎 > 其他
 * - 同等优先级下优先呈现动画（type === 2）
 * - 内置内存 + sessionStorage 双层缓存并支持 AbortSignal 取消
 */
export async function fetchSubjectRelations(
  bangumiId: number,
  signal?: AbortSignal,
): Promise<BangumiRelationItem[]> {
  if (!Number.isFinite(bangumiId) || bangumiId <= 0) return [];
  if (signal?.aborted) {
    throw createAbortError();
  }

  const cached = readCachedRelations(bangumiId);
  if (cached !== null) {
    return cached;
  }

  const json = await fetchJsonWithRetry(
    `https://api.bgm.tv/v0/subjects/${bangumiId}/subjects`,
    {
      method: 'GET',
      headers: { ...BANGUMI_GET_HEADERS },
    },
    signal,
    'Bangumi 关联条目请求',
  );

  const list = Array.isArray(json) ? json : [];
  const normalized = list
    .map(normalizeRelationItem)
    .filter((item): item is BangumiRelationItem => item !== null)
    .sort((a, b) => {
      const priorityA = RELATION_PRIORITY[a.relation] ?? 6;
      const priorityB = RELATION_PRIORITY[b.relation] ?? 6;
      if (priorityA !== priorityB) return priorityA - priorityB;
      const animeRankA = a.type === 2 ? 0 : 1;
      const animeRankB = b.type === 2 ? 0 : 1;
      return animeRankA - animeRankB;
    });

  writeCachedRelations(bangumiId, normalized);
  return cloneRelations(normalized);
}

/**
 * 查询番剧放送星期参考（仅限编辑态由用户主动点击触发）。
 * 1. 优先查 /calendar（内存缓存避免重复请求），weekday.id 7 -> 0，其余 1..6；
 * 2. 未命中则回退 /v0/subjects/{bangumiId} 解析首播日期 date（无时区偏移）；
 * 3. 无法确定时返回 source: 'none'。
 */
export async function fetchAiringWeekdayHint(
  bangumiId: number,
  signal?: AbortSignal,
): Promise<AiringWeekdayHint> {
  if (signal?.aborted) {
    throw createAbortError();
  }
  if (!Number.isFinite(bangumiId) || bangumiId <= 0) {
    return { source: 'none', note: '未找到放送星期，请手动选择' };
  }

  try {
    const calendarMap = await loadCalendarWeekdayMap(signal);
    const hitDay = calendarMap.get(bangumiId);
    if (hitDay !== undefined) {
      return { airingDay: hitDay, source: 'calendar' };
    }
  } catch (error) {
    if (isAbortError(error) || signal?.aborted) {
      throw createAbortError();
    }
    // 放送表接口异常时继续回退到条目详情首播日期
  }

  try {
    const json = await fetchJsonWithRetry(
      `https://api.bgm.tv/v0/subjects/${bangumiId}`,
      {
        method: 'GET',
        headers: { ...BANGUMI_GET_HEADERS },
      },
      signal,
      'Bangumi 条目详情请求',
    );

    if (json && typeof json === 'object') {
      const airingDay = parseAirDateToAiringDay((json as BangumiRawItem).date);
      if (airingDay !== undefined) {
        return { airingDay, source: 'airDate' };
      }
    }
  } catch (error) {
    if (isAbortError(error) || signal?.aborted) {
      throw createAbortError();
    }
  }

  return { source: 'none', note: '未找到放送星期，请手动选择' };
}

/**
 * 获取指定番剧条目的 Bangumi 社区标签建议（仅限编辑态由用户手动点击触发）。
 * - 严格仅发送 Accept: application/json（禁设 User-Agent）
 * - 按 count 降序排列，过滤年份/TV/剧场版/OVA/日本/漫画改/原创等噪音元标签
 * - 返回前 12 个去重简洁题材标签
 * - 内置内存 + sessionStorage（bgm_cache:v1, key 前缀 tags:{bangumiId}）双层缓存并支持 AbortSignal 取消
 */
export async function fetchSubjectTags(
  bangumiId: number,
  signal?: AbortSignal,
): Promise<string[]> {
  if (!Number.isInteger(bangumiId) || bangumiId <= 0) return [];
  if (signal?.aborted) {
    throw createAbortError();
  }

  const cached = readCachedTags(bangumiId);
  if (cached !== null) {
    return cached;
  }

  const json = await fetchJsonWithRetry(
    `https://api.bgm.tv/v0/subjects/${bangumiId}`,
    {
      method: 'GET',
      headers: { ...BANGUMI_GET_HEADERS },
    },
    signal,
    'Bangumi 标签建议请求',
  );

  const rawTags =
    json && typeof json === 'object' && Array.isArray((json as { tags?: unknown }).tags)
      ? (json as { tags: unknown[] }).tags
      : [];

  const parsed = rawTags
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const obj = item as { name?: unknown; count?: unknown };
      if (typeof obj.name !== 'string') return null;
      const name = obj.name.trim();
      if (!name || isNoiseSubjectTag(name)) return null;
      const count = typeof obj.count === 'number' && Number.isFinite(obj.count) ? obj.count : 0;
      return { name, count };
    })
    .filter((entry): entry is { name: string; count: number } => entry !== null)
    .sort((a, b) => b.count - a.count);

  const result: string[] = [];
  const seen = new Set<string>();
  for (const item of parsed) {
    const dedupeKey = item.name.toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    result.push(item.name);
    if (result.length >= MAX_SUBJECT_TAGS) break;
  }

  writeCachedTags(bangumiId, result);
  return [...result];
}

const CHAR_SUBJECT_TYPE_RANK: Readonly<Record<number, number>> = { 2: 0, 4: 1, 1: 2 };

function subjectStaffRank(staff?: string): number {
  if (!staff) return 2;
  if (staff.includes('主角')) return 0;
  if (staff.includes('配角')) return 1;
  return 2;
}

function readCachedCharacterSubjects(characterId: number): BangumiCharacterSubject[] | null {
  const mem = characterSubjectsMemoryCache.get(characterId);
  if (mem) return mem.map((item) => ({ ...item }));

  const entry = readSessionCacheArray(`char_subjects:${characterId}`);
  if (!entry) return null;

  const valid = entry.filter(
    (item): item is BangumiCharacterSubject =>
      typeof item === 'object' &&
      item !== null &&
      typeof (item as BangumiCharacterSubject).bangumiId === 'number' &&
      typeof (item as BangumiCharacterSubject).name === 'string' &&
      typeof (item as BangumiCharacterSubject).type === 'number',
  );
  if (valid.length !== entry.length) return null;

  characterSubjectsMemoryCache.set(
    characterId,
    valid.map((item) => ({ ...item })),
  );
  return valid.map((item) => ({ ...item }));
}

function writeCachedCharacterSubjects(
  characterId: number,
  items: BangumiCharacterSubject[],
): void {
  const snapshot = items.map((item) => ({ ...item }));
  characterSubjectsMemoryCache.set(characterId, snapshot);
  writeSessionCacheArray(`char_subjects:${characterId}`, snapshot);
}

/**
 * 获取角色关联出处作品（仅限编辑态由用户主动触发）。
 * - 严格仅发送 Accept: application/json（禁设 User-Agent）
 * - 排序：动画(2) > 游戏(4) > 书籍(1) > 其他；主角 > 配角 > 其他；原始顺序兜底
 * - 缓存于内存与 bgm_cache:v1（key: char_subjects:{characterId}），响应 AbortSignal
 */
export async function fetchCharacterSubjects(
  characterId: number,
  signal?: AbortSignal,
): Promise<BangumiCharacterSubject[]> {
  if (!Number.isInteger(characterId) || characterId <= 0) return [];
  if (signal?.aborted) {
    throw createAbortError();
  }

  const cached = readCachedCharacterSubjects(characterId);
  if (cached !== null) {
    return cached;
  }

  const json = await fetchJsonWithRetry(
    `https://api.bgm.tv/v0/characters/${characterId}/subjects`,
    {
      method: 'GET',
      headers: { ...BANGUMI_GET_HEADERS },
    },
    signal,
    'Bangumi 角色出处请求',
  );

  const list = Array.isArray(json) ? json : [];
  const normalized = list
    .map((raw, idx): { item: BangumiCharacterSubject; idx: number } | null => {
      if (!raw || typeof raw !== 'object') return null;
      const obj = raw as {
        id?: unknown;
        type?: unknown;
        staff?: unknown;
        name?: unknown;
        name_cn?: unknown;
        image?: unknown;
        images?: BangumiImages;
      };
      if (typeof obj.id !== 'number' || !Number.isFinite(obj.id)) return null;
      const rawOrig = typeof obj.name === 'string' ? obj.name.trim() : '';
      const rawCn = typeof obj.name_cn === 'string' ? obj.name_cn.trim() : '';
      const name = rawCn || rawOrig;
      if (!name) return null;

      const item: BangumiCharacterSubject = {
        bangumiId: obj.id,
        name,
        type: typeof obj.type === 'number' && Number.isFinite(obj.type) ? obj.type : 0,
      };
      if (rawOrig && rawOrig !== name) item.originalName = rawOrig;
      if (typeof obj.staff === 'string' && obj.staff.trim()) item.staff = obj.staff.trim();
      const rawImg =
        typeof obj.image === 'string' && obj.image.trim()
          ? obj.image.trim()
          : pickRawImage(obj.images);
      if (rawImg) item.coverUrl = normalizeBangumiImageUrl(rawImg, 400);
      return { item, idx };
    })
    .filter((entry): entry is { item: BangumiCharacterSubject; idx: number } => entry !== null)
    .sort((a, b) => {
      const typeDiff =
        (CHAR_SUBJECT_TYPE_RANK[a.item.type] ?? 3) - (CHAR_SUBJECT_TYPE_RANK[b.item.type] ?? 3);
      if (typeDiff !== 0) return typeDiff;
      const staffDiff = subjectStaffRank(a.item.staff) - subjectStaffRank(b.item.staff);
      if (staffDiff !== 0) return staffDiff;
      return a.idx - b.idx;
    })
    .map((entry) => entry.item);

  writeCachedCharacterSubjects(characterId, normalized);
  return normalized.map((item) => ({ ...item }));
}

/**
 * 将 Bangumi 角色出处作品匹配到站内番剧库 ID：
 * 1. bangumiId 精确匹配优先；
 * 2. 否则按 name / originalName 小写精确匹配站内 name / originalName / aliases[]。
 */
export function matchCatalogAnimeBySubject(
  catalogAnime: Record<string, AnimeEntity>,
  subject: BangumiCharacterSubject,
): string | undefined {
  const animeList = Object.values(catalogAnime);
  if (Number.isInteger(subject.bangumiId) && subject.bangumiId > 0) {
    for (const anime of animeList) {
      if (anime.bangumiId === subject.bangumiId) return anime.id;
    }
  }

  const targets = new Set<string>();
  const sName = subject.name.trim().toLowerCase();
  const sOrig = subject.originalName?.trim().toLowerCase();
  if (sName) targets.add(sName);
  if (sOrig) targets.add(sOrig);
  if (targets.size === 0) return undefined;

  for (const anime of animeList) {
    const names = [anime.name, anime.originalName, ...(anime.aliases ?? [])];
    for (const candidate of names) {
      const norm = candidate?.trim().toLowerCase();
      if (norm && targets.has(norm)) return anime.id;
    }
  }
  return undefined;
}
