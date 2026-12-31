export type SchemaVersion = 2;

export type CoverFitMode = 'cover-top' | 'cover-center' | 'contain';

export type AnimeMediaFormat = 'TV' | '剧场版' | 'OVA' | '漫画' | '系列';

/** 0 = 周日, 1 = 周一, ..., 6 = 周六 */
export type AiringDay = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** Bangumi 跨媒介搜索分类（向后兼容 MediaKind） */
export type BangumiSearchCategory = 'anime' | 'book' | 'game' | 'character' | 'voiceActor';

export type MediaKind = 'anime' | 'character' | 'voiceActor';

/** v1 兼容档位键（用于 v1 → v2 无损迁移与扁平导入） */
export type AnimeTierKey = 'S++' | 'S' | 'A' | 'B' | 'C';

/** v1 兼容角色分区键（用于 v1 → v2 无损迁移与扁平导入） */
export type CharacterSectionKey = 'S++' | 'S' | 'A' | '男主' | '女儿';

export type BentoModuleId =
  | 'hero'
  | 'annualTimeline'
  | 'annualWatchLog'
  | 'animeTierWall'
  | 'characterWall'
  | 'watchStatus'
  | 'h2lRanking'
  | 'guestbook';

export type BentoSpan = 'full' | 'half';

export type ThemePresetId =
  | 'bento-light'
  | 'midnight-nebula'
  | 'sakura-glass'
  | 'slate-night';

export interface ModuleSpanRule {
  id: BentoModuleId;
  label: string;
  description: string;
  defaultSpan: BentoSpan;
  allowedSpans: readonly BentoSpan[];
}

export const MODULE_META: Record<BentoModuleId, ModuleSpanRule> = {
  hero: {
    id: 'hero',
    label: '痛板名片',
    description: '头像、昵称、宅龄徽章、签名与声优控标签',
    defaultSpan: 'full',
    allowedSpans: ['full', 'half'],
  },
  watchStatus: {
    id: 'watchStatus',
    label: '追番状态栏',
    description: '当前在看与待看清单，支持一键归档进分级墙',
    defaultSpan: 'half',
    allowedSpans: ['half', 'full'],
  },
  annualTimeline: {
    id: 'annualTimeline',
    label: '年度动画时间轴',
    description: '横向时间线展示每年代表作与追番短评',
    defaultSpan: 'full',
    allowedSpans: ['full'],
  },
  annualWatchLog: {
    id: 'annualWatchLog',
    label: '年度追番志',
    description: '按年份归档追番记录（如 2027 年），关联季度/月份、S++~C 评级与观后感想',
    defaultSpan: 'full',
    allowedSpans: ['full'],
  },
  animeTierWall: {
    id: 'animeTierWall',
    label: '番剧分级墙',
    description: 'S++ ~ C 分级展示，支持海报墙与紧凑文字墙双视图',
    defaultSpan: 'full',
    allowedSpans: ['full'],
  },
  characterWall: {
    id: 'characterWall',
    label: '本命角色推墙',
    description: '小卡与圆形吧唧双样式展示，女儿区暖色区隔',
    defaultSpan: 'full',
    allowedSpans: ['full', 'half'],
  },
  h2lRanking: {
    id: 'h2lRanking',
    label: '从夯到拉排行器',
    description: '多榜单切换展示、导出长图与访客试玩沙盒',
    defaultSpan: 'full',
    allowedSpans: ['full'],
  },
  guestbook: {
    id: 'guestbook',
    label: '访客留言板',
    description: '插件化纯静态留言区（Waline / Twikoo / Giscus），默认关闭零外网请求',
    defaultSpan: 'full',
    allowedSpans: ['full'],
  },
} as const;

export const ANIME_TIER_ORDER: readonly AnimeTierKey[] = ['S++', 'S', 'A', 'B', 'C'] as const;
export const CHARACTER_SECTION_ORDER: readonly CharacterSectionKey[] = [
  'S++',
  'S',
  'A',
  '男主',
  '女儿',
] as const;

export interface ThemeConfig {
  mode: 'light' | 'dark';
  preset: ThemePresetId;
  accentColor: string;
  backgroundType: 'solid' | 'gradient' | 'image';
  backgroundValue: string;
  /** 卡片圆角，合法范围 8–28，默认 20 */
  cardRadius: number;
  /** 毛玻璃模糊半径，合法范围 0–24，默认 12 */
  glassBlur: number;
  /** 卡片背景不透明度，合法范围 0.4–1.0，默认 0.82 */
  glassOpacity: number;
}

export interface SiteMeta {
  title: string;
  description?: string;
  /** 形如 "owner/repo"，用于生成 GitHub 网页编辑直达链接与 PAT 直推 */
  githubRepo?: string;
  /** 默认 "main" */
  githubBranch?: string;
  /** 默认 "public/data.json" */
  dataFilePath?: string;
  /** 为 true 时隐藏顶栏公开编辑按钮（仍可通过 ?edit=1 或 Ctrl+Shift+E 进入） */
  hideEditButton?: boolean;
  /**
   * 同域或自定义 Bangumi 图片反代前缀（例如 '/api/bgm-img' 或 'https://img.example.com/bgm'）。
   * 仅允许以 '/' 开头的安全相对路径（禁止 '//'）或 'https://' URL；非法协议与尾随斜杠在 migrate 中清洗剥离。
   */
  imageProxyPrefix?: string;
}

export interface ProfileConfig {
  nickname: string;
  avatarUrl?: string;
  otakuSinceYear: number;
  bio: string;
  favoriteVoiceActorIds: string[];
  tags?: string[];
  /** 点击头像随机弹出的角色名台词列表（纯静态，最多 30 条，每条 trim <= 120 字） */
  avatarQuotes?: string[];
}

export interface CatalogEntityBase {
  id: string;
  name: string;
  originalName?: string;
  aliases?: string[];
  coverUrl?: string;
  /** 图片裁切/填充方式；缺省时 character 默认 'cover-top'，其余默认 'cover-center' */
  coverFit?: CoverFitMode;
  bangumiId?: number;
  year?: number;
  note?: string;
}

export interface AnimeEntity extends CatalogEntityBase {
  kind: 'anime';
  /** 题材/风格标签，v1.1 正式启用筛选与按标签导入排行器（去重，最多 20 个） */
  tags?: string[];
  /** 作品形态徽章，如 TV / 剧场版 / OVA / 漫画 / 系列 */
  mediaFormat?: AnimeMediaFormat;
  /** 用户自定义卡片角落徽章文字（优先于 mediaFormat 展示，建议 <= 12 字） */
  customBadge?: string;
  /** 同系列 IP 聚合标识（如 "赛马娘" / "游戏人生" / "物语系列"），详情弹窗自动聚合 */
  seriesKey?: string;
}

export interface CharacterEntity extends CatalogEntityBase {
  kind: 'character';
  sourceWork?: string;
  sourceAnimeId?: string;
}

export interface VoiceActorEntity extends CatalogEntityBase {
  kind: 'voiceActor';
  representativeRoles?: string[];
}

export interface Catalog {
  anime: Record<string, AnimeEntity>;
  characters: Record<string, CharacterEntity>;
  voiceActors: Record<string, VoiceActorEntity>;
}

export interface BentoLayoutItem {
  id: BentoModuleId;
  enabled: boolean;
  span: BentoSpan;
}

export interface AnnualAnimeEntry {
  year: string;
  animeId: string;
  comment?: string;
}

export interface AnnualWatchLogEntry {
  /** 唯一非空条目 ID（migrate 去重，非法或空则跳过） */
  id: string;
  /** 4 位年份字符串，例如 '2027'（校验 /^\d{4}$/） */
  year: string;
  /** 可选观看季度/月份标签，如 '1月冬番' / '4月春番' / '7月夏番' / '10月秋番' / '2027-03'（trim <= 20 字） */
  season?: string;
  /** 关联站内番剧 ID（必须在 catalog.anime 中存在；孤儿记录在 migrate 中丢弃） */
  animeId: string;
  /** 评级档位 ID，如 'tier-s-plus' / 'tier-s' / 'tier-a' / 'tier-b' / 'tier-c'（校验存在性，缺失时回退为首个 tierId 或 's'） */
  tierId: string;
  /** 观后感想/简评（trim <= 500 字） */
  review?: string;
}

export interface AnimeTierEntry {
  animeId: string;
  review?: string;
  /** 原文括号范围备注，如 "动画第一季" / "前两季" */
  remark?: string;
}

export interface AnimeTierGroup {
  id: string;
  label: string;
  /** 可选副标题/梗名，如 "创伤纪念碑" / "乐子防雷区" */
  subtitle?: string;
  /** 档位主色（Hex 字符串，如 "#e11d48"） */
  color: string;
  entries: AnimeTierEntry[];
}

export interface AnimeTierWallConfig {
  defaultView: 'poster' | 'compact';
  /** 联动「正在追番」时在分级墙卡片角落显示的自动状态角标文案；默认 "在看"，空字符串表示不显示 */
  watchingBadgeLabel?: string;
  tiers: AnimeTierGroup[];
}

export interface CharacterWallEntry {
  characterId: string;
  comment?: string;
}

export interface CharacterSectionGroup {
  id: string;
  label: string;
  /** 分区强调色（可选 Hex） */
  color?: string;
  /** 是否开启暖色调背景区隔（例如默认「女儿」分区为 true） */
  warmStyle?: boolean;
  entries: CharacterWallEntry[];
}

export interface CharacterWallConfig {
  displayStyle: 'card' | 'badge';
  /** 是否开启本命吧唧/小卡 3D 悬停全息镭射光效（默认 true；prefers-reduced-motion 与移动端自动降级） */
  enableHoloEffect?: boolean;
  sections: CharacterSectionGroup[];
}

export interface WatchingEntry {
  animeId: string;
  progress?: string;
  note?: string;
  /** 更新星期：0 = 周日, 1 = 周一 ... 6 = 周六 */
  airingDay?: AiringDay;
  /** 更新时间，格式 "HH:mm"，如 "23:30" */
  airingTime?: string;
}

export interface PlanToWatchEntry {
  animeId: string;
  priority?: 'high' | 'normal';
  note?: string;
}

export interface WatchStatusConfig {
  watching: WatchingEntry[];
  planToWatch: PlanToWatchEntry[];
}

export interface RankingItem {
  id: string;
  label: string;
  coverUrl?: string;
  entityRef?: { kind: MediaKind; id: string };
  /** 单条锐评 */
  roast?: string;
}

export interface RankingTierDef {
  id: string;
  label: string;
  color: string;
  textColor?: string;
  itemIds: string[];
}

export interface RankingBoard {
  id: string;
  title: string;
  subtitle?: string;
  presetType: 'h2l' | 'tier' | 'custom';
  tiers: RankingTierDef[];
  poolItemIds: string[];
  items: Record<string, RankingItem>;
  updatedAt?: string;
}

export interface RankingsConfig {
  activeBoardId: string;
  allowVisitorSandbox: boolean;
  boards: RankingBoard[];
}

export type GuestbookProvider = 'none' | 'waline' | 'twikoo' | 'giscus';

export interface GuestbookConfig {
  /** 站长一键开启/关闭页面评论区，默认 false */
  enabled: boolean;
  /** 模块标题，默认 "访客留言板" */
  title?: string;
  /** 副标题或留言提示，如 "欢迎同好扩列留言~" */
  subtitle?: string;
  provider: GuestbookProvider;
  /** Waline serverURL（https://...）或 Twikoo envId */
  serverUrl?: string;
  /** 仅 provider === 'giscus' 使用 */
  giscusRepo?: string;
  giscusRepoId?: string;
  giscusCategory?: string;
  giscusCategoryId?: string;
  /** Waline / Twikoo 场景下提示访客支持自定义昵称与头像 */
  allowCustomAvatar?: boolean;
}

export interface BgmTrack {
  id: string;
  title: string;
  artist?: string;
  /** 仅允许安全相对路径（如 ./audio/bgm.mp3）或 https:// / http:// 音频直链 */
  url: string;
}

export interface BgmConfig {
  /** 默认 false；enabled === false 或 tracks 为空时播放器彻底隐藏不占位 */
  enabled: boolean;
  tracks: BgmTrack[];
}

export interface AnimeBentoData {
  schemaVersion: SchemaVersion;
  meta: SiteMeta;
  profile: ProfileConfig;
  theme: ThemeConfig;
  layout: BentoLayoutItem[];
  catalog: Catalog;
  annualAnime: AnnualAnimeEntry[];
  annualWatchLogs?: AnnualWatchLogEntry[];
  animeTierWall: AnimeTierWallConfig;
  characterWall: CharacterWallConfig;
  watchStatus: WatchStatusConfig;
  rankings: RankingsConfig;
  guestbook?: GuestbookConfig;
  bgm?: BgmConfig;
  /** v1.1 扩展预留槽：必须原样透传保留，v1.0 不实现对应功能 */
  extensions?: Record<string, unknown>;
}

/** v1.0 兼容根对象结构（仅用于 v1 → v2 无损迁移） */
export interface AnimeBentoDataV1 {
  schemaVersion: 1;
  meta: SiteMeta;
  profile: ProfileConfig;
  theme: ThemeConfig;
  layout: BentoLayoutItem[];
  catalog: Catalog;
  annualAnime: AnnualAnimeEntry[];
  animeTierWall: {
    defaultView: 'poster' | 'compact';
    cTierCustomLabel: string;
    tierLabels?: Partial<Record<AnimeTierKey, string>>;
    tiers: Record<AnimeTierKey, AnimeTierEntry[]>;
  };
  characterWall: {
    displayStyle: 'card' | 'badge';
    sections: Record<CharacterSectionKey, CharacterWallEntry[]>;
  };
  watchStatus: WatchStatusConfig;
  rankings: RankingsConfig;
  extensions?: Record<string, unknown>;
}

/** 对应仓库根目录 initial-data.json 的原始扁平结构（用于迁移与兼容导入） */
export interface LegacyFlatInitialData {
  animeTiers: Partial<Record<AnimeTierKey, string[]>>;
  annualAnime: { year: string; title: string }[];
  favoriteCharacters: Partial<Record<CharacterSectionKey, string[]>>;
  favoriteVoiceActors: string[];
  watching: string[];
  planToWatch: string[];
}
