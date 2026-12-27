import {
  MODULE_META,
  type AnimeBentoData,
  type AnimeTierGroup,
  type BentoLayoutItem,
  type BentoModuleId,
  type BgmConfig,
  type CharacterSectionGroup,
  type GuestbookConfig,
  type ProfileConfig,
  type RankingBoard,
  type RankingItem,
  type RankingTierDef,
  type SiteMeta,
  type ThemeConfig,
} from '../types/schema';

export type RankingTierPreset = Omit<RankingTierDef, 'itemIds'>;

export interface AnimeTierFrameworkPreset {
  id: 's-plus-to-c' | 'a-to-e' | 't0-to-t4';
  name: string;
  tiers: Omit<AnimeTierGroup, 'entries'>[];
}

export const ANIME_TIER_FRAMEWORK_PRESETS: readonly AnimeTierFrameworkPreset[] = [
  {
    id: 's-plus-to-c',
    name: '经典 S++ ~ C',
    tiers: [
      { id: 'tier-s-plus', label: 'S++', color: '#e11d48' },
      { id: 'tier-s', label: 'S', color: '#f59e0b' },
      { id: 'tier-a', label: 'A', color: '#6366f1' },
      { id: 'tier-b', label: 'B', color: '#10b981' },
      { id: 'tier-c', label: 'C', subtitle: '创伤纪念碑', color: '#64748b' },
    ],
  },
  {
    id: 'a-to-e',
    name: '五档 A ~ E',
    tiers: [
      { id: 'tier-a', label: 'A', color: '#e11d48' },
      { id: 'tier-b', label: 'B', color: '#f59e0b' },
      { id: 'tier-c', label: 'C', color: '#6366f1' },
      { id: 'tier-d', label: 'D', color: '#10b981' },
      { id: 'tier-e', label: 'E', color: '#64748b' },
    ],
  },
  {
    id: 't0-to-t4',
    name: '梯度 T0 ~ T4',
    tiers: [
      { id: 'tier-t0', label: 'T0', color: '#e11d48' },
      { id: 'tier-t1', label: 'T1', color: '#f59e0b' },
      { id: 'tier-t2', label: 'T2', color: '#6366f1' },
      { id: 'tier-t3', label: 'T3', color: '#10b981' },
      { id: 'tier-t4', label: 'T4', color: '#64748b' },
    ],
  },
] as const;

export const DEFAULT_CHARACTER_SECTIONS: readonly Omit<CharacterSectionGroup, 'entries'>[] = [
  { id: 'sec-s-plus', label: 'S++', color: '#e11d48' },
  { id: 'sec-s', label: 'S', color: '#f59e0b' },
  { id: 'sec-a', label: 'A', color: '#6366f1' },
  { id: 'sec-male', label: '男主', color: '#0ea5e9' },
  { id: 'sec-daughter', label: '女儿', color: '#f97316', warmStyle: true },
] as const;

export const COMMON_ANIME_TAGS: readonly string[] = [
  '热血', '日常', '恋爱', '科幻', '悬疑', '搞笑',
  '催泪', '异世界', '乐队', '奇幻', '治愈', '百合', '校园',
] as const;

export const MODULE_ORDER: readonly BentoModuleId[] = [
  'hero',
  'annualTimeline',
  'animeTierWall',
  'characterWall',
  'watchStatus',
  'h2lRanking',
  'guestbook',
  'annualWatchLog',
] as const;

export const DEFAULT_GUESTBOOK: GuestbookConfig = {
  enabled: false,
  provider: 'none',
  title: '访客留言板',
  allowCustomAvatar: true,
};

export const DEFAULT_BGM: BgmConfig = {
  enabled: false,
  tracks: [],
};

export const THEME_CONSTRAINTS = {
  cardRadius: { min: 8, max: 28, default: 20 },
  glassBlur: { min: 0, max: 24, default: 12 },
  glassOpacity: { min: 0.4, max: 1.0, default: 0.82 },
} as const;

export const DEFAULT_META: SiteMeta = {
  title: 'AnimeBento — 二次元个人痛板',
  description: '可定制的番剧分级墙、本命角色推墙、年度动画时间轴与「从夯到拉」排行器',
  githubBranch: 'main',
  dataFilePath: 'public/data.json',
  hideEditButton: false,
};

export const DEFAULT_PROFILE: ProfileConfig = {
  nickname: 'AnimeBento',
  otakuSinceYear: 2016,
  bio: '用一张 bento 痛板记录看过的番、推过的角色和每一年的高光时刻。',
  favoriteVoiceActorIds: [],
  tags: ['补番中', '声优控', '分级狂魔'],
};

export const DEFAULT_THEME: ThemeConfig = {
  mode: 'light',
  preset: 'bento-light',
  accentColor: '#4F46E5',
  backgroundType: 'gradient',
  backgroundValue: 'linear-gradient(135deg, #f8fafc 0%, #eef2ff 52%, #fdf2f8 100%)',
  cardRadius: THEME_CONSTRAINTS.cardRadius.default,
  glassBlur: THEME_CONSTRAINTS.glassBlur.default,
  glassOpacity: THEME_CONSTRAINTS.glassOpacity.default,
};

export const DEFAULT_LAYOUT: BentoLayoutItem[] = MODULE_ORDER.map((id) => ({
  id,
  enabled: id !== 'guestbook' && id !== 'annualWatchLog',
  span: MODULE_META[id].defaultSpan,
}));

export const H2L_PRESET_TIERS: readonly RankingTierPreset[] = [
  { id: 'hang', label: '夯', color: '#E11D48', textColor: '#FFFFFF' },
  { id: 'dingji', label: '顶级', color: '#F59E0B', textColor: '#1F2937' },
  { id: 'renshangren', label: '人上人', color: '#FACC15', textColor: '#1F2937' },
  { id: 'npc', label: 'NPC', color: '#E7E5E4', textColor: '#374151' },
  { id: 'lawanle', label: '拉完了', color: '#9CA3AF', textColor: '#111827' },
] as const;

export const TIER_PRESET_TIERS: readonly RankingTierPreset[] = [
  { id: 's-plus-plus', label: 'S++', color: '#E11D48', textColor: '#FFFFFF' },
  { id: 's', label: 'S', color: '#F59E0B', textColor: '#1F2937' },
  { id: 'a', label: 'A', color: '#3B82F6', textColor: '#FFFFFF' },
  { id: 'b', label: 'B', color: '#10B981', textColor: '#FFFFFF' },
  { id: 'c', label: 'C', color: '#9CA3AF', textColor: '#111827' },
] as const;

export interface CreateRankingBoardOptions {
  id?: string;
  title?: string;
  subtitle?: string;
  presetType?: 'h2l' | 'tier' | 'custom';
  tiers?: readonly RankingTierPreset[];
  poolItems?: RankingItem[];
  updatedAt?: string;
}

export function createDefaultRankingBoard(options: CreateRankingBoardOptions = {}): RankingBoard {
  const presetType = options.presetType ?? 'h2l';
  const tierTemplates =
    options.tiers ?? (presetType === 'tier' ? TIER_PRESET_TIERS : H2L_PRESET_TIERS);

  const items: Record<string, RankingItem> = {};
  const poolItemIds: string[] = [];

  for (const item of options.poolItems ?? []) {
    if (!items[item.id]) {
      items[item.id] = { ...item };
      poolItemIds.push(item.id);
    }
  }

  const board: RankingBoard = {
    id: options.id ?? 'board-anime-h2l',
    title: options.title ?? '我的番剧从夯到拉',
    subtitle: options.subtitle ?? '拖入左侧档位，生成你的专属排行长图',
    presetType,
    tiers: tierTemplates.map((tier) => ({
      id: tier.id,
      label: tier.label,
      color: tier.color,
      ...(tier.textColor !== undefined ? { textColor: tier.textColor } : {}),
      itemIds: [],
    })),
    poolItemIds,
    items,
  };

  if (options.updatedAt !== undefined) {
    board.updatedAt = options.updatedAt;
  }

  return board;
}

export function createFallbackData(): AnimeBentoData {
  const defaultBoard = createDefaultRankingBoard({
    id: 'board-fallback-h2l',
    title: '我的番剧从夯到拉',
    subtitle: '当前处于兜底模式，可导入 JSON 或加载示范数据体验',
    presetType: 'h2l',
  });

  return {
    schemaVersion: 2,
    meta: { ...DEFAULT_META },
    profile: {
      ...DEFAULT_PROFILE,
      favoriteVoiceActorIds: [],
      tags: [...(DEFAULT_PROFILE.tags ?? [])],
    },
    theme: { ...DEFAULT_THEME },
    layout: DEFAULT_LAYOUT.map((item) => ({ ...item })),
    catalog: {
      anime: {},
      characters: {},
      voiceActors: {},
    },
    annualAnime: [],
    animeTierWall: {
      defaultView: 'poster',
      watchingBadgeLabel: '在看',
      tiers: ANIME_TIER_FRAMEWORK_PRESETS[0].tiers.map((tier) => ({
        ...tier,
        entries: [],
      })),
    },
    characterWall: {
      displayStyle: 'card',
      enableHoloEffect: true,
      sections: DEFAULT_CHARACTER_SECTIONS.map((section) => ({
        ...section,
        entries: [],
      })),
    },
    watchStatus: {
      watching: [],
      planToWatch: [],
    },
    rankings: {
      activeBoardId: defaultBoard.id,
      allowVisitorSandbox: true,
      boards: [defaultBoard],
    },
  };
}
