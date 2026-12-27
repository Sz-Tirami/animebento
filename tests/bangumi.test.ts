import '@testing-library/jest-dom/vitest';
import { createElement } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearBangumiMemoryCache,
  fetchAiringWeekdayHint,
  fetchSubjectRelations,
  normalizeBangumiImageUrl,
  searchBangumi,
} from '../src/services/bangumi';
import { clearBgmCache } from '../src/store/storage';
import {
  isSafeImageUrl,
  normalizeLocalImageHint,
} from '../src/utils/imageCompress';
import { BangumiSearchPicker } from '../src/components/editor/BangumiSearchPicker';
import { BatchCoverWizardModal } from '../src/components/editor/BatchCoverWizardModal';

function makeJsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('normalizeBangumiImageUrl', () => {
  it('rewrites raw lain.bgm.tv/pic URLs to /r/{width}/pic/', () => {
    expect(normalizeBangumiImageUrl('https://lain.bgm.tv/pic/cover/l/12/34/12345.jpg')).toBe(
      'https://lain.bgm.tv/r/400/pic/cover/l/12/34/12345.jpg',
    );
    expect(normalizeBangumiImageUrl('http://lain.bgm.tv/pic/crt/m/aa/bb/99.jpg', 800)).toBe(
      'https://lain.bgm.tv/r/800/pic/crt/m/aa/bb/99.jpg',
    );
  });

  it('rewrites already-resized lain.bgm.tv/r/*/pic URLs to target width', () => {
    expect(normalizeBangumiImageUrl('https://lain.bgm.tv/r/200/pic/cover/c/ab/cd.jpg', 600)).toBe(
      'https://lain.bgm.tv/r/600/pic/cover/c/ab/cd.jpg',
    );
    expect(normalizeBangumiImageUrl('https://lain.bgm.tv/r/1200/pic/cover/l/xy.jpg')).toBe(
      'https://lain.bgm.tv/r/400/pic/cover/l/xy.jpg',
    );
  });

  it('preserves non-Bangumi external URLs and handles empty strings', () => {
    expect(normalizeBangumiImageUrl('https://example.com/pic/poster.jpg', 400)).toBe(
      'https://example.com/pic/poster.jpg',
    );
    expect(normalizeBangumiImageUrl('images/local.webp', 400)).toBe('images/local.webp');
    expect(normalizeBangumiImageUrl('   ')).toBe('');
  });
});

describe('isSafeImageUrl & normalizeLocalImageHint', () => {
  it('allows safe protocols and relative image paths', () => {
    expect(isSafeImageUrl('https://lain.bgm.tv/r/400/pic/cover/l/1.jpg')).toBe(true);
    expect(isSafeImageUrl('http://example.com/cover.png')).toBe(true);
    expect(isSafeImageUrl('./images/demo.webp')).toBe(true);
    expect(isSafeImageUrl('images/demo.png')).toBe(true);
    expect(isSafeImageUrl('public/images/demo.jpg')).toBe(true);
    expect(isSafeImageUrl('data:image/webp;base64,UklGRg==')).toBe(true);
    expect(isSafeImageUrl('data:image/png;base64,iVBORw0=')).toBe(true);
    expect(isSafeImageUrl('data:image/jpeg;base64,/9j/4AAQ')).toBe(true);
    expect(isSafeImageUrl('data:image/gif;base64,R0lGOD==')).toBe(true);
  });

  it('blocks dangerous schemes, SVG data URLs, and invalid paths', () => {
    expect(isSafeImageUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeImageUrl('  JAVASCRIPT:void(0)')).toBe(false);
    expect(isSafeImageUrl('vbscript:msgbox(1)')).toBe(false);
    expect(isSafeImageUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeImageUrl('data:text/html;base64,PHNjcmlwdD4=')).toBe(false);
    expect(isSafeImageUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
    expect(isSafeImageUrl('data:image/svg+xml,<svg/>')).toBe(false);
    expect(isSafeImageUrl('ftp://example.com/a.jpg')).toBe(false);
    expect(isSafeImageUrl('../secret.png')).toBe(false);
    expect(isSafeImageUrl('./../secret.png')).toBe(false);
    expect(isSafeImageUrl('')).toBe(false);
  });

  it('strips leading public/ prefix and flags strippedPublicPrefix', () => {
    expect(normalizeLocalImageHint('public/images/cover.webp')).toEqual({
      url: 'images/cover.webp',
      strippedPublicPrefix: true,
    });
    expect(normalizeLocalImageHint('./public/images/cover.png')).toEqual({
      url: 'images/cover.png',
      strippedPublicPrefix: true,
    });
    expect(normalizeLocalImageHint('images/cover.webp')).toEqual({
      url: 'images/cover.webp',
      strippedPublicPrefix: false,
    });
  });
});

describe('searchBangumi', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    clearBangumiMemoryCache();
    clearBgmCache();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('sends only Content-Type and Accept headers and normalizes response covers to /r/400/', async () => {
    fetchMock.mockResolvedValueOnce(
      makeJsonResponse({
        data: [
          {
            id: 400602,
            name: '葬送のフリーレン',
            name_cn: '葬送的芙莉莲',
            date: '2023-09-29',
            summary: '勇者一行打倒魔王之后的故事。',
            images: {
              large: 'https://lain.bgm.tv/pic/cover/l/13/c5/400602_zi007.jpg',
            },
          },
        ],
      }),
    );

    const results = await searchBangumi('anime', '芙莉莲');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.bgm.tv/v0/search/subjects?limit=12&offset=0');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({
      keyword: '芙莉莲',
      filter: { type: [2] },
    });

    const headers = init?.headers as Record<string, string>;
    expect(Object.keys(headers).sort()).toEqual(['Accept', 'Content-Type']);
    expect(headers['Content-Type']).toBe('application/json');
    expect(headers.Accept).toBe('application/json');

    expect(results).toEqual([
      {
        bangumiId: 400602,
        name: '葬送的芙莉莲',
        originalName: '葬送のフリーレン',
        coverUrl: 'https://lain.bgm.tv/r/400/pic/cover/l/13/c5/400602_zi007.jpg',
        year: 2023,
        summary: '勇者一行打倒魔王之后的故事。',
      },
    ]);
  });

  it('uses character and person endpoints without anime type filter', async () => {
    fetchMock
      .mockResolvedValueOnce(
        makeJsonResponse({
          data: [
            {
              id: 1,
              name: 'フリーレン',
              infobox: [{ key: '简体中文名', value: '芙莉莲' }],
              images: { medium: 'https://lain.bgm.tv/pic/crt/m/aa.jpg' },
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        makeJsonResponse({
          data: [
            {
              id: 2,
              name: '悠木碧',
              images: { grid: 'https://lain.bgm.tv/pic/crt/g/bb.jpg' },
            },
          ],
        }),
      );

    const chars = await searchBangumi('character', '芙莉莲');
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://api.bgm.tv/v0/search/characters?limit=12&offset=0',
    );
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ keyword: '芙莉莲' });
    expect(chars[0].name).toBe('芙莉莲');
    expect(chars[0].originalName).toBe('フリーレン');
    expect(chars[0].coverUrl).toBe('https://lain.bgm.tv/r/400/pic/crt/m/aa.jpg');

    const vas = await searchBangumi('voiceActor', '悠木碧');
    expect(fetchMock.mock.calls[1][0]).toBe(
      'https://api.bgm.tv/v0/search/persons?limit=12&offset=0',
    );
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toEqual({ keyword: '悠木碧' });
    expect(vas[0].coverUrl).toBe('https://lain.bgm.tv/r/400/pic/crt/g/bb.jpg');
  });

  it('hits memory cache and sessionStorage cache without issuing duplicate fetch calls', async () => {
    fetchMock.mockResolvedValueOnce(
      makeJsonResponse({
        data: [
          {
            id: 100,
            name: 'MyGO!!!!!',
            images: { medium: 'https://lain.bgm.tv/pic/cover/m/mygo.jpg' },
          },
        ],
      }),
    );

    const first = await searchBangumi('anime', 'MyGO');
    const second = await searchBangumi('anime', '  mygo  ');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(second).toEqual(first);

    // 清空内存缓存后应命中 sessionStorage 缓存
    clearBangumiMemoryCache();
    const third = await searchBangumi('anime', 'mygo');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(third).toEqual(first);
  });

  it('retries on 429 with exponential backoff (1000ms -> 2500ms) and succeeds', async () => {
    vi.useFakeTimers();
    fetchMock
      .mockResolvedValueOnce(makeJsonResponse({ title: 'Too Many Requests' }, 429))
      .mockResolvedValueOnce(makeJsonResponse({ title: 'Server Error' }, 503))
      .mockResolvedValueOnce(
        makeJsonResponse({
          data: [
            {
              id: 777,
              name: '莉可丽丝',
              images: { medium: 'https://lain.bgm.tv/pic/cover/m/lyc.jpg' },
            },
          ],
        }),
      );

    const promise = searchBangumi('anime', '莉可丽丝');

    await vi.advanceTimersByTimeAsync(999);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(2499);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(1);
    const result = await promise;
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(result[0].bangumiId).toBe(777);
  });

  it('supports book and game search categories with distinct filter.type and isolates cache per category', async () => {
    fetchMock
      .mockResolvedValueOnce(
        makeJsonResponse({
          data: [
            {
              id: 201,
              name: '葬送のフリーレン',
              name_cn: '葬送的芙莉莲（动画）',
              images: { medium: 'https://lain.bgm.tv/pic/cover/m/anime.jpg' },
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        makeJsonResponse({
          data: [
            {
              id: 202,
              name: '葬送のフリーレン',
              name_cn: '葬送的芙莉莲（漫画）',
              images: { medium: 'https://lain.bgm.tv/pic/cover/m/book.jpg' },
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        makeJsonResponse({
          data: [
            {
              id: 203,
              name: '葬送のフリーレン',
              name_cn: '葬送的芙莉莲（游戏）',
              images: { medium: 'https://lain.bgm.tv/pic/cover/m/game.jpg' },
            },
          ],
        }),
      );

    const animeRes = await searchBangumi('anime', '芙莉莲');
    const bookRes = await searchBangumi('book', '芙莉莲');
    const gameRes = await searchBangumi('game', '芙莉莲');

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({
      keyword: '芙莉莲',
      filter: { type: [2] },
    });
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toEqual({
      keyword: '芙莉莲',
      filter: { type: [1] },
    });
    expect(JSON.parse(String(fetchMock.mock.calls[2][1]?.body))).toEqual({
      keyword: '芙莉莲',
      filter: { type: [4] },
    });

    for (const [, init] of fetchMock.mock.calls) {
      const headers = init?.headers as Record<string, string>;
      expect(Object.keys(headers).sort()).toEqual(['Accept', 'Content-Type']);
    }

    expect(animeRes[0].bangumiId).toBe(201);
    expect(bookRes[0].bangumiId).toBe(202);
    expect(gameRes[0].bangumiId).toBe(203);

    // 再次查询同一关键词+不同分类应分别命中各自缓存，不会互相覆盖
    expect((await searchBangumi('anime', '芙莉莲'))[0].bangumiId).toBe(201);
    expect((await searchBangumi('book', '芙莉莲'))[0].bangumiId).toBe(202);
    expect((await searchBangumi('game', '芙莉莲'))[0].bangumiId).toBe(203);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('stops retrying after MAX_RETRIES = 2 using [1000, 2500]ms backoff delays', async () => {
    vi.useFakeTimers();
    fetchMock
      .mockResolvedValueOnce(makeJsonResponse({}, 429))
      .mockResolvedValueOnce(makeJsonResponse({}, 429))
      .mockResolvedValueOnce(makeJsonResponse({}, 429));

    const promise = searchBangumi('anime', '重试上限');
    const rejection = expect(promise).rejects.toThrow('HTTP 429');

    await vi.advanceTimersByTimeAsync(1000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(2500);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    await rejection;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('cancels retry backoff immediately when AbortSignal fires', async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValueOnce(makeJsonResponse({}, 429));

    const controller = new AbortController();
    const promise = searchBangumi('anime', '取消测试', controller.signal);

    await vi.advanceTimersByTimeAsync(100);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    controller.abort();

    await expect(promise).rejects.toMatchObject({ name: 'AbortError' });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('BangumiSearchPicker', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    clearBangumiMemoryCache();
    clearBgmCache();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('renders three tabs, validates unsafe URLs, and normalizes safe Bangumi URLs', () => {
    const onSelect = vi.fn();
    render(createElement(BangumiSearchPicker, { kind: 'anime', onSelect }));

    expect(screen.getByRole('tab', { name: 'Bangumi 搜索' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: '外链 / 本地路径' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: '上传压缩图片' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: '外链 / 本地路径' }));
    const input = screen.getByLabelText(/粘贴 https:\/\//);

    // 拦截危险协议
    fireEvent.change(input, { target: { value: 'javascript:alert(1)' } });
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '使用此地址' })).not.toBeInTheDocument();

    // 去掉 public/ 前缀提示
    fireEvent.change(input, { target: { value: 'public/images/demo.webp' } });
    expect(screen.getByText(/已自动去掉前导 public\//)).toBeInTheDocument();

    // Bangumi 原图规范化并附带 CORS 属性
    fireEvent.change(input, {
      target: { value: 'https://lain.bgm.tv/pic/cover/l/demo.jpg' },
    });
    const previewImg = screen.getByAltText('外链封面预览');
    expect(previewImg).toHaveAttribute(
      'src',
      'https://lain.bgm.tv/r/400/pic/cover/l/demo.jpg',
    );
    expect(previewImg).toHaveAttribute('crossorigin', 'anonymous');
    expect(previewImg).toHaveAttribute('referrerpolicy', 'no-referrer');
    expect(previewImg).toHaveAttribute('loading', 'lazy');

    fireEvent.click(screen.getByRole('button', { name: '使用此地址' }));
    expect(onSelect).toHaveBeenCalledWith({
      coverUrl: 'https://lain.bgm.tv/r/400/pic/cover/l/demo.jpg',
      source: 'url',
    });
  });

  it('debounces Bangumi search and cleans up cleanly on unmount', async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValueOnce(
      makeJsonResponse({
        data: [
          {
            id: 42,
            name: '孤独摇滚！',
            images: { medium: 'https://lain.bgm.tv/pic/cover/m/bocchi.jpg' },
          },
        ],
      }),
    );

    const onSelect = vi.fn();
    const { unmount } = render(
      createElement(BangumiSearchPicker, {
        kind: 'anime',
        initialKeyword: '孤独摇滚',
        onSelect,
      }),
    );

    expect(fetchMock).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(400);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.useRealTimers();
    const resultCard = await screen.findByText('孤独摇滚！');
    fireEvent.click(resultCard);
    expect(onSelect).toHaveBeenCalledWith(
      expect.objectContaining({
        bangumiId: 42,
        coverUrl: 'https://lain.bgm.tv/r/400/pic/cover/m/bocchi.jpg',
        source: 'bangumi',
      }),
    );

    expect(() => unmount()).not.toThrow();
  });

  it('renders category switcher pills and re-searches immediately with selected category', async () => {
    fetchMock
      .mockResolvedValueOnce(
        makeJsonResponse({
          data: [
            {
              id: 11,
              name: '莉可丽丝（动画）',
              images: { medium: 'https://lain.bgm.tv/pic/cover/m/a.jpg' },
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        makeJsonResponse({
          data: [
            {
              id: 12,
              name: '莉可丽丝（漫画）',
              images: { medium: 'https://lain.bgm.tv/pic/cover/m/b.jpg' },
            },
          ],
        }),
      );

    render(
      createElement(BangumiSearchPicker, {
        kind: 'anime',
        initialKeyword: '莉可丽丝',
        onSelect: vi.fn(),
      }),
    );

    expect(await screen.findByText('莉可丽丝（动画）')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '动画' })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: '漫画' }));
    expect(screen.getByRole('button', { name: '漫画' })).toHaveAttribute('aria-pressed', 'true');
    expect(await screen.findByText('莉可丽丝（漫画）')).toBeInTheDocument();
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toEqual({
      keyword: '莉可丽丝',
      filter: { type: [1] },
    });
  });
});

describe('fetchSubjectRelations', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    clearBangumiMemoryCache();
    clearBgmCache();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sorts relations by priority, prefers anime (type=2) on ties, normalizes cover URLs, and caches results', async () => {
    fetchMock.mockResolvedValueOnce(
      makeJsonResponse([
        {
          id: 9,
          type: 1,
          relation: '其他',
          name: 'Other Book',
          images: { medium: 'https://lain.bgm.tv/pic/cover/m/other.jpg' },
        },
        {
          id: 2,
          type: 1,
          relation: '续集',
          name: 'Sequel Manga',
          name_cn: '续作漫画',
          images: { large: 'https://lain.bgm.tv/pic/cover/l/seq_m.jpg' },
        },
        {
          id: 3,
          type: 2,
          relation: '前传',
          name: 'Prequel Anime',
          images: { medium: 'https://lain.bgm.tv/pic/cover/m/pre.jpg' },
        },
        {
          id: 1,
          type: 2,
          relation: '续集',
          name: 'Sequel Anime',
          name_cn: '续作动画',
          images: { medium: 'https://lain.bgm.tv/pic/cover/m/seq_a.jpg' },
        },
        {
          id: 5,
          type: 2,
          relation: '衍生',
          name: 'Spin-off',
        },
        {
          id: 4,
          type: 2,
          relation: '番外篇',
          name: 'Side Story',
        },
        {
          id: 6,
          type: 2,
          relation: '不同演绎',
          name: 'Alt Setting',
        },
        {
          id: 7,
          type: 2,
          relation: '主线故事',
          name: 'Main Story',
        },
      ]),
    );

    const first = await fetchSubjectRelations(400602);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.bgm.tv/v0/subjects/400602/relations');
    expect(init?.method).toBe('GET');
    expect(Object.keys(init?.headers as Record<string, string>)).toEqual(['Accept']);

    expect(first.map((item) => item.bangumiId)).toEqual([1, 2, 3, 4, 7, 5, 6, 9]);
    expect(first[0]).toEqual({
      bangumiId: 1,
      relation: '续集',
      name: '续作动画',
      originalName: 'Sequel Anime',
      coverUrl: 'https://lain.bgm.tv/r/400/pic/cover/m/seq_a.jpg',
      type: 2,
    });

    // 清空内存缓存后仍应命中 sessionStorage 缓存
    clearBangumiMemoryCache();
    const second = await fetchSubjectRelations(400602);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(second).toEqual(first);
  });
});

describe('fetchAiringWeekdayHint', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    clearBangumiMemoryCache();
    clearBgmCache();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('hits /calendar, converts weekday.id 7 to 0, and caches calendar map in memory', async () => {
    fetchMock.mockResolvedValueOnce(
      makeJsonResponse([
        { weekday: { id: 7 }, items: [{ id: 1001 }] },
        { weekday: { id: 5 }, items: [{ id: 1002 }] },
      ]),
    );

    const sunHint = await fetchAiringWeekdayHint(1001);
    const friHint = await fetchAiringWeekdayHint(1002);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.bgm.tv/calendar');
    expect(Object.keys(fetchMock.mock.calls[0][1]?.headers as Record<string, string>)).toEqual([
      'Accept',
    ]);
    expect(sunHint).toEqual({ airingDay: 0, source: 'calendar' });
    expect(friHint).toEqual({ airingDay: 5, source: 'calendar' });
  });

  it('falls back to /v0/subjects/{id} date parsing without timezone offset on calendar miss', async () => {
    fetchMock
      .mockResolvedValueOnce(makeJsonResponse([{ weekday: { id: 1 }, items: [{ id: 999 }] }]))
      .mockResolvedValueOnce(makeJsonResponse({ id: 400602, date: '2023-09-29' }));

    const hint = await fetchAiringWeekdayHint(400602);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toBe('https://api.bgm.tv/v0/subjects/400602');
    // 2023-09-29 是星期五 (5)
    expect(hint).toEqual({ airingDay: 5, source: 'airDate' });
  });

  it('returns source none when neither calendar nor subject air date is available', async () => {
    fetchMock
      .mockResolvedValueOnce(makeJsonResponse([]))
      .mockResolvedValueOnce(makeJsonResponse({ id: 555 }));

    const hint = await fetchAiringWeekdayHint(555);
    expect(hint).toEqual({ source: 'none', note: '未找到放送星期，请手动选择' });
  });
});

describe('BatchCoverWizardModal', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    clearBangumiMemoryCache();
    clearBgmCache();
    fetchMock.mockReset();
    document.body.style.overflow = '';
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    document.body.style.overflow = '';
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('never auto-applies the first candidate, applies only on click, and restores scroll lock on close', async () => {
    fetchMock.mockResolvedValueOnce(
      makeJsonResponse({
        data: [
          {
            id: 101,
            name: '芙莉莲',
            images: { medium: 'https://lain.bgm.tv/pic/cover/m/frieren.jpg' },
          },
        ],
      }),
    );

    const onApply = vi.fn();
    const onClose = vi.fn();

    render(
      createElement(BatchCoverWizardModal, {
        open: true,
        items: [{ kind: 'anime', id: 'anime-1', name: '葬送的芙莉莲' }],
        onApply,
        onClose,
      }),
    );

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(document.body.style.overflow).toBe('hidden');

    const applyBtn = await screen.findByRole('button', { name: '采用' });
    // 绝不盲目自动写入第一条
    expect(onApply).not.toHaveBeenCalled();

    const img = screen.getByAltText('芙莉莲');
    expect(img).toHaveAttribute('crossorigin', 'anonymous');
    expect(img).toHaveAttribute('referrerpolicy', 'no-referrer');
    expect(img).toHaveAttribute('loading', 'lazy');

    fireEvent.click(applyBtn);
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply).toHaveBeenCalledWith({
      kind: 'anime',
      id: 'anime-1',
      coverUrl: 'https://lain.bgm.tv/r/400/pic/cover/m/frieren.jpg',
      bangumiId: 101,
      originalName: undefined,
      year: undefined,
    });

    await waitFor(() => {
      expect(screen.getByText('本轮封面补全已完成')).toBeInTheDocument();
    });

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('aborts in-flight requests and restores body overflow when unmounted', async () => {
    let capturedSignal: AbortSignal | undefined;
    fetchMock.mockImplementationOnce((_input, init) => {
      capturedSignal = init?.signal as AbortSignal | undefined;
      return new Promise<Response>(() => {
        // 故意挂起以测试卸载中断
      });
    });

    const { unmount } = render(
      createElement(BatchCoverWizardModal, {
        open: true,
        items: [
          { kind: 'anime', id: 'anime-a', name: '待中断番剧' },
          { kind: 'character', id: 'char-b', name: '待中断角色' },
        ],
        onApply: vi.fn(),
        onClose: vi.fn(),
      }),
    );

    expect(document.body.style.overflow).toBe('hidden');

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
    expect(capturedSignal?.aborted).toBe(false);

    unmount();

    expect(capturedSignal?.aborted).toBe(true);
    expect(document.body.style.overflow).toBe('');
  });
});
