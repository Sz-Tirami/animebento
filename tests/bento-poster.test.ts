import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFallbackData } from '../src/data/defaults';
import type { AnimeBentoData } from '../src/types/schema';
import { MAX_CANVAS_PIXELS, computeSafeCanvasScale } from '../src/utils/rankingCanvasExport';
import {
  POSTER_FILENAME,
  POSTER_LOGICAL_WIDTH,
  POSTER_MAX_CHARACTERS,
  POSTER_MAX_TOP_ANIME,
  computeBentoPosterLayout,
  computeCoverCropRect,
  exportBentoPosterAsPng,
  renderBentoPosterToCanvas,
} from '../src/utils/bentoPosterExport';

function createMockCanvasContext() {
  const gradient = { addColorStop: vi.fn() };
  const drawnTexts: string[] = [];
  const drawImageCalls: Array<unknown[]> = [];

  const ctx = {
    scale: vi.fn(),
    fillRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    arcTo: vi.fn(),
    arc: vi.fn(),
    ellipse: vi.fn(),
    closePath: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    clip: vi.fn(),
    fillText: vi.fn((text: string) => {
      drawnTexts.push(text);
    }),
    drawImage: vi.fn((...args: unknown[]) => {
      drawImageCalls.push(args);
    }),
    createLinearGradient: vi.fn(() => gradient),
    measureText: vi.fn((text: string) => ({ width: text.length * 10 })),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'top',
  } as unknown as CanvasRenderingContext2D;

  return { ctx, drawnTexts, drawImageCalls };
}

function buildRichPosterData(animeCount: number, charCount: number): AnimeBentoData {
  const data = createFallbackData();
  data.meta.title = '测试二次元主页';
  data.profile.nickname = '星海漫游者';
  data.profile.otakuSinceYear = 2016;
  data.profile.bio = '热爱原创动画与优秀作画，偶尔补老番写短评。';
  data.profile.avatarUrl = 'https://lain.bgm.tv/pic/user/l/000/00/01.jpg';
  data.profile.tags = ['作画控', '科幻', '日常'];
  data.catalog.voiceActors = {
    'va-1': { id: 'va-1', kind: 'voiceActor', name: '早见沙织' },
  };
  data.profile.favoriteVoiceActorIds = ['va-1'];

  data.catalog.anime = {};
  data.animeTierWall.tiers[0].entries = [];
  for (let i = 1; i <= animeCount; i += 1) {
    const id = `anime-${i}`;
    let coverUrl: string | undefined;
    if (i === 1) {
      coverUrl = 'https://lain.bgm.tv/pic/cover/l/11/22/a1.jpg';
    } else if (i === 2) {
      coverUrl = 'https://example.com/broken-500.jpg';
    } else if (i === 3) {
      coverUrl = 'https://example.com/slow-timeout.jpg';
    } else if (i === 4) {
      coverUrl = 'javascript:alert(1)';
    }
    data.catalog.anime[id] = {
      id,
      kind: 'anime',
      name: `测试番剧 ${i}`,
      coverUrl,
      mediaFormat: 'TV',
    };
    data.animeTierWall.tiers[0].entries.push({ animeId: id });
  }

  data.catalog.characters = {};
  data.characterWall.sections[0].entries = [];
  for (let i = 1; i <= charCount; i += 1) {
    const id = `char-${i}`;
    data.catalog.characters[id] = {
      id,
      kind: 'character',
      name: `角色 ${i}`,
      sourceWork: `作品 ${i}`,
      coverUrl:
        i === 1 ? 'https://lain.bgm.tv/pic/crt/l/33/44/c1.jpg' : undefined,
    };
    data.characterWall.sections[0].entries.push({ characterId: id });
  }

  data.watchStatus.watching = [{ animeId: 'anime-1', progress: '6/12' }];
  return data;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('computeCoverCropRect', () => {
  it('uses top-aligned head-safe crop for vertical portraits when alignTop is true', () => {
    const crop = computeCoverCropRect(400, 800, 96, 96, true);
    expect(crop).toEqual({ sx: 0, sy: 0, sw: 400, sh: 400 });

    const centerCrop = computeCoverCropRect(400, 800, 96, 96, false);
    expect(centerCrop).toEqual({ sx: 0, sy: 200, sw: 400, sh: 400 });
  });

  it('centers horizontally for landscape images', () => {
    const crop = computeCoverCropRect(800, 400, 96, 96, true);
    expect(crop).toEqual({ sx: 200, sy: 0, sw: 400, sh: 400 });
  });
});

describe('computeBentoPosterLayout', () => {
  it('caps top anime at 12, characters at 8, and stays strictly within MAX_CANVAS_PIXELS', () => {
    const data = buildRichPosterData(15, 11);
    const layout = computeBentoPosterLayout(data, 2026);

    expect(layout.logicalWidth).toBe(POSTER_LOGICAL_WIDTH);
    expect(layout.logicalWidth).toBe(1080);

    const safeScale = computeSafeCanvasScale(layout.logicalWidth, layout.logicalHeight, 2);
    const pixelCount =
      Math.round(layout.logicalWidth * safeScale) * Math.round(layout.logicalHeight * safeScale);
    expect(pixelCount).toBeLessThanOrEqual(MAX_CANVAS_PIXELS);

    expect(layout.topAnime.items).toHaveLength(POSTER_MAX_TOP_ANIME);
    expect(layout.topAnime.totalCount).toBe(15);
    expect(layout.topAnime.overflowCount).toBe(3);
    expect(layout.topAnime.rows).toBe(3);

    expect(layout.characters.items).toHaveLength(POSTER_MAX_CHARACTERS);
    expect(layout.characters.totalCount).toBe(11);
    expect(layout.characters.overflowCount).toBe(3);

    expect(layout.hero.otakuAge).toBe(10);
    expect(layout.hero.stats.map((s) => s.label)).toEqual([
      '总阅番',
      expect.stringContaining('最高档数'),
      '在看',
      '本命角色',
    ]);
  });
});

describe('renderBentoPosterToCanvas', () => {
  it('handles >12 anime, >8 characters, missing/broken/timed-out/unsafe images and revokes all ObjectURLs', async () => {
    const { ctx, drawnTexts, drawImageCalls } = createMockCanvasContext();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);

    const createdUrls: string[] = [];
    const revokedUrls: string[] = [];
    const origCreateObjectURL = URL.createObjectURL;
    const origRevokeObjectURL = URL.revokeObjectURL;

    URL.createObjectURL = vi.fn(() => {
      const u = `blob:poster-mock-${createdUrls.length + 1}`;
      createdUrls.push(u);
      return u;
    });
    URL.revokeObjectURL = vi.fn((u: string) => {
      revokedUrls.push(u);
    });

    const OrigImage = globalThis.Image;
    class MockImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = 400;
      naturalHeight = 800;
      width = 400;
      height = 800;
      set src(_value: string) {
        queueMicrotask(() => {
          this.onload?.();
        });
      }
    }
    globalThis.Image = MockImage as unknown as typeof Image;

    try {
      const data = buildRichPosterData(15, 11);
      const requestedUrls: string[] = [];
      const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        requestedUrls.push(url);
        if (url.includes('broken-500')) {
          return new Response('server error', { status: 500 });
        }
        if (url.includes('slow-timeout')) {
          return await new Promise<Response>((_, reject) => {
            init?.signal?.addEventListener('abort', () => {
              reject(new DOMException('aborted', 'AbortError'));
            });
          });
        }
        return new Response(new Blob(['img-bytes'], { type: 'image/jpeg' }), { status: 200 });
      }) as unknown as typeof fetch;

      const canvas = await renderBentoPosterToCanvas(data, {
        fetchImpl,
        imageTimeoutMs: 40,
        exportDate: '2026-12-27',
      });

      expect(canvas).toBeInstanceOf(HTMLCanvasElement);
      expect(canvas.width * canvas.height).toBeLessThanOrEqual(MAX_CANVAS_PIXELS);

      // 安全协议拦截：绝不请求 javascript: URL
      expect(requestedUrls.some((u) => u.startsWith('javascript:'))).toBe(false);
      // Bangumi 外链规范化为 /r/400/pic/
      expect(requestedUrls).toContain('https://lain.bgm.tv/r/400/pic/cover/l/11/22/a1.jpg');
      expect(requestedUrls).toContain('https://lain.bgm.tv/r/400/pic/crt/l/33/44/c1.jpg');
      expect(requestedUrls).toContain('https://lain.bgm.tv/r/400/pic/user/l/000/00/01.jpg');

      // 3 张成功加载的图片（avatar + anime-1 + char-1）必须全部绘制且全部释放 ObjectURL
      expect(drawImageCalls).toHaveLength(3);
      const avatarCall = drawImageCalls.find((args) => args[7] === 124 && args[8] === 124);
      const charBadgeCall = drawImageCalls.find((args) => args[7] === 96 && args[8] === 96);
      expect(avatarCall).toBeDefined();
      expect(charBadgeCall).toBeDefined();
      // 头像与本命角色徽章必须执行顶部对齐保头裁切（sy === 0）
      expect(avatarCall?.[2]).toBe(0);
      expect(charBadgeCall?.[2]).toBe(0);

      expect(createdUrls).toHaveLength(3);
      expect(revokedUrls.sort()).toEqual(createdUrls.sort());

      // 校验核心文案分区与溢出胶囊
      expect(drawnTexts.some((t) => t.includes('宅龄 10 年'))).toBe(true);
      expect(drawnTexts.some((t) => t === '+3 部')).toBe(true);
      expect(drawnTexts.some((t) => t === '+3 位')).toBe(true);
      expect(
        drawnTexts.some(
          (t) =>
            t.includes('测试二次元主页') &&
            t.includes('2026-12-27') &&
            t.includes('Made with AnimeBento'),
        ),
      ).toBe(true);
    } finally {
      URL.createObjectURL = origCreateObjectURL;
      URL.revokeObjectURL = origRevokeObjectURL;
      globalThis.Image = OrigImage;
    }
  });
});

describe('exportBentoPosterAsPng', () => {
  it('triggers download named animebento-profile.png and revokes download ObjectURL', async () => {
    const { ctx } = createMockCanvasContext();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => {
      cb(new Blob(['png-bytes'], { type: 'image/png' }));
    });

    const createdUrls: string[] = [];
    const revokedUrls: string[] = [];
    const origCreateObjectURL = URL.createObjectURL;
    const origRevokeObjectURL = URL.revokeObjectURL;

    URL.createObjectURL = vi.fn(() => {
      const u = `blob:download-${createdUrls.length + 1}`;
      createdUrls.push(u);
      return u;
    });
    URL.revokeObjectURL = vi.fn((u: string) => {
      revokedUrls.push(u);
    });

    let capturedDownload = '';
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      capturedDownload = this.download;
    });

    vi.useFakeTimers();
    try {
      const data = createFallbackData();
      await exportBentoPosterAsPng(data, { exportDate: '2026-12-27' });

      expect(capturedDownload).toBe(POSTER_FILENAME);
      expect(createdUrls).toEqual(['blob:download-1']);
      expect(revokedUrls).toEqual([]);

      vi.advanceTimersByTime(1000);
      expect(revokedUrls).toEqual(['blob:download-1']);
    } finally {
      vi.useRealTimers();
      URL.createObjectURL = origCreateObjectURL;
      URL.revokeObjectURL = origRevokeObjectURL;
    }
  });
});
