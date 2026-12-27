import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  deterministicEntityId,
  isAnimeBentoData,
  isAnimeBentoDataV1,
  isLegacyFlatInitialData,
  migrateLegacyInitialData,
  migrateV1ToV2,
  normalizeAnimeBentoData,
  serializeAnimeBentoData,
} from '../src/data/migrate';
import { createFallbackData } from '../src/data/defaults';
import {
  isSafeHttpsUrl,
  isSafeMediaUrl,
  isSafeTwikooTarget,
  isValidGiscusRepo,
} from '../src/utils/imageCompress';
import {
  MODULE_META,
  type AnimeBentoData,
  type AnimeBentoDataV1,
  type LegacyFlatInitialData,
} from '../src/types/schema';

const ROOT_DIR = process.cwd();
const SAMPLE_LEGACY_DATA: LegacyFlatInitialData = {
  animeTiers: {
    'S++': ['JOJO', '命运石之门', '葬送的芙莉莲'],
    S: ['暗少（在看）', '脑洞学生会（在看）', '推子（动画第一季）', '勇者处刑', '谭雅战记', '狼与香辛料'],
    A: ['乱世千金（在看）', '刀剑神域（第一季）', '约战（前两季）', '拉拉（前两季）', 'Mygo'],
    B: ['无职转生', '狐妖小红娘'],
    C: ['某部雷作'],
  },
  annualAnime: [
    { year: '17前', title: '狐妖' },
    { year: '19', title: 'jojo' },
    { year: '20', title: '谭雅' },
    { year: '22', title: '狼辛' },
    { year: '24', title: 'mygo' },
    { year: '25', title: '无职' },
  ],
  favoriteCharacters: {
    'S++': ['芙莉莲', '牧濑红莉栖'],
    S: ['谭雅', '星野爱'],
    A: ['后藤一里', '喜多郁代'],
    男主: ['冈部伦太郎'],
    女儿: ['阿尼亚'],
  },
  favoriteVoiceActors: ['凹酱', '神谷浩史'],
  watching: ['迷宫饭', '暗少'],
  planToWatch: ['勇者处刑', '冰菓', '跃动青春'],
};
const PUBLIC_DATA_RAW = fs.readFileSync(path.join(ROOT_DIR, 'public', 'data.json'), 'utf8');
const PUBLIC_DEMO_RAW = fs.readFileSync(path.join(ROOT_DIR, 'public', 'demo-data.json'), 'utf8');

function findAnimeByName(data: AnimeBentoData, name: string) {
  return Object.values(data.catalog.anime).find((item) => item.name === name);
}

function getTier(data: AnimeBentoData, id: string) {
  return data.animeTierWall.tiers.find((tier) => tier.id === id);
}

function getSection(data: AnimeBentoData, id: string) {
  return data.characterWall.sections.find((sec) => sec.id === id);
}

describe('migrateLegacyInitialData', () => {
  it('losslessly migrates sample legacy flat data to v2 with zero dangling refs', () => {
    expect(isLegacyFlatInitialData(SAMPLE_LEGACY_DATA)).toBe(true);
    const data = migrateLegacyInitialData(SAMPLE_LEGACY_DATA);
    expect(isAnimeBentoData(data)).toBe(true);
    expect(data.schemaVersion).toBe(2);
    expect(data.animeTierWall.watchingBadgeLabel).toBe('在看');

    // 番剧分级条数与确定性 ID
    expect(data.animeTierWall.tiers.map((t) => t.id)).toEqual([
      'tier-s-plus',
      'tier-s',
      'tier-a',
      'tier-b',
      'tier-c',
    ]);
    expect(getTier(data, 'tier-s-plus')?.entries).toHaveLength(3);
    expect(getTier(data, 'tier-s')?.entries).toHaveLength(6);
    expect(getTier(data, 'tier-a')?.entries).toHaveLength(5);
    expect(getTier(data, 'tier-b')?.entries).toHaveLength(2);
    expect(getTier(data, 'tier-c')?.entries).toHaveLength(1);
    expect(getTier(data, 'tier-c')?.subtitle).toBe('创伤纪念碑');

    const totalTierEntries = data.animeTierWall.tiers.reduce(
      (sum, tier) => sum + tier.entries.length,
      0,
    );
    expect(totalTierEntries).toBe(17);

    // 年度番剧 / 角色 / 声优条数与确定性 ID
    expect(data.annualAnime).toHaveLength(6);
    expect(data.characterWall.sections.map((s) => s.id)).toEqual([
      'sec-s-plus',
      'sec-s',
      'sec-a',
      'sec-male',
      'sec-daughter',
    ]);
    expect(getSection(data, 'sec-s-plus')?.entries).toHaveLength(2);
    expect(getSection(data, 'sec-s')?.entries).toHaveLength(2);
    expect(getSection(data, 'sec-a')?.entries).toHaveLength(2);
    expect(getSection(data, 'sec-male')?.entries).toHaveLength(1);
    expect(getSection(data, 'sec-daughter')?.entries).toHaveLength(1);
    expect(getSection(data, 'sec-daughter')?.warmStyle).toBe(true);

    const totalChars = data.characterWall.sections.reduce(
      (sum, sec) => sum + sec.entries.length,
      0,
    );
    expect(totalChars).toBe(8);
    expect(Object.keys(data.catalog.characters)).toHaveLength(8);
    expect(Object.keys(data.catalog.voiceActors)).toHaveLength(2);
    expect(data.profile.favoriteVoiceActorIds).toHaveLength(2);

    // 番剧实体无碰撞：17（分级墙）+ 1（迷宫饭）+ 2（冰菓/跃动青春，勇者处刑去重）= 20
    expect(Object.keys(data.catalog.anime)).toHaveLength(20);
    // 2 条来自 watching（迷宫饭/暗少）+ 2 条来自「（在看）」后缀（脑洞学生会/乱世千金）
    expect(data.watchStatus.watching).toHaveLength(4);
    expect(data.watchStatus.planToWatch).toHaveLength(3);

    // 声优引用
    const vaNames = data.profile.favoriteVoiceActorIds.map((id) => data.catalog.voiceActors[id].name);
    expect(vaNames).toEqual(['凹酱', '神谷浩史']);

    // 默认预置「从夯到拉」榜单且预载 S++ 3 部
    expect(data.rankings.boards).toHaveLength(1);
    const defaultBoard = data.rankings.boards[0];
    expect(defaultBoard.presetType).toBe('h2l');
    expect(defaultBoard.poolItemIds).toHaveLength(3);
    for (const itemId of defaultBoard.poolItemIds) {
      const ref = defaultBoard.items[itemId]?.entityRef;
      expect(ref?.kind).toBe('anime');
      expect(data.catalog.anime[ref!.id]).toBeDefined();
    }
  });

  it('deduplicates watching suffix entries and planToWatch overlaps across sections', () => {
    const data = migrateLegacyInitialData(SAMPLE_LEGACY_DATA);

    for (const [name, expectedTierId] of [
      ['暗少', 'tier-s'],
      ['脑洞学生会', 'tier-s'],
      ['乱世千金', 'tier-a'],
    ] as const) {
      const entity = findAnimeByName(data, name);
      expect(entity, `${name} should exist`).toBeDefined();
      expect(entity!.name).toBe(name);

      const inTier = getTier(data, expectedTierId)!.entries.filter(
        (e) => e.animeId === entity!.id,
      );
      expect(inTier).toHaveLength(1);

      const inWatching = data.watchStatus.watching.filter((e) => e.animeId === entity!.id);
      expect(inWatching).toHaveLength(1);
    }

    // 勇者处刑同时在 S 档与 planToWatch 共享同一 animeId
    const heroExec = findAnimeByName(data, '勇者处刑');
    expect(heroExec).toBeDefined();
    expect(getTier(data, 'tier-s')!.entries.some((e) => e.animeId === heroExec!.id)).toBe(true);
    expect(data.watchStatus.planToWatch.some((e) => e.animeId === heroExec!.id)).toBe(true);
  });

  it('keeps character 谭雅 separate from anime 谭雅战记 and maps annual aliases', () => {
    const data = migrateLegacyInitialData(SAMPLE_LEGACY_DATA);

    const tanyaAnime = findAnimeByName(data, '谭雅战记');
    const tanyaChar = Object.values(data.catalog.characters).find((c) => c.name === '谭雅');
    expect(tanyaAnime).toBeDefined();
    expect(tanyaChar).toBeDefined();
    expect(tanyaAnime!.id).not.toBe(tanyaChar!.id);
    expect(tanyaAnime!.id.startsWith('anime-')).toBe(true);
    expect(tanyaChar!.id.startsWith('char-')).toBe(true);

    const aliasExpectations: Record<string, string> = {
      '17前': '狐妖小红娘',
      '19': 'JOJO',
      '20': '谭雅战记',
      '22': '狼与香辛料',
      '24': 'Mygo',
      '25': '无职转生',
    };
    for (const [year, expectedName] of Object.entries(aliasExpectations)) {
      const entry = data.annualAnime.find((item) => item.year === year);
      expect(entry, `year ${year} should exist`).toBeDefined();
      expect(data.catalog.anime[entry!.animeId].name).toBe(expectedName);
    }
  });

  it('preserves parenthetical scope remarks', () => {
    const data = migrateLegacyInitialData(SAMPLE_LEGACY_DATA);

    const remarkExpectations: Array<[string, string, string]> = [
      ['推子', 'tier-s', '动画第一季'],
      ['刀剑神域', 'tier-a', '第一季'],
      ['约战', 'tier-a', '前两季'],
      ['拉拉', 'tier-a', '前两季'],
    ];

    for (const [name, tierId, expectedRemark] of remarkExpectations) {
      const entity = findAnimeByName(data, name);
      expect(entity, `${name} should exist`).toBeDefined();
      const entry = getTier(data, tierId)!.entries.find((e) => e.animeId === entity!.id);
      expect(entry?.remark).toBe(expectedRemark);
    }
  });

  it('is idempotent and produces deterministic entity IDs', () => {
    const run1 = serializeAnimeBentoData(migrateLegacyInitialData(SAMPLE_LEGACY_DATA));
    const run2 = serializeAnimeBentoData(migrateLegacyInitialData(SAMPLE_LEGACY_DATA));
    expect(run1).toBe(run2);
    expect(run1.endsWith('\n')).toBe(true);

    // 验证确定性 ID
    expect(deterministicEntityId('anime', 'JOJO')).toBe(deterministicEntityId('anime', 'jojo'));
    expect(deterministicEntityId('anime', '谭雅')).not.toBe(
      deterministicEntityId('character', '谭雅'),
    );
  });

  it('validates public/data.json and public/demo-data.json cleanly as identical schemaVersion 2 starter data', () => {
    expect(PUBLIC_DATA_RAW).toBe(PUBLIC_DEMO_RAW);

    for (const [label, rawText] of [
      ['public/data.json', PUBLIC_DATA_RAW],
      ['public/demo-data.json', PUBLIC_DEMO_RAW],
    ] as const) {
      const parsed = JSON.parse(rawText) as unknown;
      expect(isAnimeBentoData(parsed), `${label} should satisfy isAnimeBentoData`).toBe(true);
      const normalized = normalizeAnimeBentoData(parsed);
      expect(normalized.schemaVersion).toBe(2);
      expect(serializeAnimeBentoData(normalized)).toBe(rawText.replace(/\r\n/g, '\n'));
      const animeCount = Object.keys(normalized.catalog.anime).length;
      expect(animeCount).toBeGreaterThanOrEqual(6);
      expect(animeCount).toBeLessThanOrEqual(8);
      expect(Object.keys(normalized.catalog.characters)).toHaveLength(3);
      expect(normalized.rankings.boards).toHaveLength(1);
      expect(getTier(normalized, 'tier-c')?.subtitle).toBe('乐子防雷区');
    }
  });
});

describe('migrateV1ToV2', () => {
  it('losslessly upgrades v1 data preserving tierLabels, cTierCustomLabel, extensions, and all entries', () => {
    const baseV2 = createFallbackData();
    const v1: AnimeBentoDataV1 = {
      schemaVersion: 1,
      meta: { ...baseV2.meta, title: '旧版站长站点' },
      profile: { ...baseV2.profile, nickname: '老站长' },
      theme: { ...baseV2.theme },
      layout: baseV2.layout,
      catalog: {
        anime: {
          'anime-1': { id: 'anime-1', kind: 'anime', name: '命运石之门' },
          'anime-2': { id: 'anime-2', kind: 'anime', name: '黑历史番' },
        },
        characters: {
          'char-1': { id: 'char-1', kind: 'character', name: '牧濑红莉栖' },
          'char-2': { id: 'char-2', kind: 'character', name: '阿尼亚' },
        },
        voiceActors: {
          'va-1': { id: 'va-1', kind: 'voiceActor', name: '花泽香菜' },
        },
      },
      annualAnime: [{ year: '2011', animeId: 'anime-1', comment: 'El Psy Kongroo' }],
      animeTierWall: {
        defaultView: 'compact',
        cTierCustomLabel: '乐子防雷区',
        tierLabels: {
          'S++': '殿堂神作',
          S: '强烈推荐',
        },
        tiers: {
          'S++': [{ animeId: 'anime-1', review: '神作' }],
          S: [],
          A: [],
          B: [],
          C: [{ animeId: 'anime-2', review: '避雷' }],
        },
      },
      characterWall: {
        displayStyle: 'badge',
        sections: {
          'S++': [{ characterId: 'char-1', comment: '助手' }],
          S: [],
          A: [],
          男主: [],
          女儿: [{ characterId: 'char-2', comment: '哇库哇库' }],
        },
      },
      watchStatus: {
        watching: [{ animeId: 'anime-1', progress: '第 12 话' }],
        planToWatch: [{ animeId: 'anime-2', priority: 'high' }],
      },
      rankings: baseV2.rankings,
      extensions: { v12Reserved: { holo: true }, note: 'keep-me' },
    };

    expect(isAnimeBentoDataV1(v1)).toBe(true);
    const migrated = migrateV1ToV2(v1);
    expect(isAnimeBentoData(migrated)).toBe(true);
    expect(migrated.schemaVersion).toBe(2);
    expect(migrated.animeTierWall.defaultView).toBe('compact');
    expect(migrated.animeTierWall.watchingBadgeLabel).toBe('在看');
    expect(migrated.animeTierWall.tiers.map((t) => t.id)).toEqual([
      'tier-s-plus',
      'tier-s',
      'tier-a',
      'tier-b',
      'tier-c',
    ]);
    expect(getTier(migrated, 'tier-s-plus')?.label).toBe('殿堂神作');
    expect(getTier(migrated, 'tier-s')?.label).toBe('强烈推荐');
    expect(getTier(migrated, 'tier-a')?.label).toBe('A');
    expect(getTier(migrated, 'tier-c')?.subtitle).toBe('乐子防雷区');
    expect(getTier(migrated, 'tier-s-plus')?.entries).toEqual([
      { animeId: 'anime-1', review: '神作' },
    ]);
    expect(getTier(migrated, 'tier-c')?.entries).toEqual([{ animeId: 'anime-2', review: '避雷' }]);

    expect(migrated.characterWall.displayStyle).toBe('badge');
    expect(migrated.characterWall.sections.map((s) => s.id)).toEqual([
      'sec-s-plus',
      'sec-s',
      'sec-a',
      'sec-male',
      'sec-daughter',
    ]);
    expect(getSection(migrated, 'sec-daughter')?.warmStyle).toBe(true);
    expect(getSection(migrated, 'sec-daughter')?.entries).toEqual([
      { characterId: 'char-2', comment: '哇库哇库' },
    ]);
    expect(migrated.extensions).toEqual({ v12Reserved: { holo: true }, note: 'keep-me' });

    // normalizeAnimeBentoData 也能透明接收 v1 并升级
    expect(normalizeAnimeBentoData(v1)).toEqual(migrated);
  });
});

describe('normalizeAnimeBentoData & serializeAnimeBentoData', () => {
  it('rejects unsupported schemaVersion', () => {
    expect(() => normalizeAnimeBentoData({ schemaVersion: 99 })).toThrow(/schemaVersion/);
    expect(() => normalizeAnimeBentoData(null)).toThrow(/schemaVersion/);
  });

  it('filters invalid v2 fields, deduplicates & caps tags at 20, and deduplicates group IDs', () => {
    const base = createFallbackData();
    const rawTags = [
      ' 热血 ',
      '',
      '热血',
      ...Array.from({ length: 25 }, (_, i) => `标签${i + 1}`),
    ];

    const raw = {
      ...base,
      catalog: {
        anime: {
          'anime-1': {
            id: 'anime-1',
            kind: 'anime',
            name: '测试番',
            coverFit: 'invalid-fit',
            mediaFormat: '电影',
            customBadge: '   12345678901234567890   ',
            seriesKey: '   物语系列   ',
            tags: rawTags,
          },
          'anime-2': {
            id: 'anime-2',
            kind: 'anime',
            name: '合法字段番',
            coverFit: 'contain',
            mediaFormat: '剧场版',
            customBadge: '   ',
            seriesKey: '  ',
          },
        },
        characters: {
          'char-1': {
            id: 'char-1',
            kind: 'character',
            name: '测试角色',
            coverFit: 'cover-top',
          },
        },
        voiceActors: {},
      },
      animeTierWall: {
        defaultView: 'poster',
        watchingBadgeLabel: '',
        tiers: [
          { id: 'dup', label: '档1', color: '#e11d48', entries: [{ animeId: 'anime-1' }] },
          { id: 'dup', label: '档2', color: '#f59e0b', entries: [{ animeId: 'anime-2' }] },
          { id: 'dup', label: '档3', color: '#6366f1', entries: [] },
        ],
      },
      characterWall: {
        displayStyle: 'card',
        sections: [
          { id: 'sec-dup', label: '组1', entries: [{ characterId: 'char-1' }] },
          { id: 'sec-dup', label: '组2', entries: [] },
        ],
      },
      watchStatus: {
        watching: [
          { animeId: 'anime-1', airingDay: 7, airingTime: '25:99' },
          { animeId: 'anime-2', airingDay: 0, airingTime: '23:30' },
        ],
        planToWatch: [],
      },
    };

    const normalized = normalizeAnimeBentoData(raw);

    // 非法枚举值被过滤，合法值保留
    expect(normalized.catalog.anime['anime-1'].coverFit).toBeUndefined();
    expect(normalized.catalog.anime['anime-1'].mediaFormat).toBeUndefined();
    expect(normalized.catalog.anime['anime-1'].customBadge).toBe('1234567890123456');
    expect(normalized.catalog.anime['anime-1'].seriesKey).toBe('物语系列');

    expect(normalized.catalog.anime['anime-2'].coverFit).toBe('contain');
    expect(normalized.catalog.anime['anime-2'].mediaFormat).toBe('剧场版');
    expect(normalized.catalog.anime['anime-2'].customBadge).toBeUndefined();
    expect(normalized.catalog.anime['anime-2'].seriesKey).toBeUndefined();

    expect(normalized.catalog.characters['char-1'].coverFit).toBe('cover-top');

    // tags 去空、保序去重、上限 20
    expect(normalized.catalog.anime['anime-1'].tags).toHaveLength(20);
    expect(normalized.catalog.anime['anime-1'].tags?.[0]).toBe('热血');
    expect(normalized.catalog.anime['anime-1'].tags?.[1]).toBe('标签1');

    // watchingBadgeLabel 允许显式空串
    expect(normalized.animeTierWall.watchingBadgeLabel).toBe('');

    // 重复档位/分区 ID 自动去重
    expect(normalized.animeTierWall.tiers.map((t) => t.id)).toEqual(['dup', 'dup-2', 'dup-3']);
    expect(normalized.characterWall.sections.map((s) => s.id)).toEqual(['sec-dup', 'sec-dup-2']);

    // airingDay / airingTime 校验
    expect(normalized.watchStatus.watching[0].airingDay).toBeUndefined();
    expect(normalized.watchStatus.watching[0].airingTime).toBeUndefined();
    expect(normalized.watchStatus.watching[1].airingDay).toBe(0);
    expect(normalized.watchStatus.watching[1].airingTime).toBe('23:30');
  });

  it('falls back to default presets when tiers/sections are empty and drops prototype pollution keys', () => {
    const base = createFallbackData();
    const raw = JSON.parse(`{
      "schemaVersion": 2,
      "meta": {},
      "profile": {},
      "theme": {},
      "layout": [],
      "catalog": {
        "anime": {
          "__proto__": { "id": "__proto__", "kind": "anime", "name": "evil" },
          "constructor": { "id": "constructor", "kind": "anime", "name": "evil2" },
          "anime-ok": { "id": "anime-ok", "kind": "anime", "name": "安全番" }
        },
        "characters": {},
        "voiceActors": {}
      },
      "annualAnime": [],
      "animeTierWall": { "defaultView": "poster", "tiers": [] },
      "characterWall": { "displayStyle": "card", "sections": [] },
      "watchStatus": { "watching": [], "planToWatch": [] },
      "rankings": { "activeBoardId": "", "allowVisitorSandbox": true, "boards": [] },
      "extensions": { "__proto__": { "polluted": true }, "safe": 1 }
    }`) as unknown;

    expect(base.schemaVersion).toBe(2);
    const normalized = normalizeAnimeBentoData(raw);
    expect(Object.keys(normalized.catalog.anime)).toEqual(['anime-ok']);
    expect(normalized.animeTierWall.tiers).toHaveLength(5);
    expect(normalized.characterWall.sections).toHaveLength(5);
    expect(normalized.extensions).toEqual({ safe: 1 });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('clamps theme values, module spans, fills missing modules, and drops dangling refs', () => {
    const base = createFallbackData();
    base.catalog.anime['anime-ok'] = { id: 'anime-ok', kind: 'anime', name: '有效番' };
    base.catalog.characters['char-ok'] = { id: 'char-ok', kind: 'character', name: '有效角色' };

    const dirty = {
      ...base,
      profile: {
        ...base.profile,
        favoriteVoiceActorIds: ['va-missing'],
      },
      theme: {
        ...base.theme,
        cardRadius: 999,
        glassBlur: -5,
        glassOpacity: 0.1,
      },
      layout: [
        { id: 'annualTimeline', enabled: true, span: 'half' },
        { id: 'unknownModule', enabled: true, span: 'full' },
      ],
      annualAnime: [
        { year: '2024', animeId: 'anime-ok' },
        { year: '2025', animeId: 'anime-ghost' },
      ],
      animeTierWall: {
        ...base.animeTierWall,
        tiers: base.animeTierWall.tiers.map((tier) =>
          tier.id === 'tier-s-plus'
            ? { ...tier, entries: [{ animeId: 'anime-ok' }, { animeId: 'anime-ghost' }] }
            : tier,
        ),
      },
      characterWall: {
        ...base.characterWall,
        sections: base.characterWall.sections.map((section) =>
          section.id === 'sec-s-plus'
            ? { ...section, entries: [{ characterId: 'char-ok' }, { characterId: 'char-ghost' }] }
            : section,
        ),
      },
      watchStatus: {
        watching: [{ animeId: 'anime-ok' }, { animeId: 'anime-ok' }, { animeId: 'anime-ghost' }],
        planToWatch: [{ animeId: 'anime-ghost' }],
      },
      rankings: {
        activeBoardId: 'non-existent',
        allowVisitorSandbox: true,
        boards: [
          {
            id: 'b1',
            title: '测试榜',
            presetType: 'h2l',
            tiers: [{ id: 'hang', label: '夯', color: '#E11D48', itemIds: ['i-ok', 'i-ghost'] }],
            poolItemIds: ['i-custom', 'i-ghost'],
            items: {
              'i-ok': { id: 'i-ok', label: 'OK', entityRef: { kind: 'anime', id: 'anime-ok' } },
              'i-ghost': {
                id: 'i-ghost',
                label: 'Ghost',
                entityRef: { kind: 'anime', id: 'anime-ghost' },
              },
              'i-custom': { id: 'i-custom', label: '自定义无引用' },
            },
          },
        ],
      },
      extensions: { futureFlag: true, nested: { count: 42 } },
    };

    const normalized = normalizeAnimeBentoData(dirty);

    expect(normalized.theme.cardRadius).toBe(28);
    expect(normalized.theme.glassBlur).toBe(0);
    expect(normalized.theme.glassOpacity).toBe(0.4);
    expect(normalized.profile.favoriteVoiceActorIds).toEqual([]);

    // 模块跨度钳制 + 缺失补全
    expect(normalized.layout).toHaveLength(Object.keys(MODULE_META).length);
    const annualItem = normalized.layout.find((item) => item.id === 'annualTimeline');
    expect(annualItem?.span).toBe('full');

    // 悬空引用清理 + 去重
    expect(normalized.annualAnime).toEqual([{ year: '2024', animeId: 'anime-ok' }]);
    expect(getTier(normalized, 'tier-s-plus')?.entries).toEqual([{ animeId: 'anime-ok' }]);
    expect(getSection(normalized, 'sec-s-plus')?.entries).toEqual([{ characterId: 'char-ok' }]);
    expect(normalized.watchStatus.watching).toEqual([{ animeId: 'anime-ok' }]);
    expect(normalized.watchStatus.planToWatch).toEqual([]);

    expect(normalized.rankings.activeBoardId).toBe('b1');
    const board = normalized.rankings.boards[0];
    expect(board.tiers[0].itemIds).toEqual(['i-ok']);
    expect(board.poolItemIds).toEqual(['i-custom']);
    expect(Object.keys(board.items).sort()).toEqual(['i-custom', 'i-ok']);

    // extensions 透传
    expect(normalized.extensions).toEqual({ futureFlag: true, nested: { count: 42 } });
  });

  it('strips injected secrets/dirty fields and outputs schemaVersion 2 with fixed key order', () => {
    const base = createFallbackData();
    const injected = {
      ...base,
      pat: 'ghp_SUPER_SECRET_123',
      token: 'secret-token',
      _dirty: true,
      meta: {
        ...base.meta,
        _internal: 'strip-me',
      },
      extensions: {
        badgeGlow: 'holographic',
      },
    } as unknown as AnimeBentoData;

    const json = serializeAnimeBentoData(injected);
    expect(json).not.toContain('ghp_SUPER_SECRET_123');
    expect(json).not.toContain('secret-token');
    expect(json).not.toContain('_dirty');
    expect(json).not.toContain('_internal');
    expect(json.endsWith('\n')).toBe(true);

    const parsed = JSON.parse(json) as Record<string, unknown>;
    expect(parsed.schemaVersion).toBe(2);
    expect(Object.keys(parsed)).toEqual([
      'schemaVersion',
      'meta',
      'profile',
      'theme',
      'layout',
      'catalog',
      'annualAnime',
      'animeTierWall',
      'characterWall',
      'watchStatus',
      'rankings',
      'extensions',
    ]);
    expect(parsed.extensions).toEqual({ badgeGlow: 'holographic' });
  });

  it('auto-appends disabled guestbook module to legacy layout and defaults enableHoloEffect to true', () => {
    const base = createFallbackData();
    const legacyLayout = base.layout.filter((item) => item.id !== 'guestbook');
    expect(legacyLayout).toHaveLength(7);

    const raw = {
      ...base,
      layout: legacyLayout,
      characterWall: {
        displayStyle: 'card' as const,
        sections: base.characterWall.sections,
      },
    };
    const normalized = normalizeAnimeBentoData(raw);
    const guestbookItem = normalized.layout.find((item) => item.id === 'guestbook');
    expect(guestbookItem).toEqual({ id: 'guestbook', enabled: false, span: 'full' });
    expect(normalized.characterWall.enableHoloEffect).toBe(true);

    const withFalse = normalizeAnimeBentoData({
      ...raw,
      characterWall: {
        ...raw.characterWall,
        enableHoloEffect: false,
      },
    });
    expect(withFalse.characterWall.enableHoloEffect).toBe(false);

    const withNonBool = normalizeAnimeBentoData({
      ...raw,
      characterWall: {
        ...raw.characterWall,
        enableHoloEffect: 'yes',
      },
    });
    expect(withNonBool.characterWall.enableHoloEffect).toBe(true);
  });

  it('sanitizes malicious image URLs, bgm URLs, avatarQuotes, and guestbook secrets in deterministic key order', () => {
    const base = createFallbackData();
    const emojiLongQuote = `  ${'🌸'.repeat(130)}  `;
    const manyQuotes = [
      '   ',
      '',
      '  第一句台词  ',
      emojiLongQuote,
      ...Array.from({ length: 35 }, (_, i) => `名台词${i + 1}`),
    ];

    const raw = {
      ...base,
      profile: {
        ...base.profile,
        avatarUrl: 'javascript:alert(1)',
        avatarQuotes: manyQuotes,
      },
      theme: {
        ...base.theme,
        backgroundType: 'image',
        backgroundValue: 'data:image/svg+xml;base64,PHN2Zy8+',
      },
      catalog: {
        anime: {
          'a-evil': {
            id: 'a-evil',
            kind: 'anime',
            name: '邪恶封面番',
            coverUrl: 'javascript:alert(2)',
          },
          'a-svg': {
            id: 'a-svg',
            kind: 'anime',
            name: 'SVG封面番',
            coverUrl: 'data:image/svg+xml;utf8,<svg></svg>',
          },
          'a-ok': {
            id: 'a-ok',
            kind: 'anime',
            name: '正常封面番',
            coverUrl: 'https://lain.bgm.tv/pic/cover/m/12/34/56.jpg',
          },
        },
        characters: {
          'c-evil': {
            id: 'c-evil',
            kind: 'character',
            name: '邪恶角色',
            coverUrl: 'data:image/svg+xml;base64,PHN2Zz4=',
          },
        },
        voiceActors: {
          'va-evil': {
            id: 'va-evil',
            kind: 'voiceActor',
            name: '邪恶声优',
            coverUrl: 'vbscript:msgbox(1)',
          },
        },
      },
      rankings: {
        activeBoardId: 'b-sec',
        allowVisitorSandbox: true,
        boards: [
          {
            id: 'b-sec',
            title: '安全榜',
            presetType: 'h2l',
            tiers: [],
            poolItemIds: ['i-evil', 'i-ok'],
            items: {
              'i-evil': {
                id: 'i-evil',
                label: '恶意图',
                coverUrl: 'data:image/svg+xml;base64,PHN2Zz4=',
              },
              'i-ok': {
                id: 'i-ok',
                label: '安全图',
                coverUrl: './images/ok.webp',
              },
            },
          },
        ],
      },
      guestbook: {
        enabled: true,
        provider: 'waline',
        title: ' 留言板 ',
        subtitle: '欢迎扩列',
        serverUrl: 'http://insecure.example.com/waline',
        adminPassword: 'super-secret-password',
        token: 'secret-guestbook-token',
        secret: 'another-secret',
        allowCustomAvatar: true,
      },
      bgm: {
        enabled: true,
        tracks: [
          { id: 't-data', title: 'Data 曲目', url: 'data:audio/mp3;base64,AAAA' },
          { id: 't-blob', title: 'Blob 曲目', url: 'blob:https://example.com/uuid' },
          { id: 't-js', title: 'JS 曲目', url: 'javascript:alert(3)' },
          { id: 't-empty', title: '   ', url: './audio/ok.mp3' },
          { id: 'dup-id', title: '曲目一', artist: '歌手A', url: './audio/track1.mp3' },
          { id: 'dup-id', title: '曲目二', url: 'audio/track2.mp3' },
          { id: '', title: '曲目三', url: 'https://cdn.example.com/bgm.mp3' },
        ],
      },
      extensions: { keep: 'yes' },
    };

    const json = serializeAnimeBentoData(raw as unknown as AnimeBentoData);
    expect(json).not.toContain('super-secret-password');
    expect(json).not.toContain('secret-guestbook-token');
    expect(json).not.toContain('another-secret');
    expect(json).not.toContain('adminPassword');
    expect(json).not.toContain('insecure.example.com');
    expect(json).not.toContain('javascript:');
    expect(json).not.toContain('vbscript:');
    expect(json).not.toContain('data:image/svg+xml');
    expect(json).not.toContain('blob:https://');
    expect(json).not.toContain('data:audio/mp3');

    const parsed = JSON.parse(json) as AnimeBentoData;
    // 严格 14 键固定顺序
    expect(Object.keys(parsed)).toEqual([
      'schemaVersion',
      'meta',
      'profile',
      'theme',
      'layout',
      'catalog',
      'annualAnime',
      'animeTierWall',
      'characterWall',
      'watchStatus',
      'rankings',
      'guestbook',
      'bgm',
      'extensions',
    ]);

    // URL 纵深清洗
    expect(parsed.profile.avatarUrl).toBeUndefined();
    expect(parsed.theme.backgroundValue).toBe('');
    expect(parsed.catalog.anime['a-evil'].coverUrl).toBeUndefined();
    expect(parsed.catalog.anime['a-svg'].coverUrl).toBeUndefined();
    expect(parsed.catalog.anime['a-ok'].coverUrl).toBe(
      'https://lain.bgm.tv/pic/cover/m/12/34/56.jpg',
    );
    expect(parsed.catalog.characters['c-evil'].coverUrl).toBeUndefined();
    expect(parsed.catalog.voiceActors['va-evil'].coverUrl).toBeUndefined();
    expect(parsed.rankings.boards[0].items['i-evil'].coverUrl).toBeUndefined();
    expect(parsed.rankings.boards[0].items['i-ok'].coverUrl).toBe('./images/ok.webp');

    // avatarQuotes 清洗
    expect(parsed.profile.avatarQuotes).toHaveLength(30);
    expect(parsed.profile.avatarQuotes?.[0]).toBe('第一句台词');
    expect(Array.from(parsed.profile.avatarQuotes?.[1] ?? '')).toHaveLength(120);
    expect(parsed.profile.avatarQuotes?.[1]).toBe('🌸'.repeat(120));

    // guestbook 清洗
    expect(parsed.guestbook).toEqual({
      enabled: true,
      provider: 'waline',
      title: '留言板',
      subtitle: '欢迎扩列',
      allowCustomAvatar: true,
    });

    // waline 合法 https 与 localhost 保留
    const validWaline = normalizeAnimeBentoData({
      ...base,
      guestbook: { enabled: true, provider: 'waline', serverUrl: 'https://waline.example.com' },
    });
    expect(validWaline.guestbook?.serverUrl).toBe('https://waline.example.com');

    const localWaline = normalizeAnimeBentoData({
      ...base,
      guestbook: { enabled: true, provider: 'waline', serverUrl: 'http://localhost:8360' },
    });
    expect(localWaline.guestbook?.serverUrl).toBe('http://localhost:8360');

    // bgm tracks 过滤与 id 去重非空
    expect(parsed.bgm).toEqual({
      enabled: true,
      tracks: [
        { id: 'dup-id', title: '曲目一', artist: '歌手A', url: './audio/track1.mp3' },
        { id: 'dup-id-2', title: '曲目二', url: 'audio/track2.mp3' },
        { id: 'track-7', title: '曲目三', url: 'https://cdn.example.com/bgm.mp3' },
      ],
    });

    // 全部非法曲目被过滤后保留 tracks: []
    const emptyBgm = normalizeAnimeBentoData({
      ...base,
      bgm: {
        enabled: true,
        tracks: [{ id: 'bad', title: '坏', url: 'blob:https://example.com/1' }],
      },
    });
    expect(emptyBgm.bgm).toEqual({ enabled: true, tracks: [] });
  });

  it('validates isSafeMediaUrl and isSafeHttpsUrl strictly', () => {
    expect(isSafeMediaUrl('https://cdn.example.com/a.mp3')).toBe(true);
    expect(isSafeMediaUrl('http://cdn.example.com/a.mp3')).toBe(true);
    expect(isSafeMediaUrl('./audio/theme.mp3')).toBe(true);
    expect(isSafeMediaUrl('audio/theme.mp3')).toBe(true);
    expect(isSafeMediaUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeMediaUrl('vbscript:msgbox(1)')).toBe(false);
    expect(isSafeMediaUrl('data:audio/mp3;base64,AAAA')).toBe(false);
    expect(isSafeMediaUrl('blob:https://example.com/123')).toBe(false);
    expect(isSafeMediaUrl('./audio/../secret.mp3')).toBe(false);

    expect(isSafeHttpsUrl('https://waline.example.com')).toBe(true);
    expect(isSafeHttpsUrl('http://localhost:8360')).toBe(true);
    expect(isSafeHttpsUrl('http://127.0.0.1:8360/api')).toBe(true);
    expect(isSafeHttpsUrl('http://localhost.evil.com')).toBe(false);
    expect(isSafeHttpsUrl('http://waline.example.com')).toBe(false);
    expect(isSafeHttpsUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpsUrl('data:text/html,hi')).toBe(false);
    expect(isSafeHttpsUrl('')).toBe(false);

    expect(isSafeTwikooTarget('https://twikoo.example.com')).toBe(true);
    expect(isSafeTwikooTarget('http://localhost:8080')).toBe(true);
    expect(isSafeTwikooTarget('twikoo-env-123_abc')).toBe(true);
    expect(isSafeTwikooTarget('http://evil.com')).toBe(false);
    expect(isSafeTwikooTarget('javascript:alert(1)')).toBe(false);
    expect(isSafeTwikooTarget('ab')).toBe(false);

    expect(isValidGiscusRepo('anime-fan/animebento')).toBe(true);
    expect(isValidGiscusRepo('invalid-repo')).toBe(false);
    expect(isValidGiscusRepo('a/b/c')).toBe(false);
  });

  it('deduplicates repeated animeId/characterId in same tier/section keeping first entry (M1)', () => {
    const base = createFallbackData();
    const raw: AnimeBentoData = {
      ...base,
      catalog: {
        anime: {
          'a-1': { id: 'a-1', kind: 'anime', name: '番剧1' },
          'a-2': { id: 'a-2', kind: 'anime', name: '番剧2' },
        },
        characters: {
          'c-1': { id: 'c-1', kind: 'character', name: '角色1' },
          'c-2': { id: 'c-2', kind: 'character', name: '角色2' },
        },
        voiceActors: {},
      },
      animeTierWall: {
        ...base.animeTierWall,
        tiers: [
          {
            id: 'tier-s-plus',
            label: 'S++',
            color: '#e11d48',
            entries: [
              { animeId: 'a-1', remark: '首条备注', review: '首条评价' },
              { animeId: 'a-2' },
              { animeId: 'a-1', remark: '重复备注' },
            ],
          },
        ],
      },
      characterWall: {
        ...base.characterWall,
        sections: [
          {
            id: 'sec-s-plus',
            label: 'S++',
            entries: [
              { characterId: 'c-1', comment: '首条厨力' },
              { characterId: 'c-1', comment: '重复厨力' },
              { characterId: 'c-2' },
            ],
          },
        ],
      },
    };

    const normalized = normalizeAnimeBentoData(raw);
    expect(normalized.animeTierWall.tiers[0].entries).toEqual([
      { animeId: 'a-1', remark: '首条备注', review: '首条评价' },
      { animeId: 'a-2' },
    ]);
    expect(normalized.characterWall.sections[0].entries).toEqual([
      { characterId: 'c-1', comment: '首条厨力' },
      { characterId: 'c-2' },
    ]);
  });

  it('drops unsafe imageProxyPrefix, non-local http Twikoo URL, and invalid giscusRepo (M6)', () => {
    const base = createFallbackData();
    const evilNormalized = normalizeAnimeBentoData({
      ...base,
      meta: {
        ...base.meta,
        imageProxyPrefix: 'http://evil-proxy.example.com/?url=',
      },
      guestbook: {
        enabled: true,
        provider: 'twikoo',
        serverUrl: 'http://evil.com',
        giscusRepo: 'not-a-valid-repo',
      },
    });
    expect(evilNormalized.meta.imageProxyPrefix).toBeUndefined();
    expect(evilNormalized.guestbook?.serverUrl).toBeUndefined();
    expect(evilNormalized.guestbook?.giscusRepo).toBeUndefined();

    const safeNormalized = normalizeAnimeBentoData({
      ...base,
      meta: {
        ...base.meta,
        imageProxyPrefix: 'https://proxy.example.com/bgm/',
      },
      guestbook: {
        enabled: true,
        provider: 'giscus',
        giscusRepo: 'owner-name/repo.name',
      },
    });
    expect(safeNormalized.meta.imageProxyPrefix).toBe('https://proxy.example.com/bgm');
    expect(safeNormalized.guestbook?.giscusRepo).toBe('owner-name/repo.name');
  });

  it('v1.3: auto-appends disabled annualWatchLog, sanitizes imageProxyPrefix, and validates/serializes annualWatchLogs', () => {
    const base = createFallbackData();
    const v12Layout = base.layout.filter((item) => item.id !== 'annualWatchLog');
    expect(v12Layout.some((item) => item.id === 'annualWatchLog')).toBe(false);

    const withCatalog = {
      ...base,
      layout: v12Layout,
      catalog: {
        anime: {
          'a-1': { id: 'a-1', kind: 'anime' as const, name: '2027 霸权番', coverUrl: 'covers/abc123456789.webp' },
        },
        characters: {},
        voiceActors: {},
      },
      annualWatchLogs: [
        {
          id: 'log-1',
          year: '2027',
          season: `  ${'春'.repeat(25)}  `,
          animeId: 'a-1',
          tierId: 'tier-s',
          review: `  ${'赞'.repeat(520)}  `,
        },
        {
          id: 'log-1',
          year: '2027',
          animeId: 'a-1',
          tierId: 'tier-a',
        },
        {
          id: 'log-bad-year',
          year: '27',
          animeId: 'a-1',
          tierId: 'tier-a',
        },
        {
          id: 'log-orphan',
          year: '2027',
          animeId: 'missing-anime',
          tierId: 'tier-a',
        },
        {
          id: '',
          year: '2027',
          animeId: 'a-1',
          tierId: 'tier-a',
        },
        {
          id: 'log-bad-tier',
          year: '2026',
          animeId: 'a-1',
          tierId: 'non-existent-tier',
        },
      ],
    };

    const normalized = normalizeAnimeBentoData(withCatalog);
    expect(normalized.schemaVersion).toBe(2);
    expect(normalized.catalog.anime['a-1'].coverUrl).toBe('covers/abc123456789.webp');
    expect(normalized.layout[normalized.layout.length - 1]).toEqual({
      id: 'annualWatchLog',
      enabled: false,
      span: 'full',
    });

    expect(normalized.annualWatchLogs).toHaveLength(2);
    expect(normalized.annualWatchLogs?.[0]).toEqual({
      id: 'log-1',
      year: '2027',
      season: '春'.repeat(20),
      animeId: 'a-1',
      tierId: 'tier-s',
      review: '赞'.repeat(500),
    });
    expect(normalized.annualWatchLogs?.[1]).toEqual({
      id: 'log-bad-tier',
      year: '2026',
      animeId: 'a-1',
      tierId: normalized.animeTierWall.tiers[0].id,
    });

    const serialized = JSON.parse(serializeAnimeBentoData(normalized)) as Record<string, unknown>;
    const keys = Object.keys(serialized);
    expect(keys.indexOf('annualWatchLogs')).toBe(keys.indexOf('annualAnime') + 1);
    expect(keys.indexOf('animeTierWall')).toBe(keys.indexOf('annualWatchLogs') + 1);

    // imageProxyPrefix 清洗规则（合法/非法）
    for (const [input, expected] of [
      ['/api/bgm-img', '/api/bgm-img'],
      ['/api/bgm-img/', '/api/bgm-img'],
      ['  https://img.example.com/bgm///  ', 'https://img.example.com/bgm'],
      ['http://localhost:8788/api/bgm-img/', 'http://localhost:8788/api/bgm-img'],
      ['//evil.example.com/bgm', undefined],
      ['/api/../secret', undefined],
      ['/api/bgm-img?url=1', undefined],
      ['/api/bgm-img#hash', undefined],
      ['/api\\bgm-img', undefined],
      ['/api bgm-img', undefined],
      ['https://proxy.example.com/?url=', undefined],
      ['javascript:alert(1)', undefined],
      ['data:text/html,hi', undefined],
      ['http://evil.example.com/bgm', undefined],
      ['   ', undefined],
    ] as const) {
      const checked = normalizeAnimeBentoData({
        ...base,
        meta: { ...base.meta, imageProxyPrefix: input },
      });
      expect(checked.meta.imageProxyPrefix, `input=${input}`).toBe(expected);
    }
  });
});
