# AnimeBento v1.3 数据契约增量规范（`DATA_CONTRACT_v1.3`）

> 本文档是 **AnimeBento（本仓库）v1.3（国内秒开、有血有肉、跨年追番版）唯一权威增量契约**，在 [DATA_CONTRACT_v1.2.md](./DATA_CONTRACT_v1.2.md) 基础上保持 **`schemaVersion: 2` 零破坏向后兼容**，仅追加可选字段与第 8 个原生 Bento 模块 `annualWatchLog`。
> 所有 Milestone（M18–M23）的终端执行代理动笔前必须先读本文档，**严禁私自新增/重命名契约字段、突破主包 `< 500 kB` 红线，或混写 `main` 模板分支与个人部署分支数据**。

---

## 1. 版本策略、分支契约与向后兼容不变量

1. **保持 `schemaVersion: 2`**：v1.3 全部新增字段均为向后兼容的可选扩展字段；既有 v1.2 `public/data.json`、浏览器 `draft:v1` 草稿与 v1 旧数据均可无缝自动加载并补全安全默认值。
2. **保留全部既有核心不变量**：
   - 运行时相对路径加载 `${import.meta.env.BASE_URL}data.json?v=${__BUILD_TIME__}`（`cache: 'no-cache'`）；
   - 保留既有 `pathname` 隔离存储 Key（`draft:v1` / `sandbox:v1` / `bgm_cache:v1` / `gh_pat`）；
   - **零密钥与零自动外网请求**：GitHub PAT、评论区管理员密码/Token 绝不写入 `data.json` 或 `localStorage`；展示态绝不自动发起 Bangumi API 请求；留言板默认关闭时零外部脚本、零网络请求；BGM 默认关闭或空歌单时不加载任何音频；
   - **确定性白名单序列化**：顶层键顺序固定，剥离未知与敏感脏字段；
   - **Canvas 2D 像素防崩钳制**：延续 `MAX_CANVAS_PIXELS = 16_000_000` 与 `computeSafeCanvasScale`。
3. **双分支隔离契约（铁律）**：
   - **`main`**：开源模板分支，`public/data.json` 必须与 `public/demo-data.json` 字节一致（`Demo 漫迷`）；`tests/migrate.test.ts` 的模板一致性断言长期守护 `main`；
   - **个人部署分支**（生产域名示例 `https://your-domain.example/`）：承载站长真实个人数据（`站长昵称`、对应 `githubBranch`、`hideEditButton: true`）与离线同步后的 `public/covers/` 图包。
4. **产品永久删除项（禁做红线）**：「从夯到拉」压线跨档放置保持永久删除，**严禁在任何代码或文档中复活**。
5. **许可证延续**：维持 `MITNC-1.0`（`SPDX-License-Identifier: LicenseRef-MITNC-1.0`），不得回退为 MIT。

---

## 2. `src/types/schema.ts` v1.3 增量类型契约

### 2.1 新增第 8 个 Bento 模块：`annualWatchLog`

```ts
export type BentoModuleId =
  | 'hero'
  | 'annualTimeline'
  | 'annualWatchLog'
  | 'animeTierWall'
  | 'characterWall'
  | 'watchStatus'
  | 'h2lRanking'
  | 'guestbook';
```

`MODULE_META.annualWatchLog`：

```ts
annualWatchLog: {
  id: 'annualWatchLog',
  label: '年度追番志',
  description: '按年份归档追番记录（如 2027 年），关联季度/月份、S++~C 评级与观后感想',
  defaultSpan: 'full',
  allowedSpans: ['full'],
}
```

- **模块边界**：与既有 `annualTimeline`（年度动画时间轴，每年 1 部代表作）严格独立、互不干扰；
- **自动补齐规则**：`DEFAULT_LAYOUT` 在 `annualTimeline` 之后或 `guestbook` 之前（推荐置于末尾、`guestbook` 之前，或作为末尾项——契约规定 `DEFAULT_LAYOUT` 末尾追加 `{ id: 'annualWatchLog', enabled: false, span: 'full' }`）；`normalizeAnimeBentoData` 加载既有 `data.json` 时，若 `layout` 中尚不含 `'annualWatchLog'`，自动在末尾追加 `{ id: 'annualWatchLog', enabled: false, span: 'full' }`（默认禁用，确保既有站点零视觉突变）。

### 2.2 `SiteMeta` 增量字段：`imageProxyPrefix`

```ts
// SiteMeta 增量可选字段
/**
 * 同域或自定义 Bangumi 图片反代前缀（例如 '/api/bgm-img' 或 'https://img.example.com/bgm'）。
 * 仅允许以 '/' 开头的安全相对路径（禁止 '//'）或 'https://' URL；非法协议与尾随斜杠在 migrate 中清洗剥离。
 */
imageProxyPrefix?: string;
```

- **清洗规则**：
  - `trim()` 后若为空字符串，丢弃该字段；
  - 去掉末尾多余 `/`；
  - 仅放行：以单 `/` 开头的安全相对路径（拒绝 `//`、含 `..`、`?`、`#`、`\` 或空白字符），或通过 `isSafeHttpsUrl` 的 `https://` 地址；
  - 不合规时静默剥离，绝不透传 `javascript:` / `data:` / `http://`（非 localhost）前缀。

### 2.3 新增接口：`AnnualWatchLogEntry`

```ts
export interface AnnualWatchLogEntry {
  /** 唯一非空条目 ID（migrate 去重，非法或空则跳过） */
  id: string;
  /** 4 位年份字符串，例如 '2027'（校验 /^\d{4}$/） */
  year: string;
  /** 可选观看季度/月份标签，如 '1月冬番' / '4月春番' / '7月夏番' / '10月秋番' / '2027-03'（trim <= 20 字） */
  season?: string;
  /** 关联站内番剧 ID（必须在 catalog.anime 中存在；孤儿记录在 migrate 中丢弃或按既定策略过滤） */
  animeId: string;
  /** 评级档位 ID，如 'tier-s-plus' / 'tier-s' / 'tier-a' / 'tier-b' / 'tier-c'（校验存在性，缺失时回退为首个 tierId 或 's'） */
  tierId: string;
  /** 观后感想/简评（trim <= 500 字） */
  review?: string;
}
```

### 2.4 根对象 `AnimeBentoData` 增量字段与序列化顺序

在 `AnimeBentoData` 根对象追加可选字段：
- `annualWatchLogs?: AnnualWatchLogEntry[]`

`serializeAnimeBentoData` 确定性顶层键顺序固定为：
1. `schemaVersion`
2. `meta`
3. `profile`
4. `theme`
5. `layout`
6. `catalog`
7. `annualAnime`
8. `annualWatchLogs`（仅当存在且非空时输出）
9. `animeTierWall`
10. `characterWall`
11. `watchStatus`
12. `rankings`
13. `guestbook`（仅当存在时输出）
14. `bgm`（仅当存在时输出）
15. `extensions`（仅当存在时输出）

> 注：以上键序与 `src/data/migrate.ts` 中的 `serializeAnimeBentoData` 保持严格一致。

---

## 3. 国内图片双保险契约（本地离线图包 + Cloudflare 同域反代）

### 3.1 离线封面归档脚本：`scripts/sync-covers.mjs`

- **触发命令**：`package.json` 新增 `"sync-covers": "node scripts/sync-covers.mjs"`；
- **命令行参数**：
  - `--input <path>`：默认 `public/data.json`；
  - `--out-dir <path>`：默认 `public/covers`；
  - `--width <400|600>`：默认 `400`（归一化 `lain.bgm.tv/r/{width}/pic/...`）；
  - `--dry-run`：仅扫描统计待下载/已存在/跳过数量，不落盘、不改写 `data.json`；
  - `--force`：忽略本地已有文件强制重新下载。
- **行为规范**：
  1. 递归扫描 `catalog.anime.*.coverUrl`、`catalog.characters.*.coverUrl`、`rankings.*.items.*.coverUrl`、`profile.avatarUrl` 中所有 `https://lain.bgm.tv/...` 链接；
  2. 对每个唯一 URL 计算稳定文件名：`<sha1前12位>.<ext>`（优先按响应 `Content-Type` 映射 `webp`/`jpg`/`png`，缺失时回退 URL 扩展名，默认 `jpg`）；
  3. **增量跳过**：若目标文件已存在且大小 `> 0`（且未传 `--force`），直接复用本地文件，不重复联网；
  4. **单图容错与限流**：并发限制 `<= 4`，请求超时 `10_000ms`；单张失败记录警告并保留原外链，绝不中断整批任务或把损坏半成品写入 `public/covers/`（写临时文件后原子 rename）；
  5. **回写路径**：下载成功或已命中的条目，`coverUrl` 改写为**相对路径** `covers/<filename>`（确保通过 `isSafeImageUrl` 且在根路径与子路径部署均可加载）；
  6. **零副作用**：若 `--dry-run` 或全部失败未产生任何变动，不改写 `public/data.json`。
- **仓库策略**：`main` 模板站 `public/data.json` 保持示范轻量数据；站长在个人部署分支执行 `npm.cmd run sync-covers` 并提交 `public/covers/` 与更新后的 `public/data.json`。

### 3.2 Cloudflare Pages Functions 同域反代：`functions/api/bgm-img/[[path]].ts`

- **路由路径**：`/api/bgm-img/<path>`（对应 `meta.imageProxyPrefix: "/api/bgm-img"`）；
- **严格防 SSRF 白名单（硬红线）**：
  - 仅允许 **GET / HEAD** 请求（其余返回 `405 Method Not Allowed`）；
  - 拼接路径后必须严格匹配以下两个正则之一：
    1. `/^r\/(100|200|400|600|800|1200)\/pic\/[a-zA-Z0-9._\-\/]+$/`
    2. `/^pic\/[a-zA-Z0-9._\-\/]+$/`
  - 显式拒绝包含 `..`、`\\`、`%2e`（大小写不敏感）、`%2f`（解码后含 `..`）、`@`、`://` 或任何 query 参数注入的路径，返回 `400 Bad Request` / `403 Forbidden`；
  - 固定上游域名 **`https://lain.bgm.tv/`**，**绝不读取用户传入的 host/url 参数**。
- **响应头规范**：
  - 上游响应校验 `Content-Type` 必须以 `image/` 开头（否则返回 `502 Bad Gateway`）；
  - 透传 `Content-Type`，附带：
    - `Cache-Control: public, max-age=604800, immutable`
    - `Access-Control-Allow-Origin: *`
    - `X-Content-Type-Options: nosniff`
- **纯零依赖**：使用标准 Web `fetch` / `Response` / `URL` API，兼容 Cloudflare Pages Workers 运行时，无需安装额外依赖包。

### 3.3 前端图片地址解析：`resolveCoverSrc(src, width, imageProxyPrefix?)`

统一收口在 `src/services/bangumi.ts`（并由 `CoverImage.tsx`、`bentoPosterExport.ts`、`rankingCanvasExport.ts` 复用）：

```ts
export function resolveCoverSrc(
  src: string,
  width: BangumiImageWidth = 400,
  imageProxyPrefix?: string,
): string
```

- **直通放行**：相对路径（如 `covers/abc123.webp`、`./...`）、`data:`、`blob:`、以及非 `lain.bgm.tv` 的外链直接原样返回；
- **Bangumi 归一化**：对 `lain.bgm.tv` 地址先调用既有 `normalizeBangumiImageUrl(src, width)` 得到 `https://lain.bgm.tv/r/{width}/pic/...`；
- **反代重写**：若传入合法清洗后的 `imageProxyPrefix`（如 `'/api/bgm-img'`），则将 `https://lain.bgm.tv/` 前缀替换为 `${imageProxyPrefix}/`，产出 `/api/bgm-img/r/{width}/pic/...`；未配置时维持 `https://lain.bgm.tv/r/{width}/pic/...`。
- **回退兜底**：`CoverImage.tsx` 若启用反代后图片加载 `onError`（例如本地 `vite dev` 无 CF Pages Functions 环境），允许**一次性**自动回退直连 `https://lain.bgm.tv/r/{width}/pic/...`（严禁死循环重试）。

---

## 4. Bangumi 角色出处作品 API 契约（`src/services/bangumi.ts`）

### 4.1 `fetchCharacterSubjects`

```ts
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

export async function fetchCharacterSubjects(
  characterId: number,
  signal?: AbortSignal,
): Promise<BangumiCharacterSubject[]>
```

- **请求端点**：`GET https://api.bgm.tv/v0/characters/${characterId}/subjects`
- **请求头红线**：**仅允许 `{ Accept: 'application/json' }`，严禁设置 `User-Agent`**（否则浏览器 CORS 预检失败）；
- **排序规则（确定性）**：
  1. 作品类型优先级：`动画 (type === 2)` > `游戏 (type === 4)` > `书籍 (type === 1)` > 其他；
  2. 角色担当优先级：`staff` 包含 `'主角'` > 包含 `'配角'` > 其他；
  3. 原始顺序兜底；
- **缓存与取消**：走 `bgm_cache:v1` 会话缓存（Key：`char_subjects:${characterId}`），完整响应 `AbortSignal`；
- **名称提取**：`name = name_cn.trim() || name.trim()`，若 `name_cn` 与 `name` 不同则保留 `originalName = name.trim()`。

### 4.2 站内番剧自动关联：`matchCatalogAnimeBySubject`

纯函数工具（建议导出于 `src/services/bangumi.ts` 或独立小工具函数）：
1. **精确 ID 优先**：若 `catalog.anime` 中存在 `anime.bangumiId === subject.bangumiId`，直接返回该 `anime.id`；
2. **名称兜底**：否则将 `subject.name` / `subject.originalName` 做 `trim().toLowerCase()`，与 `anime.name`、`anime.originalName`、`anime.aliases[]` 精确比对，命中即返回 `anime.id`；
3. 未命中则返回 `undefined`（此时仍可正常写入 `character.sourceWork = subject.name`）。

### 4.3 实现勘误说明（M21 单条角色出处检测）

- 单条角色出处自动检测实际落地于 **`src/components/editor/EntityQuickEditForm.tsx`**（非 `src/components/editor/BangumiSearchPicker.tsx`）；批量检测向导位于 `src/components/editor/BatchCharacterSourceModal.tsx`。

---

## 5. 分级墙 UI 状态契约（`src/components/modules/AnimeTierWallCard.tsx`）

1. **纯视图瞬时态（不污染 `data.json` 与草稿历史）**：
   - `showYear: boolean`（默认 `false`）：开启后在海报墙卡片角落/副标题与紧凑文字墙中统一展示 `anime.year`（缺失时显示 `—` 或留空不占位）；
   - `sortBy: 'default' | 'year-desc' | 'year-asc' | 'name-asc'`（默认 `'default'`）：
     - `'default'`：维持原始 `entry` 顺序；
     - `'year-desc'`：年份新 → 旧（缺年份排在最后），同年份保持原相对顺序；
     - `'year-asc'`：年份旧 → 新（缺年份排在最后），同年份保持原相对顺序；
     - `'name-asc'`：按 `anime.name` 使用 `localeCompare(..., 'zh-Hans-CN')` 排序；
   - `onlyWithReview: boolean`（默认 `false`）：开启后仅保留 `entry.review?.trim()` 非空的条目；与分级/题材标签/形态/搜索关键词叠加过滤。
2. **分级内排序与拖拽保护**：
   - 排序严格在**每个 `tier` 分组内部**生效，不打散 `S++ / S / A / B / C` 分组结构；
   - 当 `sortBy !== 'default'` 或任意筛选（搜索/标签/形态/`onlyWithReview`）生效时，**暂停跨档拖拽**并在编辑态工具栏展示清晰中文提示（如「切回默认排序并清空筛选后可拖拽排序」）。
3. **短评外露规则**：
   - **海报墙**：`entry.review?.trim()` 非空时，卡片底部露出一行精简截断评语（`line-clamp-1`），悬停/聚焦展示完整 `title`（或轻量气泡）；
   - **紧凑文字墙**：`entry.review?.trim()` 非空时，紧跟番名展示短评摘要；
   - 无短评条目保持整洁，不渲染空占位框。

---

## 6. Waline 留言板升级契约（`src/components/modules/GuestbookCard.tsx`）

1. **客户端初始化参数增量**：
   - `mod.init({ ... })` 显式传入 **`login: 'enable'`**，实现免登录留言（邮箱/QQ 邮箱出头像）与账号登录（自定义头像 + 编辑/删除自己的评论）并存。
2. **服务端国内头像源指引（文档 & 配置弹窗提示）**：
   - 在 `GuestbookConfigModal.tsx` 与 `README.md` / `README.en.md` 中明确标注 1 行 Waline 服务端环境变量配置：
     ```env
     GRAVATAR_STR=https://cravatar.cn/avatar/{{mail|md5}}
     ```
   - 依然严禁将管理员密码/Token 写入前端配置或 `data.json`。
3. **v1.3.1 客户端内联图片压缩上传器（`uploadWalineImage`）**：
   - 允许用户上传 `<= 5MB` 的原图（拦截非图片与 `image/svg+xml`）；
   - 小体积 GIF（`<= 34KB`，Base64 DataURL `<= 48KB`）直通保留动图帧；
   - 其余图片在浏览器端渐进压缩为 WebP/JPEG 至 **`<= 48KB` 内联 DataURL**，以适配 Waline 默认 MySQL / TiDB `wl_Comment.comment` `TEXT` 列 `64KB` 硬上限（预留约 `16KB` 给评论正文与 HTML）。

---

## 7. Bento 主页导出海报重做契约（`src/utils/bentoPosterExport.ts`）

1. **视觉方向**：重构成**精致 Bento 卡片风名片**（固定逻辑宽 `POSTER_LOGICAL_WIDTH = 1080`，动态高度）：
   - 画布底色采用柔和浅/深渐变背景（随 `themeMode` 切换）与微弱点阵/光晕氛围；
   - 四大分区各自独立为**圆角毛玻璃 Bento 卡片**（圆角 `28px`、半透明填充 + `1px` 细描边 + 轻阴影、统一内外间距 `24px–32px`）；
   - **Hero 名片卡**：头像、昵称、宅龄徽章、个人简介、声优与个人标签胶囊、右侧/底部 4 项 Bento 统计小卡；
   - **精选分级卡（Top 番剧）**：最高档（`tiers[0]`，最多 `12` 部，`4` 列圆角封面卡），当条目含 `review` 或 `remark` 时在封面下方露出一行简短评语/备注，长番名优雅截断不重叠；
   - **本命角色徽章卡**：`sections[0]`（最多 `8` 位圆形/圆角吧唧，**必须维持顶部对齐保头裁切 `alignTop = true`**）；
   - **页脚水印条**：`Made with AnimeBento v{version}` + 导出日期。
2. **兼容性与安全性**：
   - 支持读取 `data.meta.imageProxyPrefix`（或 `options.imageProxyPrefix`）并经 `resolveCoverSrc` 拉图；
   - 相对路径本地图包（`covers/...`）同域直接绘制，**不触发 Canvas taint**；
   - 严格维持 `MAX_CANVAS_PIXELS = 16_000_000`、`computeSafeCanvasScale`、`5000ms` 超时与 `finally` 释放全部 `ObjectURL`。

---

## 8. 主包体积与生命周期硬红线

1. **主包体积红线 `< 500 kB`**：
   - v1.2 收口基线为 **`494.50 kB`**（仅剩 **`~5.5 kB` 余量**！）；
   - 新增重型组件**必须**走 `React.lazy` + `Suspense` 动态拆包：
     - `src/components/modules/AnnualWatchLogCard.tsx`（建议懒加载）
     - `src/components/editor/AnnualWatchLogEditorModal.tsx`（强制懒加载）
     - `src/components/editor/BatchCharacterSourceModal.tsx`（强制懒加载）
   - 如 M18–M22 仍触碰 `500 kB` 阈值，优先检查是否有可下沉为懒加载或共享 helper 的既有编辑逻辑，严禁调高告警阈值掩盖膨胀。
2. **瞬时态与异步清理**：
   - 批量角色出处补全向导必须持有 `AbortController` 与节流定时器引用，在「停止 / 关闭弹窗 / 卸载组件」时彻底 abort 与 `clearTimeout`；
   - 嵌套 Esc 栈统一通过 `pushEscapeHandler` / `popEscapeHandler` 管理；
   - `CoverImage` 代理回退状态必须用单次布尔锁限制，禁止 `onError` 无限重绘。
