# AnimeBento

[简体中文](./README.md) | **English**

[![License: MITNC-1.0](https://img.shields.io/badge/License-MITNC--1.0-blue.svg)](./LICENSE)
[![Version: v1.3.2](https://img.shields.io/badge/Version-v1.3.2-6366f1.svg)](https://github.com/Sz-Tirami/animebento/releases/tag/v1.3.2)
[![Deploy with Vercel](https://img.shields.io/badge/Deploy-Vercel-000000?logo=vercel&logoColor=white)](https://vercel.com/new)
[![Deploy to Cloudflare Pages](https://img.shields.io/badge/Deploy-Cloudflare%20Pages-F38020?logo=cloudflarepages&logoColor=white)](https://dash.cloudflare.com/?to=/:account/pages)

AnimeBento is a purely static, data-driven anime profile ("ita-board") and ranking site. All content lives in a single [`public/data.json`](./public/data.json) file with no backend or database required. Fork the repo to launch on GitHub Pages, Cloudflare Pages, or Vercel in minutes and maintain your own anime homepage long-term.

> Current version: **v1.3.2** (Data contract: `schemaVersion: 2`; v1.3 incremental spec in [`docs/DATA_CONTRACT_v1.3.md`](./docs/DATA_CONTRACT_v1.3.md); legacy `schemaVersion: 1` / v1.2 `data.json` files and browser `draft:v1` drafts remain seamlessly backward-compatible — no manual migration needed)

---

## Key Features

- **Modular Bento Grid**: Eight built-in modules — Profile Hero, Annual Anime Timeline, **Annual Watch Log (`annualWatchLog`, disabled by default for year-by-year viewing logs)**, Anime Tier Wall (default `S++`–`C`, dynamic tier framework with poster/compact dual views, live search, media-format & genre filters, exposed short reviews, review-only filter, year toggle, in-tier sorting, and collapsible tiers), Character Wall (card/badge styles with dynamic sections, warm-tinted accent support, and 3D holographic hover effect), Watch Status (watching / plan-to-watch with weekly airing schedule and one-click archive to the tier wall), the "H2L" (夯到拉) Multi-Board Ranking Studio, and a **pluggable Visitor Guestbook** (disabled by default with zero external requests). The top bar is no longer sticky for a cleaner viewport. Edit mode supports drag-and-drop reordering, visibility toggles, and contract-constrained desktop spans (`full` / `half`), automatically collapsing to a single column on mobile.
- **Unified Catalog & Deduplication**: Anime, characters, and voice actors share a normalized `catalog` (`anime` / `characters` / `voiceActors`). The same anime can appear across the tier wall, timeline, watch status, and ranking boards via one shared `animeId` without duplicating entries, while parenthetical scope notes are preserved in `remark`.
- **Dual-Layer China Image Reliability & Graceful Fallbacks**: Archive `lain.bgm.tv` covers locally to `public/covers/` with `npm run sync-covers`, or enable the SSRF-hardened Cloudflare Pages reverse proxy at `/api/bgm-img` (`meta.imageProxyPrefix`) with single-shot fallback to direct loading on error. External images render with `crossOrigin="anonymous"`, `referrerPolicy="no-referrer"`, and `loading="lazy"`; missing or failed covers fall back to deterministic title-colored typographic Bento cards.
- **Direct Bangumi Search & Batch Wizards**: Searches `api.bgm.tv/v0/search/*` directly from the browser (with session caching, `429`/`5xx` exponential backoff, and zero custom `User-Agent` headers) and rewrites `lain.bgm.tv` URLs to the CORS-friendly `/r/{width}/pic/...` proxy. Includes batch cover, batch tag, and **character source-work detection (single + batch)** wizards — triggered only manually in edit mode, never automatically in viewer mode.
- **Multi-Board Tier Ranker & Visitor Sandbox**: Includes `H2L` (`夯` / `顶级` / `人上人` / `NPC` / `拉完了`) and `S++–C` presets plus custom tiers, per-item roast notes, and up to 50 undo/redo steps (`Ctrl+Z` / `Ctrl+Shift+Z`). Supports desktop drag-and-drop alongside mobile touch handles and a tap-to-assign quick bar. Visitors can try "Make Your Own" in an isolated local sandbox (`sandbox:v1`) without affecting the owner's board.
- **Native Canvas 2D Poster Exports**: Exports both long H2L ranking images and a **Bento Profile Overview Poster** (`animebento-profile.png`) via pure HTML5 Canvas 2D (`1080px` logical width) with no `html2canvas` or SVG `<foreignObject>`. Clamps total pixels to `16,000,000` for iOS Safari compatibility, uses top-aligned head-safe cropping for circular character badges, renders typographic fallbacks on individual image failures, and revokes all temporary `ObjectURL`s in `finally`.
- **Light/Dark Mode & 4 Theme Presets**: Built-in presets `bento-light`, `midnight-nebula`, `sakura-glass`, and `slate-night`, plus customizable accent color, background (solid / gradient / image URL), card radius (`8–28px`), glass blur (`0–24px`), and opacity (`0.4–1.0`).

---

## What's New in v1.3 (Fast Loading, Richer Reviews & Annual Watch Log)

- **Dual-Layer Image Delivery for Mainland China**:
  - **Offline cover archive script `npm run sync-covers`** ([`scripts/sync-covers.mjs`](./scripts/sync-covers.mjs)): Downloads `lain.bgm.tv` covers concurrently into `public/covers/<sha1-12>.<ext>` with incremental skips and rewrites relative `covers/...` paths (supports `--input`, `--out-dir`, `--width`, `--dry-run`, `--force`).
  - **Cloudflare Pages same-origin proxy `/api/bgm-img`** ([`functions/api/bgm-img/[[path]].ts`](./functions/api/bgm-img/[[path]].ts)): SSRF-hardened allowlist regexes, `GET`/`HEAD` only, fixed upstream `https://lain.bgm.tv/`, `image/*` content-type validation, and single-shot direct fallback in `CoverImage` when `meta.imageProxyPrefix` is configured.
- **Non-Sticky Top Bar**: Unpinned the top navigation bar to reclaim vertical viewport space on desktop and mobile.
- **Anime Tier Wall Enhancements**: Added **exposed 1-line short reviews** (with hover `title` for full text), **review-only filter**, **show-year toggle**, and **in-tier sorting** (default / year descending / year ascending / name; drag-and-drop pauses automatically whenever filters or non-default sorting are active).
- **Annual Watch Log (`annualWatchLog`, 8th Bento module)**: Separate from the annual timeline, archives multi-entry yearly viewing logs with optional season/month tags, tier rating, and review notes. Disabled by default so existing sites see zero visual change.
- **Character Source-Work Auto-Detection (Single + Batch)**: Calls Bangumi `GET /v0/characters/{id}/subjects` (sorted by media type and character role), preferring exact `bangumiId` matching with name/alias fallback; available on individual character edit forms and via the batch wizard.
- **Waline Guestbook Upgrade**: Explicitly passes `login: 'enable'` to Waline `init` so anonymous email comments and logged-in custom avatars/edit/delete coexist smoothly. v1.3.1 adds a client-side image uploader that accepts raw images `<= 5MB` (rejects non-images/SVG, passes through GIFs `<= 34KB` when DataURL fits) and progressively compresses them to `<= 48KB` inline DataURLs to fit Waline's default `64KB` `TEXT` column (`wl_Comment.comment`). Docs and the config modal highlight `GRAVATAR_STR=https://cravatar.cn/avatar/{{mail|md5}}` for reliable China avatars while keeping admin passwords and tokens strictly out of `data.json`.
- **Redesigned Frosted-Glass Bento Poster** (`src/utils/bentoPosterExport.ts`): Pure HTML5 Canvas 2D `1080px`-wide card layout with light/dark gradients, subtle dot matrix & glow orbs, four `28px`-rounded frosted-glass Bento cards (Hero + 4 stat tiles / Top tier showcase exposing 1-line `review` or `remark` / favorite character badges with mandatory head-safe `alignTop = true` / versioned watermark footer). Uses `resolveCoverSrc` to support both `imageProxyPrefix` and taint-free relative `covers/...` local images.

### Preserved v1.2 Capabilities

- **Batch Tag Wizard (`BatchTagWizardModal`)**, **media format filtering**, **direct cross-tier / cross-section drag-and-drop**, **pluggable Guestbook (`Waline` / `Twikoo` / `Giscus`)**, **3D holographic hover effect**, **avatar click quote bubbles**, **lightweight static BGM player**, and the **[`MITNC-1.0`](./LICENSE)** license remain fully intact.

> All v1.1 capabilities — dynamic tier/section framework manager, head-safe portrait cropping, plan-to-watch mini posters, weekly airing schedule, derived "Watching" badges, genre tag filters with bulk ranker import, and the 3-channel batch cover wizard — remain backward-compatible.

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
2. **Deploy Waline (~5 min)**: Follow the [Waline Quick Start](https://waline.js.org/guide/get-started/) and click **Deploy to Vercel**. Add your database environment variables — plus the recommended **China-friendly avatar mirror** to prevent broken Gravatar images:
   ```env
   GRAVATAR_STR=https://cravatar.cn/avatar/{{mail|md5}}
   ```
   Redeploy and copy your `https://xxx.vercel.app` **`serverURL`**.
3. **Enable in AnimeBento (~2 min)**: Enter **DIY Edit Mode**, open the Guestbook settings modal (`GuestbookConfigModal`), toggle it **ON**, choose **`Waline`**, paste your **`serverURL`** (only safe `https://` URLs are accepted, plus `http://localhost` / `http://127.0.0.1` for local dev; `login: 'enable'` is turned on automatically so anonymous email comments and logged-in avatars/edit/delete coexist), and publish `public/data.json`.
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

- **Incremental v1.3 spec**: [`docs/DATA_CONTRACT_v1.3.md`](./docs/DATA_CONTRACT_v1.3.md) (dual-layer China images, annual watch log, character source detection, tier wall enhancements, Waline `login: 'enable'`, and Bento poster redesign); prior [`docs/DATA_CONTRACT_v1.2.md`](./docs/DATA_CONTRACT_v1.2.md), base [`docs/DATA_CONTRACT_v2.md`](./docs/DATA_CONTRACT_v2.md), and archived [`docs/DATA_CONTRACT_v1.md`](./docs/DATA_CONTRACT_v1.md) remain available.
- **Offline cover sync script**: [`scripts/sync-covers.mjs`](./scripts/sync-covers.mjs) — downloads `lain.bgm.tv` covers referenced in `public/data.json` into `public/covers/` and rewrites relative paths:
  ```bash
  npm run sync-covers
  ```
- **Runtime site data**: [`public/data.json`](./public/data.json) — fetched at runtime via a relative URL (`?v=__BUILD_TIME__`) rather than bundled into JS, so replacing the file updates the live site after rebuild.
- **Starter demo data**: [`public/demo-data.json`](./public/demo-data.json) — minimal template for quick previews after forking.
- **Legacy migration script (optional)**: [`scripts/generate-initial-data.mjs`](./scripts/generate-initial-data.mjs) — standalone Node.js ESM script. New fork users do not need to run it (edit directly in the browser via **DIY Edit**). To protect `public/data.json` and `public/demo-data.json`, explicit `--output <path>` is required with atomic writes:
  ```bash
  # Migrate a legacy flat initial-data.json into v1.3 schemaVersion: 2 JSON
  node scripts/generate-initial-data.mjs --input ./initial-data.json --output ./data.migrated.json

  # Generate a v1.3 starter template to a specified path
  node scripts/generate-initial-data.mjs --demo-only --output ./demo-data.generated.json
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
