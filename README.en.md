# AnimeBento

[简体中文](./README.md) | **English**

[![License: MITNC-1.0](https://img.shields.io/badge/License-MITNC--1.0-blue.svg)](./LICENSE)
[![Version: v1.2.1](https://img.shields.io/badge/Version-v1.2.1-6366f1.svg)](https://github.com/Sz-Tirami/animebento/releases/tag/v1.2.1)
[![Deploy with Vercel](https://img.shields.io/badge/Deploy-Vercel-000000?logo=vercel&logoColor=white)](https://vercel.com/new)
[![Deploy to Cloudflare Pages](https://img.shields.io/badge/Deploy-Cloudflare%20Pages-F38020?logo=cloudflarepages&logoColor=white)](https://dash.cloudflare.com/?to=/:account/pages)

AnimeBento is a purely static, data-driven anime profile ("ita-board") and ranking site. All content lives in a single [`public/data.json`](./public/data.json) file with no backend or database required. Fork the repo to launch on GitHub Pages, Cloudflare Pages, or Vercel in minutes and maintain your own anime homepage long-term.

> Current version: **v1.2.1** (Data contract: `schemaVersion: 2`; v1.2 incremental spec in [`docs/DATA_CONTRACT_v1.2.md`](./docs/DATA_CONTRACT_v1.2.md); legacy `schemaVersion: 1` `data.json` files and browser `draft:v1` drafts auto-upgrade losslessly to v2 on open — no manual migration needed)

---

## Key Features

- **Modular Bento Grid**: Seven built-in modules — Profile Hero, Annual Anime Timeline, Anime Tier Wall (default `S++`–`C`, dynamic tier framework with poster/compact dual views, live search, media-format filter, genre tag filters, and collapsible tiers), Character Wall (card/badge styles with dynamic sections, warm-tinted accent support, and 3D holographic hover effect), Watch Status (watching / plan-to-watch with weekly airing schedule and one-click archive to the tier wall), the "H2L" (夯到拉) Multi-Board Ranking Studio, and a **pluggable Visitor Guestbook** (disabled by default with zero external requests). Edit mode supports drag-and-drop reordering, visibility toggles, and contract-constrained desktop spans (`full` / `half`), automatically collapsing to a single column on mobile.
- **Unified Catalog & Deduplication**: Anime, characters, and voice actors share a normalized `catalog` (`anime` / `characters` / `voiceActors`). The same anime can appear across the tier wall, timeline, watch status, and ranking boards via one shared `animeId` without duplicating entries, while parenthetical scope notes are preserved in `remark`.
- **Graceful Image Fallbacks & CORS Hygiene**: External images render with `crossOrigin="anonymous"`, `referrerPolicy="no-referrer"`, and `loading="lazy"`. Missing or failed covers fall back to deterministic title-colored typographic Bento cards instead of broken image icons.
- **Direct Bangumi Search & Batch Wizards**: Searches `api.bgm.tv/v0/search/*` directly from the browser (with session caching, `429`/`5xx` exponential backoff, and zero custom `User-Agent` headers) and rewrites `lain.bgm.tv` URLs to the CORS-friendly `/r/{width}/pic/...` proxy. Includes both a semi-automatic batch cover wizard and a batch tag wizard — triggered only manually in edit mode, never automatically in viewer mode.
- **Multi-Board Tier Ranker & Visitor Sandbox**: Includes `H2L` (`夯` / `顶级` / `人上人` / `NPC` / `拉完了`) and `S++–C` presets plus custom tiers, per-item roast notes, and up to 50 undo/redo steps (`Ctrl+Z` / `Ctrl+Shift+Z`). Supports desktop drag-and-drop alongside mobile touch handles and a tap-to-assign quick bar. Visitors can try "Make Your Own" in an isolated local sandbox (`sandbox:v1`) without affecting the owner's board.
- **Native Canvas 2D Poster Exports**: Exports both long H2L ranking images and a **Bento Profile Overview Poster** (`animebento-profile.png`) via pure HTML5 Canvas 2D (`1080px` logical width) with no `html2canvas` or SVG `<foreignObject>`. Clamps total pixels to `16,000,000` for iOS Safari compatibility, uses top-aligned head-safe cropping for circular character badges, renders typographic fallbacks on individual image failures, and revokes all temporary `ObjectURL`s in `finally`.
- **Light/Dark Mode & 4 Theme Presets**: Built-in presets `bento-light`, `midnight-nebula`, `sakura-glass`, and `slate-night`, plus customizable accent color, background (solid / gradient / image URL), card radius (`8–28px`), glass blur (`0–24px`), and opacity (`0.4–1.0`).

---

## What's New in v1.2 (Open-Source Flagship Edition)

- **Bento Profile Overview Poster Export**: A clean **Export Profile Poster** button in the Hero card (available in both viewer and edit modes, dynamically code-split from `src/utils/bentoPosterExport.ts`). Generates `animebento-profile.png` featuring your profile card & 4 otaku stats, top-tier anime showcase (up to 12 in a 4-column grid with `+N 部` overflow pill), favorite character badge strip (up to 8 circular badges with head-safe top cropping), and watermark footer with export date.
- **Batch Tag Wizard (`BatchTagWizardModal`)**: Add or manage genre tags across multiple anime in batch, with on-demand Bangumi community tag suggestions (`GET /v0/subjects/{id}`, filtering out noise meta-tags such as years, `TV`, `剧场版`, and `原创`, returning the top 12 deduplicated tags without any `User-Agent` header).
- **Media Format Filtering**: Filter the anime tier wall by format (`TV` / `剧场版` / `OVA` / `漫画` / `系列`), stacked cleanly with search, tier, and genre tag filters.
- **Direct In-Wall Cross-Tier / Cross-Section Drag-and-Drop**: In DIY Edit Mode, drag anime cards directly across tiers in the Anime Tier Wall and character cards across sections in the Character Wall (empty tiers/sections accept drops, and `review`/`remark`/`comment` are preserved). Isolated from the outer Bento grid drag context (`PointerSensor` 6px activation threshold preserves normal click-to-open details), with quick tap-to-move fallback controls for mobile.
- **Pluggable Visitor Guestbook (7th Bento module `guestbook`)**: Supports `Waline`, `Twikoo`, and `Giscus` configured visually via `GuestbookConfigModal`. **Disabled by default (`enabled: false`) with zero external scripts or network requests.** Admin passwords and tokens are never stored in `data.json`.
- **Three Anime-Fan Easter Eggs**:
  - **3D Holographic Badge Hover**: Subtle holographic shimmer on character cards and circular badges (`characterWall.enableHoloEffect`, automatically degraded for `prefers-reduced-motion` and touch mobile devices);
  - **Avatar Click Quote Bubbles**: Configure up to 30 lines in `profile.avatarQuotes` to pop up random character quote bubbles on avatar click with automatic dismissal;
  - **Lightweight Static BGM Player**: Configure safe relative paths (e.g. `./audio/bgm.mp3`) or `https://` audio URLs in `bgm`. Completely hidden with zero audio requests when disabled or empty.
- **MITNC-1.0 License**: Full [`LICENSE`](./LICENSE) included at the repository root (MIT + NO CLAUDE License, a source-available MIT-derived license excluding Anthropic/Claude).

> All v1.1 capabilities — dynamic tier/section framework manager (`FrameworkManagerModal`), head-safe portrait cropping, plan-to-watch mini posters, weekly airing schedule, derived "Watching" badges, genre tag filters with bulk ranker import, cross-media Bangumi search/relation discovery, and the 3-channel batch cover wizard — remain fully supported and backward-compatible.

---

## One-Click Deployment & Launch Guides

### Option A: Cloudflare Pages / Vercel (3 Steps, No Custom Domain Needed)

No custom domain required — both Cloudflare Pages and Vercel provide free subdomains (`*.pages.dev` / `*.vercel.app`) with global HTTPS:

1. **Fork this repository**: Click `Fork` in the top right to copy AnimeBento to your GitHub account.
2. **Connect your host** (pick one):
   - **Cloudflare Pages**: Click the **Deploy to Cloudflare Pages** badge above → `Connect to Git` → select your fork → build command `npm run build`, output directory `dist` → **Save and Deploy**.
   - **Vercel**: Click the **Deploy with Vercel** badge above → `Add New Project` → import your fork (Vite is auto-detected, output directory `dist`) → **Deploy**.
3. **Customize & share**: Open your live URL → click **DIY Edit Mode** to add your anime & characters → publish your `data.json` → click **导出主页海报** (Export Profile Poster) on your Hero card to save `animebento-profile.png` and share it anywhere!

> **Base Path Note**: Root deployments on Cloudflare Pages / Vercel work out of the box because [`vite.config.ts`](./vite.config.ts) defaults to `base: './'`.

### Option B: 2-Minute Fork & Deploy to GitHub Pages

1. **Fork this repository**: Click `Fork` (any repository name works).
2. **Enable GitHub Actions**: Open the **Actions** tab and enable workflows if prompted.
3. **Set Pages source**: Go to **Settings → Pages → Build and deployment**, and set **Source** to **`GitHub Actions`**.
4. **Trigger deployment**: Push a commit to `main`, or run **Actions → Deploy to GitHub Pages → Run workflow**. Your URL will appear under **Settings → Pages**.

> [`.github/workflows/deploy.yml`](./.github/workflows/deploy.yml) injects `VITE_BASE_PATH` automatically via `actions/configure-pages@v5`, so **no hardcoded repository name is required** for either project pages or custom domains.

### Custom Domain Launch Guide

To connect your own domain (e.g. `anime.example.com`):

| Host | Console Setting | DNS Record | HTTPS |
| --- | --- | --- | --- |
| **Cloudflare Pages** | Project → `Custom domains` → `Set up a custom domain` | Auto `CNAME` if DNS is on Cloudflare; otherwise `CNAME` → `<project>.pages.dev` | Automatic |
| **Vercel** | Project → `Settings` → `Domains` | Subdomain: `CNAME` → `cname.vercel-dns.com`; apex: follow the shown `A` record | Automatic |
| **GitHub Pages** | Repo → `Settings` → `Pages` → `Custom domain` | Subdomain: `CNAME` → `<user>.github.io`; apex: GitHub official `A` records + `Enforce HTTPS` | Automatic |

- **No ICP Filing Required**: Cloudflare Pages, Vercel, and GitHub Pages host on global edge networks outside mainland China, so **no ICP filing is required** to serve your custom domain globally.
- **Seamless Loop with Fine-Grained PAT Publishing**: Once your domain is bound, configure your `owner/repo` and least-privilege Fine-Grained PAT in **Export / Publish**. Every direct push commits `public/data.json`, triggers an automatic rebuild, and updates your custom domain within minutes.

---

## Waline 15-Minute Free Guestbook & Moderation Guide

The guestbook module is **disabled by default (`enabled: false`) with zero external scripts or network requests**. If you'd like visitor comments, **Waline** is recommended (free, ad-free, supports custom nicknames and avatars):

1. **Create a free database (~5 min)**: Choose **LeanCloud International**, **TiDB Cloud Serverless**, or **Cloudflare D1**, and note its connection credentials (e.g. `LEAN_ID`, `LEAN_KEY`, `LEAN_MASTER_KEY`).
2. **Deploy Waline (~5 min)**: Follow the [Waline Quick Start](https://waline.js.org/guide/get-started/) and click **Deploy to Vercel**. Add your database environment variables in Vercel, redeploy, and copy your `https://xxx.vercel.app` **`serverURL`**.
3. **Enable in AnimeBento (~2 min)**: Enter **DIY Edit Mode**, open the Guestbook settings modal (`GuestbookConfigModal`), toggle it **ON**, choose **`Waline`**, paste your **`serverURL`** (only safe `https://` URLs are accepted, plus `http://localhost` / `http://127.0.0.1` for local dev), and publish `public/data.json`.
4. **Admin account & comment moderation (~3 min)**: Open `https://your-waline-domain/ui/register` — **the first registered account automatically becomes the site admin**. Moderate, reply to, or delete comments anytime at `https://your-waline-domain/ui` or directly inside the widget after signing in.
- **Security Guarantee**: **Admin passwords, master keys, and tokens are never stored in `public/data.json`.** Only the public `serverURL` is saved.

> Prefer GitHub-native comments with zero extra servers? Switch the provider to **`Giscus`** (backed by GitHub Discussions) or **`Twikoo`**.

---

## Zero-Code Data Workflow

### Option 1: Visual Editor + Download & Replace (Recommended)

1. Open your site and click **DIY Edit Mode** in the top bar (even if hidden via `meta.hideEditButton`, you can enter via `?edit=1` or `Ctrl+Shift+E` / `Cmd+Shift+E`).
2. Add or edit anime, characters, voice actors, timeline entries, watch status, rankings, guestbook, layout order, and theme settings. Edits auto-save locally to a `pathname`-scoped draft (`localStorage`).
3. Open **Export / Publish** and click **Download `data.json`** (deterministic key order and whitelisted fields, stripped of any secrets or transient UI state).
4. Replace [`public/data.json`](./public/data.json) in your repository. CI / your host will rebuild and publish automatically.

> The modal also supports **importing local JSON** (`schemaVersion: 2`, legacy `schemaVersion: 1`, and legacy flat `initial-data.json` — auto-upgrading older formats losslessly to v2) and loading the starter [`public/demo-data.json`](./public/demo-data.json).

### Option 2: Direct Push via Fine-Grained PAT (Optional Advanced)

Expand the collapsed advanced push panel inside **Export / Publish** to commit `public/data.json` directly via the GitHub Contents API.

- **Minimum permissions** (GitHub **Settings → Developer settings → Personal access tokens → Fine-grained tokens**):
  - **Repository access**: **`Only select repositories`** → select only your forked AnimeBento repo;
  - **Permissions → Repository permissions → Contents**: **`Read and write`** (leave all other permissions at `No access`).
- **Security model**:
  - The PAT is stored **only in `sessionStorage`** (scoped by `pathname`), clears when the tab closes, and includes a one-click clear button.
  - `serializeAnimeBentoData` uses a fixed top-level key order and explicit field allowlist, so PATs, guestbook passwords, and unknown sensitive fields are **never** written to `localStorage` or exported `data.json`.

---

## Data Contract & Starter Files

- **Incremental v1.2 spec**: [`docs/DATA_CONTRACT_v1.2.md`](./docs/DATA_CONTRACT_v1.2.md) (security validation, cross-tier DnD, guestbook, easter eggs, and poster export); base `schemaVersion: 2` spec in [`docs/DATA_CONTRACT_v2.md`](./docs/DATA_CONTRACT_v2.md); archived v1.0 contract in [`docs/DATA_CONTRACT_v1.md`](./docs/DATA_CONTRACT_v1.md).
- **Runtime site data**: [`public/data.json`](./public/data.json) — fetched at runtime via a relative URL (`?v=__BUILD_TIME__`) rather than bundled into JS, so replacing the file updates the live site after rebuild.
- **Starter demo data**: [`public/demo-data.json`](./public/demo-data.json) — minimal template for quick previews after forking.
- **Migration script**: [`scripts/generate-initial-data.mjs`](./scripts/generate-initial-data.mjs) — standalone Node.js ESM script that deduplicates and migrates a root `initial-data.json` into `schemaVersion: 2` `public/data.json` (and regenerates `public/demo-data.json`):
  ```bash
  node scripts/generate-initial-data.mjs
  ```

---

## Local Development & Quality Gate

Requires Node.js 22+ (matching CI).

```bash
# Install locked dependencies
npm ci

# Start local dev server
npm run dev

# Run full static checks, tests, and build (typecheck + lint + test + build)
npm run check

# Build production bundle to dist/
npm run build

# Preview dist/ locally
npm run preview
```

> **Windows PowerShell note**: If your execution policy blocks `npm.ps1`, use `npm.cmd` instead (for example, `npm.cmd run check`).

---

## License & Acknowledgements

- **License**: Released under [MITNC-1.0 (MIT + NO CLAUDE License)](./LICENSE) — a source-available MIT-derived license that excludes Anthropic/Claude.
- **Acknowledgements**:
  - Anime, manga, game, character, and voice actor search, tag suggestions, and CORS-friendly image resizing rely on the [Bangumi](https://bgm.tv/) open API (`api.bgm.tv` / `lain.bgm.tv`).
  - Pluggable guestbook integrations powered by [Waline](https://waline.js.org/), [Twikoo](https://twikoo.js.org/), and [Giscus](https://giscus.app/).
  - Built with React, Vite, TypeScript, Tailwind CSS, `@dnd-kit`, and `lucide-react`.
