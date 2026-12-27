import { act, renderHook, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFallbackData } from '../src/data/defaults';
import {
  STORAGE_NAMES,
  clearDraft,
  clearGitHubPat,
  getStorageKey,
  readBgmCache,
  readDraft,
  readGitHubPat,
  readSandbox,
  writeBgmCache,
  writeDraft,
  writeGitHubPat,
  writeSandbox,
} from '../src/store/storage';
import { AppProvider, useAppStore } from '../src/store/useAppStore';
import type { AnimeBentoData, LegacyFlatInitialData } from '../src/types/schema';

describe('storage isolation and safety', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.history.replaceState({}, '', '/anime-site/');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('namespaces all keys with window.location.pathname', () => {
    expect(getStorageKey(STORAGE_NAMES.draft)).toBe('animebento:/anime-site/:draft:v1');

    window.history.replaceState({}, '', '/another-user/');
    expect(getStorageKey(STORAGE_NAMES.draft)).toBe('animebento:/another-user/:draft:v1');
  });

  it('stores gh_pat strictly in sessionStorage and never in localStorage', () => {
    const ok = writeGitHubPat('github_pat_test_secret');
    expect(ok).toBe(true);

    const key = getStorageKey(STORAGE_NAMES.ghPat);
    expect(window.sessionStorage.getItem(key)).toBe('github_pat_test_secret');
    expect(window.localStorage.getItem(key)).toBeNull();
    expect(readGitHubPat()).toBe('github_pat_test_secret');

    clearGitHubPat();
    expect(readGitHubPat()).toBeNull();
  });

  it('persists draft/sandbox in localStorage and bgmCache in sessionStorage', () => {
    const draft = createFallbackData();
    const dirtyDraft = {
      ...draft,
      pat: 'should-not-persist',
      _dirty: true,
    } as unknown as AnimeBentoData;

    expect(writeDraft(dirtyDraft)).toBe(true);
    const rawDraft = window.localStorage.getItem(getStorageKey(STORAGE_NAMES.draft));
    expect(rawDraft).not.toBeNull();
    expect(rawDraft).not.toContain('should-not-persist');
    expect(rawDraft).not.toContain('_dirty');
    expect(readDraft()?.meta.title).toBe(draft.meta.title);

    clearDraft();
    expect(readDraft()).toBeNull();

    expect(writeSandbox({ boardId: 'b1' })).toBe(true);
    expect(window.localStorage.getItem(getStorageKey(STORAGE_NAMES.sandbox))).not.toBeNull();
    expect(readSandbox<{ boardId: string }>()).toEqual({ boardId: 'b1' });

    expect(writeBgmCache({ query: 'jojo' })).toBe(true);
    expect(window.sessionStorage.getItem(getStorageKey(STORAGE_NAMES.bgmCache))).not.toBeNull();
    expect(readBgmCache<{ query: string }>()).toEqual({ query: 'jojo' });
  });

  it('handles corrupted JSON and QuotaExceededError gracefully', () => {
    window.localStorage.setItem(getStorageKey(STORAGE_NAMES.draft), '{broken json');
    expect(readDraft()).toBeNull();

    window.localStorage.setItem(
      getStorageKey(STORAGE_NAMES.draft),
      JSON.stringify({ schemaVersion: 99 }),
    );
    expect(readDraft()).toBeNull();

    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('quota exceeded', 'QuotaExceededError');
    });
    expect(writeDraft(createFallbackData())).toBe(false);
    expect(writeGitHubPat('abc')).toBe(false);
  });

  it('seamlessly upgrades an existing v1 draft stored under draft:v1 to v2', () => {
    const base = createFallbackData();
    const v1Draft = {
      schemaVersion: 1,
      meta: base.meta,
      profile: base.profile,
      theme: base.theme,
      layout: base.layout,
      catalog: {
        anime: { 'anime-1': { id: 'anime-1', kind: 'anime', name: '命运石之门' } },
        characters: { 'char-1': { id: 'char-1', kind: 'character', name: '牧濑红莉栖' } },
        voiceActors: {},
      },
      annualAnime: [],
      animeTierWall: {
        defaultView: 'poster',
        cTierCustomLabel: '创伤纪念碑',
        tierLabels: { 'S++': '神作' },
        tiers: {
          'S++': [{ animeId: 'anime-1' }],
          S: [],
          A: [],
          B: [],
          C: [],
        },
      },
      characterWall: {
        displayStyle: 'card',
        sections: {
          'S++': [{ characterId: 'char-1' }],
          S: [],
          A: [],
          男主: [],
          女儿: [],
        },
      },
      watchStatus: { watching: [], planToWatch: [] },
      rankings: base.rankings,
    };

    window.localStorage.setItem(getStorageKey(STORAGE_NAMES.draft), JSON.stringify(v1Draft));
    const upgraded = readDraft();
    expect(upgraded).not.toBeNull();
    expect(upgraded?.schemaVersion).toBe(2);
    expect(upgraded?.animeTierWall.tiers[0].id).toBe('tier-s-plus');
    expect(upgraded?.animeTierWall.tiers[0].label).toBe('神作');
    expect(upgraded?.animeTierWall.tiers[0].entries).toEqual([{ animeId: 'anime-1' }]);
    expect(upgraded?.characterWall.sections[0].id).toBe('sec-s-plus');
    expect(upgraded?.characterWall.sections[0].entries).toEqual([{ characterId: 'char-1' }]);
  });
});

describe('AppProvider & useAppStore lifecycle', () => {
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(AppProvider, { draftDebounceMs: 20, children });

  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.history.replaceState({}, '', '/');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('hydrates from remote data.json when no draft exists', async () => {
    const remote = createFallbackData();
    remote.meta.title = '远程线上版';

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => remote,
      }),
    );

    const { result } = renderHook(() => useAppStore(), { wrapper });

    await waitFor(() => {
      expect(result.current.isHydrating).toBe(false);
    });
    expect(result.current.hydrationSource).toBe('remote');
    expect(result.current.hasDraft).toBe(false);
    expect(result.current.data.meta.title).toBe('远程线上版');
  });

  it('prioritizes local draft and falls back cleanly on discardDraft', async () => {
    const draft = createFallbackData();
    draft.meta.title = '本地未发布草稿';
    writeDraft(draft);

    const remote = createFallbackData();
    remote.meta.title = '远程线上版';

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => remote,
      }),
    );

    const { result } = renderHook(() => useAppStore(), { wrapper });

    expect(result.current.hydrationSource).toBe('draft');
    expect(result.current.hasDraft).toBe(true);
    expect(result.current.data.meta.title).toBe('本地未发布草稿');

    await waitFor(() => {
      expect(result.current.publishedData.meta.title).toBe('远程线上版');
    });

    act(() => {
      result.current.discardDraft();
    });

    expect(result.current.hasDraft).toBe(false);
    expect(result.current.data.meta.title).toBe('远程线上版');
    expect(readDraft()).toBeNull();
  });

  it('falls back to minimal data when remote fetch fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')));

    const { result } = renderHook(() => useAppStore(), { wrapper });

    await waitFor(() => {
      expect(result.current.isHydrating).toBe(false);
    });
    expect(result.current.hydrationSource).toBe('fallback');
    expect(result.current.fallbackReason).toContain('network down');
  });

  it('debounces draft writes, archives watching entries cleanly, and handles legacy import', async () => {
    const remote = createFallbackData();
    remote.catalog.anime['anime-1'] = { id: 'anime-1', kind: 'anime', name: '乱世千金' };
    remote.watchStatus.watching = [{ animeId: 'anime-1' }];
    remote.animeTierWall.tiers = remote.animeTierWall.tiers.map((tier) =>
      tier.id === 'tier-a' ? { ...tier, entries: [{ animeId: 'anime-1', remark: '连载中' }] } : tier,
    );

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => remote,
      }),
    );

    const { result } = renderHook(() => useAppStore(), { wrapper });

    await waitFor(() => {
      expect(result.current.hydrationSource).toBe('remote');
    });

    act(() => {
      result.current.archiveWatchingToTier('anime-1', 'tier-s', { review: '超好看' });
    });

    expect(result.current.hasDraft).toBe(true);
    expect(result.current.data.watchStatus.watching).toHaveLength(0);
    expect(
      result.current.data.animeTierWall.tiers.find((t) => t.id === 'tier-a')?.entries,
    ).toHaveLength(0);
    expect(
      result.current.data.animeTierWall.tiers.find((t) => t.id === 'tier-s')?.entries,
    ).toEqual([{ animeId: 'anime-1', remark: '连载中', review: '超好看' }]);
    // 归档属于离散关键动作，无需等待防抖即刻同步落盘
    expect(
      readDraft()?.animeTierWall.tiers.find((t) => t.id === 'tier-s')?.entries,
    ).toHaveLength(1);

    const legacy: LegacyFlatInitialData = {
      animeTiers: { 'S++': ['JOJO'] },
      annualAnime: [{ year: '19', title: 'jojo' }],
      favoriteCharacters: { 'S++': ['谭雅'] },
      favoriteVoiceActors: ['凹酱'],
      watching: [],
      planToWatch: [],
    };
    act(() => {
      const res = result.current.importData(legacy);
      expect(res.ok).toBe(true);
    });
    expect(Object.keys(result.current.data.catalog.anime)).toHaveLength(1);
    expect(Object.keys(result.current.data.catalog.characters)).toHaveLength(1);

    act(() => {
      result.current.markPublished();
    });
    expect(result.current.hasDraft).toBe(false);
    expect(readDraft()).toBeNull();
  });

  it('toggles edit mode on Ctrl+Shift+E unless focus is in an input element', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => createFallbackData(),
      }),
    );

    const { result, unmount } = renderHook(() => useAppStore(), { wrapper });
    await waitFor(() => {
      expect(result.current.isHydrating).toBe(false);
    });
    expect(result.current.isEditMode).toBe(false);

    // 在输入框中不抢占
    const input = document.createElement('input');
    document.body.appendChild(input);
    act(() => {
      input.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'e',
          ctrlKey: true,
          shiftKey: true,
          bubbles: true,
        }),
      );
    });
    expect(result.current.isEditMode).toBe(false);
    input.remove();

    act(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'E',
          ctrlKey: true,
          shiftKey: true,
        }),
      );
    });
    expect(result.current.isEditMode).toBe(true);

    unmount();
  });

  it('flushes pending debounced draft on pagehide, visibilitychange(hidden), and unmount without resurrecting discarded drafts', async () => {
    const slowWrapper = ({ children }: { children: ReactNode }) =>
      createElement(AppProvider, { draftDebounceMs: 5000, children });

    const remote = createFallbackData();
    remote.meta.title = '线上初始标题';

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => remote,
      }),
    );

    const { result, unmount } = renderHook(() => useAppStore(), { wrapper: slowWrapper });
    await waitFor(() => {
      expect(result.current.hydrationSource).toBe('remote');
    });

    // 1. pagehide 立即 flush
    act(() => {
      result.current.updateData((prev) => ({
        ...prev,
        meta: { ...prev.meta, title: 'pagehide 前草稿' },
      }));
    });
    expect(readDraft()).toBeNull();
    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    expect(readDraft()?.meta.title).toBe('pagehide 前草稿');

    // 2. visibilitychange(hidden) 立即 flush
    act(() => {
      result.current.updateData((prev) => ({
        ...prev,
        meta: { ...prev.meta, title: 'visibility hidden 前草稿' },
      }));
    });
    expect(readDraft()?.meta.title).toBe('pagehide 前草稿');
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'hidden',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(readDraft()?.meta.title).toBe('visibility hidden 前草稿');
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });

    // 3. discardDraft 后不会因 pagehide 或 unmount 反向 flush
    act(() => {
      result.current.updateData((prev) => ({
        ...prev,
        meta: { ...prev.meta, title: '待放弃草稿' },
      }));
      result.current.discardDraft();
      window.dispatchEvent(new Event('pagehide'));
    });
    expect(readDraft()).toBeNull();

    // 4. unmount 立即 flush 尚未到期的防抖草稿
    act(() => {
      result.current.updateData((prev) => ({
        ...prev,
        meta: { ...prev.meta, title: 'unmount 前草稿' },
      }));
    });
    expect(readDraft()).toBeNull();
    unmount();
    expect(readDraft()?.meta.title).toBe('unmount 前草稿');
  });

  it('supports atomic moveAnimeEntry and moveCharacterEntry with reorder, preserved notes, and dedupe', async () => {
    const remote = createFallbackData();
    remote.catalog.anime = {
      a1: { id: 'a1', kind: 'anime', name: '番剧1' },
      a2: { id: 'a2', kind: 'anime', name: '番剧2' },
      a3: { id: 'a3', kind: 'anime', name: '番剧3' },
    };
    remote.animeTierWall.tiers = [
      {
        id: 'tier-s-plus',
        label: 'S++',
        color: '#e11d48',
        entries: [
          { animeId: 'a1', remark: '第一季', review: '神作' },
          { animeId: 'a2' },
          { animeId: 'a3' },
        ],
      },
      {
        id: 'tier-s',
        label: 'S',
        color: '#f59e0b',
        entries: [{ animeId: 'a1', remark: '重复旧条目' }],
      },
    ];

    remote.catalog.characters = {
      c1: { id: 'c1', kind: 'character', name: '角色1' },
      c2: { id: 'c2', kind: 'character', name: '角色2' },
      c3: { id: 'c3', kind: 'character', name: '角色3' },
    };
    remote.characterWall.sections = [
      {
        id: 'sec-s-plus',
        label: 'S++',
        entries: [{ characterId: 'c1', comment: '本命' }, { characterId: 'c2' }, { characterId: 'c3' }],
      },
      {
        id: 'sec-s',
        label: 'S',
        entries: [{ characterId: 'c1', comment: '重复旧评论' }],
      },
    ];

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => remote,
      }),
    );

    const { result } = renderHook(() => useAppStore(), { wrapper });
    await waitFor(() => {
      expect(result.current.hydrationSource).toBe('remote');
    });

    // 同档重排：a1 从 0 移至 2 -> [a2, a3, a1]
    act(() => {
      result.current.moveAnimeEntry('a1', 'tier-s-plus', 'tier-s-plus', 2);
    });
    expect(result.current.data.animeTierWall.tiers[0].entries.map((e) => e.animeId)).toEqual([
      'a2',
      'a3',
      'a1',
    ]);
    expect(result.current.data.animeTierWall.tiers[0].entries[2]).toEqual({
      animeId: 'a1',
      remark: '第一季',
      review: '神作',
    });

    // 跨档移动 + 目标档防重 + 保留 remark/review
    act(() => {
      result.current.moveAnimeEntry('a1', 'tier-s-plus', 'tier-s', 0);
    });
    expect(result.current.data.animeTierWall.tiers[0].entries.map((e) => e.animeId)).toEqual([
      'a2',
      'a3',
    ]);
    expect(result.current.data.animeTierWall.tiers[1].entries).toEqual([
      { animeId: 'a1', remark: '第一季', review: '神作' },
    ]);

    // 角色同分区重排：c3 从 2 移至 0 -> [c3, c1, c2]
    act(() => {
      result.current.moveCharacterEntry('c3', 'sec-s-plus', 'sec-s-plus', 0);
    });
    expect(result.current.data.characterWall.sections[0].entries.map((e) => e.characterId)).toEqual([
      'c3',
      'c1',
      'c2',
    ]);

    // 角色跨分区移动 + 目标区防重 + 保留 comment
    act(() => {
      result.current.moveCharacterEntry('c1', 'sec-s-plus', 'sec-s', 0);
    });
    expect(result.current.data.characterWall.sections[0].entries.map((e) => e.characterId)).toEqual([
      'c3',
      'c2',
    ]);
    expect(result.current.data.characterWall.sections[1].entries).toEqual([
      { characterId: 'c1', comment: '本命' },
    ]);
  });

  it('updates guestbook, bgm, and profile quotes cleanly without polluting unknown fields', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => createFallbackData(),
      }),
    );

    const { result } = renderHook(() => useAppStore(), { wrapper });
    await waitFor(() => {
      expect(result.current.hydrationSource).toBe('remote');
    });

    act(() => {
      result.current.updateGuestbookConfig({
        enabled: true,
        provider: 'waline',
        serverUrl: 'https://waline.example.com',
        adminPassword: 'must-be-stripped',
      } as Partial<NonNullable<AnimeBentoData['guestbook']>>);
    });
    expect(result.current.data.guestbook).toEqual({
      enabled: true,
      provider: 'waline',
      title: '访客留言板',
      serverUrl: 'https://waline.example.com',
      allowCustomAvatar: true,
    });
    expect('adminPassword' in (result.current.data.guestbook ?? {})).toBe(false);

    act(() => {
      result.current.updateGuestbookConfig({
        serverUrl: 'http://unsafe.example.com',
      });
    });
    expect(result.current.data.guestbook?.serverUrl).toBeUndefined();

    act(() => {
      result.current.updateBgmConfig({
        enabled: true,
        tracks: [
          { id: 't1', title: '主题曲', url: './audio/op.mp3' },
          { id: 't2', title: '非法曲目', url: 'blob:https://example.com/x' },
        ],
      });
    });
    expect(result.current.data.bgm).toEqual({
      enabled: true,
      tracks: [{ id: 't1', title: '主题曲', url: './audio/op.mp3' }],
    });

    act(() => {
      result.current.updateProfileQuotes([
        '  El Psy Kongroo  ',
        '',
        '✨'.repeat(130),
      ]);
    });
    expect(result.current.data.profile.avatarQuotes).toHaveLength(2);
    expect(result.current.data.profile.avatarQuotes?.[0]).toBe('El Psy Kongroo');
    expect(Array.from(result.current.data.profile.avatarQuotes?.[1] ?? '')).toHaveLength(120);
  });
});
