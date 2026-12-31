import '@testing-library/jest-dom/vitest';
import type { DragEndEvent } from '@dnd-kit/core';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const dndCapture = vi.hoisted(() => ({
  onDragEnd: null as ((event: DragEndEvent) => void) | null,
}));

vi.mock('@dnd-kit/core', async () => {
  const actual = await vi.importActual<typeof import('@dnd-kit/core')>('@dnd-kit/core');
  return {
    ...actual,
    DndContext: (props: ComponentProps<typeof actual.DndContext>) => {
      dndCapture.onDragEnd = props.onDragEnd ?? null;
      return <actual.DndContext {...props} />;
    },
  };
});
import { createFallbackData } from '../src/data/defaults';
import { AppProvider, useAppStore } from '../src/store/useAppStore';
import { clearDraft } from '../src/store/storage';
import type { AnimeBentoData, RankingItem } from '../src/types/schema';
import { AnimeTierWallCard } from '../src/components/modules/AnimeTierWallCard';
import { CharacterWallCard } from '../src/components/modules/CharacterWallCard';
import { RankingPoolImporter } from '../src/components/ranking/RankingPoolImporter';

function createDndFixture(): AnimeBentoData {
  const base = createFallbackData();
  return {
    ...base,
    catalog: {
      anime: {
        'a-frieren': {
          id: 'a-frieren',
          kind: 'anime',
          name: '葬送的芙莉莲',
          tags: ['奇幻'],
          mediaFormat: 'TV',
        },
        'a-bocchi': {
          id: 'a-bocchi',
          kind: 'anime',
          name: '孤独摇滚！',
          tags: ['乐队'],
          mediaFormat: 'TV',
        },
      },
      characters: {
        'c-frieren': {
          id: 'c-frieren',
          kind: 'character',
          name: '芙莉莲',
          sourceWork: '葬送的芙莉莲',
        },
        'c-anya': {
          id: 'c-anya',
          kind: 'character',
          name: '阿尼亚',
          sourceWork: '间谍过家家',
        },
      },
      voiceActors: {},
    },
    animeTierWall: {
      defaultView: 'poster',
      watchingBadgeLabel: '在看',
      tiers: [
        {
          id: 'tier-s-plus',
          label: 'S++',
          color: '#e11d48',
          entries: [
            { animeId: 'a-frieren', remark: '第一季', review: '细腻温柔' },
            { animeId: 'a-bocchi', remark: '全集', review: '社恐乐队神作' },
          ],
        },
        {
          id: 'tier-s',
          label: 'S',
          color: '#f59e0b',
          entries: [],
        },
      ],
    },
    characterWall: {
      displayStyle: 'card',
      sections: [
        {
          id: 'sec-s-plus',
          label: 'S++',
          color: '#e11d48',
          entries: [{ characterId: 'c-frieren', comment: '慢热精灵' }],
        },
        {
          id: 'sec-daughter',
          label: '女儿',
          color: '#f97316',
          warmStyle: true,
          entries: [],
        },
      ],
    },
  };
}

function mockDataFetch(payload: AnimeBentoData) {
  return vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(JSON.stringify(payload), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
}

function StateHarness() {
  const { data, setEditMode, moveAnimeEntry, moveCharacterEntry } = useAppStore();
  return (
    <div>
      <button type="button" onClick={() => setEditMode(true)}>
        进入编辑态
      </button>
      <button
        type="button"
        onClick={() => moveAnimeEntry('a-frieren', 'tier-s-plus', 'tier-s', 0)}
      >
        直接调用移档
      </button>
      <button
        type="button"
        onClick={() => moveCharacterEntry('c-frieren', 'sec-s-plus', 'sec-daughter', 0)}
      >
        直接调用移区
      </button>
      <pre data-testid="tiers-json">{JSON.stringify(data.animeTierWall.tiers)}</pre>
      <pre data-testid="sections-json">{JSON.stringify(data.characterWall.sections)}</pre>
    </div>
  );
}

beforeEach(() => {
  dndCapture.onDragEnd = null;
  localStorage.clear();
  sessionStorage.clear();
  document.body.style.overflow = '';
});

afterEach(() => {
  cleanup();
  clearDraft();
  vi.restoreAllMocks();
  document.body.style.overflow = '';
});

describe('AnimeTierWallCard edit-mode cross-tier move & filter hint', () => {
  it('shows empty dropzone & quick-move preserving remark/review without duplicates', async () => {
    mockDataFetch(createDndFixture());

    render(
      <AppProvider>
        <StateHarness />
        <AnimeTierWallCard />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(document.querySelector('[data-anime-card="a-frieren"]')).not.toBeNull();
    });

    // 展示态不显示空档位
    expect(document.querySelector('[data-tier-dropzone="tier-s"]')).toBeNull();

    // 进入编辑态：空档位显示为投放区
    fireEvent.click(screen.getByRole('button', { name: '进入编辑态' }));
    expect(document.querySelector('[data-tier-dropzone="tier-s"]')).not.toBeNull();
    expect(screen.getByText('拖放番剧到此档位')).toBeInTheDocument();

    // 普通点击卡片仍打开详情弹窗
    fireEvent.click(screen.getByRole('button', { name: /葬送的芙莉莲/ }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '关闭弹窗' }));

    // M2：显式拖拽手柄存在且带 touch-action: none；主体按钮未绑定 dnd-kit role/listeners
    const frierenCard = document.querySelector('[data-anime-card="a-frieren"]') as HTMLElement;
    const dragHandle = within(frierenCard).getByRole('button', { name: '拖拽排序' });
    expect(dragHandle).toBeInTheDocument();
    expect(dragHandle.style.touchAction).toBe('none');
    const cardBtn = within(frierenCard).getByRole('button', { name: /葬送的芙莉莲/ });
    expect(cardBtn).not.toHaveAttribute('aria-roledescription', 'sortable');
    // 聚焦主体按 Enter 可正常打开详情弹窗
    cardBtn.focus();
    fireEvent.keyDown(cardBtn, { key: 'Enter', code: 'Enter' });
    fireEvent.click(cardBtn);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '关闭弹窗' }));

    // 手机端快速移档：把芙莉莲从 S++ 移到 S
    const quickSelect = screen.getByLabelText('快速移档 葬送的芙莉莲');
    fireEvent.change(quickSelect, { target: { value: 'tier-s' } });

    const tiers = JSON.parse(screen.getByTestId('tiers-json').textContent ?? '[]');
    const tierSPlus = tiers.find((t: { id: string }) => t.id === 'tier-s-plus');
    const tierS = tiers.find((t: { id: string }) => t.id === 'tier-s');
    expect(tierSPlus.entries.map((e: { animeId: string }) => e.animeId)).toEqual(['a-bocchi']);
    expect(tierS.entries).toEqual([
      { animeId: 'a-frieren', remark: '第一季', review: '细腻温柔' },
    ]);

    // 筛选时显示「清空筛选后可拖拽排序」提示
    fireEvent.click(
      within(screen.getByRole('group', { name: '题材标签筛选' })).getByRole('button', {
        name: /乐队/,
      }),
    );
    const hint = screen.getByTestId('tier-dnd-filter-hint');
    expect(hint).toHaveTextContent('清空筛选后可拖拽排序');
    fireEvent.click(within(hint).getByRole('button', { name: '清空筛选' }));
    expect(screen.queryByTestId('tier-dnd-filter-hint')).not.toBeInTheDocument();
  });

  it('moves anime across tiers when DndContext onDragEnd fires onto empty tier or target card', async () => {
    const fixture = createDndFixture();
    fixture.animeTierWall.tiers[1].entries.push({ animeId: 'a-existing', remark: '已有' });
    fixture.catalog.anime['a-existing'] = {
      id: 'a-existing',
      kind: 'anime',
      name: '冰菓',
      tags: ['推理'],
      mediaFormat: 'TV',
    };
    mockDataFetch(fixture);

    render(
      <AppProvider>
        <StateHarness />
        <AnimeTierWallCard />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(document.querySelector('[data-anime-card="a-frieren"]')).not.toBeNull();
    });

    fireEvent.click(screen.getByRole('button', { name: '进入编辑态' }));
    await waitFor(() => {
      expect(dndCapture.onDragEnd).toBeTypeOf('function');
    });

    // 跨档拖到目标卡片位置（S++ 的 a-frieren -> S 档 a-existing 的位置）
    act(() => {
      dndCapture.onDragEnd?.({
        active: {
          id: 'a-frieren',
          data: { current: { type: 'anime', animeId: 'a-frieren', tierId: 'tier-s-plus' } },
        },
        over: {
          id: 'a-existing',
          data: { current: { type: 'anime', animeId: 'a-existing', tierId: 'tier-s' } },
        },
      } as unknown as DragEndEvent);
    });

    let tiers = JSON.parse(screen.getByTestId('tiers-json').textContent ?? '[]');
    expect(tiers[0].entries.map((e: { animeId: string }) => e.animeId)).toEqual(['a-bocchi']);
    expect(tiers[1].entries.map((e: { animeId: string }) => e.animeId)).toEqual([
      'a-frieren',
      'a-existing',
    ]);
    expect(tiers[1].entries[0]).toEqual({
      animeId: 'a-frieren',
      remark: '第一季',
      review: '细腻温柔',
    });

    // 跨档拖到档位投放区容器（S++ 的 a-bocchi -> S 档容器末尾）
    act(() => {
      dndCapture.onDragEnd?.({
        active: {
          id: 'a-bocchi',
          data: { current: { type: 'anime', animeId: 'a-bocchi', tierId: 'tier-s-plus' } },
        },
        over: {
          id: 'tier-dropzone-tier-s',
          data: { current: { type: 'tier', tierId: 'tier-s' } },
        },
      } as unknown as DragEndEvent);
    });

    tiers = JSON.parse(screen.getByTestId('tiers-json').textContent ?? '[]');
    expect(tiers[0].entries).toEqual([]);
    expect(tiers[1].entries.map((e: { animeId: string }) => e.animeId)).toEqual([
      'a-frieren',
      'a-existing',
      'a-bocchi',
    ]);
  });

  it('prevents duplicate animeId when moveAnimeEntry moves across tiers', async () => {
    const fixture = createDndFixture();
    // 故意在目标档位放入同 ID，验证 moveAnimeEntry 去重并保留源条目 remark/review
    fixture.animeTierWall.tiers[1].entries.push({ animeId: 'a-frieren', remark: '旧备注' });
    mockDataFetch(fixture);

    render(
      <AppProvider>
        <StateHarness />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('tiers-json').textContent).toContain('a-frieren');
    });

    fireEvent.click(screen.getByRole('button', { name: '直接调用移档' }));
    const tiers = JSON.parse(screen.getByTestId('tiers-json').textContent ?? '[]');
    expect(tiers[0].entries.some((e: { animeId: string }) => e.animeId === 'a-frieren')).toBe(false);
    expect(tiers[1].entries).toEqual([
      { animeId: 'a-frieren', remark: '第一季', review: '细腻温柔' },
    ]);
  });
});

describe('CharacterWallCard edit-mode cross-section move', () => {
  it('shows empty dropzone and moves character preserving comment', async () => {
    mockDataFetch(createDndFixture());

    render(
      <AppProvider>
        <StateHarness />
        <CharacterWallCard />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(document.querySelector('[data-character-card="c-frieren"]')).not.toBeNull();
    });

    // 展示态隐藏空分区
    expect(document.querySelector('[data-section-dropzone="sec-daughter"]')).toBeNull();

    // 编辑态显示空分区投放区
    fireEvent.click(screen.getByRole('button', { name: '进入编辑态' }));
    expect(document.querySelector('[data-section-dropzone="sec-daughter"]')).not.toBeNull();
    expect(screen.getByText('拖放角色到此分区')).toBeInTheDocument();

    // 快速移区：把芙莉莲移到「女儿」区
    fireEvent.change(screen.getByLabelText('快速移区 芙莉莲'), {
      target: { value: 'sec-daughter' },
    });

    const sections = JSON.parse(screen.getByTestId('sections-json').textContent ?? '[]');
    expect(sections[0].entries).toEqual([]);
    expect(sections[1].entries).toEqual([{ characterId: 'c-frieren', comment: '慢热精灵' }]);
  });
});

describe('RankingPoolImporter hidden selection pruning', () => {
  it('prunes hidden checked items when switching kind, tag, or search query', () => {
    const fixture = createDndFixture();
    const onImportItems = vi.fn<(items: RankingItem[]) => void>();

    render(<RankingPoolImporter catalog={fixture.catalog} onImportItems={onImportItems} />);

    // 先勾选番剧「葬送的芙莉莲」与角色「阿尼亚」
    fireEvent.click(screen.getAllByRole('checkbox', { name: /葬送的芙莉莲/ })[0]);
    fireEvent.click(screen.getByRole('checkbox', { name: /阿尼亚/ }));
    expect(screen.getByRole('button', { name: /导入所选 \(2\)/ })).toBeInTheDocument();

    // 切换到「番剧」类型 -> 隐藏的角色「阿尼亚」应自动从已选移除
    fireEvent.click(screen.getByRole('button', { name: '番剧' }));
    expect(screen.getByRole('button', { name: /导入所选 \(1\)/ })).toBeInTheDocument();

    // 切换到题材标签「乐队」 -> 隐藏的「葬送的芙莉莲」也自动移除
    fireEvent.click(
      within(screen.getByRole('group', { name: '按题材标签筛选' })).getByRole('button', {
        name: '乐队',
      }),
    );
    expect(screen.getByRole('button', { name: /导入所选 \(0\)/ })).toBeDisabled();

    // 再切回「全部」，之前被移除的勾选项不应复活
    fireEvent.click(
      within(screen.getByRole('group', { name: '按题材标签筛选' })).getByRole('button', {
        name: '全部',
      }),
    );
    expect(screen.getByRole('button', { name: /导入所选 \(0\)/ })).toBeDisabled();

    // 勾选「孤独摇滚！」，再输入搜索词「葬送」 -> 「孤独摇滚！」应被移除
    fireEvent.click(screen.getByRole('checkbox', { name: /孤独摇滚！/ }));
    expect(screen.getByRole('button', { name: /导入所选 \(1\)/ })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('筛选个人实体库'), { target: { value: '葬送' } });
    expect(screen.getByRole('button', { name: /导入所选 \(0\)/ })).toBeDisabled();

    // 勾选可见项「葬送的芙莉莲」并导入，仅导入这 1 项
    fireEvent.click(screen.getAllByRole('checkbox', { name: /葬送的芙莉莲/ })[0]);
    fireEvent.click(screen.getByRole('button', { name: /导入所选 \(1\)/ }));
    expect(onImportItems).toHaveBeenCalledTimes(1);
    expect(onImportItems.mock.calls[0][0].map((item) => item.label)).toEqual(['葬送的芙莉莲']);
  });
});
