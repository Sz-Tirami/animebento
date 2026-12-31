# AnimeBento v1.2 数据契约增量规范（`DATA_CONTRACT_v1.2`）

> 本文档是 **AnimeBento（本仓库）v1.2（开源旗舰版）唯一权威增量契约**，在 [DATA_CONTRACT_v2.md](./DATA_CONTRACT_v2.md) 基础上保持 **`schemaVersion: 2` 零破坏向后兼容**，仅追加可选字段与第 7 个原生 Bento 模块 `guestbook`。
> 所有 Milestone（M12–M17）的终端执行代理动笔前必须先读本文档，**严禁私自新增/重命名契约字段，或复活已永久移除的「压线跨档放置」**。

---

## 1. 版本策略与向后兼容不变量

1. **保持 `schemaVersion: 2`**：v1.2 全部为向后兼容的可选扩展字段；既有 v1.1 `public/data.json`、浏览器 `draft:v1` 草稿与 v1 旧数据均可无缝自动加载并补全安全默认值。
2. **保留全部既有核心不变量**：
   - 运行时相对路径加载 `${import.meta.env.BASE_URL}data.json?v=${__BUILD_TIME__}`（`cache: 'no-cache'`）；
   - 保留既有 `pathname` 隔离存储 Key（`draft:v1` / `sandbox:v1` / `bgm_cache:v1` / `gh_pat`）；
   - **零密钥与零自动外网请求**：GitHub PAT、评论区管理员密码/Token 绝不写入 `data.json` 或 `localStorage`；展示态绝不自动发起 Bangumi API 请求；留言板默认关闭时**零外部脚本、零网络请求**；BGM 默认关闭或空歌单时不加载任何音频；
   - **确定性白名单序列化**：顶层键顺序固定，剥离未知与敏感脏字段；
   - **Canvas 2D 像素防崩钳制**：延续 `MAX_CANVAS_PIXELS = 16_000_000` 与 `computeSafeCanvasScale`。
3. **产品拍板：永久移除「压线跨档放置」**：
   - 「从夯到拉」压线跨档放置已由用户明确删除，**不得在契约、UI 或代码中实现或预留对应控件**。
   - 根对象 `extensions?: Record<string, unknown>` 继续原样透传保留。

---

## 2. `src/types/schema.ts` v1.2 增量类型契约

### 2.1 新增第 7 个 Bento 模块：`guestbook`

```ts
export type BentoModuleId =
  | 'hero'
  | 'annualTimeline'
  | 'animeTierWall'
  | 'characterWall'
  | 'watchStatus'
  | 'h2lRanking'
  | 'guestbook';
```

`MODULE_META.guestbook`：

```ts
guestbook: {
  id: 'guestbook',
  label: '访客留言板',
  description: '插件化纯静态留言区（Waline / Twikoo / Giscus），默认关闭零外网请求',
  defaultSpan: 'full',
  allowedSpans: ['full'],
}
```

- **自动补齐规则**：`normalizeAnimeBentoData` 加载既有 `data.json` 时，若 `layout` 中尚不含 `'guestbook'`，自动在 `layout` 末尾追加 `{ id: 'guestbook', enabled: false, span: 'full' }`（默认禁用，确保既有站点零视觉与网络变动）。

### 2.2 插件化访客留言板配置（`GuestbookConfig`）

```ts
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
```

### 2.3 三大二次元趣味彩蛋字段

在既有 `ProfileConfig` 与 `CharacterWallConfig` 中追加**可选**字段：

```ts
// ProfileConfig 增量字段
/** 点击头像随机弹出的角色名台词列表（纯静态，最多 30 条，每条 trim <= 120 字） */
avatarQuotes?: string[];

// CharacterWallConfig 增量字段
/** 是否开启本命吧唧/小卡 3D 悬停全息镭射光效（默认 true；prefers-reduced-motion 与移动端自动降级） */
enableHoloEffect?: boolean;
```

新增轻量静态 BGM 播放器类型：

```ts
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
```

### 2.4 根对象 `AnimeBentoData` 增量字段与序列化顺序

在 `AnimeBentoData` 根对象追加两个可选字段：
- `guestbook?: GuestbookConfig`
- `bgm?: BgmConfig`

`serializeAnimeBentoData` 确定性顶层键顺序固定为：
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
12. `guestbook`（仅当存在时输出）
13. `bgm`（仅当存在时输出）
14. `extensions`（仅当存在时输出）

---

## 3. 安全纵深防御与 URL 校验契约

### 3.1 `src/utils/imageCompress.ts` 扩展工具函数

在既有单一真相源 `isSafeImageUrl` 旁新增导出：

1. **`isSafeMediaUrl(url: string): boolean`**（专供 `bgm.tracks[].url`）：
   - 允许：`https://...`、`http://...`、相对路径 `./...` / `audio/...`；
   - 拒绝：`javascript:`、`vbscript:`、`data:`、`blob:`（持久化 JSON 中禁止存放临时 `blob:`）。
2. **`isSafeHttpsUrl(url: string): boolean`**（专供 `guestbook.serverUrl` 在 `provider === 'waline'` 场景）：
   - 允许：`https://...` 以及本地开发调试 `http://localhost` / `http://127.0.0.1`；
   - 拒绝：其余 `http://`、`javascript:`、`data:`、空串或非法 URL。

### 3.2 `src/data/migrate.ts` 入库纵深校验

`normalizeAnimeBentoData` 必须主动执行以下清洗（不再假设导入的 JSON 全部可信）：
- 经 `isSafeImageUrl` 过滤：`profile.avatarUrl`、`catalog.{anime|characters|voiceActors}[id].coverUrl`、`rankings.boards[].items[id].coverUrl`、以及 `theme.backgroundType === 'image'` 时的 `theme.backgroundValue`（非法 URL 直接剔除/置空）；
- `profile.avatarQuotes`：`trim()`、过滤空串、上限 `30` 条、每条按 `Array.from()` 截断至 `<= 120` 字符；
- `characterWall.enableHoloEffect`：若未定义，默认 `true`（仅布尔值保留）；
- `guestbook`：校验 `provider` 在 `['none', 'waline', 'twikoo', 'giscus']` 内；`provider === 'waline'` 且 `serverUrl` 非法时清空 `serverUrl`；**严禁透传任何 `adminPassword`/`token`/`secret` 等未知字段**；
- `bgm.tracks`：过滤掉 `url` 未通过 `isSafeMediaUrl` 或 `title` 为空的曲目，确保 `id` 唯一非空；若过滤后为空数组则保留 `tracks: []`。

---

## 4. Bangumi 标签建议扩展契约（`src/services/bangumi.ts`）

继续死守**严禁设置 `User-Agent` 或非白名单 Header** 红线（GET 仅允许 `{ Accept: 'application/json' }`）。

```ts
export async function fetchSubjectTags(
  bangumiId: number,
  signal?: AbortSignal,
): Promise<string[]>;
```

- 端点：`GET https://api.bgm.tv/v0/subjects/${bangumiId}`；
- 读取响应 `data.tags`（`Array<{ name: string; count: number }>`），按 `count` 降序排列；
- 过滤噪音元标签（如纯 4 位年份 `/^\d{4}(\.\d+)?年?$/`、`TV`、`剧场版`、`OVA`、`日本`、`漫画改`、`轻小说改`、`游戏改`、`原创`、`动画`、`未确定`、`续作` 等常见非题材词），返回前 `12` 个去重简洁标签；
- 使用会话缓存（`bgm_cache:v1`，Key 前缀 `tags:${bangumiId}`），支持 `AbortSignal` 取消；
- **仅限编辑态由用户手动点击触发**，绝不在展示态自动联网调用。

---

## 5. 编辑态主页跨档 / 跨区直接拖拽契约（内外 `@dnd-kit` 隔离）

### 5.1 交互目标

- **番剧分级墙（`AnimeTierWallCard`）**：`isEditMode === true` 时，支持直接拖拽番剧卡片在各 `AnimeTierGroup` 之间跨档位移动及同档内排序（空档位也必须可投放！）。
- **本命角色推墙（`CharacterWallCard`）**：`isEditMode === true` 时，支持对称地直接拖拽角色卡片跨 `CharacterSectionGroup` 移动及同分区排序。

### 5.2 内外 `DndContext` 隔离不变量

1. **外层 `BentoGrid`**：拖拽 `listeners` 必须仅绑定在每个模块的显式拖拽手柄（`SortableBentoItem`）上，绝不绑在模块主体内容上。
2. **内层分级墙 / 角色墙**：仅在编辑态（且无筛选隐藏干扰或给出清晰排序提示时）挂载独立 `DndContext`：
   - `PointerSensor`：`{ activationConstraint: { distance: 6 } }`（确保 `< 6px` 普通点击依然正常打开详情弹窗！）；
   - `TouchSensor`：`{ activationConstraint: { delay: 200, tolerance: 5 } }`；
   - `KeyboardSensor`；
   - 使用 `DragOverlay` 呈现跟随拖拽预览，源卡片半透明占位；
   - 手机端同步保留「快速移档/移区」点选兜底按钮（长列表无需拖过数屏）。

### 5.3 Store 原子移动 Actions（`src/store/useAppStore.tsx`）

```ts
moveAnimeEntry: (
  animeId: string,
  fromTierId: string,
  toTierId: string,
  toIndex?: number,
) => void;

moveCharacterEntry: (
  characterId: string,
  fromSectionId: string,
  toSectionId: string,
  toIndex?: number,
) => void;
```

- 跨档/跨区移动时必须原子更新两个数组、防止目标档位出现重复 `animeId` / `characterId`、并完整保留该条目的 `review` / `remark` / `comment` 字段！

---

## 6. 原生 Canvas 2D「Bento 主页概览分享海报」导出契约

实现文件：`src/utils/bentoPosterExport.ts`（**禁止**使用 `html2canvas` 或 SVG `<foreignObject>`）。

1. **版面尺寸与像素防崩**：固定逻辑宽度 `1080px`，动态高度；**必须复用** `src/utils/rankingCanvasExport.ts` 导出的 `MAX_CANVAS_PIXELS`（`16_000_000`）与 `computeSafeCanvasScale`。
2. **海报结构（四大清爽分区）**：
   - **顶部痛板名片区**：头像（CORS 预加载或首字占位圆标）、昵称、自动计算宅龄徽章（`宅龄 X 年`）、个人签名、声优控标签胶囊、以及 4 项宅度统计卡（总阅番 / 最高档数 / 在看 / 本命角色）。
   - **最高档精选番剧区**：取 `animeTierWall.tiers[0]`（如 `S++`），最多展示 `12` 部（4 列海报网格，超出部分显示 `+N 部` 胶囊；无封面绘优雅文字兜底卡）。
   - **本命角色徽章带**：取 `characterWall.sections[0]`，最多展示 `8` 位圆形吧唧（Canvas 绘制必须执行**顶部对齐保头裁切** math，避免切掉人物头部！）。
   - **底部水印区**：站点标题 + 导出日期 + `Made with AnimeBento`。
3. **资源流水线**：
   - `await document.fonts.ready`；
   - 外链封面经 `normalizeBangumiImageUrl(url, 400)` 规范化后，以 `fetch(url, { mode: 'cors', signal })` + `5000ms` 超时转为 `ObjectURL`；
   - 单图失败原地绘文字兜底，绝不中断整张海报导出；
   - 所有 `ObjectURL` 必须在 `finally` 中 `URL.revokeObjectURL(...)` 释放；
   - 输出 `canvas.toBlob(..., 'image/png')` 触发下载 `animebento-profile.png`。
