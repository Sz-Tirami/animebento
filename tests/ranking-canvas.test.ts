import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDefaultRankingBoard } from '../src/data/defaults';
import {
  MAX_CANVAS_PIXELS,
  computeRankingBoardLayout,
  computeSafeCanvasScale,
  exportRankingBoardAsPng,
  renderRankingBoardToCanvas,
  slugifyBoardTitle,
} from '../src/utils/rankingCanvasExport';
import type { RankingBoard } from '../src/types/schema';

function createMockCanvasContext(): CanvasRenderingContext2D {
  const gradient = { addColorStop: vi.fn() };
  return {
    scale: vi.fn(),
    fillRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    arcTo: vi.fn(),
    arc: vi.fn(),
    closePath: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    clip: vi.fn(),
    fillText: vi.fn(),
    drawImage: vi.fn(),
    createLinearGradient: vi.fn(() => gradient),
    measureText: vi.fn((text: string) => ({ width: text.length * 10 })),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'top',
  } as unknown as CanvasRenderingContext2D;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('computeSafeCanvasScale', () => {
  it('keeps total pixels within MAX_CANVAS_PIXELS for 1080x3000, 1080x10000, and 1080x20000', () => {
    const cases: Array<[number, number]> = [
      [1080, 3000],
      [1080, 10000],
      [1080, 20000],
    ];

    for (const [width, height] of cases) {
      const scale = computeSafeCanvasScale(width, height, 2);
      const pixelCount = Math.round(width * scale) * Math.round(height * scale);
      expect(scale).toBeGreaterThanOrEqual(0.5);
      expect(scale).toBeLessThanOrEqual(2);
      expect(pixelCount).toBeLessThanOrEqual(MAX_CANVAS_PIXELS);
    }

    // 1080 * 3000 * 2^2 = 12,960,000 <= 16,000,000 -> 可保留 2x
    expect(computeSafeCanvasScale(1080, 3000, 2)).toBe(2);
    // 1080 * 10000 -> 需降采样至约 1.2x
    expect(computeSafeCanvasScale(1080, 10000, 2)).toBe(1.2);
    // 1080 * 20000 -> 需降采样至约 0.8x
    expect(computeSafeCanvasScale(1080, 20000, 2)).toBe(0.8);
  });
});

describe('slugifyBoardTitle', () => {
  it('sanitizes illegal filename characters while preserving readable names', () => {
    expect(slugifyBoardTitle('我的番剧:从夯到拉/2026?')).toBe('我的番剧从夯到拉2026');
    expect(slugifyBoardTitle('  Top Anime   List  ')).toBe('top-anime-list');
    expect(slugifyBoardTitle('   ')).toBe('animebento-ranking');
  });
});

describe('renderRankingBoardToCanvas', () => {
  it('throws friendly Chinese error when even scale=0.5 exceeds MAX_CANVAS_PIXELS', async () => {
    const board: RankingBoard = createDefaultRankingBoard({
      id: 'board-huge',
      title: '超长榜单',
      presetType: 'h2l',
    });

    // 6 cards/row * 1900 rows ≈ 11400 items -> height well above 59,260px so 1080*0.5 * h*0.5 > 16M
    const itemCount = 12000;
    const ids: string[] = [];
    for (let i = 0; i < itemCount; i += 1) {
      const id = `item-${i}`;
      ids.push(id);
      board.items[id] = { id, label: `番剧 ${i}` };
    }
    board.tiers[0].itemIds = ids;

    const layout = computeRankingBoardLayout(board);
    expect(layout.logicalWidth * 0.5 * (layout.logicalHeight * 0.5)).toBeGreaterThan(
      MAX_CANVAS_PIXELS,
    );

    await expect(renderRankingBoardToCanvas(board)).rejects.toThrow(/建议拆分为多张榜单/);
  });

  it('continues rendering fallback cards on image failure and revokes created ObjectURLs', async () => {
    const mockCtx = createMockCanvasContext();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(mockCtx);

    const createdUrls: string[] = [];
    const revokedUrls: string[] = [];
    const origCreateObjectURL = URL.createObjectURL;
    const origRevokeObjectURL = URL.revokeObjectURL;

    URL.createObjectURL = vi.fn(() => {
      const u = `blob:mock-${createdUrls.length + 1}`;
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
      naturalHeight = 600;
      width = 400;
      height = 600;
      set src(_value: string) {
        queueMicrotask(() => {
          this.onload?.();
        });
      }
    }
    globalThis.Image = MockImage as unknown as typeof Image;

    try {
      const board: RankingBoard = createDefaultRankingBoard({
        id: 'board-img-test',
        title: '图片测试榜',
        presetType: 'h2l',
      });
      board.items = {
        ok: {
          id: 'ok',
          label: '成功封面',
          coverUrl: 'https://lain.bgm.tv/pic/cover/l/11/22/ok.jpg',
        },
        fail: {
          id: 'fail',
          label: '失败封面',
          coverUrl: 'https://example.com/broken.jpg',
          roast: '兜底也要好看',
        },
      };
      board.tiers[0].itemIds = ['ok', 'fail'];

      const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('lain.bgm.tv/r/400/pic/')) {
          return new Response('fake', { status: 200, headers: { 'content-type': 'image/jpeg' } });
        }
        return new Response('not found', { status: 404 });
      }) as unknown as typeof fetch;

      const canvas = await renderRankingBoardToCanvas(board, { fetchImpl });

      expect(canvas).toBeInstanceOf(HTMLCanvasElement);
      expect(fetchImpl).toHaveBeenCalledWith(
        'https://lain.bgm.tv/r/400/pic/cover/l/11/22/ok.jpg',
        expect.objectContaining({ mode: 'cors' }),
      );
      expect(createdUrls).toEqual(['blob:mock-1']);
      expect(revokedUrls).toEqual(['blob:mock-1']);
      expect(mockCtx.drawImage).toHaveBeenCalledTimes(1);
    } finally {
      URL.createObjectURL = origCreateObjectURL;
      URL.revokeObjectURL = origRevokeObjectURL;
      globalThis.Image = OrigImage;
    }
  });

  it('uses resolveCoverSrc for imageProxyPrefix: proxies lain.bgm.tv with direct fallback, preserves non-bgm external URLs, and passes local covers/ through once', async () => {
    const mockCtx = createMockCanvasContext();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(mockCtx);

    const origCreateObjectURL = URL.createObjectURL;
    const origRevokeObjectURL = URL.revokeObjectURL;
    let urlSeq = 0;
    URL.createObjectURL = vi.fn(() => `blob:proxy-test-${++urlSeq}`);
    URL.revokeObjectURL = vi.fn();

    const OrigImage = globalThis.Image;
    class MockImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = 400;
      naturalHeight = 600;
      width = 400;
      height = 600;
      set src(_value: string) {
        queueMicrotask(() => {
          this.onload?.();
        });
      }
    }
    globalThis.Image = MockImage as unknown as typeof Image;

    try {
      const board: RankingBoard = createDefaultRankingBoard({
        id: 'board-proxy-test',
        title: '反代测试榜',
        presetType: 'h2l',
      });
      board.items = {
        bgmFallback: {
          id: 'bgmFallback',
          label: 'Bangumi 反代回退',
          coverUrl: 'https://lain.bgm.tv/pic/cover/l/12/34/56.jpg',
        },
        ext: {
          id: 'ext',
          label: '非 Bangumi 外链',
          coverUrl: 'https://cdn.example.com/poster.jpg',
        },
        local: {
          id: 'local',
          label: '本地图包',
          coverUrl: 'covers/abc123def456.webp',
        },
      };
      board.tiers[0].itemIds = ['bgmFallback', 'ext', 'local'];

      const calledUrls: string[] = [];
      const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        calledUrls.push(url);
        if (url === '/api/bgm-img/r/400/pic/cover/l/12/34/56.jpg') {
          return new Response('proxy error', { status: 502 });
        }
        if (url === 'https://lain.bgm.tv/r/400/pic/cover/l/12/34/56.jpg') {
          return new Response('bgm', { status: 200, headers: { 'content-type': 'image/jpeg' } });
        }
        if (url === 'https://cdn.example.com/poster.jpg') {
          return new Response('ext fail', { status: 404 });
        }
        if (url === 'covers/abc123def456.webp') {
          return new Response('local', { status: 200, headers: { 'content-type': 'image/webp' } });
        }
        throw new Error(`Unexpected URL: ${url}`);
      }) as unknown as typeof fetch;

      await renderRankingBoardToCanvas(board, {
        fetchImpl,
        imageProxyPrefix: '/api/bgm-img/',
      });

      // lain.bgm.tv：先走反代，失败后回退直连
      expect(calledUrls).toContain('/api/bgm-img/r/400/pic/cover/l/12/34/56.jpg');
      expect(calledUrls).toContain('https://lain.bgm.tv/r/400/pic/cover/l/12/34/56.jpg');
      expect(calledUrls.indexOf('/api/bgm-img/r/400/pic/cover/l/12/34/56.jpg')).toBeLessThan(
        calledUrls.indexOf('https://lain.bgm.tv/r/400/pic/cover/l/12/34/56.jpg'),
      );

      // 非 Bangumi 外链：绝不能被拼成 /api/bgm-imghttps%3A...
      expect(calledUrls.filter((u) => u.includes('cdn.example.com'))).toEqual([
        'https://cdn.example.com/poster.jpg',
      ]);
      expect(calledUrls.some((u) => u.includes('https%3A'))).toBe(false);

      // 本地 covers/：原样单候选直通
      expect(calledUrls.filter((u) => u.includes('covers/'))).toEqual(['covers/abc123def456.webp']);
      expect(mockCtx.drawImage).toHaveBeenCalledTimes(2);
    } finally {
      URL.createObjectURL = origCreateObjectURL;
      URL.revokeObjectURL = origRevokeObjectURL;
      globalThis.Image = OrigImage;
    }
  });
});

describe('exportRankingBoardAsPng', () => {
  it('delays URL.revokeObjectURL via timer instead of revoking synchronously after anchor.click()', async () => {
    vi.useFakeTimers();
    const mockCtx = createMockCanvasContext();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(mockCtx);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => {
      cb(new Blob(['png'], { type: 'image/png' }));
    });
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    const origCreateObjectURL = URL.createObjectURL;
    const origRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(() => 'blob:download-ranking-1');
    const revokeSpy = vi.fn();
    URL.revokeObjectURL = revokeSpy;

    try {
      const board: RankingBoard = createDefaultRankingBoard({
        id: 'board-download',
        title: '下载测试榜',
        presetType: 'h2l',
      });

      await exportRankingBoardAsPng(board);

      expect(clickSpy).toHaveBeenCalledTimes(1);
      expect(revokeSpy).not.toHaveBeenCalled();

      vi.advanceTimersByTime(999);
      expect(revokeSpy).not.toHaveBeenCalled();

      vi.advanceTimersByTime(1);
      expect(revokeSpy).toHaveBeenCalledTimes(1);
      expect(revokeSpy).toHaveBeenCalledWith('blob:download-ranking-1');
    } finally {
      URL.createObjectURL = origCreateObjectURL;
      URL.revokeObjectURL = origRevokeObjectURL;
      vi.useRealTimers();
    }
  });
});
