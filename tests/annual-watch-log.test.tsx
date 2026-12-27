import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFallbackData } from '../src/data/defaults';
import { clearBangumiMemoryCache } from '../src/services/bangumi';
import { clearBgmCache, writeDraft } from '../src/store/storage';
import { AppProvider, useAppStore } from '../src/store/useAppStore';
import type { AnnualWatchLogEntry } from '../src/types/schema';
import { AnnualWatchLogCard } from '../src/components/modules/AnnualWatchLogCard';
import { AnnualWatchLogEditorModal } from '../src/components/editor/AnnualWatchLogEditorModal';

function makeJsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function seedData(logs: AnnualWatchLogEntry[] = []) {
  const base = createFallbackData();
  base.catalog.anime = {
    'anime-a': {
      id: 'anime-a',
      kind: 'anime',
      name: '葬送的芙莉莲',
      originalName: '葬送のフリーレン',
      coverUrl: 'https://lain.bgm.tv/pic/cover/m/frieren.jpg',
      year: 2023,
    },
    'anime-b': {
      id: 'anime-b',
      kind: 'anime',
      name: '迷宫饭',
      year: 2024,
    },
    'anime-c': {
      id: 'anime-c',
      kind: 'anime',
      name: '孤独摇滚！',
      year: 2022,
    },
  };
  base.animeTierWall.tiers = [
    { id: 's-plus', label: 'S++', color: '#e11d48', entries: [] },
    { id: 's', label: 'S', color: '#f59e0b', entries: [] },
    { id: 'a', label: 'A', color: '#3b82f6', entries: [] },
  ];
  base.annualWatchLogs = logs;
  writeDraft(base);
  return base;
}

function StoreProbe() {
  const { data } = useAppStore();
  return (
    <div data-testid="store-probe">
      <span data-testid="probe-logs">{JSON.stringify(data.annualWatchLogs ?? [])}</span>
      <span data-testid="probe-anime-keys">{Object.keys(data.catalog.anime).join(',')}</span>
    </div>
  );
}

describe('AnnualWatchLogCard & AnnualWatchLogEditorModal', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    clearBangumiMemoryCache();
    clearBgmCache();
    window.localStorage.clear();
    document.body.style.overflow = '';
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    window.history.replaceState({}, '', '/');
  });

  afterEach(() => {
    cleanup();
    document.body.style.overflow = '';
    vi.unstubAllGlobals();
    window.history.replaceState({}, '', '/');
  });

  it('switches years (2027 / 2026) and dynamically computes tier distribution stats', () => {
    seedData([
      {
        id: 'log-2027-1',
        year: '2027',
        season: '1月冬番',
        animeId: 'anime-a',
        tierId: 's-plus',
        review: '画面与配乐双双封神的续作。',
      },
      {
        id: 'log-2027-2',
        year: '2027',
        season: '4月春番',
        animeId: 'anime-b',
        tierId: 's',
        review: '越看越上头的奇幻美食番。',
      },
      {
        id: 'log-2026-1',
        year: '2026',
        season: '10月秋番',
        animeId: 'anime-c',
        tierId: 'a',
        review: '演出创意十足，情绪价值拉满。',
      },
    ]);

    render(
      <AppProvider>
        <AnnualWatchLogCard />
      </AppProvider>,
    );

    // 默认选中 2027
    expect(screen.getByRole('tab', { name: '2027' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('button', { name: /葬送的芙莉莲/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /迷宫饭/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /孤独摇滚！/ })).not.toBeInTheDocument();

    const stats2027 = screen.getByTestId('watch-log-stats');
    expect(stats2027).toHaveTextContent('本年已记录 2 部');
    expect(screen.getByTestId('watch-log-tier-stat-s-plus')).toHaveTextContent('S++1');
    expect(screen.getByTestId('watch-log-tier-stat-s')).toHaveTextContent('S1');
    expect(screen.queryByTestId('watch-log-tier-stat-a')).not.toBeInTheDocument();

    // 切换到 2026
    fireEvent.click(screen.getByRole('tab', { name: '2026' }));
    expect(screen.getByRole('tab', { name: '2026' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('button', { name: /葬送的芙莉莲/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /孤独摇滚！/ })).toBeInTheDocument();
    expect(screen.getByTestId('watch-log-stats')).toHaveTextContent('本年已记录 1 部');
    expect(screen.getByTestId('watch-log-tier-stat-a')).toHaveTextContent('A1');
    expect(screen.queryByTestId('watch-log-tier-stat-s-plus')).not.toBeInTheDocument();
  });

  it('shows clean empty state in display mode and editor guidance in edit mode', () => {
    seedData([]);

    const { unmount } = render(
      <AppProvider>
        <AnnualWatchLogCard />
      </AppProvider>,
    );

    expect(screen.getByText('2027 年暂无追番记录，敬请期待更新。')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /管理追番志/ })).not.toBeInTheDocument();
    unmount();

    window.history.replaceState({}, '', '/?edit=1');
    const onOpenEditor = vi.fn();

    render(
      <AppProvider>
        <AnnualWatchLogCard onOpenEditor={onOpenEditor} />
      </AppProvider>,
    );

    expect(
      screen.getByText('2027 年暂无追番记录，点击右上角「管理追番志」即可新增记录。'),
    ).toBeInTheDocument();
    const manageBtn = screen.getByRole('button', { name: '管理追番志' });
    fireEvent.click(manageBtn);
    expect(onOpenEditor).toHaveBeenCalledTimes(1);
  });

  it('supports adding, editing, and deleting records in editor modal and writes back to store', () => {
    seedData([]);
    const onClose = vi.fn();

    render(
      <AppProvider draftDebounceMs={10}>
        <AnnualWatchLogEditorModal open onClose={onClose} initialYear="2027" />
        <StoreProbe />
      </AppProvider>,
    );

    // 新增记录
    fireEvent.click(screen.getByRole('button', { name: '新增记录' }));

    // 非法年份校验
    fireEvent.change(screen.getByLabelText('年份'), { target: { value: '27' } });
    fireEvent.click(screen.getByRole('button', { name: '保存记录' }));
    expect(screen.getByRole('alert')).toHaveTextContent('年份格式必须为 4 位数字');

    // 填写合法字段并提交
    fireEvent.change(screen.getByLabelText('年份'), { target: { value: '2027' } });
    fireEvent.change(screen.getByLabelText('选择番剧'), { target: { value: 'anime-a' } });
    fireEvent.click(screen.getByRole('button', { name: '1月冬番' }));
    fireEvent.change(screen.getByLabelText('评级档位'), { target: { value: 's-plus' } });
    fireEvent.change(screen.getByLabelText('观后感想'), {
      target: { value: '年初最期待的一部！' },
    });
    fireEvent.click(screen.getByRole('button', { name: '保存记录' }));

    let logs = JSON.parse(screen.getByTestId('probe-logs').textContent || '[]') as AnnualWatchLogEntry[];
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      year: '2027',
      season: '1月冬番',
      animeId: 'anime-a',
      tierId: 's-plus',
      review: '年初最期待的一部！',
    });

    // 编辑记录
    fireEvent.click(screen.getByRole('button', { name: '编辑 葬送的芙莉莲' }));
    fireEvent.click(screen.getByRole('button', { name: '4月春番' }));
    fireEvent.change(screen.getByLabelText('观后感想'), {
      target: { value: '补完后决定二刷。' },
    });
    fireEvent.click(screen.getByRole('button', { name: '保存修改' }));

    logs = JSON.parse(screen.getByTestId('probe-logs').textContent || '[]') as AnnualWatchLogEntry[];
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      year: '2027',
      season: '4月春番',
      review: '补完后决定二刷。',
    });

    // 删除记录
    fireEvent.click(screen.getByRole('button', { name: '删除 葬送的芙莉莲' }));
    logs = JSON.parse(screen.getByTestId('probe-logs').textContent || '[]') as AnnualWatchLogEntry[];
    expect(logs).toHaveLength(0);
  });

  it('adds a new anime from BangumiSearchPicker into catalog.anime and handles nested Escape stack', async () => {
    seedData([]);
    const onClose = vi.fn();

    fetchMock.mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('api.bgm.tv/v0/search/subjects')) {
        return makeJsonResponse({
          data: [
            {
              id: 400602,
              name: 'BanG Dream! Ave Mujica',
              name_cn: '颂乐人偶',
              date: '2025-01-02',
              images: { common: 'https://lain.bgm.tv/pic/cover/c/ave.jpg' },
              summary: '乐队题材动画',
            },
          ],
        });
      }
      return makeJsonResponse({}, 404);
    });

    render(
      <AppProvider draftDebounceMs={10}>
        <AnnualWatchLogEditorModal open onClose={onClose} initialYear="2027" />
        <StoreProbe />
      </AppProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: '新增记录' }));
    fireEvent.click(screen.getByRole('button', { name: '从 Bangumi 搜索新番入库' }));

    // 第一次 Esc 仅收起 Bangumi 搜索面板，不关闭主弹窗
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByTestId('annual-watch-log-editor-modal')).toBeInTheDocument();

    // 再次打开并搜索入库
    fireEvent.click(screen.getByRole('button', { name: '从 Bangumi 搜索新番入库' }));
    const searchInput = screen.getByPlaceholderText('输入动画关键词搜索 Bangumi...');
    fireEvent.change(searchInput, { target: { value: '颂乐人偶' } });
    fireEvent.keyDown(searchInput, { key: 'Enter' });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /颂乐人偶/ })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /颂乐人偶/ }));

    await waitFor(() => {
      expect(screen.getByTestId('probe-anime-keys').textContent).toContain('anime-');
    });

    fireEvent.click(screen.getByRole('button', { name: '保存记录' }));
    const logs = JSON.parse(screen.getByTestId('probe-logs').textContent || '[]') as AnnualWatchLogEntry[];
    expect(logs).toHaveLength(1);
    expect(logs[0].animeId).toBeTruthy();

    // 第二次 Esc 关闭编辑弹窗
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('opens full review modal on click and closes cleanly on Escape and unmount', () => {
    const longReview = '这是一段很长的观后感想：' + '非常好！'.repeat(30);
    seedData([
      {
        id: 'log-review-1',
        year: '2027',
        season: '7月夏番',
        animeId: 'anime-a',
        tierId: 's-plus',
        review: longReview,
      },
    ]);

    const { unmount } = render(
      <AppProvider>
        <AnnualWatchLogCard />
      </AppProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: /葬送的芙莉莲/ }));
    const modal = screen.getByTestId('watch-log-detail-modal');
    expect(modal).toBeInTheDocument();
    expect(modal).toHaveTextContent(longReview);
    expect(document.body.style.overflow).toBe('hidden');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('watch-log-detail-modal')).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe('');

    // 重新打开后直接卸载，确保 body overflow 锁被释放
    fireEvent.click(screen.getByRole('button', { name: /葬送的芙莉莲/ }));
    expect(document.body.style.overflow).toBe('hidden');
    unmount();
    expect(document.body.style.overflow).toBe('');
  });
});
