# AnimeBento v1.0 数据契约与跨层接口规范（`DATA_CONTRACT_v1`）

> 本文档是 **AnimeBento（本仓库）v1.0 唯一权威契约**。所有 Milestone（M0–M6）的终端执行代理（内部子代理或外部 Agent）在编写代码前必须先通读本文档，**严禁私自新增、重命名、删除契约字段或凭直觉脑补标识符**。

---

## 1. 文档定位与全局不变量

1. **单一真相源（SSOT）**：本文档与 `src/types/schema.ts` 保持逐字一致；若施工中发现契约缺失或冲突，必须停工上报总调度并回归顶端设计修订，不得自行绕开。
2. **契约版本**：固定 `schemaVersion: 1`。所有加载、草稿恢复与 JSON 导入流程均须经过版本校验与规范化（normalizer）。
3. **纯静态运行时加载**：线上数据文件 `public/data.json` **必须**通过运行时相对路径拉取：
   ```ts
   const url = `${import.meta.env.BASE_URL}data.json?v=${__BUILD_TIME__}`;
   const res = await fetch(url, { cache: 'no-cache' });
   ```
   **严禁**使用编译期静态 ES `import data from '../public/data.json'`（否则普通用户 Fork 后无法仅靠在 GitHub 网页端替换 JSON 更新站点）。
4. **零密钥与脱敏铁律**：GitHub Fine-Grained PAT、瞬时 UI 状态（如 `_dirty`、`isLoading`、`editingId`）、本机绝对路径与运行缓存，**绝对禁止**序列化写入 `data.json` 或 `localStorage` 草稿对象中。
5. **v1.1 扩展槽保留**：根对象 `extensions?: Record<string, unknown>` 专供 v1.1（全息吧唧、头像台词、静态 BGM 播放器、压线放置）预留。v1.0 加载、编辑与序列化时**必须原样透传保留，不得丢弃**，同时 **v1.0 禁止实现这些延后功能**。

---

## 2. 完整 TypeScript 类型契约（`src/types/schema.ts` 逐字对照）

```ts
export type SchemaVersion = 1;

export type MediaKind = 'anime' | 'character' | 'voiceActor';

export type AnimeTierKey = 'S++' | 'S' | 'A' | 'B' | 'C';

export type CharacterSectionKey = 'S++' | 'S' | 'A' | '男主' | '女儿';

export type BentoModuleId =
  | 'hero'
  | 'annualTimeline'
  | 'animeTierWall'
  | 'characterWall'
  | 'watchStatus'
  | 'h2lRanking';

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
  /** 可选自定义外链图片代理前缀（仅对非 Bangumi 外链生效） */
  imageProxyPrefix?: string;
}

export interface ProfileConfig {
  nickname: string;
  avatarUrl?: string;
  otakuSinceYear: number;
  bio: string;
  favoriteVoiceActorIds: string[];
  tags?: string[];
}

export interface CatalogEntityBase {
  id: string;
  name: string;
  originalName?: string;
  aliases?: string[];
  coverUrl?: string;
  bangumiId?: number;
  year?: number;
  note?: string;
}

export interface AnimeEntity extends CatalogEntityBase {
  kind: 'anime';
  tags?: string[];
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

export interface AnimeTierEntry {
  animeId: string;
  review?: string;
  /** 原文括号范围备注，如 "动画第一季" / "前两季" */
  remark?: string;
}

export interface AnimeTierWallConfig {
  defaultView: 'poster' | 'compact';
  /** C 档自定义梗名，如 "创伤纪念碑" / "乐子防雷区" */
  cTierCustomLabel: string;
  tierLabels?: Partial<Record<AnimeTierKey, string>>;
  tiers: Record<AnimeTierKey, AnimeTierEntry[]>;
}

export interface CharacterWallEntry {
  characterId: string;
  comment?: string;
}

export interface CharacterWallConfig {
  displayStyle: 'card' | 'badge';
  sections: Record<CharacterSectionKey, CharacterWallEntry[]>;
}

export interface WatchingEntry {
  animeId: string;
  progress?: string;
  note?: string;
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

export interface AnimeBentoData {
  schemaVersion: SchemaVersion;
  meta: SiteMeta;
  profile: ProfileConfig;
  theme: ThemeConfig;
  layout: BentoLayoutItem[];
  catalog: Catalog;
  annualAnime: AnnualAnimeEntry[];
  animeTierWall: AnimeTierWallConfig;
  characterWall: CharacterWallConfig;
  watchStatus: WatchStatusConfig;
  rankings: RankingsConfig;
  /** v1.1 扩展预留槽：必须原样透传保留，v1.0 不实现对应功能 */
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
```

### 2.1 内置排行档位预设常量（供 M5 复用）

- **preset `'h2l'`（从夯到拉默认 5 档）**：
  1. `{ id: 'hang', label: '夯', color: '#E11D48', textColor: '#FFFFFF' }`
  2. `{ id: 'dingji', label: '顶级', color: '#F59E0B', textColor: '#1F2937' }`
  3. `{ id: 'renshangren', label: '人上人', color: '#FACC15', textColor: '#1F2937' }`
  4. `{ id: 'npc', label: 'NPC', color: '#E7E5E4', textColor: '#374151' }`
  5. `{ id: 'lawanle', label: '拉完了', color: '#9CA3AF', textColor: '#111827' }`
- **preset `'tier'`（分级默认 5 档）**：`S++` / `S` / `A` / `B` / `C`。

### 2.2 布局跨度校验规则

- 任何加载/导入/编辑操作修改 `layout[i].span` 时，必须按 `MODULE_META[id].allowedSpans` 钳制；若非法，自动回退为 `MODULE_META[id].defaultSpan`。
- 移动端（`< md` / `768px`）统一强制单列堆叠显示，忽略桌面端 `half` 并排属性。

---

## 3. `initial-data.json` 迁移与跨区去重契约

迁移函数 `migrateLegacyInitialData(legacy: LegacyFlatInitialData): AnimeBentoData` 与 CLI 脚本 `scripts/generate-initial-data.mjs` 必须严格遵循以下规则，保证**幂等、无损、零孤儿引用**。

### 3.1 括号备注解析规则

1. **状态后缀剥离（仅匹配末尾）**：
   - 正则 `/[（(]在看[)）]\s*$/`：剥离 `（在看）` 后解析规范番剧名（如 `"脑洞学生会（在看）"` → `"脑洞学生会"`，`"暗少（在看）"` → `"暗少"`），并在 `animeTierWall.tiers.S` 与 `watchStatus.watching` 中**引用同一 `animeId`**（不重复建实体，且 `watchStatus.watching` 中也去重只留一条）。
2. **范围备注保留**：
   - 其余括号内容（如 `"推子（动画第一季）"`、`"刀剑神域（第一季）"`、`"约战（前两季）"`、`"拉拉（前两季）"`）：剥离括号前的作品主体名用于展示或检索（或保留完整显示名并写入 `aliases`），同时把括号内说明写入对应 `AnimeTierEntry.remark`（例如 `"动画第一季"`、`"第一季"`、`"前两季"`），**严禁丢弃**。

### 3.2 显式跨区别名去重映射表（仅作用于 `kind: 'anime'`）

| 原始输入文本（小写比对 / 去首尾空格） | 规范番剧名（canonical `name`） | 保留别名（写入 `aliases`） |
| :--- | :--- | :--- |
| `jojo` | `JOJO` | `["jojo"]` |
| `mygo` | `Mygo` | `["mygo"]` |
| `狐妖` | `狐妖小红娘` | `["狐妖"]` |
| `谭雅` | `谭雅战记` | `["谭雅"]` |
| `狼辛` | `狼与香辛料` | `["狼辛"]` |
| `无职` | `无职转生` | `["无职"]` |
| `暗少（在看）` / `暗少` | `暗少` | `[]` |
| `脑洞学生会（在看）` / `脑洞学生会` | `脑洞学生会` | `[]` |
| `勇者处刑` | `勇者处刑` | 同时出现在 `S` 档与 `planToWatch` 时共享同一个 `animeId` |

> **作用域提醒**：角色墙 `favoriteCharacters` 中的 `"谭雅"` 属于 `kind: 'character'`，**不得**与番剧 `"谭雅战记"`（`kind: 'anime'`）错误合并；声优 `"凹酱"`、`"神谷浩史"` 属于 `kind: 'voiceActor'`。

### 3.3 确定性语义 ID 生成规则

- 规则：`${prefix}-${slug}-${hash4}`，其中：
  - `prefix`: `'anime'` | `'char'` | `'va'`
  - `slug`: 名称转小写、保留 `[a-z0-9]` 并将连续非 ASCII 字符替换为短横线（若纯中文无 ASCII 则省略 `slug` 段，直接 `${prefix}-${hash4}`）
  - `hash4`: 对规范化字符串（`kind + ':' + canonicalName.toLowerCase()`）计算的确定性 FNV-1a / CRC 32 位哈希取前 6 位或 4 位十六进制（如 `anime-jojo-3a9f` 或固定映射表确保可读）
- 若需更高可读性，可为常见英文/简称保留纯 slug（无碰撞前提下），但**重复运行迁移必须产出 100% 相同的 ID 与 JSON 字节**。

### 3.4 初始种子榜单与精简示例

- `public/data.json`（站长完整版）：由 `../initial-data.json` 无损迁移生成，包含全部 `animeTiers`（`S++`/`S`/`A`/`B`/`C`）、10 条 `annualAnime`（`17前`→`26`）、全部 `favoriteCharacters`（5 个分区）、2 位声优、4 条 `watching`、11 条 `planToWatch`，并附带 **1 张默认预置榜单** `"我的番剧从夯到拉"`（`presetType: 'h2l'`，待排池预载入 `S++` 番剧的 `entityRef` 引用，开箱即玩）。
- `public/demo-data.json`（开源 Fork 精简版）：手写 6–8 部代表性虚构或知名经典示范条目 + 3 位示范角色 + 1 张示范榜单，便于 Fork 用户一键体验与替换。

---

## 4. Bangumi API（`api.bgm.tv`）与 CORS 图片规范化契约

### 4.1 浏览器直连搜索端点

| 类型 | Method & URL | 请求体关键字段 |
| :--- | :--- | :--- |
| 番剧 | `POST https://api.bgm.tv/v0/search/subjects?limit=12&offset=0` | `{ keyword, filter: { type: [2] } }` |
| 角色 | `POST https://api.bgm.tv/v0/search/characters?limit=12&offset=0` | `{ keyword }` |
| 声优/人物 | `POST https://api.bgm.tv/v0/search/persons?limit=12&offset=0` | `{ keyword }` |

### 4.2 请求头硬红线

- **只允许发送**：
  ```ts
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  }
  ```
- **严禁设置** `User-Agent`、`X-Requested-With` 或任何非 CORS 白名单自定义 Header（`api.bgm.tv` 允许的 `Access-Control-Allow-Headers` 仅为 `Origin,Content-Type,Accept,Authorization`，额外 Header 会直接触发预检失败）。
- **禁止调用** `next.bgm.tv/p1/*` 私有接口。

### 4.3 图片 URL 规范化（根治 Canvas 污染的关键！）

> 实测结论：`lain.bgm.tv/pic/...` 原图**无 `Access-Control-Allow-Origin` 响应头**，会污染导出 Canvas；而官方缩放代理 `lain.bgm.tv/r/{width}/pic/...` 返回 `Access-Control-Allow-Origin: *` 与长效缓存。

必须实现并统一调用 `normalizeBangumiImageUrl(url: string, width: 100 | 200 | 400 | 600 | 800 | 1200 = 400): string`：

- 输入匹配 `^https?://lain\.bgm\.tv/pic/(.+)$` → 输出 `https://lain.bgm.tv/r/${width}/pic/$1`。
- 输入匹配 `^https?://lain\.bgm\.tv/r/\d+/pic/(.+)$` → 重写为 `https://lain.bgm.tv/r/${width}/pic/$1`。
- 列表/分级墙/吧唧默认使用 `width = 400`；Hero 头像或大封面展示使用 `width = 800`。
- 非 `lain.bgm.tv` 的外链原样保留（仅当用户显式配置 `meta.imageProxyPrefix` 且导出时才可按需走代理）。

### 4.4 图片协议白名单与 `<img>` 渲染契约

- `isSafeImageUrl(url: string): boolean`：
  - **允许**：`https://...`、`http://...`、相对路径 `./...` / `images/...` / `public/images/...`（需规范化去掉前导 `public/` 提示用户）、`data:image/(webp|png|jpeg|gif);base64,...`。
  - **拒绝**：`javascript:`、`vbscript:`、`data:text/html`、`data:image/svg+xml`（防 XSS）以及非上述协议的任何字符串。
- **所有外链 `<img>` 首屏必须携带**：
  ```tsx
  <img
    src={resolvedUrl}
    alt={alt}
    crossOrigin={isHttpUrl ? 'anonymous' : undefined}
    referrerPolicy="no-referrer"
    loading="lazy"
  />
  ```
  > 目的：防止浏览器首次缓存不带 CORS 的图片响应，导致后续 Canvas 导出时触发 CORS 缓存投毒失败。

### 4.5 限流与生命周期保护

- 搜索输入防抖：`400ms`；
- 每次发起新查询必须通过 `AbortController` 取消上一次在途请求；
- 会话缓存：成功结果缓存至内存 + `sessionStorage`（见第 5 节 Key 隔离），降低重复查询触发 `429` 概率；
- **半自动批量补全向导**：串行队列，单条请求间隔 `>= 450ms`；遇 `429` 或 `5xx` 按 `1000ms → 2500ms → 5000ms` 退避最多重试 2 次；弹窗关闭/组件卸载时**必须立即中断队列并清理定时器**。

---

## 5. 存储隔离、状态水合、导出脱敏与 GitHub PAT 契约

### 5.1 `pathname` 隔离存储 Key（防 `username.github.io/*` 同源冲突）

所有存储 Key 统一由 `src/store/storage.ts` 的 `getStorageKey(name)` 生成，禁止散落硬编码字符串：

| 用途 | 存储介质 | Key 格式 |
| :--- | :--- | :--- |
| 站长本地编辑草稿 | `localStorage` | `animebento:${pathname}:draft:v1` |
| 访客「从夯到拉」沙盒 | `localStorage` | `animebento:${pathname}:sandbox:v1` |
| Bangumi 搜索会话缓存 | `sessionStorage` | `animebento:${pathname}:bgm_cache:v1` |
| GitHub Fine-Grained PAT | **`sessionStorage` 仅限会话内存** | `animebento:${pathname}:gh_pat` |

> **安全红线**：PAT **绝不能**写入 `localStorage`、URL 参数、控制台日志或任何导出的 JSON 文件中。

### 5.2 状态水合优先级

1. **`localStorage` 站长本地草稿**：若存在且 `schemaVersion === 1` 校验通过，优先加载并在顶栏下方显示非侵入提示条：「当前正在查看本地未发布草稿」+ `[导出 / 发布]` + `[放弃草稿并还原线上版]`。
2. **线上 `./data.json`**：`fetch(`${import.meta.env.BASE_URL}data.json?v=${__BUILD_TIME__}`, { cache: 'no-cache' })`；拉取结果经 `normalizeAnimeBentoData` 补全默认值并钳制非法跨度/数值。
3. **内置最小兜底数据**（`src/data/defaults.ts`）：仅在 `data.json` 缺失、网络异常或 JSON 损坏时触发，并在页面给出清晰中文降级提示，**绝不白屏崩溃**。

### 5.3 DIY 编辑态进入规则

- 若 `!data.meta.hideEditButton`，顶栏渲染「DIY 编辑模式」开关按钮；
- 无论 `hideEditButton` 取值为何，均可通过 URL 查询参数 `?edit=1` 或键盘快捷键 `Ctrl+Shift+E`（macOS 兼容 `Cmd+Shift+E`）切换进入编辑态；
- 在输入框/文本域聚焦时按下快捷键不抢占默认输入行为。

### 5.4 确定性白名单序列化（`serializeAnimeBentoData`）

- 顶层键顺序严格固定为：
  1. `schemaVersion`
  2. `meta`
  3. `profile`
  4. `theme`
  5. `layout`
  6. `catalog`
  7. `annualAnime`
  8. `animeTierWall`
  9. `characterWall`
  10. `watchStatus`
  11. `rankings`
  12. `extensions`（仅当存在时输出）
- 按字段白名单逐层拷贝构造，彻底剔除未知脏字段、密钥或临时 UI 属性；
- 使用 `JSON.stringify(cleanObj, null, 2) + '\n'`，保证 Git Diff 干净稳定。

### 5.5 GitHub Contents API 直推契约（`src/services/githubPublish.ts`）

- **前置校验**：
  - `githubRepo` 必须匹配 `/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/`；
  - `dataFilePath` 默认 `'public/data.json'`，禁止包含 `..` 或绝对路径前导 `/`；
  - `githubBranch` 默认 `'main'`。
- **提交流程**：
  1. `GET https://api.github.com/repos/${owner}/${repo}/contents/${encodedPath}?ref=${encodeURIComponent(branch)}`（带 `Authorization: Bearer ${pat}` 与 `Accept: application/vnd.github+json`）获取现有文件 `sha`；若返回 `404` 视为首次新建文件（`sha` 省略）。
  2. **UTF-8 安全 Base64 编码**：使用 `new TextEncoder().encode(jsonText)` 分块（如 8192 字节）转为二进制字符串后调用 `btoa()`，**严禁**使用已废弃的 `unescape(encodeURIComponent(...))`。
  3. `PUT` 同一 URL，Body 为 `{ message, content, branch, ...(sha ? { sha } : {}) }`。
- **中文错误映射**：
  - `401` / `403`：PAT 无效、过期或缺少目标仓库 `Contents: Read and write` 权限；
  - `404`：仓库名、分支名或文件路径不存在（或 PAT 未授权访问该仓库）；
  - `409`：远端 `data.json` 已被其他提交更新（提示刷新线上版/导出合并后重试）。

---

## 6. 「从夯到拉」原生 Canvas 2D 长图导出契约

实现文件：`src/utils/rankingCanvasExport.ts`。**禁止**依赖 `html2canvas` 或 SVG `<foreignObject>`（规避 iOS Safari 空白图、字体错位与 modern CSS 兼容坑）。

1. **版面尺寸**：固定逻辑宽度 `1080px`；逻辑高度根据标题区、各档位卡片换行行数与底部水印区动态计算。
2. **iOS Safari 16.7 MP 硬像素钳制**：
   ```ts
   export const MAX_CANVAS_PIXELS = 16_000_000;

   export function computeSafeCanvasScale(
     logicalWidth: number,
     logicalHeight: number,
     desiredScale = 2
   ): number {
     const area = Math.max(1, logicalWidth * logicalHeight);
     const maxSafe = Math.floor(Math.sqrt(MAX_CANVAS_PIXELS / area) * 10) / 10;
     return Math.max(0.5, Math.min(desiredScale, maxSafe));
   }
   ```
   导出前必须使用 `canvas.width = Math.round(logicalW * safeScale)`、`canvas.height = Math.round(logicalH * safeScale)` 并调用 `ctx.scale(safeScale, safeScale)`。
3. **字体与图片预加载流水线**：
   - 先执行 `await document.fonts.ready`；
   - 对每个带 `coverUrl` 的条目，调用 `normalizeBangumiImageUrl(url, 400)`（若为 Bangumi 域名），再以 `fetch(url, { mode: 'cors', signal })` 配合 **`5000ms` 单图超时 `AbortController`** 转为 `Blob` / `ObjectURL` 并加载为 `HTMLImageElement`（外链失败且用户配了 `meta.imageProxyPrefix` 时可尝试一次代理）；
   - 单图加载失败或超时时，**绝不中断整张导出**，原地绘制带条目简称与档位色点的优雅文字兜底卡；
   - 所有创建的 `ObjectURL` 必须在 `finally` 块中逐一 `URL.revokeObjectURL(...)` 释放。
4. **导出输出**：通过 `canvas.toBlob(cb, 'image/png')` 触发下载 `<slugified-board-title>.png`，并立即释放 Blob URL；若极端超长列表在 `scale = 0.5` 仍超像素上限，给出友好中文提示建议拆分为多张榜单。
