import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFallbackData } from '../src/data/defaults';
import { AppProvider, useAppStore } from '../src/store/useAppStore';
import { clearDraft } from '../src/store/storage';
import type { AnimeBentoData } from '../src/types/schema';
import { AnimeTierWallCard } from '../src/components/modules/AnimeTierWallCard';

function createV13Fixture(): AnimeBentoData {
  const base = createFallbackData();
  return {
    ...base,
    catalog: {
      anime: {
        'a-no-year-1': {
          id: 'a-no-year-1',
          kind: 'anime',
          name: '无年份甲',
          mediaFormat: 'TV',
          tags: ['奇幻'],
        },
        'a-2023-a': {
          id: 'a-2023-a',
          kind: 'anime',
          name: '葬送的芙莉莲',
          year: 2023,
          mediaFormat: 'TV',
          tags: ['奇幻'],
        },
        'a-2023-b': {
          id: 'a-2023-b',
          kind: 'anime',
          name: '迷宫饭',
          year: 2023,
          mediaFormat: 'TV',
          tags: ['奇幻'],
        },
        'a-2019': {
          id: 'a-2019',
          kind: 'anime',
          name: '灵能百分百',
          year: 2019,
          mediaFormat: 'TV',
          tags: ['热血'],
        },
        'a-2024': {
          id: 'a-2024',
          kind: 'anime',
          name: '败犬女主太多了！',
          year: 2024,
          mediaFormat: 'TV',
          tags: ['奇幻'],
        },
        'a-no-year-2': {
          id: 'a-no-year-2',
          kind: 'anime',
          name: '无年份乙',
          mediaFormat: 'TV',
          tags: ['奇幻'],
        },
        'a-s-2026': {
          id: 'a-s-2026',
          kind: 'anime',
          name: '阿基拉',
          year: 2026,
          mediaFormat: '剧场版',
          tags: ['科幻'],
        },
        'a-s-2010': {
          id: 'a-s-2010',
          kind: 'anime',
          name: '命运石之门',
          year: 2010,
          mediaFormat: 'TV',
          tags: ['科幻'],
        },
      },
      characters: {},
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
            { animeId: 'a-no-year-1', review: '   ' },
            {
              animeId: 'a-2023-a',
              review: '慢热却后劲十足的旅程，每一话都像温柔的告别信',
            },
            { animeId: 'a-2023-b' },
            { animeId: 'a-2019', review: '情感爆发极致的青春群像' },
            { animeId: 'a-2024', review: '轻喜剧节奏与作画都超稳' },
            { animeId: 'a-no-year-2' },
          ],
        },
        {
          id: 'tier-s',
          label: 'S',
          color: '#f59e0b',
          entries: [
            { animeId: 'a-s-2026', review: '画风炸裂' },
            { animeId: 'a-s-2010' },
          ],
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

function getTierCardIds(tierId: string): string[] {
  const tierEl = document.querySelector(`[data-tier="${tierId}"]`);
  if (!tierEl) return [];
  return Array.from(tierEl.querySelectorAll('[data-anime-card]')).map(
    (el) => el.getAttribute('data-anime-card') ?? '',
  );
}

function EditHarness() {
  const { setEditMode, data } = useAppStore();
  return (
    <div>
      <button type="button" onClick={() => setEditMode(true)}>
        进入编辑态
      </button>
      <pre data-testid="tier-order-json">
        {JSON.stringify(
          data.animeTierWall.tiers.map((t) => ({
            id: t.id,
            ids: t.entries.map((e) => e.animeId),
          })),
        )}
      </pre>
    </div>
  );
}

beforeEach(() => {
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

describe('AnimeTierWallCard v1.3 features (M19)', () => {
  it('exposes review excerpts with full title in both poster and compact views without empty placeholders', async () => {
    mockDataFetch(createV13Fixture());

    render(
      <AppProvider>
        <AnimeTierWallCard />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(document.querySelector('[data-anime-card="a-2023-a"]')).not.toBeNull();
    });

    const fullReview = '慢热却后劲十足的旅程，每一话都像温柔的告别信';

    // 海报墙
    const frierenPoster = document.querySelector('[data-anime-card="a-2023-a"]') as HTMLElement;
    const posterExcerpt = frierenPoster.querySelector('[data-review-excerpt]');
    expect(posterExcerpt).toHaveTextContent(fullReview);
    expect(posterExcerpt).toHaveAttribute('title', fullReview);

    // 无短评与纯空白短评均不渲染占位框
    expect(
      document.querySelector('[data-anime-card="a-2023-b"] [data-review-excerpt]'),
    ).toBeNull();
    expect(
      document.querySelector('[data-anime-card="a-no-year-1"] [data-review-excerpt]'),
    ).toBeNull();

    // 切换到紧凑文字墙
    fireEvent.click(screen.getByRole('button', { name: '紧凑文字墙' }));
    const frierenPill = document.querySelector('[data-anime-card="a-2023-a"]') as HTMLElement;
    const pillExcerpt = frierenPill.querySelector('[data-review-excerpt]');
    expect(pillExcerpt).toHaveTextContent(fullReview);
    expect(pillExcerpt).toHaveAttribute('title', fullReview);
    expect(
      document.querySelector('[data-anime-card="a-2023-b"] [data-review-excerpt]'),
    ).toBeNull();
    expect(
      document.querySelector('[data-anime-card="a-no-year-1"] [data-review-excerpt]'),
    ).toBeNull();
  });

  it('filters entries with "只看有短评" and composes with tag filter and search query', async () => {
    mockDataFetch(createV13Fixture());

    render(
      <AppProvider>
        <AnimeTierWallCard />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(document.querySelector('[data-anime-card="a-2023-a"]')).not.toBeNull();
    });

    // 开启「只看有短评」：仅保留真正有非空短评的条目
    const reviewToggle = screen.getByRole('button', { name: '只看有短评' });
    fireEvent.click(reviewToggle);
    expect(reviewToggle).toHaveAttribute('aria-pressed', 'true');
    expect(getTierCardIds('tier-s-plus')).toEqual(['a-2023-a', 'a-2019', 'a-2024']);
    expect(getTierCardIds('tier-s')).toEqual(['a-s-2026']);

    // 叠加题材「奇幻」
    fireEvent.click(
      within(screen.getByRole('group', { name: '题材标签筛选' })).getByRole('button', {
        name: /奇幻/,
      }),
    );
    expect(getTierCardIds('tier-s-plus')).toEqual(['a-2023-a', 'a-2024']);
    expect(getTierCardIds('tier-s')).toEqual([]);

    // 再叠加搜索关键词「芙莉莲」
    fireEvent.change(screen.getByLabelText('搜索番剧'), { target: { value: '芙莉莲' } });
    expect(getTierCardIds('tier-s-plus')).toEqual(['a-2023-a']);
  });

  it('toggles year badges cleanly in both poster and compact views without rendering missing years', async () => {
    mockDataFetch(createV13Fixture());

    render(
      <AppProvider>
        <AnimeTierWallCard />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(document.querySelector('[data-anime-card="a-2023-a"]')).not.toBeNull();
    });

    // 默认隐藏年份
    expect(document.querySelectorAll('[data-badge="year"]')).toHaveLength(0);

    // 开启「显示年份」
    const yearToggle = screen.getByRole('button', { name: '显示年份' });
    fireEvent.click(yearToggle);
    expect(yearToggle).toHaveAttribute('aria-pressed', 'true');

    // 海报墙：有年份展示，无年份不渲染空占位或乱码
    expect(document.querySelector('[data-anime-card="a-2023-a"] [data-badge="year"]')).toHaveTextContent('2023');
    expect(document.querySelector('[data-anime-card="a-2024"] [data-badge="year"]')).toHaveTextContent('2024');
    expect(document.querySelector('[data-anime-card="a-no-year-1"] [data-badge="year"]')).toBeNull();
    expect(document.querySelector('[data-anime-card="a-no-year-1"]')).not.toHaveTextContent('NaN');

    // 紧凑文字墙同样正确显隐
    fireEvent.click(screen.getByRole('button', { name: '紧凑文字墙' }));
    expect(document.querySelector('[data-anime-card="a-2019"] [data-badge="year"]')).toHaveTextContent('2019');
    expect(document.querySelector('[data-anime-card="a-no-year-2"] [data-badge="year"]')).toBeNull();

    // 再次关闭隐藏
    fireEvent.click(yearToggle);
    expect(document.querySelectorAll('[data-badge="year"]')).toHaveLength(0);
  });

  it('sorts strictly within each tier (missing years last, stable tie-break, zh-Hans-CN) and pauses drag in edit mode', async () => {
    mockDataFetch(createV13Fixture());

    render(
      <AppProvider>
        <EditHarness />
        <AnimeTierWallCard />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(document.querySelector('[data-anime-card="a-2023-a"]')).not.toBeNull();
    });

    fireEvent.click(screen.getByRole('button', { name: '进入编辑态' }));
    const initialStoreOrder = screen.getByTestId('tier-order-json').textContent;

    // 默认手动：可拖拽
    expect(screen.queryByTestId('tier-dnd-filter-hint')).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: '拖拽排序' }).length).toBeGreaterThan(0);

    const sortSelect = screen.getByLabelText('分级内排序');

    // 年份新→旧：缺年份排最后，同为 2023 保持 a-2023-a 在 a-2023-b 前，且不跨档位混合
    fireEvent.change(sortSelect, { target: { value: 'year-desc' } });
    expect(getTierCardIds('tier-s-plus')).toEqual([
      'a-2024',
      'a-2023-a',
      'a-2023-b',
      'a-2019',
      'a-no-year-1',
      'a-no-year-2',
    ]);
    expect(getTierCardIds('tier-s')).toEqual(['a-s-2026', 'a-s-2010']);

    // 暂停拖拽并展示中文提示
    expect(screen.queryAllByRole('button', { name: '拖拽排序' })).toHaveLength(0);
    const sortHint = screen.getByTestId('tier-dnd-filter-hint');
    expect(sortHint).toHaveTextContent('切回默认排序后可拖拽排序');

    // 叠加筛选后提示同时包含默认排序与清空筛选
    fireEvent.click(screen.getByRole('button', { name: '只看有短评' }));
    expect(screen.getByTestId('tier-dnd-filter-hint')).toHaveTextContent(
      '切回默认排序并清空筛选后可拖拽排序',
    );
    fireEvent.click(screen.getByRole('button', { name: '清空筛选' }));

    // 年份旧→新：缺年份依旧排最后，2023 维持相对顺序
    fireEvent.change(sortSelect, { target: { value: 'year-asc' } });
    expect(getTierCardIds('tier-s-plus')).toEqual([
      'a-2019',
      'a-2023-a',
      'a-2023-b',
      'a-2024',
      'a-no-year-1',
      'a-no-year-2',
    ]);
    expect(getTierCardIds('tier-s')).toEqual(['a-s-2010', 'a-s-2026']);

    // 名称 A-Z：按 zh-Hans-CN 排序且不跨分级
    fireEvent.change(sortSelect, { target: { value: 'name-asc' } });
    const expectedSPlusByName = [
      { id: 'a-no-year-1', name: '无年份甲' },
      { id: 'a-2023-a', name: '葬送的芙莉莲' },
      { id: 'a-2023-b', name: '迷宫饭' },
      { id: 'a-2019', name: '灵能百分百' },
      { id: 'a-2024', name: '败犬女主太多了！' },
      { id: 'a-no-year-2', name: '无年份乙' },
    ]
      .sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'))
      .map((item) => item.id);
    expect(getTierCardIds('tier-s-plus')).toEqual(expectedSPlusByName);
    expect(getTierCardIds('tier-s')).toEqual(['a-s-2026', 'a-s-2010']);

    // 点击「恢复默认排序」后恢复原序与拖拽手柄，且底层 data 顺序始终未被污染
    fireEvent.click(within(screen.getByTestId('tier-dnd-filter-hint')).getByRole('button', { name: '恢复默认排序' }));
    expect(screen.queryByTestId('tier-dnd-filter-hint')).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: '拖拽排序' }).length).toBeGreaterThan(0);
    expect(getTierCardIds('tier-s-plus')).toEqual([
      'a-no-year-1',
      'a-2023-a',
      'a-2023-b',
      'a-2019',
      'a-2024',
      'a-no-year-2',
    ]);
    expect(screen.getByTestId('tier-order-json').textContent).toBe(initialStoreOrder);
  });
});
