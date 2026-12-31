import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_IMAGE_WARN_BYTES,
  compressImageToWebP,
  isSafeImageUrl,
  sanitizeImageProxyPrefix,
} from '../src/utils/imageCompress';

function createMockImageFile(type = 'image/png', name = 'cover.png'): File {
  return new File([new Uint8Array([1, 2, 3, 4])], name, { type });
}

interface ImageEnvStubOptions {
  naturalWidth?: number;
  naturalHeight?: number;
  webpResult?: string;
  jpegResult?: string;
  contextAvailable?: boolean;
  failDecode?: boolean;
}

function stubImageCompressionEnv(options: ImageEnvStubOptions = {}) {
  const {
    naturalWidth = 1200,
    naturalHeight = 800,
    webpResult = 'data:image/webp;base64,AAAA',
    jpegResult = 'data:image/jpeg;base64,BBBB',
    contextAvailable = true,
    failDecode = false,
  } = options;

  const drawImage = vi.fn();
  const toDataURL = vi.fn((mimeType: string) => {
    if (mimeType === 'image/webp') return webpResult;
    return jpegResult;
  });

  vi.stubGlobal(
    'FileReader',
    class MockFileReader {
      result: string | ArrayBuffer | null = null;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      readAsDataURL() {
        this.result = 'data:image/png;base64,RAWDATA';
        queueMicrotask(() => this.onload?.());
      }
    },
  );

  vi.stubGlobal(
    'Image',
    class MockImage {
      naturalWidth = naturalWidth;
      naturalHeight = naturalHeight;
      width = naturalWidth;
      height = naturalHeight;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_value: string) {
        queueMicrotask(() => {
          if (failDecode) this.onerror?.();
          else this.onload?.();
        });
      }
    },
  );

  let createdCanvas: { width: number; height: number } | null = null;
  const origCreateElement = document.createElement.bind(document);
  vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
    if (tagName.toLowerCase() === 'canvas') {
      const mockCanvas = {
        width: 0,
        height: 0,
        getContext: vi.fn((ctxType: string) =>
          ctxType === '2d' && contextAvailable ? { drawImage } : null,
        ),
        toDataURL,
      };
      createdCanvas = mockCanvas;
      return mockCanvas as unknown as HTMLCanvasElement;
    }
    return origCreateElement(tagName);
  });

  return {
    drawImage,
    toDataURL,
    getCanvas: () => createdCanvas,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('compressImageToWebP', () => {
  it('rejects non-image files and SVG uploads', async () => {
    await expect(compressImageToWebP(createMockImageFile('text/plain', 'note.txt'))).rejects.toThrow(
      '请选择有效的图片文件',
    );
    await expect(
      compressImageToWebP(createMockImageFile('image/svg+xml', 'icon.svg')),
    ).rejects.toThrow('不支持上传 SVG 图片');
  });

  it('scales image proportionally to maxWidth, clamps quality, and encodes WebP', async () => {
    const env = stubImageCompressionEnv({
      naturalWidth: 1200,
      naturalHeight: 800,
      webpResult: 'data:image/webp;base64,UklGRg==',
    });

    const result = await compressImageToWebP(createMockImageFile('image/png'), {
      maxWidth: 600,
      quality: 1.5,
    });

    expect(env.getCanvas()).toMatchObject({ width: 600, height: 400 });
    expect(env.drawImage).toHaveBeenCalledTimes(1);
    expect(env.toDataURL).toHaveBeenCalledWith('image/webp', 1);
    expect(result.dataUrl).toBe('data:image/webp;base64,UklGRg==');
    expect(result.byteSize).toBeGreaterThan(0);
    expect(result.warning).toBeUndefined();
  });

  it('does not upscale smaller images and clamps quality floor to 0.1', async () => {
    const env = stubImageCompressionEnv({
      naturalWidth: 300,
      naturalHeight: 450,
    });

    await compressImageToWebP(createMockImageFile('image/jpeg', 'small.jpg'), {
      maxWidth: 600,
      quality: 0.01,
    });

    expect(env.getCanvas()).toMatchObject({ width: 300, height: 450 });
    expect(env.toDataURL).toHaveBeenCalledWith('image/webp', 0.1);
  });

  it('falls back to JPEG when browser canvas does not support WebP encoding', async () => {
    const env = stubImageCompressionEnv({
      webpResult: 'data:image/png;base64,FALLBACKPNG',
      jpegResult: 'data:image/jpeg;base64,JPEGDATA',
    });

    const result = await compressImageToWebP(createMockImageFile('image/png'), {
      quality: 0.75,
    });

    expect(env.toDataURL).toHaveBeenNthCalledWith(1, 'image/webp', 0.75);
    expect(env.toDataURL).toHaveBeenNthCalledWith(2, 'image/jpeg', 0.75);
    expect(result.dataUrl).toBe('data:image/jpeg;base64,JPEGDATA');
  });

  it('returns warning when compressed DataURL exceeds warnBytes', async () => {
    const bigDataUrl = `data:image/webp;base64,${'A'.repeat(200)}`;
    stubImageCompressionEnv({ webpResult: bigDataUrl });

    const result = await compressImageToWebP(createMockImageFile('image/png'), {
      warnBytes: 100,
    });

    expect(result.byteSize).toBe(bigDataUrl.length);
    expect(result.warning).toContain('public/images/');
    expect(DEFAULT_IMAGE_WARN_BYTES).toBe(120 * 1024);
  });

  it('throws clear errors when decode fails, dimensions are zero, or 2d context is missing', async () => {
    stubImageCompressionEnv({ failDecode: true });
    await expect(compressImageToWebP(createMockImageFile('image/png'))).rejects.toThrow(
      '图片解码失败',
    );

    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    stubImageCompressionEnv({ naturalWidth: 0, naturalHeight: 0 });
    await expect(compressImageToWebP(createMockImageFile('image/png'))).rejects.toThrow(
      '无法识别图片尺寸',
    );

    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    stubImageCompressionEnv({ contextAvailable: false });
    await expect(compressImageToWebP(createMockImageFile('image/png'))).rejects.toThrow(
      '不支持 Canvas 图片压缩',
    );
  });
});

describe('image URL & proxy prefix sanitizers', () => {
  it('accepts safe relative covers/images paths and rejects dangerous schemes', () => {
    expect(isSafeImageUrl('covers/abc123.webp')).toBe(true);
    expect(isSafeImageUrl('public/images/bg.png')).toBe(true);
    expect(isSafeImageUrl('https://lain.bgm.tv/r/400/pic/cover/l/00/00/1.jpg')).toBe(true);
    expect(isSafeImageUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeImageUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
  });

  it('sanitizes image proxy prefixes strictly', () => {
    expect(sanitizeImageProxyPrefix('/api/bgm-img/')).toBe('/api/bgm-img');
    expect(sanitizeImageProxyPrefix('https://cdn.example.com/bgm/')).toBe(
      'https://cdn.example.com/bgm',
    );
    expect(sanitizeImageProxyPrefix('//evil.example.com/bgm')).toBeUndefined();
    expect(sanitizeImageProxyPrefix('/api/../secret')).toBeUndefined();
  });
});
