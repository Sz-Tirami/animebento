import '@testing-library/jest-dom/vitest';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { resolveCoverSrc } from '../src/services/bangumi';
import { CoverImage } from '../src/components/common/CoverImage';
import { isSafeImageUrl } from '../src/utils/imageCompress';
import { onRequest } from '../functions/api/bgm-img/[[path]]';

describe('resolveCoverSrc & covers/ safety', () => {
  it('allows relative covers/ paths in isSafeImageUrl and passes non-bgm URLs through unchanged', () => {
    expect(isSafeImageUrl('covers/abc123def456.webp')).toBe(true);
    expect(isSafeImageUrl('public/covers/abc123def456.jpg')).toBe(true);
    expect(isSafeImageUrl('covers/../secret.jpg')).toBe(false);

    expect(resolveCoverSrc('covers/abc123def456.webp', 400, '/api/bgm-img')).toBe(
      'covers/abc123def456.webp',
    );
    expect(resolveCoverSrc('./images/demo.png', 400, '/api/bgm-img')).toBe('./images/demo.png');
    expect(resolveCoverSrc('data:image/webp;base64,UklGRg==', 400, '/api/bgm-img')).toBe(
      'data:image/webp;base64,UklGRg==',
    );
    expect(resolveCoverSrc('blob:https://example.com/123', 400, '/api/bgm-img')).toBe(
      'blob:https://example.com/123',
    );
    expect(resolveCoverSrc('https://cdn.example.com/cover.jpg', 400, '/api/bgm-img')).toBe(
      'https://cdn.example.com/cover.jpg',
    );
  });

  it('normalizes and rewrites lain.bgm.tv URLs only when imageProxyPrefix is valid', () => {
    const raw = 'https://lain.bgm.tv/pic/cover/l/12/34/56.jpg';
    expect(resolveCoverSrc(raw, 400)).toBe('https://lain.bgm.tv/r/400/pic/cover/l/12/34/56.jpg');
    expect(resolveCoverSrc(raw, 600, '/api/bgm-img/')).toBe(
      '/api/bgm-img/r/600/pic/cover/l/12/34/56.jpg',
    );
    expect(resolveCoverSrc('https://lain.bgm.tv/r/800/pic/crt/m/aa/bb/cc.jpg', 400, 'https://img.example.com/bgm/')).toBe(
      'https://img.example.com/bgm/r/400/pic/crt/m/aa/bb/cc.jpg',
    );

    // 非法前缀静默忽略，回退直连 lain.bgm.tv
    for (const badPrefix of [
      '//evil.example.com/bgm',
      '/api/../evil',
      '/api/bgm?x=1',
      'javascript:alert(1)',
      'http://evil.example.com/bgm',
    ]) {
      expect(resolveCoverSrc(raw, 400, badPrefix)).toBe(
        'https://lain.bgm.tv/r/400/pic/cover/l/12/34/56.jpg',
      );
    }
  });

  it('strips query/hash before path whitelist validation so proxied URL passes Edge Proxy', async () => {
    const dirtyUrl = 'https://lain.bgm.tv/pic/cover/l/12/34/56.jpg?foo=1#bar';
    const proxied = resolveCoverSrc(dirtyUrl, 400, '/api/bgm-img');
    expect(proxied).toBe('/api/bgm-img/r/400/pic/cover/l/12/34/56.jpg');

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(new Uint8Array([1, 2, 3]), {
        status: 200,
        headers: { 'Content-Type': 'image/jpeg' },
      }),
    );

    const res = await onRequest({
      request: new Request(`https://site.test${proxied}`),
      params: { path: proxied.replace('/api/bgm-img/', '').split('/') },
    });
    expect(res.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalledWith(
      'https://lain.bgm.tv/r/400/pic/cover/l/12/34/56.jpg',
      expect.objectContaining({ method: 'GET', redirect: 'error' }),
    );
    fetchSpy.mockRestore();

    // 路径遍历拒绝重写，原样返回
    const traversal = 'https://lain.bgm.tv/pic/cover/l/12/../secret.jpg?x=1';
    expect(resolveCoverSrc(traversal, 400, '/api/bgm-img')).toBe(traversal);

    // 含非法字符（非白名单）但无遍历时安全回退直连归一化 URL
    expect(
      resolveCoverSrc('https://lain.bgm.tv/pic/cover/l/12/34/a%20b.jpg?x=1#y', 400, '/api/bgm-img'),
    ).toBe('https://lain.bgm.tv/r/400/pic/cover/l/12/34/a%20b.jpg');
  });
});

describe('CoverImage single-shot proxy fallback', () => {
  it('renders without AppProvider, falls back once from proxy to direct URL, never loops, and resets on src change', () => {
    const { rerender } = render(
      createElement(CoverImage, {
        src: 'https://lain.bgm.tv/pic/cover/m/12/34/56.jpg',
        alt: '测试番剧',
        width: 400,
        imageProxyPrefix: '/api/bgm-img',
      }),
    );

    const img = screen.getByRole('img', { name: '测试番剧' });
    expect(img).toHaveAttribute('src', '/api/bgm-img/r/400/pic/cover/m/12/34/56.jpg');
    expect(img).not.toHaveAttribute('crossorigin');

    // 第一次报错：一次性回退到直连 lain.bgm.tv
    fireEvent.error(img);
    const fallbackImg = screen.getByRole('img', { name: '测试番剧' });
    expect(fallbackImg).toHaveAttribute(
      'src',
      'https://lain.bgm.tv/r/400/pic/cover/m/12/34/56.jpg',
    );
    expect(fallbackImg).toHaveAttribute('crossorigin', 'anonymous');

    // 第二次报错：直接进入文字兜底卡片，不再重试代理
    fireEvent.error(fallbackImg);
    expect(screen.getByTestId('cover-fallback')).toBeInTheDocument();

    // src 变更后重置回退状态，重新走代理
    rerender(
      createElement(CoverImage, {
        src: 'https://lain.bgm.tv/pic/cover/m/99/88/77.jpg',
        alt: '测试番剧',
        width: 400,
        imageProxyPrefix: '/api/bgm-img',
      }),
    );
    const nextImg = screen.getByRole('img', { name: '测试番剧' });
    expect(nextImg).toHaveAttribute('src', '/api/bgm-img/r/400/pic/cover/m/99/88/77.jpg');
  });
});

describe('Cloudflare Pages Function /api/bgm-img/[[path]]', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('proxies whitelisted GET and HEAD requests with cache and security headers', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
      return new Response(init?.method === 'HEAD' ? null : new Uint8Array([1, 2, 3]), {
        status: 200,
        headers: {
          'Content-Type': 'image/webp',
          'Content-Length': '3',
        },
      });
    });

    const getRes = await onRequest({
      request: new Request('https://site.test/api/bgm-img/r/400/pic/cover/l/12/34/56.jpg'),
      params: { path: ['r', '400', 'pic', 'cover', 'l', '12', '34', '56.jpg'] },
    });
    expect(getRes.status).toBe(200);
    expect(getRes.headers.get('Content-Type')).toBe('image/webp');
    expect(getRes.headers.get('Cache-Control')).toBe('public, max-age=604800, immutable');
    expect(getRes.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(getRes.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(getRes.headers.get('Content-Security-Policy')).toBe("default-src 'none'; sandbox");
    expect(fetchSpy).toHaveBeenCalledWith(
      'https://lain.bgm.tv/r/400/pic/cover/l/12/34/56.jpg',
      expect.objectContaining({ method: 'GET', redirect: 'error' }),
    );

    const headRes = await onRequest({
      request: new Request('https://site.test/api/bgm-img/pic/cover/m/12/34/56.jpg', {
        method: 'HEAD',
      }),
      params: { path: ['pic', 'cover', 'm', '12', '34', '56.jpg'] },
    });
    expect(headRes.status).toBe(200);
    expect(headRes.body).toBeNull();
    expect(fetchSpy).toHaveBeenCalledWith(
      'https://lain.bgm.tv/pic/cover/m/12/34/56.jpg',
      expect.objectContaining({ method: 'HEAD', redirect: 'error' }),
    );
  });

  it('rejects non-GET/HEAD methods, query injection, traversal/SSRF paths, and non-image responses', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const postRes = await onRequest({
      request: new Request('https://site.test/api/bgm-img/r/400/pic/cover/l/1.jpg', {
        method: 'POST',
      }),
      params: { path: ['r', '400', 'pic', 'cover', 'l', '1.jpg'] },
    });
    expect(postRes.status).toBe(405);

    const queryRes = await onRequest({
      request: new Request(
        'https://site.test/api/bgm-img/r/400/pic/cover/l/1.jpg?url=https://evil.com',
      ),
      params: { path: ['r', '400', 'pic', 'cover', 'l', '1.jpg'] },
    });
    expect(queryRes.status).toBe(400);

    for (const badPath of [
      'r/400/pic/../../etc/passwd',
      'r/400/pic/%2e%2e/secret.jpg',
      'r/400/pic/%2f..%2fsecret.jpg',
      'r/400/pic/a\\b.jpg',
      'r/400/pic/user@evil.com/a.jpg',
      'https://evil.com/pic/a.jpg',
      'r/999/pic/cover/l/1.jpg',
      'not-pic/1.jpg',
    ]) {
      const res = await onRequest({
        request: new Request(`https://site.test/api/bgm-img/${badPath}`),
        params: { path: badPath.split('/') },
      });
      expect([400, 403], `path=${badPath}`).toContain(res.status);
    }
    expect(fetchSpy).not.toHaveBeenCalled();

    fetchSpy.mockResolvedValueOnce(
      new Response('<html>oops</html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      }),
    );
    const badMimeRes = await onRequest({
      request: new Request('https://site.test/api/bgm-img/r/400/pic/cover/l/12/34/56.jpg'),
      params: { path: ['r', '400', 'pic', 'cover', 'l', '12', '34', '56.jpg'] },
    });
    expect(badMimeRes.status).toBe(502);

    fetchSpy.mockResolvedValueOnce(
      new Response('<svg xmlns="http://www.w3.org/2000/svg"></svg>', {
        status: 200,
        headers: { 'Content-Type': 'image/svg+xml; charset=utf-8' },
      }),
    );
    const svgRes = await onRequest({
      request: new Request('https://site.test/api/bgm-img/r/400/pic/cover/l/12/34/56.jpg'),
      params: { path: ['r', '400', 'pic', 'cover', 'l', '12', '34', '56.jpg'] },
    });
    expect(svgRes.status).toBe(502);
  });
});
