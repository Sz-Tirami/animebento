# AnimeBento v1.1 数据契约与跨层接口规范（`DATA_CONTRACT_v2`）

> 本文档是 **AnimeBento（本仓库）v1.1 唯一权威增量与升级契约**，在 [DATA_CONTRACT_v1.md](./DATA_CONTRACT_v1.md) 基础上将数据结构升级为 `schemaVersion: 2`，并保持对旧版 v1 `data.json`、浏览器 v1 草稿及原始 `initial-data.json` 的**100% 无损自动兼容**。
> 所有 Milestone（M7–M11）的终端执行代理在动笔前必须先读本文档，**严禁私自新增、重命名、删除契约字段或实现 v1.2 延后项**。

---

## 1. 版本演进与向后兼容不变量

1. **当前契约版本**：`export type SchemaVersion = 2;`。加载器、草稿恢复与 JSON 导入同时接受 `schemaVersion: 2`、`schemaVersion: 1` 与 `LegacyFlatInitialData`（后两者自动无损升级为 v2）。
2. **保留全部 v1.0 核心不变量**：
   - 运行时相对路径加载：`${import.meta.env.BASE_URL}data.json?v=${__BUILD_TIME__}`（`cache: 'no-cache'`），严禁编译期静态 `import`。
   - **保留既有 `pathname` 隔离存储 Key 名称**（`draft:v1` / `sandbox:v1` / `bgm_cache:v1` / `gh_pat`）：确保用户浏览器里已有的 v1 未发布草稿在升级 v1.1 后能**无缝读取并自动升级为 v2**，不丢失任何编辑内容。
   - **零密钥与脱敏铁律**：GitHub Fine-Grained PAT 仅存 `sessionStorage`，严禁写入 `localStorage`、URL 或导出的 JSON。
   - **确定性白名单序列化**：顶层键顺序保持不变，输出 `schemaVersion: 2`，`2` 空格缩进 + 末尾 `\n`。
   - **Canvas 2D 长图导出契约不变**：延续 `MAX_CANVAS_PIXELS = 16_000_000`、`computeSafeCanvasScale`、固定逻辑宽 `1080px`、单图 `5000ms` CORS 超时降级与 `ObjectURL` 释放逻辑。
3. **v1.2 扩展槽保留**：根对象 `extensions?: Record<string, unknown>` 必须原样透传保留，专供 v1.2 延后项（3D 全息吧唧、头像台词气泡、静态 BGM 播放器、压线跨档放置）预留。

---

## 2. `src/types/schema.ts` v2 完整变更与新增类型契约

### 2.1 新增基础枚举与联合类型

```ts
export type SchemaVersion = 2;

export type CoverFitMode = 'cover-top' | 'cover-center' | 'contain';

export type AnimeMediaFormat = 'TV' | '剧场版' | 'OVA' | '漫画' | '系列';

/** 0 = 周日, 1 = 周一, ..., 6 = 周六 */
export type AiringDay = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** Bangumi 跨媒介搜索分类（向后兼容 MediaKind） */
export type BangumiSearchCategory = 'anime' | 'book' | 'game' | 'character' | 'voiceActor';
```

### 2.2 实体模型轻量扩展

在既有 `CatalogEntityBase` 与 `AnimeEntity` 上新增**全部可选**字段：

```ts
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
```

### 2.3 框架级动态档位与分区（替代写死的 5 档 Record）

```ts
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
  sections: CharacterSectionGroup[];
}
```

### 2.4 周番更新时间表字段（`WatchingEntry`）

```ts
export interface WatchingEntry {
  animeId: string;
  progress?: string;
  note?: string;
  /** 更新星期：0 = 周日, 1 = 周一 ... 6 = 周六 */
  airingDay?: AiringDay;
  /** 更新时间，格式 "HH:mm"，如 "23:30" */
  airingTime?: string;
}
```

### 2.5 保留的旧版兼容类型导出

为保障 v1 → v2 无损迁移与扁平导入兼容，`src/types/schema.ts` **继续导出**：
- `AnimeTierKey = 'S++' | 'S' | 'A' | 'B' | 'C'`
- `CharacterSectionKey = 'S++' | 'S' | 'A' | '男主' | '女儿'`
- `ANIME_TIER_ORDER`、`CHARACTER_SECTION_ORDER`
- `LegacyFlatInitialData`
- `AnimeBentoDataV1`（与 v1 根对象一致，`schemaVersion: 1`，`animeTierWall.tiers` 为 `Record<AnimeTierKey, AnimeTierEntry[]>`，`characterWall.sections` 为 `Record<CharacterSectionKey, CharacterWallEntry[]>`）

其余未列出的类型（`BentoModuleId`、`BentoSpan`、`MODULE_META`、`ThemePresetId`、`ThemeConfig`、`SiteMeta`、`ProfileConfig`、`CharacterEntity`、`VoiceActorEntity`、`Catalog`、`BentoLayoutItem`、`AnnualAnimeEntry`、`AnimeTierEntry`、`CharacterWallEntry`、`PlanToWatchEntry`、`WatchStatusConfig`、`RankingItem`、`RankingTierDef`、`RankingBoard`、`RankingsConfig`）保持与 [DATA_CONTRACT_v1.md](./DATA_CONTRACT_v1.md) 第 2 节完全一致。

### 2.6 内置框架预设与标签常量（`src/data/defaults.ts`）

```ts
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
```

---

## 3. v1 → v2 无损自动迁移与校验契约（`src/data/migrate.ts`）

### 3.1 `migrateV1ToV2(v1: AnimeBentoDataV1): AnimeBentoData`

1. **番剧档位转换**：遍历 `ANIME_TIER_ORDER`（`['S++', 'S', 'A', 'B', 'C']`），生成有序 `AnimeTierGroup[]`：
   - 确定性 ID：`S++` → `tier-s-plus`，`S` → `tier-s`，`A` → `tier-a`，`B` → `tier-b`，`C` → `tier-c`；
   - `label`: `v1.animeTierWall.tierLabels?.[key]?.trim() || key`；
   - `subtitle`: 当 `key === 'C'` 时沿用 `v1.animeTierWall.cTierCustomLabel?.trim() || undefined`，其余为 `undefined`；
   - `color`: 取 `s-plus-to-c` 预设对应颜色；
   - `entries`: 原样拷贝 `v1.animeTierWall.tiers[key] ?? []`；
   - `animeTierWall.watchingBadgeLabel`: 默认设为 `'在看'`。
2. **本命角色分区转换**：遍历 `CHARACTER_SECTION_ORDER`（`['S++', 'S', 'A', '男主', '女儿']`），生成有序 `CharacterSectionGroup[]`：
   - 确定性 ID：`S++` → `sec-s-plus`，`S` → `sec-s`，`A` → `sec-a`，`男主` → `sec-male`，`女儿` → `sec-daughter`；
   - `label`: `key`；
   - `warmStyle`: `key === '女儿'`；
   - `color`: 取 `DEFAULT_CHARACTER_SECTIONS` 对应颜色；
   - `entries`: 原样拷贝 `v1.characterWall.sections[key] ?? []`。
3. **其余所有字段**：`meta`、`profile`、`theme`、`layout`、`catalog`、`annualAnime`、`watchStatus`、`rankings`、`extensions` **100% 无损保留**。

### 3.2 `normalizeAnimeBentoData(raw)` 多版本入口

必须透明接受三种输入并返回规范化后的 `AnimeBentoData`（`schemaVersion: 2`）：
1. `schemaVersion === 2` 对象（直接规范化校验）；
2. `schemaVersion === 1` 对象（自动调用 `migrateV1ToV2` 后规范化）；
3. `LegacyFlatInitialData` 扁平对象（沿用 v1.0 去重与括号解析规则直接产出 v2）。

### 3.3 新增字段防御性校验规则

- **动态档位/分区数组**：保证至少存在 `1` 个有效分组（若为空或损坏，回退为默认预设）；`id` 必须非空且组内唯一（重复时追加 `-2`、`-3` 去重）。
- **`coverFit`**：仅允许 `'cover-top' | 'cover-center' | 'contain'`，非法值丢弃（回退为渲染层按 `kind` 默认值）。
- **`mediaFormat`**：仅允许 `'TV' | '剧场版' | 'OVA' | '漫画' | '系列'`，非法值丢弃。
- **`customBadge`**：`trim()` 后长度上限 `16`，空字符串丢弃。
- **`seriesKey`**：`trim()` 后非空保留，空字符串丢弃。
- **`tags`**：`trim()`、过滤空串、保持顺序去重，上限 `20` 个。
- **`watchingBadgeLabel`**：允许为空字符串 `""`（显式关闭角标），未定义时默认 `'在看'`。
- **`airingDay`**：必须是 `0..6` 整数，否则丢弃。
- **`airingTime`**：必须匹配 `/^([01]?\d|2[0-3]):[0-5]\d$/`，否则丢弃。
- **悬空引用清理**：过滤掉 `tiers[].entries`、`sections[].entries`、`watchStatus` 中指向不存在 `catalog` ID 的条目；过滤掉原型污染键（`__proto__`、`constructor`、`prototype`）。

---

## 4. 动态角标派生与封面裁切视觉规则

### 4.1 「在看」自动联动角标

- **纯派生，绝不冗余落盘**：在 `AnimeTierWallCard` 渲染时由 `watchStatus.watching` 实时派生：
  ```ts
  const watchingIdSet = useMemo(
    () => new Set(data.watchStatus.watching.map((w) => w.animeId)),
    [data.watchStatus.watching],
  );
  ```
- **展示条件**：`watchingIdSet.has(entry.animeId)` 且 `(data.animeTierWall.watchingBadgeLabel ?? '在看').trim() !== ''`。
- **联动语义**：当某部番移出 `watchStatus.watching` 或归档完成时，分级墙上该番的角标**立即自动消失**，无需任何二次手动维护。

### 4.2 形态 / 自定义角标

- 显示文本优先取 `anime.customBadge?.trim()`，其次取 `anime.mediaFormat`。
- 布局防遮挡：卡片左上角留给「在看」联动角标，右上角留给形态/自定义角标。

### 4.3 `CoverImage` 裁切策略

- `CoverImageProps` 新增可选 `coverFit?: CoverFitMode`。
- CSS 类映射：
  - `'cover-top'` → `object-cover object-top`（人物立绘保头保脸！）
  - `'cover-center'` → `object-cover object-center`（番剧海报默认）
  - `'contain'` → `object-contain`（完整留白展示特殊比例立绘/CD 封面，配合柔和背景底色）
- 调用默认值约定：`CharacterWallCard` 的小卡与圆形吧唧传 `coverFit={character.coverFit ?? 'cover-top'}`；番剧与声优默认 `coverFit={entity.coverFit ?? 'cover-center'}`。

---

## 5. Bangumi API v1.1 扩展契约（`src/services/bangumi.ts`）

继续死守 v1.0 安全红线：
- **严禁**设置 `User-Agent`、`X-Requested-With` 或任何非 CORS 白名单自定义 Header；
- POST 仅允许 `{ 'Content-Type': 'application/json', 'Accept': 'application/json' }`；GET 仅允许 `{ 'Accept': 'application/json' }`；
- 所有 Bangumi 图片统一经 `normalizeBangumiImageUrl(url, width)` 重写为 `https://lain.bgm.tv/r/{width}/pic/...`；
- 将 `RETRY_DELAYS_MS` 与 `MAX_RETRIES = 2` 严格对齐（`[1000, 2500]`）。

### 5.1 跨媒介搜索（`searchBangumi` 向下兼容扩展）

```ts
export async function searchBangumi(
  category: BangumiSearchCategory,
  keyword: string,
  signal?: AbortSignal,
): Promise<BangumiSearchResult[]>;
```

| `category` | 请求端点 | Body `filter` |
| :--- | :--- | :--- |
| `'anime'` | `POST https://api.bgm.tv/v0/search/subjects?limit=12&offset=0` | `{ type: [2] }` |
| `'book'`（漫画/轻小说） | `POST https://api.bgm.tv/v0/search/subjects?limit=12&offset=0` | `{ type: [1] }` |
| `'game'` | `POST https://api.bgm.tv/v0/search/subjects?limit=12&offset=0` | `{ type: [4] }` |
| `'character'` | `POST https://api.bgm.tv/v0/search/characters?limit=12&offset=0` | 无 |
| `'voiceActor'` | `POST https://api.bgm.tv/v0/search/persons?limit=12&offset=0` | 无 |

- 缓存 Key 必须包含 `category`（如 `${category}:${keyword.trim().toLowerCase()}`），防止同关键词搜动画与漫画互相覆盖缓存。

### 5.2 续作 / 剧场版关联发现（`fetchSubjectRelations`）

```ts
export interface BangumiRelationItem {
  bangumiId: number;
  relation: string; // 如 "续集" / "前传" / "番外篇" / "衍生" / "主线故事"
  name: string;
  originalName?: string;
  coverUrl?: string; // 已规范化为 /r/400/pic/...
  type: number;      // 1=书籍/漫画, 2=动画, 3=音乐, 4=游戏, 6=三次元
}

export async function fetchSubjectRelations(
  bangumiId: number,
  signal?: AbortSignal,
): Promise<BangumiRelationItem[]>;
```

- 端点：`GET https://api.bgm.tv/v0/subjects/${bangumiId}/relations`。
- 排序优先级：`续集` > `前传` > `番外篇` > `主线故事` > `衍生` > `不同演绎` > 其他，优先呈现 `type === 2`（动画），也允许查看漫画/其他类型。
- 必须走会话缓存并支持 `AbortSignal` 取消。

### 5.3 放送星期参考（`fetchAiringWeekdayHint`）

```ts
export interface AiringWeekdayHint {
  airingDay?: AiringDay;
  source: 'calendar' | 'airDate' | 'none';
  note?: string;
}

export async function fetchAiringWeekdayHint(
  bangumiId: number,
  signal?: AbortSignal,
): Promise<AiringWeekdayHint>;
```

- **仅限编辑态由用户主动点击触发**，绝不在访客浏览主页时自动联网调用。
- 优先查询 `GET https://api.bgm.tv/calendar`（若命中当季在播条目，将 Bangumi `weekday.id` `1..7` 转为 `AiringDay`：`7` → `0`，其余保持 `1..6`，`source: 'calendar'`）；
- 未命中当季放送表时，回退查询 `GET https://api.bgm.tv/v0/subjects/${bangumiId}` 读取 `date`（`YYYY-MM-DD`），解析首播日星期（UTC+8 或本地无偏移解析 `new Date(y, m - 1, d).getDay()`，`source: 'airDate'`）；
- 无法确定时返回 `{ source: 'none', note: '未找到放送星期，请手动选择' }`。

---

## 6. URL 安全校验收敛规则

- **单一真相源**：`src/utils/imageCompress.ts` 导出的 `isSafeImageUrl(url: string): boolean`。
- 删除 `src/components/common/CoverImage.tsx` 内的重复实现 `isSafeCoverUrl`，直接 `import { isSafeImageUrl } from '../../utils/imageCompress'`。
