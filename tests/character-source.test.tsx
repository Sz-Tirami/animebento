import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearBangumiMemoryCache,
  fetchCharacterSubjects,
  matchCatalogAnimeBySubject,
} from '../src/services/bangumi';
import { clearBgmCache, readBgmCache, writeDraft } from '../src/store/storage';
import { AppProvider, useAppStore } from '../src/store/useAppStore';
import { createFallbackData } from '../src/data/defaults';
import type { AnimeEntity } from '../src/types/schema';
import { BatchCharacterSourceModal } from '../src/components/editor/BatchCharacterSourceModal';
import { EntityQuickEditForm } from '../src/components/editor/EntityQuickEditForm';
import { CharacterWallCard } from '../src/components/modules/CharacterWallCard';

function makeJsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function CharacterProbe({ charId }: { charId: string }) {
  const { data } = useAppStore();
  const c = data.catalog.characters[charId];
  return (
    <div data-testid={`probe-${charId}`}>
      <span data-testid={`probe-work-${charId}`}>{c?.sourceWork ?? ''}</span>
      <span data-testid={`probe-anime-${charId}`}>{c?.sourceAnimeId ?? ''}</span>
      <span data-testid={`probe-cover-${charId}`}>{c?.coverUrl ?? ''}</span>
      <span data-testid={`probe-bgm-${charId}`}>{c?.bangumiId ?? ''}</span>
    </div>
  );
}

describe('fetchCharacterSubjects', () => {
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

  it('validates positive integer characterId without issuing network calls', async () => {
    expect(await fetchCharacterSubjects(0)).toEqual([]);
    expect(await fetchCharacterSubjects(-5)).toEqual([]);
    expect(await fetchCharacterSubjects(1.5)).toEqual([]);
    expect(await fetchCharacterSubjects(Number.NaN)).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('calls correct endpoint with only Accept header, sorts deterministically, and caches under char_subjects:{id}', async () => {
    fetchMock.mockResolvedValueOnce(
      makeJsonResponse([
        { id: 10, type: 3, staff: '主角', name: 'Music Album' },
        { id: 20, type: 1, staff: '主角', name: 'Manga Work', name_cn: '漫画作品' },
        { id: 30, type: 4, staff: '配角', name: 'Game Sub' },
        { id: 40, type: 4, staff: '主角', name: 'Game Main' },
        { id: 50, type: 2, staff: '客串', name: 'Anime Guest' },
        { id: 60, type: 2, staff: '配角', name: 'Anime Support A' },
        { id: 70, type: 2, staff: '主角', name: 'Sousou no Frieren', name_cn: '葬送的芙莉莲', image: 'https://lain.bgm.tv/pic/cover/m/frieren.jpg' },
        { id: 80, type: 2, staff: '配角', name: 'Anime Support B' },
      ]),
    );

    const first = await fetchCharacterSubjects(12345);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.bgm.tv/v0/characters/12345/subjects');
    expect(init?.method).toBe('GET');

    const headers = init?.headers as Record<string, string>;
    expect(Object.keys(headers)).toEqual(['Accept']);
    expect(headers.Accept).toBe('application/json');
    expect(headers['User-Agent']).toBeUndefined();

    // 排序：动画(主角 -> 配角原始序 -> 客串) > 游戏(主角 -> 配角) > 书籍(主角) > 音乐(主角)
    expect(first.map((item) => item.bangumiId)).toEqual([70, 60, 80, 50, 40, 30, 20, 10]);
    expect(first[0]).toEqual({
      bangumiId: 70,
      name: '葬送的芙莉莲',
      originalName: 'Sousou no Frieren',
      type: 2,
      staff: '主角',
      coverUrl: 'https://lain.bgm.tv/r/400/pic/cover/m/frieren.jpg',
    });

    // 验证 sessionStorage 缓存 key
    const sessionCache = readBgmCache<Record<string, unknown>>();
    expect(Array.isArray(sessionCache?.['char_subjects:12345'])).toBe(true);

    // 清空内存缓存后应命中 sessionStorage 缓存
    clearBangumiMemoryCache();
    const second = await fetchCharacterSubjects(12345);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(second).toEqual(first);
  });

  it('aborts immediately when AbortSignal fires', async () => {
    const preAborted = new AbortController();
    preAborted.abort();
    await expect(fetchCharacterSubjects(100, preAborted.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(fetchMock).not.toHaveBeenCalled();

    vi.useFakeTimers();
    fetchMock.mockResolvedValueOnce(makeJsonResponse({}, 429));
    const ctrl = new AbortController();
    const p = fetchCharacterSubjects(200, ctrl.signal);
    await vi.advanceTimersByTimeAsync(100);
    ctrl.abort();
    await expect(p).rejects.toMatchObject({ name: 'AbortError' });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('matchCatalogAnimeBySubject', () => {
  const catalogAnime: Record<string, AnimeEntity> = {
    a1: {
      id: 'a1',
      kind: 'anime',
      name: '葬送的芙莉莲',
      originalName: '葬送のフリーレン',
      aliases: ['frieren'],
      bangumiId: 400602,
    },
    a2: {
      id: 'a2',
      kind: 'anime',
      name: '孤独摇滚！',
      originalName: 'ぼっち・ざ・ろっく！',
      aliases: ['Bocchi the Rock'],
    },
  };

  it('prefers exact bangumiId match over name match', () => {
    const matched = matchCatalogAnimeBySubject(catalogAnime, {
      bangumiId: 400602,
      name: '孤独摇滚！',
      type: 2,
    });
    expect(matched).toBe('a1');
  });

  it('falls back to case-insensitive trimmed exact match against name, originalName, and aliases', () => {
    expect(
      matchCatalogAnimeBySubject(catalogAnime, {
        bangumiId: 999999,
        name: '  bocchi the rock  ',
        type: 2,
      }),
    ).toBe('a2');

    expect(
      matchCatalogAnimeBySubject(catalogAnime, {
        bangumiId: 888888,
        name: '不匹配中文名',
        originalName: ' ぼっち・ざ・ろっく！ ',
        type: 2,
      }),
    ).toBe('a2');

    expect(
      matchCatalogAnimeBySubject(catalogAnime, {
        bangumiId: 777777,
        name: '未知作品',
        type: 2,
      }),
    ).toBeUndefined();
  });
});

describe('BatchCharacterSourceModal', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    clearBangumiMemoryCache();
    clearBgmCache();
    window.localStorage.clear();
    document.body.style.overflow = '';
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    window.history.replaceState({}, '', '/?edit=1');
  });

  afterEach(() => {
    cleanup();
    document.body.style.overflow = '';
    vi.useRealTimers();
    vi.unstubAllGlobals();
    window.history.replaceState({}, '', '/');
  });

  function seedCharacters() {
    const base = createFallbackData();
    base.catalog.anime = {
      'anime-frieren': {
        id: 'anime-frieren',
        kind: 'anime',
        name: '葬送的芙莉莲',
        bangumiId: 400602,
      },
    };
    base.catalog.characters = {
      'char-1': {
        id: 'char-1',
        kind: 'character',
        name: '芙莉莲',
        bangumiId: 1001,
        coverUrl: 'https://lain.bgm.tv/r/400/pic/crt/m/keep.jpg',
      },
      'char-2': {
        id: 'char-2',
        kind: 'character',
        name: '费伦',
        // 无 bangumiId、无 coverUrl，验证自动检索且不强写 coverUrl
      },
      'char-3': {
        id: 'char-3',
        kind: 'character',
        name: '已有出处角色',
        sourceWork: '某作品',
      },
    };
    base.characterWall.sections = [
      {
        id: 'sec-main',
        label: 'S++',
        entries: [
          { characterId: 'char-1' },
          { characterId: 'char-2' },
          { characterId: 'char-3' },
        ],
      },
    ];
    writeDraft(base);
  }

  it('auto-completes missing character sources, binds catalog anime, and preserves coverUrl', async () => {
    seedCharacters();
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes('/v0/characters/1001/subjects')) {
        return Promise.resolve(
          makeJsonResponse([
            { id: 400602, type: 2, staff: '主角', name: 'Sousou no Frieren', name_cn: '葬送的芙莉莲' },
          ]),
        );
      }
      if (url.includes('/v0/search/characters')) {
        return Promise.resolve(
          makeJsonResponse({
            data: [{ id: 1002, name: 'フェルン', name_cn: '费伦', images: { medium: 'https://lain.bgm.tv/pic/crt/m/new.jpg' } }],
          }),
        );
      }
      if (url.includes('/v0/characters/1002/subjects')) {
        return Promise.resolve(
          makeJsonResponse([
            { id: 400602, type: 2, staff: '主角', name: '葬送的芙莉莲' },
          ]),
        );
      }
      return Promise.resolve(makeJsonResponse([]));
    });

    render(
      <AppProvider>
        <BatchCharacterSourceModal open onClose={vi.fn()} />
        <CharacterProbe charId="char-1" />
        <CharacterProbe charId="char-2" />
      </AppProvider>,
    );

    expect(document.body.style.overflow).toBe('hidden');
    expect(screen.getByRole('button', { name: '仅缺出处角色 (2)' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: '全部角色 (3)' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '一键自动补全' }));

    await waitFor(
      () => {
        expect(screen.getByTestId('batch-char-source-auto-progress')).toHaveTextContent(
          '自动补全完成：已处理 2/2（成功 2，未命中 0）',
        );
      },
      { timeout: 3000 },
    );

    expect(screen.getByTestId('probe-work-char-1')).toHaveTextContent('葬送的芙莉莲');
    expect(screen.getByTestId('probe-anime-char-1')).toHaveTextContent('anime-frieren');
    expect(screen.getByTestId('probe-cover-char-1')).toHaveTextContent(
      'https://lain.bgm.tv/r/400/pic/crt/m/keep.jpg',
    );
    expect(screen.getByTestId('probe-work-char-2')).toHaveTextContent('葬送的芙莉莲');
    expect(screen.getByTestId('probe-anime-char-2')).toHaveTextContent('anime-frieren');
    expect(screen.getByTestId('probe-bgm-char-2')).toHaveTextContent('1002');
    // 缺 coverUrl 时绝不强行覆写
    expect(screen.getByTestId('probe-cover-char-2')).toHaveTextContent('');
  });

  it('aborts in-flight fetch and clears throttle timer when clicking stop or unmounting', async () => {
    seedCharacters();
    let capturedSignal: AbortSignal | undefined;
    let bgmCalls = 0;
    fetchMock.mockImplementation((input, init) => {
      const url = String(input);
      if (url.includes('api.bgm.tv')) {
        bgmCalls += 1;
        capturedSignal = init?.signal as AbortSignal | undefined;
        return new Promise<Response>(() => {
          // 故意挂起验证停止中断
        });
      }
      return Promise.resolve(makeJsonResponse({}, 404));
    });

    const { unmount } = render(
      <AppProvider>
        <BatchCharacterSourceModal open onClose={vi.fn()} />
      </AppProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: '一键自动补全' }));
    await waitFor(() => {
      expect(bgmCalls).toBe(1);
    });
    expect(capturedSignal?.aborted).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: '停止补全' }));
    expect(capturedSignal?.aborted).toBe(true);
    await waitFor(() => {
      expect(screen.getByTestId('batch-char-source-auto-progress')).toHaveTextContent('已停止补全');
    });

    unmount();
    expect(document.body.style.overflow).toBe('');
  });

  it('aborts in-flight request and restores body overflow on unmount', async () => {
    seedCharacters();
    let capturedSignal: AbortSignal | undefined;
    let bgmCalls = 0;
    fetchMock.mockImplementation((input, init) => {
      const url = String(input);
      if (url.includes('api.bgm.tv')) {
        bgmCalls += 1;
        capturedSignal = init?.signal as AbortSignal | undefined;
        return new Promise<Response>(() => {});
      }
      return Promise.resolve(makeJsonResponse({}, 404));
    });

    const { unmount } = render(
      <AppProvider>
        <BatchCharacterSourceModal open onClose={vi.fn()} />
      </AppProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: '一键自动补全' }));
    await waitFor(() => {
      expect(bgmCalls).toBe(1);
    });
    unmount();
    expect(capturedSignal?.aborted).toBe(true);
    expect(document.body.style.overflow).toBe('');
  });

  it('supports single-item source detection inside EntityQuickEditForm and missing badge in CharacterWallCard', async () => {
    seedCharacters();
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes('/v0/characters/1001/subjects')) {
        return Promise.resolve(
          makeJsonResponse([
            { id: 400602, type: 2, staff: '主角', name: '葬送的芙莉莲' },
            { id: 500001, type: 1, staff: '主角', name: '芙莉莲漫画' },
          ]),
        );
      }
      return Promise.resolve(makeJsonResponse({}, 404));
    });

    const onOpenBatch = vi.fn();
    render(
      <AppProvider>
        <CharacterWallCard onOpenBatchCharacterSource={onOpenBatch} />
        <EntityQuickEditForm mode="character" characterId="char-1" currentSectionId="sec-main" />
        <CharacterProbe charId="char-1" />
      </AppProvider>,
    );

    const batchBtn = screen.getByRole('button', { name: /批量补全出处/ });
    expect(batchBtn).toHaveTextContent('2');
    fireEvent.click(batchBtn);
    expect(onOpenBatch).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: '检测出处作品' }));
    const pill = await screen.findByRole('button', { name: /动画·主角.*葬送的芙莉莲/ });
    fireEvent.click(pill);
    fireEvent.click(screen.getByRole('button', { name: '保存修改' }));

    expect(screen.getByTestId('probe-work-char-1')).toHaveTextContent('葬送的芙莉莲');
    expect(screen.getByTestId('probe-anime-char-1')).toHaveTextContent('anime-frieren');
  });

  it('cancels pending 450ms throttle timer when stopped between characters', async () => {
    seedCharacters();
    vi.useFakeTimers();
    let bgmCalls = 0;
    fetchMock.mockImplementation((input) => {
      const url = String(input);
      if (url.includes('/v0/characters/1001/subjects')) {
        bgmCalls += 1;
        return Promise.resolve(
          makeJsonResponse([
            { id: 400602, type: 2, staff: '主角', name: '葬送的芙莉莲' },
          ]),
        );
      }
      if (url.includes('api.bgm.tv')) {
        bgmCalls += 1;
        return Promise.resolve(makeJsonResponse([]));
      }
      return Promise.resolve(makeJsonResponse({}, 404));
    });

    const { unmount } = render(
      <AppProvider>
        <BatchCharacterSourceModal open onClose={vi.fn()} />
      </AppProvider>,
    );

    const sourceInput = screen.getByLabelText('出处作品');
    fireEvent.change(sourceInput, { target: { value: '旧草稿' } });
    expect(sourceInput).toHaveValue('旧草稿');

    fireEvent.click(screen.getByRole('button', { name: '一键自动补全' }));
    // 推进微任务，让第一位角色请求完成并进入 450ms 节流等待
    await vi.advanceTimersByTimeAsync(10);
    expect(bgmCalls).toBe(1);

    fireEvent.click(screen.getByRole('button', { name: '停止补全' }));
    expect(sourceInput).toHaveValue('');
    // 再推进足够长时间，第二个角色绝不应该发起请求
    await vi.advanceTimersByTimeAsync(5000);
    expect(bgmCalls).toBe(1);
    expect(vi.getTimerCount()).toBe(0);

    unmount();
    expect(document.body.style.overflow).toBe('');
  });
});
