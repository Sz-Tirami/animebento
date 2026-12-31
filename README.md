# AnimeBento

**简体中文** | [English](./README.en.md)

[![License: MITNC-1.0](https://img.shields.io/badge/License-MITNC--1.0-blue.svg)](./LICENSE)
[![Version: v1.3.2](https://img.shields.io/badge/Version-v1.3.2-6366f1.svg)](https://github.com/Sz-Tirami/animebento/releases/tag/v1.3.2)
[![Deploy with Vercel](https://img.shields.io/badge/Deploy-Vercel-000000?logo=vercel&logoColor=white)](https://vercel.com/new)
[![Deploy to Cloudflare Pages](https://img.shields.io/badge/Deploy-Cloudflare%20Pages-F38020?logo=cloudflarepages&logoColor=white)](https://dash.cloudflare.com/?to=/:account/pages)

AnimeBento 是一个纯静态、数据驱动的二次元个人痛板与番剧/角色档案站。所有内容都存储在单一的 [`public/data.json`](./public/data.json) 中，无需后端服务器或数据库，Fork 后即可在 GitHub Pages、Cloudflare Pages 或 Vercel 一键上线并长期维护自己的个人动漫主页。

> 当前版本：**v1.3.2**（数据结构契约：`schemaVersion: 2`，v1.3 增量规范见 [`docs/DATA_CONTRACT_v1.3.md`](./docs/DATA_CONTRACT_v1.3.md)；打开旧版 `schemaVersion: 1` 的 `data.json`、v1.2 `data.json` 或浏览器 `draft:v1` 草稿即自动无损升级兼容，无需手动迁移）

---

## 核心特色

- **模块化 Bento 网格**：内置 8 个原生模块——痛板名片、年度动画时间轴、**年度追番志（默认关闭，按年归档追番记录）**、番剧分级墙（默认 `S++` ~ `C`，动态档位框架 + 海报墙/紧凑文字墙双视图 + 搜索、形态筛选、题材筛选、短评外露/只看有短评、显示年份、分级内排序与折叠）、本命角色推墙（小卡/圆形吧唧双样式 + 动态分区、暖色区隔与 3D 悬停全息镭射光效）、追番状态栏（在看/待看 + 周番时间表 + 一键归档进分级墙）、「从夯到拉」多榜单排行器，以及**插件化访客留言板**（默认关闭，零外网请求）。顶栏取消吸顶以释放完整浏览视口；支持编辑态拖拽排序、显隐切换与受契约约束的桌面跨度切换（`full` / `half`），移动端自动单列堆叠。
- **统一实体库与跨区去重**：作品、角色、声优统一收敛于 `catalog`（`anime` / `characters` / `voiceActors`），同一部番剧在分级墙、年度时间轴、在看/待看与榜单间共享同一 `animeId`，避免重复维护；原文范围备注保留在 `remark` 字段。
- **国内图片双保险与无图优雅降级**：支持通过 `npm run sync-covers` 将 `lain.bgm.tv` 封面归档为本地相对路径图包 `public/covers/`，或配置 Cloudflare Pages 同域防 SSRF 反代 `/api/bgm-img`（`meta.imageProxyPrefix`），并支持代理失败自动单次回退直连。外链图片默认携带 `crossOrigin="anonymous"`、`referrerPolicy="no-referrer"` 与 `loading="lazy"`；缺图或加载失败时自动降级为基于标题确定性配色的 Bento 排版文字卡片，不会出现裂图图标。
- **Bangumi 直连搜索与批量补全向导**：浏览器直接调用 `api.bgm.tv/v0/search/*` 搜索番剧/漫画/游戏/角色/声优（含会话缓存与 429/5xx 指数退避，严格不发送 `User-Agent` 自定义头），自动将 `lain.bgm.tv` 原图改写为支持 CORS 的 `/r/{width}/pic/...` 缩放 URL。内置批量补全封面、批量打标向导及**角色出处作品自动检测（单条 + 批量补全）**，仅在编辑态由用户手动触发，展示态零外网请求。
- **「从夯到拉」多榜单与访客沙盒**：支持「夯 / 顶级 / 人上人 / NPC / 拉完了」与「S++ ~ C」预设及自定义档位、单条锐评、最多 50 步撤销/重做（`Ctrl+Z` / `Ctrl+Shift+Z`）。桌面端支持拖拽跨档，移动端提供触控手柄与「点选 → 快速档位条」双保险。开启访客沙盒后，访客点击「我也要排一份」可在隔离的本地沙盒（`sandbox:v1`）中自由排榜，绝不修改站长主页数据。
- **原生 Canvas 2D 双海报导出**：支持导出「从夯到拉」榜单长图与 **Bento 主页概览分享海报**（`animebento-profile.png`）。完全由原生 HTML5 Canvas 2D 绘制（固定逻辑宽度 `1080px`），不依赖 `html2canvas` 或 SVG `<foreignObject>`；内置 `16,000,000` 像素上限钳制以兼容 iOS Safari，角色徽章执行保头顶部对齐裁切，单图超时/失败原地绘文字兜底卡，并在 `finally` 中释放全部临时 `ObjectURL`。
- **浅/深色与 4 套预设换肤**：支持浅/深色切换、`bento-light`（便当暖白）、`midnight-nebula`（午夜星云）、`sakura-glass`（樱花玻璃）、`slate-night`（石板夜幕）4 套预设，以及主色、背景（纯色/渐变/图片 URL）、圆角（8–28px）、毛玻璃模糊度（0–24px）与透明度（0.4–1.0）微调。

---

## v1.3 新特性（国内秒开、有血有肉、跨年追番版）

- **国内图片双保险（离线图包 + CF Pages 同域反代）**：
  - **离线封面归档脚本 `npm run sync-covers`**（[`scripts/sync-covers.mjs`](./scripts/sync-covers.mjs)）：并发限流下载 `lain.bgm.tv` 封面至 `public/covers/<sha1前12位>.<ext>`，自动增量跳过并写回相对路径 `covers/...`（支持 `--input`、`--out-dir`、`--width`、`--dry-run`、`--force`）。
  - **Cloudflare Pages 同域反代 `/api/bgm-img`**（[`functions/api/bgm-img/[[path]].ts`](./functions/api/bgm-img/[[path]].ts)）：严格防 SSRF 白名单正则校验、仅允许 `GET`/`HEAD`、固定上游 `https://lain.bgm.tv/` 并校验 `image/*` 响应头，配合 `meta.imageProxyPrefix` 实现同域加速（反代异常时 `CoverImage` 单次回退直连）。
- **顶栏取消吸顶**：移除顶部导航栏固定吸顶行为，为小屏与长列表浏览留出更干净完整的视口空间。
- **分级墙体验增强**：新增**短评外露**（海报墙底栏精简显示、`title` 悬停查看全文）、**「只看有短评」筛选**、**「显示年份」开关**及**分级内排序**（默认 / 年份降序 / 年份升序 / 名称排序，筛选或非默认排序生效时自动暂停拖拽避免误伤顺序）。
- **年度追番志（第 8 个原生 Bento 模块 `annualWatchLog`）**：独立于年度代表作时间轴，按年份归档追番记录，关联季度/月份标签、评级档位与观后感想；默认禁用，老站升级零视觉突变。
- **角色出处自动检测（单条 + 批量）**：基于 Bangumi `GET /v0/characters/{id}/subjects` 自动按作品类型与角色担当排序提取出处作品，优先精确匹配 `bangumiId`、其次按名称/别名关联站内番剧；支持单条角色编辑一键检测及批量补全向导。
- **Waline 留言板升级**：客户端 `init` 显式传入 `login: 'enable'`，匿名邮箱留言与登录自定义头像/编辑删评并存；v1.3.1 内置客户端图片上传压缩器（允许 `<= 5MB` 原图，小体积 GIF `<= 34KB` 直通保留动图，其余自动渐进压缩为 `<= 48KB` 内联 DataURL，以适配 Waline 默认 `64KB` `TEXT` 列存储上限）；配置弹窗与文档补全服务端国内头像源变量 `GRAVATAR_STR=https://cravatar.cn/avatar/{{mail|md5}}` 指引（管理员密码与 Token 绝不入 `data.json`）。
- **精致 Bento 卡片风海报重做**（`src/utils/bentoPosterExport.ts`）：全面升级为 `1080px` 宽度的浅/深渐变 + 点阵光晕背景与四大 `28px` 圆角毛玻璃 Bento 卡片分区（Hero 名片 + 4 项统计卡 / Top 精选番剧并露出 1 行 `review`/`remark` / 本命角色圆形吧唧强制顶部保头裁切 `alignTop = true` / 带版本号水印条），接入 `resolveCoverSrc` 兼容 `imageProxyPrefix` 与本地相对路径 `covers/...` 同域无 taint 绘制。

### v1.2 核心能力保留

- **批量打标向导（`BatchTagWizardModal`）**：批量增删题材标签与按需拉取 Bangumi 社区标签建议；
- **作品形态筛选**、**编辑态跨档/跨区直接拖拽**、**插件化访客留言板（Waline / Twikoo / Giscus）**、**3D 悬停全息镭射光效**、**头像点击随机名台词气泡**与**轻量静态 BGM 播放器**均完整保留；
- **MITNC-1.0 协议**：仓库根目录附带完整 [`LICENSE`](./LICENSE)。

> v1.1 的动态档位/分区框架管理器、角色立绘保头裁切、待看迷你海报、周番时间表、纯派生「在看」联动角标、题材筛选与排行器一键筛入及三通道批量补图向导同样保持向后兼容。

---

## 一键部署与上线指南

### 方式 A：Cloudflare Pages / Vercel（无域名创作者 3 步上线）

没有自有域名也完全没关系，Cloudflare Pages 与 Vercel 均提供免费二级域名（`*.pages.dev` / `*.vercel.app`）和全球 HTTPS 加速：

1. **Fork 本仓库**：点击页面右上角 `Fork`，将 AnimeBento 复制到你的 GitHub 账号下。
2. **连接部署平台**（任选其一）：
   - **Cloudflare Pages**：点击上方 **Deploy to Cloudflare Pages** 徽章 → 选择 `Connect to Git` → 授权并选中你 Fork 的仓库 → 构建命令填 `npm run build`，输出目录填 `dist` → 点击 **Save and Deploy**。
   - **Vercel**：点击上方 **Deploy with Vercel** 徽章 → 选择 `Add New Project` → 导入你 Fork 的仓库（框架自动识别为 Vite，输出目录 `dist`）→ 点击 **Deploy**。
3. **编辑与分享**：打开生成的站点链接 → 点击「DIY 编辑模式」完善你的番剧与角色 → 发布更新后点击名片右上角 **「导出主页海报」** 生成 `animebento-profile.png`，即可直接发到社交平台分享或作为个人名片！

> **环境变量说明**：在 Cloudflare Pages / Vercel 部署时，若使用根路径（默认 `/`），直接保留默认配置即可（[`vite.config.ts`](./vite.config.ts) 默认 `base: './'`，相对路径加载 `data.json` 与静态资源）。

### 方式 B：2 分钟 Fork 上线 GitHub Pages

1. **Fork 本仓库**：点击页面右上角 `Fork`（仓库名可任意修改）。
2. **开启 GitHub Actions**：进入你的仓库 → `Actions` 标签页 → 若提示工作流被禁用，点击 `I understand my workflows, go ahead and enable them`。
3. **配置 GitHub Pages 源**：进入 `Settings` → `Pages` → 将 **Source** 改为 **`GitHub Actions`**。
4. **触发部署**：向 `main` 分支推送提交（或进入 `Actions` → `Deploy to GitHub Pages` → 点击 `Run workflow`）。完成后在 `Settings` → `Pages` 顶部即可看到你的站点地址。

> [`.github/workflows/deploy.yml`](./.github/workflows/deploy.yml) 会通过 `actions/configure-pages@v5` 自动注入 `VITE_BASE_PATH`，无论部署在 `https://<user>.github.io/<repo>/` 还是自定义域名根路径，均**无需硬编码仓库名**。

### 自有域名正式上线指南

如果你想绑定自己的域名（例如 `anime.example.com`）：

| 托管平台 | 控制台绑定路径 | DNS 解析记录建议 | HTTPS 证书 |
| --- | --- | --- | --- |
| **Cloudflare Pages** | 项目 → `Custom domains` → `Set up a custom domain` | 若域名已托管在 Cloudflare，自动添加 `CNAME`；否则添加 `CNAME` 指向 `<project>.pages.dev` | 全自动签发与续期 |
| **Vercel** | 项目 → `Settings` → `Domains` → 添加域名 | 子域名添加 `CNAME` 指向 `cname.vercel-dns.com`；根域名按提示添加 `A` 记录 | 全自动签发与续期 |
| **GitHub Pages** | 仓库 → `Settings` → `Pages` → `Custom domain` | 子域名添加 `CNAME` 指向 `<user>.github.io`；根域名添加 GitHub 官方 `A` 记录并勾选 `Enforce HTTPS` | 全自动签发（Let's Encrypt） |

- **免备案说明**：Cloudflare Pages、Vercel 与 GitHub Pages 均使用海外边缘节点托管，绑定自有域名后**无需进行大陆 ICP 备案**即可在全球访问（若面向大陆访客，通常推荐 Cloudflare Pages 或将域名 DNS 托管至 Cloudflare 以获得较稳定的访问体验）。
- **与 Fine-Grained PAT 一键发布闭环衔接**：完成域名绑定后，在站点「导出 / 发布」面板中填入仓库 `owner/repo` 与最小权限 Fine-Grained PAT。以后每次在网页端修改内容并点击直推，都会自动提交 `public/data.json` → 触发 Cloudflare Pages / Vercel / GitHub Actions 自动重建 → 约 1 分钟内自有域名即可生效最新内容。

---

## Waline 15 分钟免费留言板搭建与站长删评教程

AnimeBento 的访客留言板**默认关闭（`enabled: false`），此时不加载任何外部脚本、不发起任何网络请求**。如果你希望开放同好留言，推荐使用 **Waline**（免费、无广告、支持自定义昵称/头像与表情包）：

1. **准备免费数据库（约 5 分钟）**：
   - 推荐选择 **LeanCloud 国际版**（免费开发版额度足够个人站使用）、**TiDB Cloud Serverless** 或 **Cloudflare D1** 任一后端，记录下数据库连接参数（如 LeanCloud 的 `LEAN_ID`、`LEAN_KEY`、`LEAN_MASTER_KEY`）。
2. **一键部署 Waline 服务端（约 5 分钟）**：
   - 前往 [Waline 官方快速上手文档](https://waline.js.org/guide/get-started/)，点击「Deploy to Vercel」部署属于你自己的 Waline 实例；
   - 在 Vercel 项目环境变量中填入数据库参数，并建议额外添加 **国内头像源变量** 以避免 Gravatar 裂图：
     ```env
     GRAVATAR_STR=https://cravatar.cn/avatar/{{mail|md5}}
     ```
   - 重新部署（Redeploy）成功后复制得到的 `https://xxx.vercel.app`（即 **`serverURL`**）。
3. **在 AnimeBento 中开启留言板（约 2 分钟）**：
   - 进入站点的 **「DIY 编辑模式」**，找到「访客留言板」模块并打开配置弹窗（`GuestbookConfigModal`）；
   - 将开关设为**开启**，服务商选择 **`Waline`**，填入刚才的 **`serverURL`**（仅允许安全的 `https://` 地址，本地调试支持 `http://localhost` / `http://127.0.0.1`），按需开启自定义头像提示（客户端已显式启用 `login: 'enable'`，支持免登录邮箱留言与登录自定义头像/编辑删评并存）；
   - 保存后导出或直推更新 `public/data.json` 即可生效。
4. **站长注册与删评说明（约 3 分钟）**：
   - 打开 `https://你的-waline-域名/ui/register` 注册你的站长账号（**第一个注册的账号自动成为管理员**）；
   - 以后需要审核、回复、拉黑或删除留言时，直接访问 `https://你的-waline-域名/ui` 登录管理后台，或在页面评论区点击「登录」即可就地管理与删评。
- **安全红线提醒**：**站长密码、Master Key 与任何管理 Token 绝不会也绝不能写入 `public/data.json`**，AnimeBento 仅保存公开的评论服务端 `serverURL`。

> 如果你的访客以 GitHub 用户为主，也可以将服务商切换为 **`Giscus`**（零服务端部署，直接复用仓库 GitHub Discussions），或选择 **`Twikoo`**。

---

## 零代码修改数据流

### 方式一：可视化编辑 + 下载覆盖（推荐，零门槛）

1. 打开你的站点，点击顶栏 **「DIY 编辑模式」**（若 `meta.hideEditButton` 设为 `true` 隐藏了按钮，仍可通过 URL 参数 `?edit=1` 或快捷键 `Ctrl+Shift+E` / `Cmd+Shift+E` 进入）。
2. 在页面中增删改番剧、角色、声优、年度时间轴、在看/待看、榜单、留言板与主题配置。所有修改会先自动保存为当前路径隔离的本地草稿（`localStorage`）。
3. 点击编辑栏 **「导出 / 发布」** → **「下载 data.json」**（确定性键序、白名单字段脱敏，不含任何密钥或临时字段）。
4. 将下载的文件上传并覆盖仓库中的 [`public/data.json`](./public/data.json)（可直接通过 GitHub 网页端编辑提交），CI / 部署平台会自动重新构建并更新站点。

> 也可以在「导出 / 发布」面板中直接**导入本地 JSON**（兼容 `schemaVersion: 2`、旧版 `schemaVersion: 1` 与原始扁平 `initial-data.json` 格式，旧版导入后自动无损升级为 v2）或一键加载精简示范 [`public/demo-data.json`](./public/demo-data.json)。

### 方式二：GitHub Fine-Grained PAT 直推（可选进阶）

在「导出 / 发布」弹窗底部展开折叠的进阶直推面板，可直接从浏览器调用 GitHub Contents API 提交 `public/data.json`。

- **最小权限建议**（GitHub `Settings` → `Developer settings` → `Personal access tokens` → `Fine-grained tokens`）：
  - **Repository access**：选择 **`Only select repositories`**，仅勾选你的 AnimeBento 仓库；
  - **Permissions → Repository permissions → Contents**：设为 **`Read and write`**（其余权限保持 `No access`）。
- **安全说明**：
  - PAT **仅保存在当前标签页的 `sessionStorage`**（按 `pathname` 隔离），关闭标签页即失效，且面板提供「清除 PAT」按钮；
  - `serializeAnimeBentoData` 采用固定顶层键顺序与字段白名单拷贝，**绝不会**把 PAT、留言板密码或未知敏感字段写入 `localStorage` 或导出的 `data.json`。

---

## 数据契约与示例文件

- **现行增量契约**：[`docs/DATA_CONTRACT_v1.3.md`](./docs/DATA_CONTRACT_v1.3.md)（v1.3 唯一权威增量规范，含国内图片双保险、年度追番志、角色出处检测、分级墙增强、Waline `login: 'enable'` 与 Bento 海报重做）；此前 [`docs/DATA_CONTRACT_v1.2.md`](./docs/DATA_CONTRACT_v1.2.md)、基础 [`docs/DATA_CONTRACT_v2.md`](./docs/DATA_CONTRACT_v2.md) 与历史 [`docs/DATA_CONTRACT_v1.md`](./docs/DATA_CONTRACT_v1.md) 保留归档。
- **离线封面同步脚本**：[`scripts/sync-covers.mjs`](./scripts/sync-covers.mjs) — 将 `public/data.json` 中的 `lain.bgm.tv` 图片增量下载至 `public/covers/` 并回写相对路径：
  ```bash
  npm run sync-covers
  ```
- **线上运行时数据**：[`public/data.json`](./public/data.json) — 站点在运行时通过 `fetch` 相对路径加载（带 `?v=__BUILD_TIME__` 防缓存），不会静态打包进 JS bundle，因此直接替换仓库文件即可更新站点。
- **开源示范数据**：[`public/demo-data.json`](./public/demo-data.json) — 精简模板，适合 Fork 后快速预览与改造。
- **迁移脚本（仅限旧版私有清单迁移）**：[`scripts/generate-initial-data.mjs`](./scripts/generate-initial-data.mjs) — 纯 Node.js ESM 脚本；Fork 新用户无需运行，可直接打开站点使用「DIY 编辑」。为保护模板文件，脚本要求显式传入 `--output <path>` 并采用原子写盘：
  ```bash
  # 将旧版扁平清单迁移为 v1.3 schemaVersion: 2 JSON
  node scripts/generate-initial-data.mjs --input ./initial-data.json --output ./data.migrated.json

  # 生成一份 v1.3 示范模板到指定路径
  node scripts/generate-initial-data.mjs --demo-only --output ./demo-data.generated.json
  ```

---

## 本地开发与质量门禁

环境要求：Node.js 22+（与 CI 配置一致）。

```bash
# 安装锁定依赖
npm ci

# 启动本地开发服务器
npm run dev

# 执行完整静态检查与测试门禁（typecheck + lint + test + build）
npm run check

# 仅构建生产产物至 dist/
npm run build

# 本地预览 dist/ 构建结果
npm run preview
```

> **Windows PowerShell 提示**：若本机执行策略禁止运行 `npm.ps1`，请将上述命令中的 `npm` 替换为 `npm.cmd`（例如 `npm.cmd run check`）。

---

## 许可协议与致谢

- **许可协议**：本项目采用 [MITNC-1.0 (MIT + NO CLAUDE License)](./LICENSE)（基于 MIT 衍生的 source-available 协议，排除 Anthropic / Claude 相关主体及用途）。
- **数据与生态致谢**：
  - 番剧、漫画、游戏、角色与声优搜索、标签建议及图片缩放代理能力感谢 [Bangumi 番组计划](https://bgm.tv/) 开放 API（`api.bgm.tv` / `lain.bgm.tv`）。
  - 访客留言板支持生态感谢 [Waline](https://waline.js.org/)、[Twikoo](https://twikoo.js.org/) 与 [Giscus](https://giscus.app/)。
  - 核心前端依赖包括 React、Vite、TypeScript、Tailwind CSS、`@dnd-kit` 与 `lucide-react`。
