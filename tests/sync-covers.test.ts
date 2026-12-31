import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  MAX_IMAGE_BYTES,
  collectTargets,
  downloadCover,
  extFromContentType,
  extFromUrl,
  resolvePublicPrefix,
  // @ts-expect-error -- Node ESM script has no .d.ts declaration file
} from '../scripts/sync-covers.mjs';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const SYNC_COVERS_SCRIPT = path.join(REPO_ROOT, 'scripts', 'sync-covers.mjs');
const GENERATE_SCRIPT = path.join(REPO_ROOT, 'scripts', 'generate-initial-data.mjs');

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'animebento-scripts-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  vi.restoreAllMocks();
  for (const dir of tempDirs.splice(0, tempDirs.length)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('scripts/sync-covers.mjs helpers & CLI', () => {
  it('computes dynamic POSIX prefix inside public/ and rejects paths outside public/', () => {
    const base = createTempDir();
    expect(resolvePublicPrefix('public/covers', base)).toBe('covers');
    expect(resolvePublicPrefix('public/assets/covers', base)).toBe('assets/covers');
    expect(resolvePublicPrefix('public', base)).toBe('');
    expect(() => resolvePublicPrefix('dist/covers', base)).toThrow('public/');
    expect(() => resolvePublicPrefix('../outside', base)).toThrow('public/');
  });

  it('maps gif and avif content types and URL extensions accurately', () => {
    expect(extFromContentType('image/gif')).toBe('gif');
    expect(extFromContentType('image/avif; charset=binary')).toBe('avif');
    expect(extFromContentType('image/webp')).toBe('webp');
    expect(extFromContentType('image/png')).toBe('png');
    expect(extFromContentType('image/jpeg')).toBe('jpg');

    expect(extFromUrl('https://lain.bgm.tv/r/400/pic/cover/l/a/b.gif')).toBe('gif');
    expect(extFromUrl('https://lain.bgm.tv/r/400/pic/cover/l/a/b.avif')).toBe('avif');
  });

  it('collects voiceActors coverUrl and image theme backgroundValue alongside anime/character/profile', () => {
    const data = {
      profile: { avatarUrl: 'https://lain.bgm.tv/pic/user/l/1.jpg' },
      theme: {
        backgroundType: 'image',
        backgroundValue: 'https://lain.bgm.tv/pic/cover/l/bg.png',
      },
      catalog: {
        anime: { a1: { coverUrl: 'https://lain.bgm.tv/pic/cover/l/a1.jpg' } },
        characters: { c1: { coverUrl: 'https://lain.bgm.tv/pic/crt/l/c1.jpg' } },
        voiceActors: { v1: { coverUrl: 'https://lain.bgm.tv/pic/crt/l/v1.jpg' } },
      },
      rankings: {
        boards: [
          {
            items: {
              r1: { coverUrl: 'https://lain.bgm.tv/pic/cover/l/r1.webp' },
            },
          },
        ],
      },
    };

    const refs = collectTargets(data, 400);
    expect(refs).toHaveLength(6);
    expect(refs.map((r: { normalized: string }) => r.normalized)).toContain(
      'https://lain.bgm.tv/r/400/pic/crt/l/v1.jpg',
    );
    expect(refs.map((r: { normalized: string }) => r.normalized)).toContain(
      'https://lain.bgm.tv/r/400/pic/cover/l/bg.png',
    );

    const gradientData = {
      theme: {
        backgroundType: 'gradient',
        backgroundValue: 'https://lain.bgm.tv/pic/cover/l/ignored.png',
      },
    };
    expect(collectTargets(gradientData, 400)).toHaveLength(0);
  });

  it('guards against oversized image responses by header and actual byte length', async () => {
    const outDir = createTempDir();

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(new Uint8Array([1, 2, 3]), {
        status: 200,
        headers: {
          'Content-Type': 'image/png',
          'Content-Length': String(MAX_IMAGE_BYTES + 1),
        },
      }),
    );
    await expect(
      downloadCover('https://lain.bgm.tv/r/400/pic/cover/l/huge.png', 'hash1', outDir),
    ).rejects.toThrow('超过上限');

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(new Uint8Array(64), {
        status: 200,
        headers: { 'Content-Type': 'image/avif' },
      }),
    );
    await expect(
      downloadCover('https://lain.bgm.tv/r/400/pic/cover/l/big.avif', 'hash2', outDir, 32),
    ).rejects.toThrow('超过上限');

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(new Uint8Array([10, 20, 30]), {
        status: 200,
        headers: { 'Content-Type': 'image/gif' },
      }),
    );
    const saved = await downloadCover(
      'https://lain.bgm.tv/r/400/pic/cover/l/ok.gif',
      'hash3',
      outDir,
    );
    expect(saved).toBe('hash3.gif');
    expect(fs.existsSync(path.join(outDir, 'hash3.gif'))).toBe(true);
  });

  it('CLI rejects --out-dir outside public/ and supports custom --out-dir under public/', () => {
    const tmp = createTempDir();
    const publicDir = path.join(tmp, 'public');
    fs.mkdirSync(publicDir, { recursive: true });
    const dataPath = path.join(publicDir, 'data.json');
    fs.writeFileSync(
      dataPath,
      JSON.stringify({
        catalog: {
          anime: {
            a1: { coverUrl: 'https://lain.bgm.tv/pic/cover/l/demo.jpg' },
          },
        },
      }),
      'utf8',
    );

    const rejected = spawnSync(
      process.execPath,
      [SYNC_COVERS_SCRIPT, '--input', 'public/data.json', '--out-dir', 'outside/covers', '--dry-run'],
      { cwd: tmp, encoding: 'utf8' },
    );
    expect(rejected.status).not.toBe(0);
    expect(rejected.stderr).toContain('public/');

    const allowed = spawnSync(
      process.execPath,
      [
        SYNC_COVERS_SCRIPT,
        '--input',
        'public/data.json',
        '--out-dir',
        'public/assets/covers',
        '--dry-run',
      ],
      { cwd: tmp, encoding: 'utf8' },
    );
    expect(allowed.status).toBe(0);
    expect(allowed.stdout).toContain('dry-run 完成');
  });
});

describe('scripts/generate-initial-data.mjs CLI', () => {
  it('exits non-zero with friendly Chinese guidance when input file is missing', () => {
    const tmp = createTempDir();
    const missingInput = path.join(tmp, 'missing-initial-data.json');
    const outPath = path.join(tmp, 'out.json');

    const res = spawnSync(
      process.execPath,
      [GENERATE_SCRIPT, '--input', missingInput, '--output', outPath],
      { cwd: tmp, encoding: 'utf8' },
    );

    expect(res.status).not.toBe(0);
    expect(res.stderr).toContain('未找到旧版迁移输入文件');
    expect(res.stderr).toContain('--demo-only');
    expect(res.stderr).not.toContain('ENOENT');
    expect(fs.existsSync(outPath)).toBe(false);
  });

  it('requires explicit --output when running --demo-only to protect public/demo-data.json', () => {
    const tmp = createTempDir();
    const res = spawnSync(process.execPath, [GENERATE_SCRIPT, '--demo-only'], {
      cwd: tmp,
      encoding: 'utf8',
    });

    expect(res.status).not.toBe(0);
    expect(res.stderr).toContain('--output');
    expect(res.stderr).toContain('public/demo-data.json');
  });

  it('writes v1.3 schemaVersion 2 demo data with annualWatchLog layout and annualWatchLogs: []', () => {
    const tmp = createTempDir();
    const outPath = path.join(tmp, 'demo-data.generated.json');
    const res = spawnSync(
      process.execPath,
      [GENERATE_SCRIPT, '--demo-only', '--output', outPath],
      { cwd: tmp, encoding: 'utf8' },
    );

    expect(res.status).toBe(0);
    const parsed = JSON.parse(fs.readFileSync(outPath, 'utf8'));
    expect(parsed.schemaVersion).toBe(2);
    expect(parsed.annualWatchLogs).toEqual([]);
    const watchLogModule = parsed.layout.find((item: { id: string }) => item.id === 'annualWatchLog');
    expect(watchLogModule).toEqual({
      id: 'annualWatchLog',
      enabled: false,
      span: 'full',
    });
  });

  it('migrates legacy input JSON to explicit --output aligned with v1.3 schema', () => {
    const tmp = createTempDir();
    const inputPath = path.join(tmp, 'legacy.json');
    const outPath = path.join(tmp, 'migrated.json');
    fs.writeFileSync(
      inputPath,
      JSON.stringify({
        animeTiers: { 'S++': ['葬送的芙莉莲'], S: [], A: [], B: [], C: [] },
        annualAnime: [{ year: '2023', title: '葬送的芙莉莲' }],
        favoriteCharacters: { 'S++': ['芙莉莲'], S: [], A: [], 男主: [], 女儿: [] },
        favoriteVoiceActors: ['种崎敦美'],
        watching: [],
        planToWatch: [],
      }),
      'utf8',
    );

    const res = spawnSync(
      process.execPath,
      [GENERATE_SCRIPT, '--input', inputPath, '--output', outPath],
      { cwd: tmp, encoding: 'utf8' },
    );

    expect(res.status).toBe(0);
    const parsed = JSON.parse(fs.readFileSync(outPath, 'utf8'));
    expect(parsed.schemaVersion).toBe(2);
    expect(parsed.annualWatchLogs).toEqual([]);
    const watchLogModule = parsed.layout.find((item: { id: string }) => item.id === 'annualWatchLog');
    expect(watchLogModule).toEqual({
      id: 'annualWatchLog',
      enabled: false,
      span: 'full',
    });
  });
});
