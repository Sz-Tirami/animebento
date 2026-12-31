import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFallbackData } from '../src/data/defaults';
import { AppProvider, useAppStore } from '../src/store/useAppStore';
import { FrameworkManagerModal } from '../src/components/editor/FrameworkManagerModal';
import type { AnimeBentoData } from '../src/types/schema';

function createFixture(): AnimeBentoData {
  const data = createFallbackData();
  data.catalog.anime = {
    a1: { id: 'a1', kind: 'anime', name: '番剧1' },
    a2: { id: 'a2', kind: 'anime', name: '番剧2' },
    a3: { id: 'a3', kind: 'anime', name: '番剧3' },
  };
  data.catalog.characters = {
    c1: { id: 'c1', kind: 'character', name: '角色1' },
    c2: { id: 'c2', kind: 'character', name: '角色2' },
  };
  data.animeTierWall.tiers = [
    { id: 'tier-1', label: 'S+', color: '#e11d48', entries: [{ animeId: 'a1' }] },
    { id: 'tier-2', label: 'S', color: '#f59e0b', entries: [] },
    { id: 'tier-3', label: 'B', color: '#6366f1', entries: [{ animeId: 'a1' }, { animeId: 'a2' }] },
    { id: 'tier-4', label: 'C', color: '#10b981', entries: [] },
    { id: 'tier-5', label: 'D', color: '#0ea5e9', entries: [] },
    { id: 'tier-6', label: 'E', color: '#64748b', entries: [{ animeId: 'a3' }] },
  ];
  data.annualWatchLogs = [
    { id: 'log-1', year: '2025', animeId: 'a1', tierId: 'tier-1' },
    { id: 'log-2', year: '2025', animeId: 'a2', tierId: 'tier-3' },
    { id: 'log-3', year: '2026', animeId: 'a3', tierId: 'tier-6' },
  ];
  data.characterWall.sections = [
    {
      id: 'sec-1',
      label: '本命',
      color: '#e11d48',
      entries: [{ characterId: 'c1' }, { characterId: 'c2' }],
    },
    { id: 'sec-2', label: '空分区', color: '#f97316', entries: [] },
    {
      id: 'sec-3',
      label: '备用区',
      color: '#6366f1',
      entries: [{ characterId: 'c1' }],
    },
  ];
  return data;
}

function mockFetch(fixture: AnimeBentoData) {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: true,
      json: async () => fixture,
    }),
  );
}

describe('FrameworkManagerModal linked migration, dedup & fallback target (P0-4, P1-7 #2)', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('migrates annualWatchLogs.tierId to chosen target tier and deduplicates overlapping anime entries', async () => {
    const fixture = createFixture();
    mockFetch(fixture);

    function Harness() {
      const { data } = useAppStore();
      return (
        <div>
          <pre data-testid="logs">
            {JSON.stringify(data.annualWatchLogs?.map((l) => [l.id, l.tierId]))}
          </pre>
          <pre data-testid="tiers">
            {JSON.stringify(
              data.animeTierWall.tiers.map((t) => ({
                id: t.id,
                ids: t.entries.map((e) => e.animeId),
              })),
            )}
          </pre>
          <FrameworkManagerModal open initialTab="anime" onClose={() => undefined} />
        </div>
      );
    }

    render(
      <AppProvider>
        <Harness />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('framework-manager-modal')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '删除档位 S+' })).toBeInTheDocument();
    });

    // 删除 S+ (含 a1)，明确转移到 B (已含 a1, a2)
    fireEvent.click(screen.getByRole('button', { name: '删除档位 S+' }));
    const region = screen.getByRole('region', { name: '转移并删除档位 S+' });
    fireEvent.change(within(region).getByRole('combobox'), { target: { value: 'tier-3' } });
    fireEvent.click(within(region).getByRole('button', { name: '确认删除转移' }));

    // annualWatchLogs 中 log-1 必须迁移到 tier-3 (B)，而不是 tiers[0] (S)
    const logs = JSON.parse(screen.getByTestId('logs').textContent ?? '[]');
    expect(logs).toContainEqual(['log-1', 'tier-3']);

    // B 档合并后不得出现重复 animeId 'a1'
    const tiers = JSON.parse(screen.getByTestId('tiers').textContent ?? '[]') as Array<{
      id: string;
      ids: string[];
    }>;
    const tierB = tiers.find((t) => t.id === 'tier-3');
    expect(tierB?.ids).toEqual(['a1', 'a2']);
  });

  it('maps annualWatchLogs.tierId by index (clamped to last tier) and dedupes overflow when applying preset', async () => {
    const fixture = createFixture();
    // 在第 5、6 档放入重叠番剧 a1 验证末档合并去重
    fixture.animeTierWall.tiers[4].entries = [{ animeId: 'a1' }];
    fixture.animeTierWall.tiers[5].entries = [{ animeId: 'a1' }, { animeId: 'a3' }];
    mockFetch(fixture);

    function Harness() {
      const { data } = useAppStore();
      return (
        <div>
          <pre data-testid="logs">
            {JSON.stringify(data.annualWatchLogs?.map((l) => [l.id, l.tierId]))}
          </pre>
          <pre data-testid="tiers">
            {JSON.stringify(
              data.animeTierWall.tiers.map((t) => ({
                id: t.id,
                ids: t.entries.map((e) => e.animeId),
              })),
            )}
          </pre>
          <FrameworkManagerModal open initialTab="anime" onClose={() => undefined} />
        </div>
      );
    }

    render(
      <AppProvider>
        <Harness />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '五档 A ~ E' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: '五档 A ~ E' }));

    const tiers = JSON.parse(screen.getByTestId('tiers').textContent ?? '[]') as Array<{
      id: string;
      ids: string[];
    }>;
    expect(tiers).toHaveLength(5);

    const lastTier = tiers[4];
    // 末档去重，不得出现重复 'a1'
    expect(lastTier.ids).toEqual(['a1', 'a3']);

    // 原先第 1 档(idx 0)、第 3 档(idx 2)、第 6 档(idx 5 -> clamp 4) 应映射到对应新 ID
    const logs = JSON.parse(screen.getByTestId('logs').textContent ?? '[]');
    expect(logs).toEqual([
      ['log-1', tiers[0].id],
      ['log-2', tiers[2].id],
      ['log-3', tiers[4].id],
    ]);
  });

  it('falls back to live remaining target tier when default target tier is deleted before confirming (P1-7 #2)', async () => {
    const fixture = createFixture();
    mockFetch(fixture);

    function Harness() {
      const { data } = useAppStore();
      return (
        <div>
          <pre data-testid="logs">
            {JSON.stringify(data.annualWatchLogs?.map((l) => [l.id, l.tierId]))}
          </pre>
          <pre data-testid="tiers">
            {JSON.stringify(
              data.animeTierWall.tiers.map((t) => ({
                id: t.id,
                ids: t.entries.map((e) => e.animeId),
              })),
            )}
          </pre>
          <FrameworkManagerModal open initialTab="anime" onClose={() => undefined} />
        </div>
      );
    }

    render(
      <AppProvider>
        <Harness />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '删除档位 S+' })).toBeInTheDocument();
    });

    // 打开 S+ 删除确认框，此时默认目标是第一个其它档位 'tier-2' (S)
    fireEvent.click(screen.getByRole('button', { name: '删除档位 S+' }));
    const region = screen.getByRole('region', { name: '转移并删除档位 S+' });
    expect(within(region).getByRole('combobox')).toHaveValue('tier-2');

    // 在确认删除 S+ 之前，先删除空档位 S ('tier-2')
    fireEvent.click(screen.getByRole('button', { name: '删除档位 S' }));

    // 下拉框应自动回退至剩余的第一个档位 'tier-3' (B)
    expect(within(region).getByRole('combobox')).toHaveValue('tier-3');

    // 点击确认删除转移不应静默失效
    fireEvent.click(within(region).getByRole('button', { name: '确认删除转移' }));

    const tiers = JSON.parse(screen.getByTestId('tiers').textContent ?? '[]') as Array<{
      id: string;
      ids: string[];
    }>;
    expect(tiers.some((t) => t.id === 'tier-1')).toBe(false);
    expect(tiers.some((t) => t.id === 'tier-2')).toBe(false);
    const tierB = tiers.find((t) => t.id === 'tier-3');
    expect(tierB?.ids).toEqual(['a1', 'a2']);

    const logs = JSON.parse(screen.getByTestId('logs').textContent ?? '[]');
    expect(logs).toContainEqual(['log-1', 'tier-3']);
  });

  it('deduplicates characters and falls back to live target section when default target is deleted (P0-4, P1-7 #2)', async () => {
    const fixture = createFixture();
    mockFetch(fixture);

    function Harness() {
      const { data } = useAppStore();
      return (
        <div>
          <pre data-testid="sections">
            {JSON.stringify(
              data.characterWall.sections.map((s) => ({
                id: s.id,
                ids: s.entries.map((e) => e.characterId),
              })),
            )}
          </pre>
          <FrameworkManagerModal open initialTab="character" onClose={() => undefined} />
        </div>
      );
    }

    render(
      <AppProvider>
        <Harness />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '删除分区 本命' })).toBeInTheDocument();
    });

    // 打开「本命」删除确认框，默认目标为空分区 'sec-2'
    fireEvent.click(screen.getByRole('button', { name: '删除分区 本命' }));
    const region = screen.getByRole('region', { name: '转移并删除分区 本命' });
    expect(within(region).getByRole('combobox')).toHaveValue('sec-2');

    // 先删掉默认目标空分区 'sec-2'
    fireEvent.click(screen.getByRole('button', { name: '删除分区 空分区' }));
    expect(within(region).getByRole('combobox')).toHaveValue('sec-3');

    // 确认删除转移：应合入 'sec-3' 并按 characterId 去重
    fireEvent.click(within(region).getByRole('button', { name: '确认删除转移' }));

    const sections = JSON.parse(screen.getByTestId('sections').textContent ?? '[]') as Array<{
      id: string;
      ids: string[];
    }>;
    expect(sections).toEqual([{ id: 'sec-3', ids: ['c1', 'c2'] }]);
  });
});
