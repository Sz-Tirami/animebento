import {
  ANIME_TIER_ORDER,
  CHARACTER_SECTION_ORDER,
  MODULE_META,
  type AiringDay,
  type AnimeBentoData,
  type AnimeBentoDataV1,
  type AnimeEntity,
  type AnimeMediaFormat,
  type AnimeTierEntry,
  type AnimeTierGroup,
  type AnimeTierKey,
  type AnnualAnimeEntry,
  type AnnualWatchLogEntry,
  type BentoLayoutItem,
  type BentoModuleId,
  type BentoSpan,
  type BgmConfig,
  type BgmTrack,
  type Catalog,
  type CharacterEntity,
  type CharacterSectionGroup,
  type CharacterSectionKey,
  type CharacterWallEntry,
  type CoverFitMode,
  type GuestbookConfig,
  type GuestbookProvider,
  type LegacyFlatInitialData,
  type MediaKind,
  type PlanToWatchEntry,
  type ProfileConfig,
  type RankingBoard,
  type RankingItem,
  type RankingTierDef,
  type SiteMeta,
  type ThemeConfig,
  type ThemePresetId,
  type VoiceActorEntity,
  type WatchingEntry,
} from '../types/schema';
import {
  ANIME_TIER_FRAMEWORK_PRESETS,
  DEFAULT_CHARACTER_SECTIONS,
  DEFAULT_META,
  DEFAULT_PROFILE,
  DEFAULT_THEME,
  MODULE_ORDER,
  THEME_CONSTRAINTS,
  createDefaultRankingBoard,
} from './defaults';
import {
  isSafeHttpsUrl,
  isSafeImageUrl,
  isSafeMediaUrl,
  isSafeTwikooTarget,
  isValidGiscusRepo,
  sanitizeImageProxyPrefix,
} from '../utils/imageCompress';

const WATCHING_SUFFIX_RE = /[（(]在看[)）]\s*$/;
const REMARK_SUFFIX_RE = /[（(]([^（）()]+)[)）]\s*$/;

const ANIME_ALIAS_CANONICAL_MAP: Record<string, { canonical: string; alias?: string }> = {
  jojo: { canonical: 'JOJO', alias: 'jojo' },
  mygo: { canonical: 'Mygo', alias: 'mygo' },
  狐妖: { canonical: '狐妖小红娘', alias: '狐妖' },
  狐妖小红娘: { canonical: '狐妖小红娘', alias: '狐妖' },
  谭雅: { canonical: '谭雅战记', alias: '谭雅' },
  谭雅战记: { canonical: '谭雅战记', alias: '谭雅' },
  狼辛: { canonical: '狼与香辛料', alias: '狼辛' },
  狼与香辛料: { canonical: '狼与香辛料', alias: '狼辛' },
  无职: { canonical: '无职转生', alias: '无职' },
  无职转生: { canonical: '无职转生', alias: '无职' },
};

const THEME_PRESET_IDS: readonly ThemePresetId[] = [
  'bento-light',
  'midnight-nebula',
  'sakura-glass',
  'slate-night',
] as const;

const MEDIA_KINDS: readonly MediaKind[] = ['anime', 'character', 'voiceActor'] as const;
const RANKING_PRESET_TYPES = ['h2l', 'tier', 'custom'] as const;
const COVER_FIT_MODES: readonly CoverFitMode[] = ['cover-top', 'cover-center', 'contain'] as const;
const ANIME_MEDIA_FORMATS: readonly AnimeMediaFormat[] = [
  'TV',
  '剧场版',
  'OVA',
  '漫画',
  '系列',
] as const;
const AIRING_TIME_RE = /^(?:[01]?\d|2[0-3]):[0-5]\d$/;
const MAX_ANIME_TAGS = 20;
const MAX_CUSTOM_BADGE_LEN = 16;
const MAX_AVATAR_QUOTES = 30;
const MAX_AVATAR_QUOTE_LEN = 120;
const WATCH_LOG_YEAR_RE = /^\d{4}$/;
const MAX_WATCH_LOG_SEASON_LEN = 20;
const MAX_WATCH_LOG_REVIEW_LEN = 500;
const GUESTBOOK_PROVIDERS: readonly GuestbookProvider[] = [
  'none',
  'waline',
  'twikoo',
  'giscus',
] as const;

const V1_ANIME_TIER_ID_MAP: Record<AnimeTierKey, string> = {
  'S++': 'tier-s-plus',
  S: 'tier-s',
  A: 'tier-a',
  B: 'tier-b',
  C: 'tier-c',
};

const V1_CHARACTER_SECTION_ID_MAP: Record<CharacterSectionKey, string> = {
  'S++': 'sec-s-plus',
  S: 'sec-s',
  A: 'sec-a',
  男主: 'sec-male',
  女儿: 'sec-daughter',
};

function isPrototypePollutionKey(key: string): boolean {
  return key === '__proto__' || key === 'constructor' || key === 'prototype';
}

function makeUniqueGroupId(baseId: string, seen: Set<string>): string {
  const cleanBase = baseId.trim();
  if (!seen.has(cleanBase)) {
    seen.add(cleanBase);
    return cleanBase;
  }
  let counter = 2;
  while (seen.has(`${cleanBase}-${counter}`)) {
    counter += 1;
  }
  const uniqueId = `${cleanBase}-${counter}`;
  seen.add(uniqueId);
  return uniqueId;
}

function sanitizeCoverFit(value: unknown): CoverFitMode | undefined {
  if (typeof value === 'string' && (COVER_FIT_MODES as readonly string[]).includes(value)) {
    return value as CoverFitMode;
  }
  return undefined;
}

function sanitizeMediaFormat(value: unknown): AnimeMediaFormat | undefined {
  if (typeof value === 'string' && (ANIME_MEDIA_FORMATS as readonly string[]).includes(value)) {
    return value as AnimeMediaFormat;
  }
  return undefined;
}

function sanitizeCustomBadge(value: unknown): string | undefined {
  const trimmed = asNonEmptyString(value);
  if (!trimmed) return undefined;
  return Array.from(trimmed).slice(0, MAX_CUSTOM_BADGE_LEN).join('');
}

function sanitizeAiringDay(value: unknown): AiringDay | undefined {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 6) {
    return value as AiringDay;
  }
  return undefined;
}

function sanitizeAiringTime(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return AIRING_TIME_RE.test(trimmed) ? trimmed : undefined;
}

const utf8Encoder = new TextEncoder();

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asNonEmptyString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function asOptionalString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function asStringArray(value: unknown, maxLen?: number): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of value) {
    if (typeof item === 'string') {
      const trimmed = item.trim();
      if (trimmed.length > 0 && !seen.has(trimmed)) {
        seen.add(trimmed);
        result.push(trimmed);
        if (maxLen !== undefined && result.length >= maxLen) break;
      }
    }
  }
  return result;
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function deepClonePlain(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(deepClonePlain);
  }
  if (isRecord(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (isPrototypePollutionKey(k)) continue;
      if (v !== undefined) {
        out[k] = deepClonePlain(v);
      }
    }
    return out;
  }
  return value;
}

function fnv1a32Hex(input: string): string {
  const bytes = utf8Encoder.encode(input);
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function slugifyAscii(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function deterministicEntityId(kind: MediaKind, canonicalName: string): string {
  const prefix = kind === 'anime' ? 'anime' : kind === 'character' ? 'char' : 'va';
  const normalized = canonicalName.trim().toLowerCase();
  const slug = slugifyAscii(normalized);
  const hash4 = fnv1a32Hex(`${kind}:${normalized}`).slice(0, 4);
  return slug ? `${prefix}-${slug}-${hash4}` : `${prefix}-${hash4}`;
}

interface ParsedAnimeTitle {
  canonicalName: string;
  aliases: string[];
  remark?: string;
  isWatching: boolean;
}

function parseAnimeTitle(rawTitle: string): ParsedAnimeTitle {
  let working = rawTitle.trim();
  let isWatching = false;

  if (WATCHING_SUFFIX_RE.test(working)) {
    isWatching = true;
    working = working.replace(WATCHING_SUFFIX_RE, '').trim();
  }

  let remark: string | undefined;
  const remarkMatch = working.match(REMARK_SUFFIX_RE);
  if (remarkMatch && remarkMatch[1]) {
    const candidateBase = working.replace(REMARK_SUFFIX_RE, '').trim();
    if (candidateBase.length > 0) {
      remark = remarkMatch[1].trim();
      working = candidateBase;
    }
  }

  const lookup = ANIME_ALIAS_CANONICAL_MAP[working.toLowerCase()];
  const canonicalName = lookup ? lookup.canonical : working;
  const aliases: string[] = [];

  if (lookup?.alias && lookup.alias.toLowerCase() !== canonicalName.toLowerCase()) {
    aliases.push(lookup.alias);
  } else if (working.toLowerCase() !== canonicalName.toLowerCase()) {
    aliases.push(working);
  }

  return {
    canonicalName,
    aliases,
    ...(remark ? { remark } : {}),
    isWatching,
  };
}

function isModuleId(value: unknown): value is BentoModuleId {
  return typeof value === 'string' && value in MODULE_META;
}

function clampModuleSpan(id: BentoModuleId, span: unknown): BentoSpan {
  const rule = MODULE_META[id];
  if (span === 'full' || span === 'half') {
    if (rule.allowedSpans.includes(span)) return span;
  }
  return rule.defaultSpan;
}

function isValidThemePreset(value: unknown): value is ThemePresetId {
  return typeof value === 'string' && (THEME_PRESET_IDS as readonly string[]).includes(value);
}

function isValidMediaKind(value: unknown): value is MediaKind {
  return typeof value === 'string' && (MEDIA_KINDS as readonly string[]).includes(value);
}

function isValidEntityRef(
  ref: { kind: MediaKind; id: string },
  catalog: Catalog,
): boolean {
  if (ref.kind === 'anime') return Object.prototype.hasOwnProperty.call(catalog.anime, ref.id);
  if (ref.kind === 'character') {
    return Object.prototype.hasOwnProperty.call(catalog.characters, ref.id);
  }
  return Object.prototype.hasOwnProperty.call(catalog.voiceActors, ref.id);
}

export function isLegacyFlatInitialData(raw: unknown): raw is LegacyFlatInitialData {
  if (!isRecord(raw)) return false;
  if ('schemaVersion' in raw) return false;
  return (
    isRecord(raw.animeTiers) &&
    Array.isArray(raw.annualAnime) &&
    isRecord(raw.favoriteCharacters) &&
    Array.isArray(raw.favoriteVoiceActors) &&
    Array.isArray(raw.watching) &&
    Array.isArray(raw.planToWatch)
  );
}

export function isAnimeBentoDataV1(raw: unknown): raw is AnimeBentoDataV1 {
  if (!isRecord(raw)) return false;
  if (raw.schemaVersion !== 1) return false;
  return (
    isRecord(raw.meta) &&
    isRecord(raw.profile) &&
    isRecord(raw.theme) &&
    Array.isArray(raw.layout) &&
    isRecord(raw.catalog) &&
    Array.isArray(raw.annualAnime) &&
    isRecord(raw.animeTierWall) &&
    isRecord(raw.characterWall) &&
    isRecord(raw.watchStatus) &&
    isRecord(raw.rankings)
  );
}

export function isAnimeBentoData(raw: unknown): raw is AnimeBentoData {
  if (!isRecord(raw)) return false;
  if (raw.schemaVersion !== 2) return false;
  return (
    isRecord(raw.meta) &&
    isRecord(raw.profile) &&
    isRecord(raw.theme) &&
    Array.isArray(raw.layout) &&
    isRecord(raw.catalog) &&
    Array.isArray(raw.annualAnime) &&
    isRecord(raw.animeTierWall) &&
    Array.isArray(raw.animeTierWall.tiers) &&
    isRecord(raw.characterWall) &&
    Array.isArray(raw.characterWall.sections) &&
    isRecord(raw.watchStatus) &&
    isRecord(raw.rankings)
  );
}

function sanitizeMeta(raw: unknown): SiteMeta {
  const src = isRecord(raw) ? raw : {};
  const meta: SiteMeta = {
    title: asNonEmptyString(src.title) ?? DEFAULT_META.title,
  };
  const description = asOptionalString(src.description);
  if (description !== undefined) meta.description = description;
  const githubRepo = asNonEmptyString(src.githubRepo);
  if (githubRepo !== undefined) meta.githubRepo = githubRepo;
  const githubBranch = asNonEmptyString(src.githubBranch);
  meta.githubBranch = githubBranch ?? DEFAULT_META.githubBranch;
  const dataFilePath = asNonEmptyString(src.dataFilePath);
  meta.dataFilePath = dataFilePath ?? DEFAULT_META.dataFilePath;
  if (typeof src.hideEditButton === 'boolean') {
    meta.hideEditButton = src.hideEditButton;
  } else {
    meta.hideEditButton = DEFAULT_META.hideEditButton;
  }
  const imageProxyPrefix = sanitizeImageProxyPrefix(src.imageProxyPrefix);
  if (imageProxyPrefix !== undefined) {
    meta.imageProxyPrefix = imageProxyPrefix;
  }
  return meta;
}

function sanitizeSafeImageUrl(value: unknown): string | undefined {
  const trimmed = asNonEmptyString(value);
  if (!trimmed) return undefined;
  return isSafeImageUrl(trimmed) ? trimmed : undefined;
}

function sanitizeAvatarQuotes(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const result: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    const truncated = Array.from(trimmed).slice(0, MAX_AVATAR_QUOTE_LEN).join('');
    result.push(truncated);
    if (result.length >= MAX_AVATAR_QUOTES) break;
  }
  return result;
}

function sanitizeGuestbook(raw: unknown): GuestbookConfig | undefined {
  if (!isRecord(raw)) return undefined;
  const provider: GuestbookProvider =
    typeof raw.provider === 'string' &&
    (GUESTBOOK_PROVIDERS as readonly string[]).includes(raw.provider)
      ? (raw.provider as GuestbookProvider)
      : 'none';

  const guestbook: GuestbookConfig = {
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : false,
    provider,
  };

  const title = asNonEmptyString(raw.title);
  if (title !== undefined) guestbook.title = title;
  const subtitle = asOptionalString(raw.subtitle);
  if (subtitle !== undefined) guestbook.subtitle = subtitle;

  const rawServerUrl = asNonEmptyString(raw.serverUrl);
  if (rawServerUrl !== undefined) {
    if (provider === 'waline') {
      if (isSafeHttpsUrl(rawServerUrl)) {
        guestbook.serverUrl = rawServerUrl;
      }
    } else if (provider === 'twikoo') {
      if (isSafeTwikooTarget(rawServerUrl)) {
        guestbook.serverUrl = rawServerUrl;
      }
    } else if (!/^(?:javascript|vbscript|data):/i.test(rawServerUrl)) {
      guestbook.serverUrl = rawServerUrl;
    }
  }

  const giscusRepo = asNonEmptyString(raw.giscusRepo);
  if (giscusRepo !== undefined && isValidGiscusRepo(giscusRepo)) {
    guestbook.giscusRepo = giscusRepo;
  }
  const giscusRepoId = asNonEmptyString(raw.giscusRepoId);
  if (giscusRepoId !== undefined) guestbook.giscusRepoId = giscusRepoId;
  const giscusCategory = asNonEmptyString(raw.giscusCategory);
  if (giscusCategory !== undefined) guestbook.giscusCategory = giscusCategory;
  const giscusCategoryId = asNonEmptyString(raw.giscusCategoryId);
  if (giscusCategoryId !== undefined) guestbook.giscusCategoryId = giscusCategoryId;

  if (typeof raw.allowCustomAvatar === 'boolean') {
    guestbook.allowCustomAvatar = raw.allowCustomAvatar;
  }

  return guestbook;
}

function sanitizeBgm(raw: unknown): BgmConfig | undefined {
  if (!isRecord(raw)) return undefined;
  const enabled = typeof raw.enabled === 'boolean' ? raw.enabled : false;
  const tracks: BgmTrack[] = [];
  const seenIds = new Set<string>();

  if (Array.isArray(raw.tracks)) {
    for (let idx = 0; idx < raw.tracks.length; idx += 1) {
      const entry = raw.tracks[idx];
      if (!isRecord(entry)) continue;
      const title = asNonEmptyString(entry.title);
      const url = asNonEmptyString(entry.url);
      if (!title || !url || !isSafeMediaUrl(url)) continue;

      const rawId = asNonEmptyString(entry.id);
      const baseId = rawId && !isPrototypePollutionKey(rawId) ? rawId : `track-${idx + 1}`;
      const id = makeUniqueGroupId(baseId, seenIds);
      const artist = asNonEmptyString(entry.artist);

      tracks.push({
        id,
        title,
        ...(artist !== undefined ? { artist } : {}),
        url,
      });
    }
  }

  return { enabled, tracks };
}

function sanitizeProfile(raw: unknown, catalog: Catalog): ProfileConfig {
  const src = isRecord(raw) ? raw : {};
  const rawVaIds = Array.isArray(src.favoriteVoiceActorIds) ? src.favoriteVoiceActorIds : [];
  const seenVa = new Set<string>();
  const favoriteVoiceActorIds: string[] = [];
  for (const id of rawVaIds) {
    if (
      typeof id === 'string' &&
      !seenVa.has(id) &&
      Object.prototype.hasOwnProperty.call(catalog.voiceActors, id)
    ) {
      seenVa.add(id);
      favoriteVoiceActorIds.push(id);
    }
  }

  const profile: ProfileConfig = {
    nickname: asNonEmptyString(src.nickname) ?? DEFAULT_PROFILE.nickname,
    otakuSinceYear:
      typeof src.otakuSinceYear === 'number' && Number.isFinite(src.otakuSinceYear)
        ? Math.round(src.otakuSinceYear)
        : DEFAULT_PROFILE.otakuSinceYear,
    bio: asOptionalString(src.bio) ?? DEFAULT_PROFILE.bio,
    favoriteVoiceActorIds,
  };

  const avatarUrl = sanitizeSafeImageUrl(src.avatarUrl);
  if (avatarUrl !== undefined) profile.avatarUrl = avatarUrl;
  const tags = asStringArray(src.tags);
  if (tags !== undefined) profile.tags = tags;
  const avatarQuotes = sanitizeAvatarQuotes(src.avatarQuotes);
  if (avatarQuotes !== undefined) profile.avatarQuotes = avatarQuotes;
  return profile;
}

function sanitizeTheme(raw: unknown): ThemeConfig {
  const src = isRecord(raw) ? raw : {};
  const mode = src.mode === 'dark' ? 'dark' : 'light';
  const preset = isValidThemePreset(src.preset) ? src.preset : DEFAULT_THEME.preset;
  const backgroundType =
    src.backgroundType === 'solid' ||
    src.backgroundType === 'gradient' ||
    src.backgroundType === 'image'
      ? src.backgroundType
      : DEFAULT_THEME.backgroundType;

  const rawBackgroundValue = asNonEmptyString(src.backgroundValue);
  const backgroundValue =
    backgroundType === 'image'
      ? (sanitizeSafeImageUrl(rawBackgroundValue) ?? '')
      : (rawBackgroundValue ?? DEFAULT_THEME.backgroundValue);

  return {
    mode,
    preset,
    accentColor: asNonEmptyString(src.accentColor) ?? DEFAULT_THEME.accentColor,
    backgroundType,
    backgroundValue,
    cardRadius: clampNumber(
      src.cardRadius,
      THEME_CONSTRAINTS.cardRadius.min,
      THEME_CONSTRAINTS.cardRadius.max,
      THEME_CONSTRAINTS.cardRadius.default,
    ),
    glassBlur: clampNumber(
      src.glassBlur,
      THEME_CONSTRAINTS.glassBlur.min,
      THEME_CONSTRAINTS.glassBlur.max,
      THEME_CONSTRAINTS.glassBlur.default,
    ),
    glassOpacity: clampNumber(
      src.glassOpacity,
      THEME_CONSTRAINTS.glassOpacity.min,
      THEME_CONSTRAINTS.glassOpacity.max,
      THEME_CONSTRAINTS.glassOpacity.default,
    ),
  };
}

function sanitizeLayout(raw: unknown): BentoLayoutItem[] {
  const items: BentoLayoutItem[] = [];
  const seen = new Set<BentoModuleId>();

  if (Array.isArray(raw)) {
    for (const entry of raw) {
      if (!isRecord(entry) || !isModuleId(entry.id) || seen.has(entry.id)) continue;
      seen.add(entry.id);
      items.push({
        id: entry.id,
        enabled: typeof entry.enabled === 'boolean' ? entry.enabled : true,
        span: clampModuleSpan(entry.id, entry.span),
      });
    }
  }

  for (const id of MODULE_ORDER) {
    if (!seen.has(id)) {
      items.push({
        id,
        enabled: id !== 'guestbook' && id !== 'annualWatchLog',
        span: MODULE_META[id].defaultSpan,
      });
    }
  }

  return items;
}

function sanitizeBaseEntityFields<T extends AnimeEntity | CharacterEntity | VoiceActorEntity>(
  target: T,
  src: Record<string, unknown>,
): T {
  const originalName = asNonEmptyString(src.originalName);
  if (originalName !== undefined) target.originalName = originalName;
  const aliases = asStringArray(src.aliases);
  if (aliases !== undefined) target.aliases = aliases;
  const coverUrl = sanitizeSafeImageUrl(src.coverUrl);
  if (coverUrl !== undefined) target.coverUrl = coverUrl;
  const coverFit = sanitizeCoverFit(src.coverFit);
  if (coverFit !== undefined) target.coverFit = coverFit;
  if (typeof src.bangumiId === 'number' && Number.isFinite(src.bangumiId)) {
    target.bangumiId = Math.round(src.bangumiId);
  }
  if (typeof src.year === 'number' && Number.isFinite(src.year)) {
    target.year = Math.round(src.year);
  }
  const note = asOptionalString(src.note);
  if (note !== undefined) target.note = note;
  return target;
}

function sanitizeCatalog(raw: unknown): Catalog {
  const src = isRecord(raw) ? raw : {};
  const anime: Record<string, AnimeEntity> = {};
  const characters: Record<string, CharacterEntity> = {};
  const voiceActors: Record<string, VoiceActorEntity> = {};

  if (isRecord(src.anime)) {
    for (const [key, value] of Object.entries(src.anime)) {
      if (isPrototypePollutionKey(key) || !isRecord(value)) continue;
      const name = asNonEmptyString(value.name);
      const id = asNonEmptyString(key);
      if (!id || !name) continue;
      const entity: AnimeEntity = sanitizeBaseEntityFields({ id, kind: 'anime', name }, value);
      const tags = asStringArray(value.tags, MAX_ANIME_TAGS);
      if (tags !== undefined) entity.tags = tags;
      const mediaFormat = sanitizeMediaFormat(value.mediaFormat);
      if (mediaFormat !== undefined) entity.mediaFormat = mediaFormat;
      const customBadge = sanitizeCustomBadge(value.customBadge);
      if (customBadge !== undefined) entity.customBadge = customBadge;
      const seriesKey = asNonEmptyString(value.seriesKey);
      if (seriesKey !== undefined) entity.seriesKey = seriesKey;
      anime[id] = entity;
    }
  }

  if (isRecord(src.characters)) {
    for (const [key, value] of Object.entries(src.characters)) {
      if (isPrototypePollutionKey(key) || !isRecord(value)) continue;
      const name = asNonEmptyString(value.name);
      const id = asNonEmptyString(key);
      if (!id || !name) continue;
      const entity: CharacterEntity = sanitizeBaseEntityFields(
        { id, kind: 'character', name },
        value,
      );
      const sourceWork = asNonEmptyString(value.sourceWork);
      if (sourceWork !== undefined) entity.sourceWork = sourceWork;
      const sourceAnimeId = asNonEmptyString(value.sourceAnimeId);
      if (sourceAnimeId !== undefined && Object.prototype.hasOwnProperty.call(anime, sourceAnimeId)) {
        entity.sourceAnimeId = sourceAnimeId;
      }
      characters[id] = entity;
    }
  }

  if (isRecord(src.voiceActors)) {
    for (const [key, value] of Object.entries(src.voiceActors)) {
      if (isPrototypePollutionKey(key) || !isRecord(value)) continue;
      const name = asNonEmptyString(value.name);
      const id = asNonEmptyString(key);
      if (!id || !name) continue;
      const entity: VoiceActorEntity = sanitizeBaseEntityFields(
        { id, kind: 'voiceActor', name },
        value,
      );
      const representativeRoles = asStringArray(value.representativeRoles);
      if (representativeRoles !== undefined) entity.representativeRoles = representativeRoles;
      voiceActors[id] = entity;
    }
  }

  return { anime, characters, voiceActors };
}

function sanitizeRankingItem(
  key: string,
  value: unknown,
  catalog: Catalog,
): RankingItem | null {
  if (!isRecord(value)) return null;
  const id = asNonEmptyString(key);
  const label = asNonEmptyString(value.label);
  if (!id || !label) return null;

  let entityRef: { kind: MediaKind; id: string } | undefined;
  if (isRecord(value.entityRef)) {
    const kind = value.entityRef.kind;
    const refId = asNonEmptyString(value.entityRef.id);
    if (isValidMediaKind(kind) && refId) {
      const candidate = { kind, id: refId };
      if (!isValidEntityRef(candidate, catalog)) {
        return null;
      }
      entityRef = candidate;
    } else {
      return null;
    }
  }

  const item: RankingItem = { id, label };
  const coverUrl = sanitizeSafeImageUrl(value.coverUrl);
  if (coverUrl !== undefined) item.coverUrl = coverUrl;
  if (entityRef !== undefined) item.entityRef = entityRef;
  const roast = asOptionalString(value.roast);
  if (roast !== undefined) item.roast = roast;
  return item;
}

function sanitizeRankingBoard(raw: unknown, catalog: Catalog): RankingBoard | null {
  if (!isRecord(raw)) return null;
  const id = asNonEmptyString(raw.id);
  const title = asNonEmptyString(raw.title);
  if (!id || !title) return null;

  const presetType =
    typeof raw.presetType === 'string' &&
    (RANKING_PRESET_TYPES as readonly string[]).includes(raw.presetType)
      ? (raw.presetType as 'h2l' | 'tier' | 'custom')
      : 'h2l';

  const items: Record<string, RankingItem> = {};
  if (isRecord(raw.items)) {
    for (const [key, value] of Object.entries(raw.items)) {
      if (isPrototypePollutionKey(key)) continue;
      const clean = sanitizeRankingItem(key, value, catalog);
      if (clean) items[clean.id] = clean;
    }
  }

  const placedIds = new Set<string>();
  const tiers: RankingTierDef[] = [];
  if (Array.isArray(raw.tiers)) {
    for (const entry of raw.tiers) {
      if (!isRecord(entry)) continue;
      const tierId = asNonEmptyString(entry.id);
      const label = asNonEmptyString(entry.label);
      const color = asNonEmptyString(entry.color);
      if (!tierId || !label || !color) continue;

      const itemIds: string[] = [];
      if (Array.isArray(entry.itemIds)) {
        for (const itemId of entry.itemIds) {
          if (
            typeof itemId === 'string' &&
            Object.prototype.hasOwnProperty.call(items, itemId) &&
            !placedIds.has(itemId)
          ) {
            placedIds.add(itemId);
            itemIds.push(itemId);
          }
        }
      }

      const textColor = asNonEmptyString(entry.textColor);
      const tier: RankingTierDef = {
        id: tierId,
        label,
        color,
        ...(textColor !== undefined ? { textColor } : {}),
        itemIds,
      };
      tiers.push(tier);
    }
  }

  const poolItemIds: string[] = [];
  if (Array.isArray(raw.poolItemIds)) {
    for (const itemId of raw.poolItemIds) {
      if (
        typeof itemId === 'string' &&
        Object.prototype.hasOwnProperty.call(items, itemId) &&
        !placedIds.has(itemId)
      ) {
        placedIds.add(itemId);
        poolItemIds.push(itemId);
      }
    }
  }

  const board: RankingBoard = {
    id,
    title,
    presetType,
    tiers,
    poolItemIds,
    items,
  };
  const subtitle = asOptionalString(raw.subtitle);
  if (subtitle !== undefined) board.subtitle = subtitle;
  const updatedAt = asNonEmptyString(raw.updatedAt);
  if (updatedAt !== undefined) board.updatedAt = updatedAt;
  return board;
}

function defaultAnimeTierGroups(): AnimeTierGroup[] {
  return ANIME_TIER_FRAMEWORK_PRESETS[0].tiers.map((tier) => ({
    ...tier,
    entries: [],
  }));
}

function defaultCharacterSectionGroups(): CharacterSectionGroup[] {
  return DEFAULT_CHARACTER_SECTIONS.map((section) => ({
    ...section,
    entries: [],
  }));
}

function sanitizeAnimeTierEntries(rawEntries: unknown, catalog: Catalog): AnimeTierEntry[] {
  if (!Array.isArray(rawEntries)) return [];
  const entries: AnimeTierEntry[] = [];
  const seen = new Set<string>();
  for (const entry of rawEntries) {
    if (!isRecord(entry)) continue;
    const animeId = asNonEmptyString(entry.animeId);
    if (!animeId || seen.has(animeId) || !Object.prototype.hasOwnProperty.call(catalog.anime, animeId)) {
      continue;
    }
    seen.add(animeId);
    const clean: AnimeTierEntry = { animeId };
    const review = asOptionalString(entry.review);
    if (review !== undefined) clean.review = review;
    const remark = asOptionalString(entry.remark);
    if (remark !== undefined) clean.remark = remark;
    entries.push(clean);
  }
  return entries;
}

function sanitizeCharacterWallEntries(
  rawEntries: unknown,
  catalog: Catalog,
): CharacterWallEntry[] {
  if (!Array.isArray(rawEntries)) return [];
  const entries: CharacterWallEntry[] = [];
  const seen = new Set<string>();
  for (const entry of rawEntries) {
    if (!isRecord(entry)) continue;
    const characterId = asNonEmptyString(entry.characterId);
    if (
      !characterId ||
      seen.has(characterId) ||
      !Object.prototype.hasOwnProperty.call(catalog.characters, characterId)
    ) {
      continue;
    }
    seen.add(characterId);
    const clean: CharacterWallEntry = { characterId };
    const comment = asOptionalString(entry.comment);
    if (comment !== undefined) clean.comment = comment;
    entries.push(clean);
  }
  return entries;
}

function sanitizeAnnualWatchLogs(
  rawLogs: unknown,
  catalog: Catalog,
  tiers: readonly AnimeTierGroup[],
): AnnualWatchLogEntry[] | undefined {
  if (!Array.isArray(rawLogs)) return undefined;
  const tierIds = new Set(tiers.map((tier) => tier.id));
  const fallbackTierId = tiers[0]?.id ?? 's';
  const seenIds = new Set<string>();
  const result: AnnualWatchLogEntry[] = [];

  for (const entry of rawLogs) {
    if (!isRecord(entry)) continue;
    const id = asNonEmptyString(entry.id);
    if (!id || isPrototypePollutionKey(id) || seenIds.has(id)) continue;
    const year = asNonEmptyString(entry.year);
    if (!year || !WATCH_LOG_YEAR_RE.test(year)) continue;
    const animeId = asNonEmptyString(entry.animeId);
    if (!animeId || !Object.prototype.hasOwnProperty.call(catalog.anime, animeId)) continue;

    seenIds.add(id);
    const rawTierId = asNonEmptyString(entry.tierId);
    const tierId = rawTierId && tierIds.has(rawTierId) ? rawTierId : fallbackTierId;

    const clean: AnnualWatchLogEntry = { id, year, animeId, tierId };
    const season = asNonEmptyString(entry.season);
    if (season !== undefined) {
      clean.season = Array.from(season).slice(0, MAX_WATCH_LOG_SEASON_LEN).join('');
    }
    const review = asNonEmptyString(entry.review);
    if (review !== undefined) {
      clean.review = Array.from(review).slice(0, MAX_WATCH_LOG_REVIEW_LEN).join('');
    }
    result.push(clean);
  }

  return result.length > 0 ? result : undefined;
}

function normalizeV2Payload(raw: Record<string, unknown>): AnimeBentoData {
  const catalog = sanitizeCatalog(raw.catalog);
  const meta = sanitizeMeta(raw.meta);
  const profile = sanitizeProfile(raw.profile, catalog);
  const theme = sanitizeTheme(raw.theme);
  const layout = sanitizeLayout(raw.layout);

  const annualAnime: AnnualAnimeEntry[] = [];
  if (Array.isArray(raw.annualAnime)) {
    for (const entry of raw.annualAnime) {
      if (!isRecord(entry)) continue;
      const year = asNonEmptyString(entry.year);
      const animeId = asNonEmptyString(entry.animeId);
      if (!year || !animeId) continue;
      if (!Object.prototype.hasOwnProperty.call(catalog.anime, animeId)) continue;
      const clean: AnnualAnimeEntry = { year, animeId };
      const comment = asOptionalString(entry.comment);
      if (comment !== undefined) clean.comment = comment;
      annualAnime.push(clean);
    }
  }

  const rawTierWall = isRecord(raw.animeTierWall) ? raw.animeTierWall : {};
  const watchingBadgeLabel =
    typeof rawTierWall.watchingBadgeLabel === 'string'
      ? rawTierWall.watchingBadgeLabel.trim()
      : '在看';

  const tiers: AnimeTierGroup[] = [];
  const seenTierIds = new Set<string>();
  if (Array.isArray(rawTierWall.tiers)) {
    for (let idx = 0; idx < rawTierWall.tiers.length; idx += 1) {
      const group = rawTierWall.tiers[idx];
      if (!isRecord(group)) continue;
      const rawId = asNonEmptyString(group.id);
      const rawLabel = asNonEmptyString(group.label);
      const label = rawLabel ?? rawId;
      if (!label) continue;
      const fallbackSlug = slugifyAscii(label);
      const baseId = rawId ?? (fallbackSlug ? `tier-${fallbackSlug}` : `tier-${idx + 1}`);
      if (isPrototypePollutionKey(baseId)) continue;
      const id = makeUniqueGroupId(baseId, seenTierIds);
      const color = asNonEmptyString(group.color) ?? '#64748b';
      const subtitle = asNonEmptyString(group.subtitle);
      const cleanGroup: AnimeTierGroup = {
        id,
        label,
        ...(subtitle !== undefined ? { subtitle } : {}),
        color,
        entries: sanitizeAnimeTierEntries(group.entries, catalog),
      };
      tiers.push(cleanGroup);
    }
  }

  const animeTierWall: AnimeBentoData['animeTierWall'] = {
    defaultView: rawTierWall.defaultView === 'compact' ? 'compact' : 'poster',
    watchingBadgeLabel,
    tiers: tiers.length > 0 ? tiers : defaultAnimeTierGroups(),
  };

  const rawCharWall = isRecord(raw.characterWall) ? raw.characterWall : {};
  const sections: CharacterSectionGroup[] = [];
  const seenSectionIds = new Set<string>();
  if (Array.isArray(rawCharWall.sections)) {
    for (let idx = 0; idx < rawCharWall.sections.length; idx += 1) {
      const group = rawCharWall.sections[idx];
      if (!isRecord(group)) continue;
      const rawId = asNonEmptyString(group.id);
      const rawLabel = asNonEmptyString(group.label);
      const label = rawLabel ?? rawId;
      if (!label) continue;
      const fallbackSlug = slugifyAscii(label);
      const baseId = rawId ?? (fallbackSlug ? `sec-${fallbackSlug}` : `sec-${idx + 1}`);
      if (isPrototypePollutionKey(baseId)) continue;
      const id = makeUniqueGroupId(baseId, seenSectionIds);
      const color = asNonEmptyString(group.color);
      const warmStyle = typeof group.warmStyle === 'boolean' ? group.warmStyle : undefined;
      const cleanGroup: CharacterSectionGroup = {
        id,
        label,
        ...(color !== undefined ? { color } : {}),
        ...(warmStyle !== undefined ? { warmStyle } : {}),
        entries: sanitizeCharacterWallEntries(group.entries, catalog),
      };
      sections.push(cleanGroup);
    }
  }

  const characterWall: AnimeBentoData['characterWall'] = {
    displayStyle: rawCharWall.displayStyle === 'badge' ? 'badge' : 'card',
    enableHoloEffect:
      typeof rawCharWall.enableHoloEffect === 'boolean' ? rawCharWall.enableHoloEffect : true,
    sections: sections.length > 0 ? sections : defaultCharacterSectionGroups(),
  };

  const rawWatch = isRecord(raw.watchStatus) ? raw.watchStatus : {};
  const watchingSeen = new Set<string>();
  const watching: WatchingEntry[] = [];
  if (Array.isArray(rawWatch.watching)) {
    for (const entry of rawWatch.watching) {
      if (!isRecord(entry)) continue;
      const animeId = asNonEmptyString(entry.animeId);
      if (
        !animeId ||
        watchingSeen.has(animeId) ||
        !Object.prototype.hasOwnProperty.call(catalog.anime, animeId)
      ) {
        continue;
      }
      watchingSeen.add(animeId);
      const clean: WatchingEntry = { animeId };
      const progress = asOptionalString(entry.progress);
      if (progress !== undefined) clean.progress = progress;
      const note = asOptionalString(entry.note);
      if (note !== undefined) clean.note = note;
      const airingDay = sanitizeAiringDay(entry.airingDay);
      if (airingDay !== undefined) clean.airingDay = airingDay;
      const airingTime = sanitizeAiringTime(entry.airingTime);
      if (airingTime !== undefined) clean.airingTime = airingTime;
      watching.push(clean);
    }
  }

  const planSeen = new Set<string>();
  const planToWatch: PlanToWatchEntry[] = [];
  if (Array.isArray(rawWatch.planToWatch)) {
    for (const entry of rawWatch.planToWatch) {
      if (!isRecord(entry)) continue;
      const animeId = asNonEmptyString(entry.animeId);
      if (
        !animeId ||
        planSeen.has(animeId) ||
        !Object.prototype.hasOwnProperty.call(catalog.anime, animeId)
      ) {
        continue;
      }
      planSeen.add(animeId);
      const clean: PlanToWatchEntry = { animeId };
      if (entry.priority === 'high' || entry.priority === 'normal') {
        clean.priority = entry.priority;
      }
      const note = asOptionalString(entry.note);
      if (note !== undefined) clean.note = note;
      planToWatch.push(clean);
    }
  }

  const rawRankings = isRecord(raw.rankings) ? raw.rankings : {};
  const boards: RankingBoard[] = [];
  const boardIds = new Set<string>();
  if (Array.isArray(rawRankings.boards)) {
    for (const board of rawRankings.boards) {
      const clean = sanitizeRankingBoard(board, catalog);
      if (clean && !boardIds.has(clean.id)) {
        boardIds.add(clean.id);
        boards.push(clean);
      }
    }
  }

  const requestedActiveId = asNonEmptyString(rawRankings.activeBoardId);
  const activeBoardId =
    requestedActiveId && boardIds.has(requestedActiveId)
      ? requestedActiveId
      : (boards[0]?.id ?? '');

  const annualWatchLogs = sanitizeAnnualWatchLogs(
    raw.annualWatchLogs,
    catalog,
    animeTierWall.tiers,
  );

  const normalized: AnimeBentoData = {
    schemaVersion: 2,
    meta,
    profile,
    theme,
    layout,
    catalog,
    annualAnime,
    ...(annualWatchLogs !== undefined ? { annualWatchLogs } : {}),
    animeTierWall,
    characterWall,
    watchStatus: { watching, planToWatch },
    rankings: {
      activeBoardId,
      allowVisitorSandbox:
        typeof rawRankings.allowVisitorSandbox === 'boolean'
          ? rawRankings.allowVisitorSandbox
          : true,
      boards,
    },
  };

  const guestbook = sanitizeGuestbook(raw.guestbook);
  if (guestbook !== undefined) {
    normalized.guestbook = guestbook;
  }

  const bgm = sanitizeBgm(raw.bgm);
  if (bgm !== undefined) {
    normalized.bgm = bgm;
  }

  if (isRecord(raw.extensions)) {
    normalized.extensions = deepClonePlain(raw.extensions) as Record<string, unknown>;
  }

  return normalized;
}

/**
 * 将 v1.0 数据无损升级为 v2 动态档位/分区结构：
 * - 确定性 ID：tier-s-plus..tier-c 与 sec-s-plus..sec-daughter
 * - 保留 tierLabels、cTierCustomLabel（映射至 C 档 subtitle）、extensions 与全部实体/榜单数据
 * - animeTierWall.watchingBadgeLabel 默认设为 '在看'
 */
export function migrateV1ToV2(v1: AnimeBentoDataV1): AnimeBentoData {
  const defaultPresetTiers = ANIME_TIER_FRAMEWORK_PRESETS[0].tiers;
  const rawTierWall: Record<string, unknown> = isRecord(v1.animeTierWall)
    ? (v1.animeTierWall as Record<string, unknown>)
    : {};
  const rawTierLabels: Record<string, unknown> = isRecord(rawTierWall.tierLabels)
    ? rawTierWall.tierLabels
    : {};
  const rawTiers: Record<string, unknown> = isRecord(rawTierWall.tiers) ? rawTierWall.tiers : {};
  const rawCLabel = asNonEmptyString(rawTierWall.cTierCustomLabel);

  const tiers: AnimeTierGroup[] = ANIME_TIER_ORDER.map((tierKey, idx) => {
    const preset = defaultPresetTiers[idx];
    const customLabel = asNonEmptyString(rawTierLabels[tierKey]);
    const rawEntries = rawTiers[tierKey];
    const subtitle = tierKey === 'C' ? rawCLabel : undefined;
    return {
      id: V1_ANIME_TIER_ID_MAP[tierKey],
      label: customLabel ?? tierKey,
      ...(subtitle !== undefined ? { subtitle } : {}),
      color: preset?.color ?? '#64748b',
      entries: Array.isArray(rawEntries) ? (deepClonePlain(rawEntries) as AnimeTierEntry[]) : [],
    };
  });

  const rawCharWall: Record<string, unknown> = isRecord(v1.characterWall)
    ? (v1.characterWall as Record<string, unknown>)
    : {};
  const rawSections: Record<string, unknown> = isRecord(rawCharWall.sections)
    ? rawCharWall.sections
    : {};

  const sections: CharacterSectionGroup[] = CHARACTER_SECTION_ORDER.map((secKey, idx) => {
    const preset = DEFAULT_CHARACTER_SECTIONS[idx];
    const rawEntries = rawSections[secKey];
    return {
      id: V1_CHARACTER_SECTION_ID_MAP[secKey],
      label: secKey,
      ...(preset?.color !== undefined ? { color: preset.color } : {}),
      warmStyle: secKey === '女儿',
      entries: Array.isArray(rawEntries)
        ? (deepClonePlain(rawEntries) as CharacterWallEntry[])
        : [],
    };
  });

  const v2Candidate: Record<string, unknown> = {
    schemaVersion: 2,
    meta: deepClonePlain(v1.meta),
    profile: deepClonePlain(v1.profile),
    theme: deepClonePlain(v1.theme),
    layout: deepClonePlain(v1.layout),
    catalog: deepClonePlain(v1.catalog),
    annualAnime: deepClonePlain(v1.annualAnime),
    animeTierWall: {
      defaultView: rawTierWall.defaultView === 'compact' ? 'compact' : 'poster',
      watchingBadgeLabel: '在看',
      tiers,
    },
    characterWall: {
      displayStyle: rawCharWall.displayStyle === 'badge' ? 'badge' : 'card',
      sections,
    },
    watchStatus: deepClonePlain(v1.watchStatus),
    rankings: deepClonePlain(v1.rankings),
    ...(isRecord(v1.extensions) ? { extensions: deepClonePlain(v1.extensions) } : {}),
  };

  return normalizeV2Payload(v2Candidate);
}

/**
 * 校验并规范化 AnimeBento 数据结构：
 * - 无缝兼容 schemaVersion === 2、schemaVersion === 1（自动无损升级）与 LegacyFlatInitialData
 * - 钳制模块 span 与主题数值范围，校验新增 v2 字段
 * - 保证动态档位/分区非空且组内 ID 唯一
 * - 过滤指向不存在 catalog ID 的悬空引用与原型污染键
 * - 补全缺失模块并原样透传 extensions 扩展槽
 */
export function normalizeAnimeBentoData(raw: unknown): AnimeBentoData {
  if (isLegacyFlatInitialData(raw)) {
    return migrateLegacyInitialData(raw);
  }
  if (!isRecord(raw)) {
    throw new Error(`不支持的 AnimeBento 数据版本：${typeof raw}（期望 schemaVersion === 1 | 2）`);
  }
  if (raw.schemaVersion === 1) {
    return migrateV1ToV2(raw as unknown as AnimeBentoDataV1);
  }
  if (raw.schemaVersion === 2) {
    return normalizeV2Payload(raw);
  }
  throw new Error(
    `不支持的 AnimeBento 数据版本：${String(raw.schemaVersion)}（期望 schemaVersion === 1 | 2）`,
  );
}

/**
 * 确定性白名单序列化：
 * - 固定顶层键顺序输出 schemaVersion: 2
 * - 逐层白名单拷贝，彻底剔除 PAT、token、_dirty 等未知脏字段
 * - 原样保留 extensions 扩展槽
 */
export function serializeAnimeBentoData(data: AnimeBentoData): string {
  const normalized = normalizeAnimeBentoData(data);

  const ordered: AnimeBentoData = {
    schemaVersion: 2,
    meta: normalized.meta,
    profile: normalized.profile,
    theme: normalized.theme,
    layout: normalized.layout,
    catalog: normalized.catalog,
    annualAnime: normalized.annualAnime,
    ...(normalized.annualWatchLogs !== undefined && normalized.annualWatchLogs.length > 0
      ? { annualWatchLogs: normalized.annualWatchLogs }
      : {}),
    animeTierWall: normalized.animeTierWall,
    characterWall: normalized.characterWall,
    watchStatus: normalized.watchStatus,
    rankings: normalized.rankings,
  };

  if (normalized.guestbook !== undefined) {
    ordered.guestbook = normalized.guestbook;
  }

  if (normalized.bgm !== undefined) {
    ordered.bgm = normalized.bgm;
  }

  if (normalized.extensions !== undefined) {
    ordered.extensions = normalized.extensions;
  }

  return `${JSON.stringify(ordered, null, 2)}\n`;
}

/**
 * 无损迁移根目录 initial-data.json 扁平结构为 AnimeBento v2 数据：
 * - 剥离末尾（在看）后缀并去重同步至 watchStatus.watching
 * - 保留括号范围备注至 AnimeTierEntry.remark
 * - 显式跨区别名去重（仅作用于 kind: 'anime'，绝不混入角色/声优）
 * - 默认生成 1 张预载 S++ 番剧的「我的番剧从夯到拉」榜单
 */
export function migrateLegacyInitialData(legacy: LegacyFlatInitialData): AnimeBentoData {
  const catalog: Catalog = {
    anime: {},
    characters: {},
    voiceActors: {},
  };

  const ensureAnime = (rawTitle: string): { entity: AnimeEntity; parsed: ParsedAnimeTitle } => {
    const parsed = parseAnimeTitle(rawTitle);
    const id = deterministicEntityId('anime', parsed.canonicalName);
    let entity = catalog.anime[id];
    if (!entity) {
      entity = {
        id,
        kind: 'anime',
        name: parsed.canonicalName,
      };
      if (parsed.aliases.length > 0) {
        entity.aliases = [...parsed.aliases];
      }
      catalog.anime[id] = entity;
    } else if (parsed.aliases.length > 0) {
      const existing = new Set(entity.aliases ?? []);
      const next = [...(entity.aliases ?? [])];
      for (const alias of parsed.aliases) {
        if (!existing.has(alias) && alias.toLowerCase() !== entity.name.toLowerCase()) {
          existing.add(alias);
          next.push(alias);
        }
      }
      if (next.length > 0) entity.aliases = next;
    }
    return { entity, parsed };
  };

  const watchingIdsFromTiers: string[] = [];
  const tierGroups: AnimeTierGroup[] = ANIME_TIER_FRAMEWORK_PRESETS[0].tiers.map((preset) => ({
    ...preset,
    entries: [],
  }));
  const tierGroupByKey = Object.fromEntries(
    ANIME_TIER_ORDER.map((key, idx) => [key, tierGroups[idx]]),
  ) as Record<AnimeTierKey, AnimeTierGroup>;

  for (const tierKey of ANIME_TIER_ORDER) {
    const list = legacy.animeTiers[tierKey] ?? [];
    for (const rawTitle of list) {
      const { entity, parsed } = ensureAnime(rawTitle);
      const entry: AnimeTierEntry = { animeId: entity.id };
      if (parsed.remark !== undefined) {
        entry.remark = parsed.remark;
      }
      tierGroupByKey[tierKey].entries.push(entry);
      if (parsed.isWatching) {
        watchingIdsFromTiers.push(entity.id);
      }
    }
  }

  const annualAnime: AnnualAnimeEntry[] = legacy.annualAnime.map((item) => {
    const { entity } = ensureAnime(item.title);
    return {
      year: item.year.trim(),
      animeId: entity.id,
    };
  });

  const sectionGroups: CharacterSectionGroup[] = DEFAULT_CHARACTER_SECTIONS.map((preset) => ({
    ...preset,
    entries: [],
  }));
  const sectionGroupByKey = Object.fromEntries(
    CHARACTER_SECTION_ORDER.map((key, idx) => [key, sectionGroups[idx]]),
  ) as Record<CharacterSectionKey, CharacterSectionGroup>;

  for (const secKey of CHARACTER_SECTION_ORDER) {
    const list = legacy.favoriteCharacters[secKey] ?? [];
    for (const rawName of list) {
      const name = rawName.trim();
      if (!name) continue;
      const id = deterministicEntityId('character', name);
      if (!catalog.characters[id]) {
        catalog.characters[id] = {
          id,
          kind: 'character',
          name,
        };
      }
      sectionGroupByKey[secKey].entries.push({ characterId: id });
    }
  }

  const favoriteVoiceActorIds: string[] = [];
  const seenVa = new Set<string>();
  for (const rawName of legacy.favoriteVoiceActors) {
    const name = rawName.trim();
    if (!name) continue;
    const id = deterministicEntityId('voiceActor', name);
    if (!catalog.voiceActors[id]) {
      catalog.voiceActors[id] = {
        id,
        kind: 'voiceActor',
        name,
      };
    }
    if (!seenVa.has(id)) {
      seenVa.add(id);
      favoriteVoiceActorIds.push(id);
    }
  }

  const watching: WatchingEntry[] = [];
  const seenWatching = new Set<string>();
  for (const rawTitle of legacy.watching) {
    const { entity } = ensureAnime(rawTitle);
    if (!seenWatching.has(entity.id)) {
      seenWatching.add(entity.id);
      watching.push({ animeId: entity.id });
    }
  }
  for (const animeId of watchingIdsFromTiers) {
    if (!seenWatching.has(animeId)) {
      seenWatching.add(animeId);
      watching.push({ animeId });
    }
  }

  const planToWatch: PlanToWatchEntry[] = [];
  const seenPlan = new Set<string>();
  for (const rawTitle of legacy.planToWatch) {
    const { entity } = ensureAnime(rawTitle);
    if (!seenPlan.has(entity.id)) {
      seenPlan.add(entity.id);
      planToWatch.push({ animeId: entity.id });
    }
  }

  const sPlusPlusPoolItems: RankingItem[] = tierGroupByKey['S++'].entries.map((entry) => ({
    id: `rank-${entry.animeId}`,
    label: catalog.anime[entry.animeId].name,
    entityRef: { kind: 'anime', id: entry.animeId },
  }));

  const defaultBoard = createDefaultRankingBoard({
    id: 'board-anime-h2l',
    title: '我的番剧从夯到拉',
    subtitle: '已预载 S++ 殿堂番剧，拖入档位开排',
    presetType: 'h2l',
    poolItems: sPlusPlusPoolItems,
  });

  const data: AnimeBentoData = {
    schemaVersion: 2,
    meta: { ...DEFAULT_META },
    profile: {
      ...DEFAULT_PROFILE,
      favoriteVoiceActorIds,
      tags: [...(DEFAULT_PROFILE.tags ?? [])],
    },
    theme: { ...DEFAULT_THEME },
    layout: MODULE_ORDER.map((id) => ({
      id,
      enabled: id !== 'guestbook' && id !== 'annualWatchLog',
      span: MODULE_META[id].defaultSpan,
    })),
    catalog,
    annualAnime,
    animeTierWall: {
      defaultView: 'poster',
      watchingBadgeLabel: '在看',
      tiers: tierGroups,
    },
    characterWall: {
      displayStyle: 'card',
      enableHoloEffect: true,
      sections: sectionGroups,
    },
    watchStatus: {
      watching,
      planToWatch,
    },
    rankings: {
      activeBoardId: defaultBoard.id,
      allowVisitorSandbox: true,
      boards: [defaultBoard],
    },
  };

  return normalizeV2Payload(data as unknown as Record<string, unknown>);
}
