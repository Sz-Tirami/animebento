import '@testing-library/jest-dom/vitest';
import { createElement } from 'react';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultRankingBoard, createFallbackData } from '../src/data/defaults';
import { AppProvider } from '../src/store/useAppStore';
import {
  STORAGE_NAMES,
  clearDraft,
  clearSandbox,
  getStorageKey,
  readDraft,
  readSandbox,
} from '../src/store/storage';
import { useRankingHistory } from '../src/hooks/useRankingHistory';
import { RankingBoardCard } from '../src/components/modules/RankingBoardCard';
import { RankingPoolImporter } from '../src/components/ranking/RankingPoolImporter';
import { RankingStudioModal } from '../src/components/ranking/RankingStudioModal';
import type { AnimeBentoData, RankingBoard } from '../src/types/schema';

function createFixtureData(allowVisitorSandbox = true): AnimeBentoData {
  const base = createFallbackData();
  const boardA: RankingBoard = createDefaultRankingBoard({
    id: 'board-a',
    title: '年度神作榜',
    subtitle: '个人最爱番剧从夯到拉',
    presetType: 'h2l',
  });
  boardA.items = {
    'item-frieren': {
      id: 'item-frieren',
      label: '葬送的芙莉莲',
      coverUrl: 'https://lain.bgm.tv/pic/cover/l/11/22/frieren.jpg',
      entityRef: { kind: 'anime', id: 'anime-frieren' },
      roast: '后劲极大的慢热神作',
    },
    'item-jojo': {
      id: 'item-jojo',
      label: 'JOJO',
      entityRef: { kind: 'anime', id: 'anime-jojo' },
      roast: '姿势艺术巅峰',
    },
    'item-pool': {
      id: 'item-pool',
      label: '命运石之门',
    },
  };
  boardA.tiers[0].itemIds = ['item-frieren'];
  boardA.tiers[1].itemIds = ['item-jojo'];
  boardA.poolItemIds = ['item-pool'];

  const boardB: RankingBoard = createDefaultRankingBoard({
    id: 'board-b',
    title: '角色厨力榜',
    subtitle: '本命排行第二张榜单',
    presetType: 'tier',
  });
  boardB.items = {
    'char-1': {
      id: 'char-1',
      label: '阿尼亚',
      roast: '哇库哇库！',
    },
  };
  boardB.tiers[0].itemIds = ['char-1'];

  return {
    ...base,
    catalog: {
      anime: {
        'anime-frieren': {
          id: 'anime-frieren',
          kind: 'anime',
          name: '葬送的芙莉莲',
          coverUrl: 'https://lain.bgm.tv/pic/cover/l/11/22/frieren.jpg',
        },
        'anime-jojo': {
          id: 'anime-jojo',
          kind: 'anime',
          name: 'JOJO',
        },
      },
      characters: {},
      voiceActors: {},
    },
    rankings: {
      activeBoardId: 'board-a',
      allowVisitorSandbox,
      boards: [boardA, boardB],
    },
  };
}

function mockFetchWithData(payload: AnimeBentoData) {
  return vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(JSON.stringify(payload), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  document.body.style.overflow = '';
  window.history.replaceState({}, '', '/');
});

afterEach(() => {
  cleanup();
  clearDraft();
  clearSandbox();
  vi.restoreAllMocks();
  document.body.style.overflow = '';
});

describe('useRankingHistory', () => {
  it('supports push, undo, redo, branch clearing, and reset', () => {
    const { result } = renderHook(() => useRankingHistory<number>(0));

    expect(result.current.present).toBe(0);
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(false);

    act(() => {
      result.current.push(1);
      result.current.push(2);
      result.current.push(3);
    });
    expect(result.current.present).toBe(3);
    expect(result.current.past).toEqual([0, 1, 2]);
    expect(result.current.canUndo).toBe(true);
    expect(result.current.canRedo).toBe(false);

    act(() => {
      result.current.undo();
    });
    expect(result.current.present).toBe(2);
    expect(result.current.future).toEqual([3]);
    expect(result.current.canRedo).toBe(true);

    act(() => {
      result.current.redo();
    });
    expect(result.current.present).toBe(3);
    expect(result.current.future).toEqual([]);

    act(() => {
      result.current.undo();
      result.current.push(99);
    });
    expect(result.current.present).toBe(99);
    expect(result.current.future).toEqual([]);
    expect(result.current.past).toEqual([0, 1, 2]);

    act(() => {
      result.current.reset(42);
    });
    expect(result.current.present).toBe(42);
    expect(result.current.past).toEqual([]);
    expect(result.current.future).toEqual([]);
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(false);
  });

  it('trims past stack at 50 steps by default', () => {
    const { result } = renderHook(() => useRankingHistory<number>(0));

    act(() => {
      for (let i = 1; i <= 65; i += 1) {
        result.current.push(i);
      }
    });

    expect(result.current.present).toBe(65);
    expect(result.current.past).toHaveLength(50);
    expect(result.current.past[0]).toBe(15);
    expect(result.current.past[49]).toBe(64);

    // 连续撤销 50 次应停在 15，再撤销不再变化
    act(() => {
      for (let i = 0; i < 55; i += 1) {
        result.current.undo();
      }
    });
    expect(result.current.present).toBe(15);
    expect(result.current.canUndo).toBe(false);
    expect(result.current.future).toHaveLength(50);
  });
});

describe('RankingStudioModal visitor sandbox isolation', () => {
  it('writes only to sandbox:v1 and never creates owner draft:v1', async () => {
    const data = createFixtureData(true);
    mockFetchWithData(data);
    const onClose = vi.fn();

    render(
      createElement(AppProvider, {
        draftDebounceMs: 10,
        children: createElement(RankingStudioModal, {
          open: true,
          mode: 'visitor',
          initialBoardId: 'board-a',
          onClose,
        }),
      }),
    );

    await waitFor(() => {
      expect(screen.getAllByText('命运石之门').length).toBeGreaterThan(0);
    });

    // 通过点击选中条目 → 一键归入「夯」档位（手机端双保险路径）
    fireEvent.click(screen.getAllByText('命运石之门')[0]);
    const quickBar = screen.getByRole('region', { name: '快捷归入档位栏' });
    fireEvent.click(within(quickBar).getByRole('button', { name: '→ 夯' }));

    // 等待自动写入 sandbox:v1，且确认未写入 draft:v1
    await waitFor(() => {
      const sandbox = readSandbox<{ version: number; board: RankingBoard }>();
      expect(sandbox).not.toBeNull();
      expect(sandbox?.board.tiers[0].itemIds).toContain('item-pool');
    });

    // 留出时间确认防抖草稿也没有被写入
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(localStorage.getItem(getStorageKey(STORAGE_NAMES.sandbox))).not.toBeNull();
    expect(localStorage.getItem(getStorageKey(STORAGE_NAMES.draft))).toBeNull();
    expect(readDraft()).toBeNull();

    // 重置沙盒应清除 sandbox:v1
    fireEvent.click(screen.getByRole('button', { name: '重置沙盒' }));
    await waitFor(() => {
      expect(localStorage.getItem(getStorageKey(STORAGE_NAMES.sandbox))).toBeNull();
    });
    expect(readDraft()).toBeNull();
  });

  it('closes only the roast editor on Escape without closing the modal', async () => {
    const data = createFixtureData(true);
    mockFetchWithData(data);
    const onClose = vi.fn();

    render(
      createElement(AppProvider, {
        children: createElement(RankingStudioModal, {
          open: true,
          mode: 'visitor',
          initialBoardId: 'board-a',
          onClose,
        }),
      }),
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '编辑 葬送的芙莉莲 的锐评' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: '编辑 葬送的芙莉莲 的锐评' }));
    const roastInput = screen.getByPlaceholderText('写一句犀利短评或梗评（留空清除）');
    expect(roastInput).toBeInTheDocument();

    fireEvent.keyDown(roastInput, { key: 'Escape' });

    expect(screen.queryByRole('region', { name: '编辑单条锐评' })).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByTestId('ranking-studio-modal')).toBeInTheDocument();

    // 退出锐评编辑态后，再次按 Escape 应正常关闭弹窗
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('falls back safely when sandbox:v1 JSON has corrupted tiers or items', async () => {
    const data = createFixtureData(true);
    vi.spyOn(globalThis, 'fetch').mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify(data), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );

    // 构造缺少 itemIds 数组、非法 tier/pool 元素或非法 items 值的损坏沙盒快照
    const sandboxKey = getStorageKey(STORAGE_NAMES.sandbox);
    const corruptedCases = [
      {
        version: 1,
        sourceBoardId: 'board-a',
        board: {
          id: 'board-bad-tier',
          title: '损坏档位榜',
          presetType: 'h2l',
          tiers: [{ id: 't1', label: '夯', color: '#E11D48' }], // 缺少 itemIds 数组
          poolItemIds: [],
          items: {},
        },
      },
      {
        version: 1,
        sourceBoardId: 'board-a',
        board: {
          id: 'board-bad-tier-item',
          title: '损坏档位条目ID榜',
          presetType: 'h2l',
          tiers: [{ id: 't1', label: '夯', color: '#E11D48', itemIds: [123] }],
          poolItemIds: [],
          items: {},
        },
      },
      {
        version: 1,
        sourceBoardId: 'board-a',
        board: {
          id: 'board-bad-pool',
          title: '损坏待排池榜',
          presetType: 'h2l',
          tiers: [{ id: 't1', label: '夯', color: '#E11D48', itemIds: [] }],
          poolItemIds: [null],
          items: {},
        },
      },
      {
        version: 1,
        sourceBoardId: 'board-a',
        board: {
          id: 'board-bad-item',
          title: '损坏条目对象榜',
          presetType: 'h2l',
          tiers: [{ id: 't1', label: '夯', color: '#E11D48', itemIds: ['x'] }],
          poolItemIds: [],
          items: { x: { id: 'x' } }, // 缺少 label 字符串
        },
      },
    ];

    for (const payload of corruptedCases) {
      localStorage.setItem(sandboxKey, JSON.stringify(payload));
      const { unmount } = render(
        createElement(AppProvider, {
          children: createElement(RankingStudioModal, {
            open: true,
            mode: 'visitor',
            initialBoardId: 'board-a',
            onClose: vi.fn(),
          }),
        }),
      );

      await waitFor(() => {
        expect(screen.getAllByText('葬送的芙莉莲').length).toBeGreaterThan(0);
      });
      expect(screen.getAllByText('命运石之门').length).toBeGreaterThan(0);
      unmount();
    }
  });

  it('ignores sandbox:v1 when sourceBoardId does not match the active board', async () => {
    const data = createFixtureData(true);
    vi.spyOn(globalThis, 'fetch').mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify(data), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );

    const sandboxKey = getStorageKey(STORAGE_NAMES.sandbox);
    localStorage.setItem(
      sandboxKey,
      JSON.stringify({
        version: 1,
        sourceBoardId: 'board-b',
        board: {
          id: 'board-b',
          title: '来自B榜的沙盒草稿',
          presetType: 'tier',
          tiers: [{ id: 's', label: 'S', color: '#F59E0B', itemIds: ['char-1'] }],
          poolItemIds: [],
          items: { 'char-1': { id: 'char-1', label: '阿尼亚' } },
        },
        updatedAt: '2026-01-01T00:00:00.000Z',
      }),
    );

    const { unmount } = render(
      createElement(AppProvider, {
        children: createElement(RankingStudioModal, {
          open: true,
          mode: 'visitor',
          initialBoardId: 'board-a',
          onClose: vi.fn(),
        }),
      }),
    );

    await waitFor(() => {
      expect(screen.getAllByText('葬送的芙莉莲').length).toBeGreaterThan(0);
    });
    expect(screen.queryByText('阿尼亚')).not.toBeInTheDocument();
    unmount();

    // 兼容无 sourceBoardId 的旧草稿仍可正常恢复
    localStorage.setItem(
      sandboxKey,
      JSON.stringify({
        version: 1,
        board: {
          id: 'board-legacy',
          title: '无来源旧沙盒草稿',
          presetType: 'h2l',
          tiers: [{ id: 'hang', label: '夯', color: '#E11D48', itemIds: ['legacy-1'] }],
          poolItemIds: [],
          items: { 'legacy-1': { id: 'legacy-1', label: '旧草稿条目' } },
        },
        updatedAt: '2026-01-01T00:00:00.000Z',
      }),
    );

    render(
      createElement(AppProvider, {
        children: createElement(RankingStudioModal, {
          open: true,
          mode: 'visitor',
          initialBoardId: 'board-a',
          onClose: vi.fn(),
        }),
      }),
    );

    await waitFor(() => {
      expect(screen.getAllByText('旧草稿条目').length).toBeGreaterThan(0);
    });
  });
});

describe('RankingBoardCard', () => {
  it('switches boards, shows roast modal on click, and toggles visitor sandbox entry', async () => {
    const data = createFixtureData(true);
    mockFetchWithData(data);

    render(
      createElement(AppProvider, {
        children: createElement(RankingBoardCard),
      }),
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: '年度神作榜' })).toBeInTheDocument();
    });

    // 展示「我也要排一份」入口，非编辑态不显示「管理 / 编辑榜单」
    expect(screen.getByRole('button', { name: '我也要排一份' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '管理 / 编辑榜单' })).not.toBeInTheDocument();

    // 点击条目弹出单条锐评弹窗
    fireEvent.click(screen.getByRole('button', { name: /葬送的芙莉莲/ }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('后劲极大的慢热神作')).toBeInTheDocument();
    expect(within(dialog).getByText('档位：夯')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // 多榜单 Tab 切换
    const tabB = screen.getByRole('tab', { name: '角色厨力榜' });
    fireEvent.click(tabB);
    expect(tabB).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('heading', { name: '角色厨力榜' })).toBeInTheDocument();
    expect(screen.getByText('阿尼亚')).toBeInTheDocument();

    // 点击「我也要排一份」打开访客沙盒模态框
    fireEvent.click(screen.getByRole('button', { name: '我也要排一份' }));
    await waitFor(() => {
      expect(screen.getByTestId('ranking-studio-modal')).toBeInTheDocument();
    });
    expect(screen.getByText(/访客沙盒试玩/)).toBeInTheDocument();
  });

  it('hides visitor sandbox button when allowVisitorSandbox is false', async () => {
    const data = createFixtureData(false);
    mockFetchWithData(data);

    render(
      createElement(AppProvider, {
        children: createElement(RankingBoardCard),
      }),
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: '年度神作榜' })).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: '我也要排一份' })).not.toBeInTheDocument();
  });

  it('shows owner edit button in edit mode', async () => {
    const data = createFixtureData(true);
    mockFetchWithData(data);
    window.history.replaceState({}, '', '/?edit=1');

    render(
      createElement(AppProvider, {
        children: createElement(RankingBoardCard),
      }),
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '管理 / 编辑榜单' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: '管理 / 编辑榜单' }));
    await waitFor(() => {
      expect(screen.getByTestId('ranking-studio-modal')).toBeInTheDocument();
    });
    expect(screen.getByText(/站长编辑模式/)).toBeInTheDocument();
  });
});

describe('RankingPoolImporter tag filter and select-all', () => {
  it('filters catalog anime by genre tag and selects all filtered unimported items', () => {
    const onImportItems = vi.fn();
    render(
      createElement(RankingPoolImporter, {
        catalog: {
          anime: {
            a1: { id: 'a1', kind: 'anime', name: '孤独摇滚！', tags: ['乐队', '日常'] },
            a2: { id: 'a2', kind: 'anime', name: '轻音少女', tags: ['乐队', '校园'] },
            a3: { id: 'a3', kind: 'anime', name: '命运石之门', tags: ['科幻', '悬疑'] },
            a4: { id: 'a4', kind: 'anime', name: 'BanG Dream!', tags: ['乐队'] },
          },
          characters: {
            c1: { id: 'c1', kind: 'character', name: '后藤一里' },
          },
          voiceActors: {},
        },
        existingEntityRefs: [{ kind: 'anime', id: 'a4' }],
        onImportItems,
      }),
    );

    const tagGroup = screen.getByRole('group', { name: '按题材标签筛选' });
    fireEvent.click(within(tagGroup).getByRole('button', { name: '乐队' }));

    // 只显示带「乐队」标签的 3 部番剧，排除「命运石之门」和角色
    expect(screen.getByText('共 3 项匹配')).toBeInTheDocument();
    expect(screen.queryByText('命运石之门')).not.toBeInTheDocument();
    expect(screen.queryByText('后藤一里')).not.toBeInTheDocument();

    // 全选当前筛选结果（排除已在榜的 BanG Dream!）
    fireEvent.click(screen.getByRole('button', { name: '全选当前筛选结果' }));
    fireEvent.click(screen.getByRole('button', { name: '导入所选 (2)' }));

    expect(onImportItems).toHaveBeenCalledTimes(1);
    const imported = onImportItems.mock.calls[0][0] as Array<{ label: string; entityRef?: { id: string } }>;
    expect(imported.map((item) => item.entityRef?.id).sort()).toEqual(['a1', 'a2']);
  });
});
