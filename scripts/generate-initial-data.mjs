import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { TextEncoder } from 'node:util';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DEFAULT_INPUT_PATH = path.join(ROOT_DIR, 'initial-data.json');

const ANIME_TIER_ORDER = ['S++', 'S', 'A', 'B', 'C'];
const CHARACTER_SECTION_ORDER = ['S++', 'S', 'A', '男主', '女儿'];
const DEFAULT_ANIME_TIER_PRESETS = [
  { id: 'tier-s-plus', label: 'S++', color: '#e11d48' },
  { id: 'tier-s', label: 'S', color: '#f59e0b' },
  { id: 'tier-a', label: 'A', color: '#6366f1' },
  { id: 'tier-b', label: 'B', color: '#10b981' },
  { id: 'tier-c', label: 'C', subtitle: '创伤纪念碑', color: '#64748b' },
];
const DEFAULT_CHARACTER_SECTIONS = [
  { id: 'sec-s-plus', label: 'S++', color: '#e11d48' },
  { id: 'sec-s', label: 'S', color: '#f59e0b' },
  { id: 'sec-a', label: 'A', color: '#6366f1' },
  { id: 'sec-male', label: '男主', color: '#0ea5e9' },
  { id: 'sec-daughter', label: '女儿', color: '#f97316', warmStyle: true },
];
const MODULE_ORDER = [
  'hero',
  'annualTimeline',
  'animeTierWall',
  'characterWall',
  'watchStatus',
  'h2lRanking',
  'guestbook',
  'annualWatchLog',
];

const MODULE_DEFAULT_SPANS = {
  hero: 'full',
  watchStatus: 'half',
  annualTimeline: 'full',
  animeTierWall: 'full',
  characterWall: 'full',
  h2lRanking: 'full',
  guestbook: 'full',
  annualWatchLog: 'full',
};

const H2L_PRESET_TIERS = [
  { id: 'hang', label: '夯', color: '#E11D48', textColor: '#FFFFFF' },
  { id: 'dingji', label: '顶级', color: '#F59E0B', textColor: '#1F2937' },
  { id: 'renshangren', label: '人上人', color: '#FACC15', textColor: '#1F2937' },
  { id: 'npc', label: 'NPC', color: '#E7E5E4', textColor: '#374151' },
  { id: 'lawanle', label: '拉完了', color: '#9CA3AF', textColor: '#111827' },
];

const WATCHING_SUFFIX_RE = /[（(]在看[)）]\s*$/;
const REMARK_SUFFIX_RE = /[（(]([^（）()]+)[)）]\s*$/;

const ANIME_ALIAS_CANONICAL_MAP = {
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

const DEFAULT_META = {
  title: 'AnimeBento — 二次元个人痛板',
  description: '可定制的番剧分级墙、本命角色推墙、年度动画时间轴与「从夯到拉」排行器',
  githubBranch: 'main',
  dataFilePath: 'public/data.json',
  hideEditButton: false,
};

const DEFAULT_THEME = {
  mode: 'light',
  preset: 'bento-light',
  accentColor: '#4F46E5',
  backgroundType: 'gradient',
  backgroundValue: 'linear-gradient(135deg, #f8fafc 0%, #eef2ff 52%, #fdf2f8 100%)',
  cardRadius: 20,
  glassBlur: 12,
  glassOpacity: 0.82,
};

const utf8Encoder = new TextEncoder();

function fnv1a32Hex(input) {
  const bytes = utf8Encoder.encode(input);
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function slugifyAscii(name) {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function deterministicEntityId(kind, canonicalName) {
  const prefix = kind === 'anime' ? 'anime' : kind === 'character' ? 'char' : 'va';
  const normalized = canonicalName.trim().toLowerCase();
  const slug = slugifyAscii(normalized);
  const hash4 = fnv1a32Hex(`${kind}:${normalized}`).slice(0, 4);
  return slug ? `${prefix}-${slug}-${hash4}` : `${prefix}-${hash4}`;
}

function parseAnimeTitle(rawTitle) {
  let working = rawTitle.trim();
  let isWatching = false;

  if (WATCHING_SUFFIX_RE.test(working)) {
    isWatching = true;
    working = working.replace(WATCHING_SUFFIX_RE, '').trim();
  }

  let remark;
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
  const aliases = [];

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

function migrateLegacyInitialData(legacy) {
  const catalog = {
    anime: {},
    characters: {},
    voiceActors: {},
  };

  const ensureAnime = (rawTitle) => {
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

  const watchingIdsFromTiers = [];
  const tierGroups = DEFAULT_ANIME_TIER_PRESETS.map((preset) => ({
    ...preset,
    entries: [],
  }));
  const tierGroupByKey = Object.fromEntries(
    ANIME_TIER_ORDER.map((key, idx) => [key, tierGroups[idx]]),
  );

  for (const tierKey of ANIME_TIER_ORDER) {
    const list = legacy.animeTiers[tierKey] ?? [];
    for (const rawTitle of list) {
      const { entity, parsed } = ensureAnime(rawTitle);
      const entry = { animeId: entity.id };
      if (parsed.remark !== undefined) {
        entry.remark = parsed.remark;
      }
      tierGroupByKey[tierKey].entries.push(entry);
      if (parsed.isWatching) {
        watchingIdsFromTiers.push(entity.id);
      }
    }
  }

  const annualAnime = legacy.annualAnime.map((item) => {
    const { entity } = ensureAnime(item.title);
    return {
      year: item.year.trim(),
      animeId: entity.id,
    };
  });

  const sectionGroups = DEFAULT_CHARACTER_SECTIONS.map((preset) => ({
    ...preset,
    entries: [],
  }));
  const sectionGroupByKey = Object.fromEntries(
    CHARACTER_SECTION_ORDER.map((key, idx) => [key, sectionGroups[idx]]),
  );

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

  const favoriteVoiceActorIds = [];
  const seenVa = new Set();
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

  const watching = [];
  const seenWatching = new Set();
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

  const planToWatch = [];
  const seenPlan = new Set();
  for (const rawTitle of legacy.planToWatch) {
    const { entity } = ensureAnime(rawTitle);
    if (!seenPlan.has(entity.id)) {
      seenPlan.add(entity.id);
      planToWatch.push({ animeId: entity.id });
    }
  }

  const poolItems = {};
  const poolItemIds = [];
  for (const entry of tierGroupByKey['S++'].entries) {
    const itemId = `rank-${entry.animeId}`;
    if (!poolItems[itemId]) {
      poolItems[itemId] = {
        id: itemId,
        label: catalog.anime[entry.animeId].name,
        entityRef: { kind: 'anime', id: entry.animeId },
      };
      poolItemIds.push(itemId);
    }
  }

  const defaultBoard = {
    id: 'board-anime-h2l',
    title: '我的番剧从夯到拉',
    presetType: 'h2l',
    tiers: H2L_PRESET_TIERS.map((tier) => ({
      id: tier.id,
      label: tier.label,
      color: tier.color,
      textColor: tier.textColor,
      itemIds: [],
    })),
    poolItemIds,
    items: poolItems,
    subtitle: '已预载 S++ 殿堂番剧，拖入档位开排',
  };

  return {
    schemaVersion: 2,
    meta: { ...DEFAULT_META },
    profile: {
      nickname: 'AnimeBento',
      otakuSinceYear: 2016,
      bio: '用一张 bento 痛板记录看过的番、推过的角色和每一年的高光时刻。',
      favoriteVoiceActorIds,
      tags: ['补番中', '声优控', '分级狂魔'],
    },
    theme: { ...DEFAULT_THEME },
    layout: MODULE_ORDER.map((id) => ({
      id,
      enabled: id !== 'guestbook' && id !== 'annualWatchLog',
      span: MODULE_DEFAULT_SPANS[id],
    })),
    catalog,
    annualAnime,
    annualWatchLogs: [],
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
}

function buildDemoData() {
  const demoAnimeList = [
    { name: '葬送的芙莉莲', tier: 'S++', year: 2023, tags: ['奇幻', '治愈'] },
    { name: '孤独摇滚！', tier: 'S++', year: 2022, tags: ['音乐', '日常'] },
    { name: '命运石之门', tier: 'S', year: 2011, tags: ['科幻', '悬疑'] },
    { name: '冰菓', tier: 'S', year: 2012, tags: ['日常', '推理'] },
    { name: '跃动青春', tier: 'A', year: 2023, tags: ['校园', '青春'] },
    { name: '迷宫饭', tier: 'A', year: 2024, tags: ['奇幻', '美食'] },
    { name: '日常', tier: 'B', year: 2011, tags: ['搞笑', '日常'] },
  ];

  const catalog = {
    anime: {},
    characters: {},
    voiceActors: {},
  };

  const tierGroups = DEFAULT_ANIME_TIER_PRESETS.map((preset) => ({
    ...preset,
    ...(preset.id === 'tier-c' ? { subtitle: '乐子防雷区' } : {}),
    entries: [],
  }));
  const tierGroupByKey = Object.fromEntries(
    ANIME_TIER_ORDER.map((key, idx) => [key, tierGroups[idx]]),
  );
  const animeIds = [];

  for (const item of demoAnimeList) {
    const id = deterministicEntityId('anime', item.name);
    catalog.anime[id] = {
      id,
      kind: 'anime',
      name: item.name,
      year: item.year,
      tags: item.tags,
    };
    tierGroupByKey[item.tier].entries.push({ animeId: id });
    animeIds.push(id);
  }

  const charSpecs = [
    { name: '芙莉莲', section: 'S++', sourceWork: '葬送的芙莉莲', sourceAnimeId: animeIds[0] },
    { name: '后藤一里', section: 'S', sourceWork: '孤独摇滚！', sourceAnimeId: animeIds[1] },
    { name: '牧濑红莉栖', section: 'A', sourceWork: '命运石之门', sourceAnimeId: animeIds[2] },
  ];

  const sectionGroups = DEFAULT_CHARACTER_SECTIONS.map((preset) => ({
    ...preset,
    entries: [],
  }));
  const sectionGroupByKey = Object.fromEntries(
    CHARACTER_SECTION_ORDER.map((key, idx) => [key, sectionGroups[idx]]),
  );
  for (const ch of charSpecs) {
    const id = deterministicEntityId('character', ch.name);
    catalog.characters[id] = {
      id,
      kind: 'character',
      name: ch.name,
      sourceWork: ch.sourceWork,
      sourceAnimeId: ch.sourceAnimeId,
    };
    sectionGroupByKey[ch.section].entries.push({ characterId: id });
  }

  const vaNames = ['种崎敦美', '花泽香菜'];
  const favoriteVoiceActorIds = [];
  for (const vaName of vaNames) {
    const id = deterministicEntityId('voiceActor', vaName);
    catalog.voiceActors[id] = {
      id,
      kind: 'voiceActor',
      name: vaName,
    };
    favoriteVoiceActorIds.push(id);
  }

  const boardItems = {};
  const hangItemId = `rank-${animeIds[0]}`;
  const poolItemIds = [];
  boardItems[hangItemId] = {
    id: hangItemId,
    label: demoAnimeList[0].name,
    entityRef: { kind: 'anime', id: animeIds[0] },
  };
  for (let i = 1; i < 5; i++) {
    const itemId = `rank-${animeIds[i]}`;
    boardItems[itemId] = {
      id: itemId,
      label: demoAnimeList[i].name,
      entityRef: { kind: 'anime', id: animeIds[i] },
    };
    poolItemIds.push(itemId);
  }

  const demoBoard = {
    id: 'board-demo-h2l',
    title: '示范榜单：番剧从夯到拉',
    presetType: 'h2l',
    tiers: H2L_PRESET_TIERS.map((tier, idx) => ({
      id: tier.id,
      label: tier.label,
      color: tier.color,
      textColor: tier.textColor,
      itemIds: idx === 0 ? [hangItemId] : [],
    })),
    poolItemIds,
    items: boardItems,
    subtitle: 'Fork 后直接替换成你的个人清单即可',
  };

  return {
    schemaVersion: 2,
    meta: {
      title: 'AnimeBento 示范痛板',
      description: '精简示范数据，适合 Fork 用户快速试用与替换',
      githubBranch: 'main',
      dataFilePath: 'public/data.json',
      hideEditButton: false,
    },
    profile: {
      nickname: 'Demo 漫迷',
      otakuSinceYear: 2018,
      bio: '这是一份精简示范痛板，点击 DIY 编辑模式即可改成你的专属番剧墙！',
      favoriteVoiceActorIds,
      tags: ['示范模板', '欢迎 Fork'],
    },
    theme: { ...DEFAULT_THEME },
    layout: MODULE_ORDER.map((id) => ({
      id,
      enabled: id !== 'guestbook' && id !== 'annualWatchLog',
      span: MODULE_DEFAULT_SPANS[id],
    })),
    catalog,
    annualAnime: [
      { year: '2022', animeId: animeIds[1], comment: '摇滚与青春' },
      { year: '2023', animeId: animeIds[0], comment: '年度治愈神作' },
      { year: '2024', animeId: animeIds[5], comment: '地下城美食之旅' },
    ],
    annualWatchLogs: [],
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
      watching: [{ animeId: animeIds[5], progress: 'EP 12' }],
      planToWatch: [{ animeId: animeIds[6], priority: 'normal' }],
    },
    rankings: {
      activeBoardId: demoBoard.id,
      allowVisitorSandbox: true,
      boards: [demoBoard],
    },
  };
}

export function parseArgs(argv) {
  const opts = {
    input: DEFAULT_INPUT_PATH,
    inputProvided: false,
    output: '',
    demoOnly: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--demo-only') {
      opts.demoOnly = true;
    } else if (arg === '--input' || arg === '--output') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) {
        throw new Error(`${arg} 缺少有效参数值`);
      }
      i += 1;
      if (arg === '--input') {
        opts.input = path.resolve(process.cwd(), value);
        opts.inputProvided = true;
      } else {
        opts.output = path.resolve(process.cwd(), value);
      }
    } else {
      throw new Error(`未知参数: ${arg}（支持: --input <path>、--output <path>、--demo-only）`);
    }
  }

  return opts;
}

export function writeJsonAtomic(filePath, data) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(tmpPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup error
    }
    throw err;
  }
}

export { buildDemoData, migrateLegacyInitialData };

function main() {
  const opts = parseArgs(process.argv.slice(2));

  if (opts.demoOnly) {
    if (!opts.output) {
      throw new Error(
        '为避免意外覆盖 public/demo-data.json，使用 --demo-only 时请显式指定输出路径，例如：\n' +
          '  node scripts/generate-initial-data.mjs --demo-only --output ./demo-data.generated.json',
      );
    }
    const demoData = buildDemoData();
    writeJsonAtomic(opts.output, demoData);
    process.stdout.write(
      `${JSON.stringify(
        {
          mode: 'demo-only',
          output: opts.output,
          demo: {
            schemaVersion: demoData.schemaVersion,
            animeEntities: Object.keys(demoData.catalog.anime).length,
            characterEntities: Object.keys(demoData.catalog.characters).length,
            voiceActorEntities: Object.keys(demoData.catalog.voiceActors).length,
            boards: demoData.rankings.boards.length,
            annualWatchLogs: demoData.annualWatchLogs.length,
          },
        },
        null,
        2,
      )}\n`,
    );
    return;
  }

  if (!fs.existsSync(opts.input)) {
    throw new Error(
      `未找到旧版迁移输入文件：${opts.input}\n` +
        '如果你是 Fork 新用户，无需运行此旧版迁移脚本：可直接打开站点点击「DIY 编辑」修改，' +
        '或运行以下命令生成一份 v1.3 示范模板到指定路径：\n' +
        '  node scripts/generate-initial-data.mjs --demo-only --output ./demo-data.generated.json\n' +
        '如需迁移旧版 initial-data.json，请通过 --input <path> --output <path> 指定输入与输出文件。',
    );
  }

  if (!opts.output) {
    throw new Error(
      '为保护 public/data.json 与 public/demo-data.json 不被默认覆盖，请显式指定 --output <path>，例如：\n' +
        '  node scripts/generate-initial-data.mjs --input ./initial-data.json --output ./data.generated.json',
    );
  }

  let legacy;
  try {
    const rawText = fs.readFileSync(opts.input, 'utf8');
    legacy = JSON.parse(rawText);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(`读取或解析输入文件失败（${opts.input}）：${detail}`, { cause: err });
  }

  const fullData = migrateLegacyInitialData(legacy);
  writeJsonAtomic(opts.output, fullData);

  const summary = {
    mode: 'migrate',
    input: opts.input,
    output: opts.output,
    full: {
      schemaVersion: fullData.schemaVersion,
      animeEntities: Object.keys(fullData.catalog.anime).length,
      characterEntities: Object.keys(fullData.catalog.characters).length,
      voiceActorEntities: Object.keys(fullData.catalog.voiceActors).length,
      animeTiers: Object.fromEntries(
        fullData.animeTierWall.tiers.map((t) => [t.label, t.entries.length]),
      ),
      annualAnime: fullData.annualAnime.length,
      annualWatchLogs: fullData.annualWatchLogs.length,
      characterSections: Object.fromEntries(
        fullData.characterWall.sections.map((s) => [s.label, s.entries.length]),
      ),
      watching: fullData.watchStatus.watching.length,
      planToWatch: fullData.watchStatus.planToWatch.length,
      rankingPool: fullData.rankings.boards[0].poolItemIds.length,
    },
  };

  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
}

const isDirectExecution =
  typeof process.argv[1] === 'string' && path.resolve(process.argv[1]) === __filename;

if (isDirectExecution) {
  try {
    main();
  } catch (err) {
    process.stderr.write(`[generate-initial-data] ${err instanceof Error ? err.message : String(err)}\n`);
    process.exitCode = 1;
  }
}
