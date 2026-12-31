import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFallbackData } from '../src/data/defaults';
import { AppProvider, useAppStore } from '../src/store/useAppStore';
import { clearDraft } from '../src/store/storage';
import type { AiringDay, AnimeBentoData } from '../src/types/schema';
import { AnimeTierWallCard } from '../src/components/modules/AnimeTierWallCard';
import { CharacterWallCard } from '../src/components/modules/CharacterWallCard';
import { WatchStatusCard } from '../src/components/modules/WatchStatusCard';
import * as bangumiService from '../src/services/bangumi';

function createV11Fixture(overrides?: Partial<AnimeBentoData>): AnimeBentoData {
  const base = createFallbackData();
  const todayDay = new Date().getDay() as AiringDay;

  return {
    ...base,
    catalog: {
      anime: {
        'anime-frieren': {
          id: 'anime-frieren',
          kind: 'anime',
          name: '葬送的芙莉莲',
          originalName: '葬送のフリーレン',
          coverUrl: 'https://lain.bgm.tv/pic/cover/l/11/22/frieren.jpg',
          bangumiId: 400602,
          year: 2023,
          tags: ['奇幻', '治愈'],
          mediaFormat: 'TV',
          customBadge: '年度神作',
          seriesKey: '芙莉莲',
        },
        'anime-frieren-s2': {
          id: 'anime-frieren-s2',
          kind: 'anime',
          name: '葬送的芙莉莲 第二季',
          bangumiId: 500001,
          year: 2026,
          tags: ['奇幻'],
          mediaFormat: 'TV',
          seriesKey: '芙莉莲',
        },
        'anime-bocchi': {
          id: 'anime-bocchi',
          kind: 'anime',
          name: '孤独摇滚！',
          coverUrl: 'https://lain.bgm.tv/pic/cover/l/33/44/bocchi.jpg',
          bangumiId: 328609,
          tags: ['乐队', '搞笑'],
          mediaFormat: 'TV',
        },
        'anime-plan-cover': {
          id: 'anime-plan-cover',
          kind: 'anime',
          name: '有封面待看作',
          coverUrl: 'https://lain.bgm.tv/pic/cover/l/55/66/plancover.jpg',
        },
        'anime-plan-text': {
          id: 'anime-plan-text',
          kind: 'anime',
          name: '无封面待看作',
        },
      },
      characters: {
        'char-frieren': {
          id: 'char-frieren',
          kind: 'character',
          name: '芙莉莲',
          sourceWork: '葬送的芙莉莲',
          coverUrl: 'https://lain.bgm.tv/pic/crt/l/aa/bb/frieren.jpg',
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
            { animeId: 'anime-frieren', remark: '第一季', review: '细腻又温柔' },
            { animeId: 'anime-bocchi', review: '社恐乐队奇迹' },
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
          entries: [{ characterId: 'char-frieren', comment: '慢热精灵' }],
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
    watchStatus: {
      watching: [
        {
          animeId: 'anime-frieren',
          progress: '第 10 话',
          airingDay: todayDay,
          airingTime: '23:00',
        },
        {
          animeId: 'anime-bocchi',
          progress: '第 3 话',
        },
      ],
      planToWatch: [
        { animeId: 'anime-plan-cover', priority: 'high', note: '朋友安利' },
        { animeId: 'anime-plan-text', priority: 'normal', note: '以后补' },
      ],
    },
    ...overrides,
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

function StoreControls() {
  const { setEditMode, updateData } = useAppStore();
  return (
    <div>
      <button type="button" onClick={() => setEditMode(true)}>
        进入编辑态
      </button>
      <button type="button" onClick={() => setEditMode(false)}>
        退出编辑态
      </button>
      <button
        type="button"
        onClick={() =>
          updateData((prev) => ({
            ...prev,
            watchStatus: {
              ...prev.watchStatus,
              watching: prev.watchStatus.watching.filter((w) => w.animeId !== 'anime-frieren'),
            },
          }))
        }
      >
        移出芙莉莲在看
      </button>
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

describe('M9 WatchStatusCard v1.1', () => {
  it('renders poster img for planToWatch with cover and pill fallback without cover', async () => {
    const data = createV11Fixture();
    mockFetchWithData(data);

    render(
      <AppProvider>
        <WatchStatusCard />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('有封面待看作')).toBeInTheDocument();
    });

    const posterCard = screen.getByTestId('plan-poster-anime-plan-cover');
    expect(within(posterCard).getByRole('img', { name: '有封面待看作' })).toHaveAttribute(
      'src',
      'https://lain.bgm.tv/r/200/pic/cover/l/55/66/plancover.jpg',
    );
    expect(within(posterCard).getByText('高优')).toBeInTheDocument();

    const pillCard = screen.getByTestId('plan-pill-anime-plan-text');
    expect(within(pillCard).queryByRole('img')).not.toBeInTheDocument();
    expect(within(pillCard).getByText('无封面待看作')).toBeInTheDocument();
  });

  it('switches to weekly schedule view and highlights today offline without calling API', async () => {
    const weekdaySpy = vi.spyOn(bangumiService, 'fetchAiringWeekdayHint');
    const data = createV11Fixture();
    mockFetchWithData(data);
    const todayDay = new Date().getDay();

    render(
      <AppProvider>
        <WatchStatusCard />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('葬送的芙莉莲')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: '周番时间表' }));
    const schedule = screen.getByTestId('weekly-schedule-view');
    const todayGroup = schedule.querySelector(`[data-weekday="${todayDay}"]`);
    expect(todayGroup).not.toBeNull();
    expect(todayGroup).toHaveAttribute('data-today', 'true');
    expect(within(todayGroup as HTMLElement).getByText('今日更新')).toBeInTheDocument();
    expect(within(todayGroup as HTMLElement).getByText('葬送的芙莉莲')).toBeInTheDocument();

    const unscheduled = schedule.querySelector('[data-weekday="unscheduled"]');
    expect(unscheduled).not.toBeNull();
    expect(within(unscheduled as HTMLElement).getByText('孤独摇滚！')).toBeInTheDocument();
    expect(weekdaySpy).not.toHaveBeenCalled();
  });

  it('fetches airing weekday hint in edit mode when clicked and writes airingDay', async () => {
    const weekdaySpy = vi
      .spyOn(bangumiService, 'fetchAiringWeekdayHint')
      .mockResolvedValue({ airingDay: 6, source: 'calendar' });

    const data = createV11Fixture();
    mockFetchWithData(data);

    render(
      <AppProvider>
        <StoreControls />
        <WatchStatusCard />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('孤独摇滚！')).toBeInTheDocument();
    });
    expect(weekdaySpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: '进入编辑态' }));

    const bocchiEditor = screen.getByTestId('watching-inline-editor-anime-bocchi');
    fireEvent.click(within(bocchiEditor).getByRole('button', { name: '自动拉取星期' }));

    await waitFor(() => {
      expect(weekdaySpy).toHaveBeenCalledWith(328609, expect.any(AbortSignal));
      expect(within(bocchiEditor).getByLabelText('孤独摇滚！ 更新星期')).toHaveValue('6');
    });
    expect(within(bocchiEditor).getByText(/已设为周六/)).toBeInTheDocument();
  });

  it('resets fetching state when exiting edit mode so auto-fetch weekday button stays clickable on re-entry', async () => {
    let capturedSignal: AbortSignal | undefined;
    const weekdaySpy = vi
      .spyOn(bangumiService, 'fetchAiringWeekdayHint')
      .mockImplementation((_id, signal) => {
        capturedSignal = signal;
        return new Promise(() => {
          // 保持 pending 模拟在途请求被编辑态切换中止
        });
      });

    const data = createV11Fixture();
    mockFetchWithData(data);

    render(
      <AppProvider>
        <StoreControls />
        <WatchStatusCard />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('孤独摇滚！')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: '进入编辑态' }));
    const bocchiEditor = screen.getByTestId('watching-inline-editor-anime-bocchi');
    const fetchBtn = within(bocchiEditor).getByRole('button', { name: '自动拉取星期' });
    fireEvent.click(fetchBtn);

    await waitFor(() => {
      expect(weekdaySpy).toHaveBeenCalledWith(328609, expect.any(AbortSignal));
      expect(within(bocchiEditor).getByRole('button', { name: /查询中/ })).toBeDisabled();
    });

    fireEvent.click(screen.getByRole('button', { name: '退出编辑态' }));
    expect(capturedSignal?.aborted).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: '进入编辑态' }));
    const reenteredEditor = screen.getByTestId('watching-inline-editor-anime-bocchi');
    const reenteredBtn = within(reenteredEditor).getByRole('button', { name: '自动拉取星期' });
    expect(reenteredBtn).not.toBeDisabled();
  });
});

describe('M9 AnimeTierWallCard & CharacterWallCard v1.1', () => {
  it('displays derived watching badge with custom label and removes it when unwatched', async () => {
    const data = createV11Fixture({
      animeTierWall: {
        ...createV11Fixture().animeTierWall,
        watchingBadgeLabel: '追更中',
      },
    });
    mockFetchWithData(data);

    render(
      <AppProvider>
        <StoreControls />
        <AnimeTierWallCard />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('葬送的芙莉莲')).toBeInTheDocument();
    });

    const frierenCard = screen.getByRole('button', { name: /葬送的芙莉莲/ });
    expect(within(frierenCard).getByText('追更中')).toBeInTheDocument();
    // customBadge 优先于 mediaFormat 展示
    expect(within(frierenCard).getByText('年度神作')).toBeInTheDocument();
    expect(within(frierenCard).queryByText('TV')).not.toBeInTheDocument();

    const bocchiCard = screen.getByRole('button', { name: /孤独摇滚！/ });
    expect(within(bocchiCard).getByText('TV')).toBeInTheDocument();

    // 移出在看清单后自动角标消失
    fireEvent.click(screen.getByRole('button', { name: '移出芙莉莲在看' }));
    await waitFor(() => {
      expect(within(screen.getByRole('button', { name: /葬送的芙莉莲/ })).queryByText('追更中')).not.toBeInTheDocument();
    });
  });

  it('filters entries accurately using genre tag pills', async () => {
    const data = createV11Fixture();
    mockFetchWithData(data);

    render(
      <AppProvider>
        <AnimeTierWallCard />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('葬送的芙莉莲')).toBeInTheDocument();
      expect(screen.getByText('孤独摇滚！')).toBeInTheDocument();
    });

    const tagGroup = screen.getByRole('group', { name: '题材标签筛选' });
    fireEvent.click(within(tagGroup).getByRole('button', { name: /乐队/ }));

    expect(screen.getByText('孤独摇滚！')).toBeInTheDocument();
    expect(screen.queryByText('葬送的芙莉莲')).not.toBeInTheDocument();

    fireEvent.click(within(tagGroup).getByRole('button', { name: '全部' }));
    expect(screen.getByText('葬送的芙莉莲')).toBeInTheDocument();
  });

  it('keeps detail modal read-only in display mode and enables EntityQuickEditForm in edit mode', async () => {
    const data = createV11Fixture();
    mockFetchWithData(data);

    render(
      <AppProvider>
        <StoreControls />
        <AnimeTierWallCard />
        <CharacterWallCard />
      </AppProvider>,
    );

    const tierWall = document.querySelector('[data-module="animeTierWall"]') as HTMLElement;
    const charWall = document.querySelector('[data-module="characterWall"]') as HTMLElement;

    await waitFor(() => {
      expect(within(tierWall).getByText('葬送的芙莉莲')).toBeInTheDocument();
    });

    // 展示态：番剧弹窗无「就地编辑」按钮
    fireEvent.click(within(tierWall).getByRole('button', { name: /葬送的芙莉莲/ }));
    const displayDialog = screen.getByRole('dialog');
    expect(within(displayDialog).queryByRole('button', { name: '就地编辑' })).not.toBeInTheDocument();
    // 同系列聚合展示
    expect(within(displayDialog).getByTestId('series-siblings-section')).toHaveTextContent(
      '葬送的芙莉莲 第二季',
    );
    fireEvent.keyDown(window, { key: 'Escape' });

    // 编辑态：番剧可就地编辑并保存
    fireEvent.click(screen.getByRole('button', { name: '进入编辑态' }));
    fireEvent.click(within(tierWall).getByRole('button', { name: /葬送的芙莉莲/ }));
    const editDialog = screen.getByRole('dialog');
    fireEvent.click(within(editDialog).getByRole('button', { name: '就地编辑' }));

    const form = within(editDialog).getByTestId('entity-quick-edit-anime');
    fireEvent.change(within(form).getByLabelText('自定义角标'), { target: { value: '必看神作' } });
    fireEvent.change(within(form).getByLabelText('评分理由'), { target: { value: '后劲超强' } });
    fireEvent.click(within(form).getByRole('button', { name: '保存修改' }));

    expect(within(form).getByText('已保存番剧修改')).toBeInTheDocument();
    fireEvent.click(within(form).getByRole('button', { name: '返回预览' }));
    expect(within(editDialog).getByText('后劲超强')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });

    // 编辑态：角色弹窗也可就地编辑并保存
    fireEvent.click(within(charWall).getByRole('button', { name: /芙莉莲/ }));
    const charDialog = screen.getByRole('dialog');
    fireEvent.click(within(charDialog).getByRole('button', { name: '就地编辑' }));
    const charForm = within(charDialog).getByTestId('entity-quick-edit-character');
    fireEvent.change(within(charForm).getByLabelText('厨力短评'), {
      target: { value: '超级可爱的千年精灵' },
    });
    fireEvent.click(within(charForm).getByRole('button', { name: '保存修改' }));
    expect(within(charForm).getByText('已保存角色修改')).toBeInTheDocument();
  });

  it('fetches Bangumi relations on click and adds sequel to planToWatch with deduplication', async () => {
    const relationsSpy = vi
      .spyOn(bangumiService, 'fetchSubjectRelations')
      .mockResolvedValue([
        {
          bangumiId: 999001,
          relation: '续集',
          name: '葬送的芙莉莲 剧场版',
          originalName: '劇場版 葬送のフリーレン',
          coverUrl: 'https://lain.bgm.tv/r/400/pic/cover/l/77/88/movie.jpg',
          type: 2,
        },
      ]);

    const data = createV11Fixture();
    mockFetchWithData(data);

    function EditModeRelationHarness() {
      const { toggleEditMode } = useAppStore();
      return (
        <div>
          <button type="button" onClick={toggleEditMode}>
            切换编辑态
          </button>
          <AnimeTierWallCard />
          <WatchStatusCard />
        </div>
      );
    }

    render(
      <AppProvider>
        <EditModeRelationHarness />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(screen.getAllByText('葬送的芙莉莲').length).toBeGreaterThan(0);
    });

    // 绝不自动联网
    expect(relationsSpy).not.toHaveBeenCalled();

    const tierWall = document.querySelector('[data-module="animeTierWall"]') as HTMLElement;
    fireEvent.click(within(tierWall).getByRole('button', { name: /葬送的芙莉莲/ }));

    const dialog = screen.getByRole('dialog');
    expect(relationsSpy).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole('button', { name: '查续作 / 剧场版' }));

    await waitFor(() => {
      expect(relationsSpy).toHaveBeenCalledWith(400602, expect.any(AbortSignal));
      expect(within(dialog).getByText('葬送的芙莉莲 剧场版')).toBeInTheDocument();
    });

    // 纯展示态只读门控：隐藏写入操作区，不允许写入待看或档位
    expect(within(dialog).queryByRole('button', { name: '加入待看' })).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText('续作加入目标档位')).not.toBeInTheDocument();

    // 切入编辑态后才暴露写操作
    fireEvent.click(screen.getByRole('button', { name: '切换编辑态' }));

    const addPlanBtn = await within(dialog).findByRole('button', { name: '加入待看' });
    fireEvent.click(addPlanBtn);

    await waitFor(() => {
      expect(within(dialog).getByRole('button', { name: '已在待看' })).toBeDisabled();
      expect(within(dialog).getByText(/已将「葬送的芙莉莲 剧场版」加入待看清单/)).toBeInTheDocument();
    });

    // 待看清单中只存在一条记录（防重）
    const watchModule = document.querySelector('[data-module="watchStatus"]') as HTMLElement;
    expect(within(watchModule).getAllByText('葬送的芙莉莲 剧场版')).toHaveLength(1);
  });

  it('preserves existing custom coverUrl/originalName on relation add and respects watchingBadgeLabel in series siblings', async () => {
    const customCover = 'https://example.com/custom-s2-cover.webp';
    const customOriginalName = '自定义日文原名 S2';
    const baseFixture = createV11Fixture();
    const data = createV11Fixture({
      catalog: {
        ...baseFixture.catalog,
        anime: {
          ...baseFixture.catalog.anime,
          'anime-frieren-s2': {
            ...baseFixture.catalog.anime['anime-frieren-s2'],
            coverUrl: customCover,
            originalName: customOriginalName,
          },
        },
      },
      animeTierWall: {
        ...baseFixture.animeTierWall,
        watchingBadgeLabel: '追更中',
      },
      watchStatus: {
        ...baseFixture.watchStatus,
        watching: [
          ...baseFixture.watchStatus.watching,
          { animeId: 'anime-frieren-s2', progress: '第 1 话' },
        ],
      },
    });

    vi.spyOn(bangumiService, 'fetchSubjectRelations').mockResolvedValue([
      {
        bangumiId: 500001,
        relation: '续集',
        name: '葬送的芙莉莲 第二季',
        originalName: '葬送のフリーレン 第2期',
        coverUrl: 'https://lain.bgm.tv/r/400/pic/cover/l/99/00/official-s2.jpg',
        type: 2,
      },
    ]);
    mockFetchWithData(data);

    function SiblingHarness() {
      const { data: storeData, setAnimeTierWallConfig, toggleEditMode } = useAppStore();
      const s2 = storeData.catalog.anime['anime-frieren-s2'];
      return (
        <div>
          <div data-testid="s2-cover">{s2?.coverUrl}</div>
          <div data-testid="s2-original">{s2?.originalName}</div>
          <button type="button" onClick={toggleEditMode}>
            切换编辑态
          </button>
          <button
            type="button"
            onClick={() =>
              setAnimeTierWallConfig((prev) => ({
                ...prev,
                watchingBadgeLabel: '',
              }))
            }
          >
            清空在看角标
          </button>
          <AnimeTierWallCard />
        </div>
      );
    }

    render(
      <AppProvider>
        <SiblingHarness />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('葬送的芙莉莲')).toBeInTheDocument();
    });

    // 进入编辑态后再测试续作写入不覆盖自定义封面/原名
    fireEvent.click(screen.getByRole('button', { name: '切换编辑态' }));

    const tierWall = document.querySelector('[data-module="animeTierWall"]') as HTMLElement;
    fireEvent.click(within(tierWall).getByRole('button', { name: /葬送的芙莉莲/ }));
    const dialog = screen.getByRole('dialog');

    // 同系列聚合角标遵循自定义 watchingBadgeLabel
    const siblingsSection = within(dialog).getByTestId('series-siblings-section');
    expect(within(siblingsSection).getByText('追更中')).toBeInTheDocument();
    expect(within(siblingsSection).queryByText('在看')).not.toBeInTheDocument();

    // 续作发现命中已有自定义封面番剧，点击「加入待看」不覆盖原有 coverUrl / originalName
    fireEvent.click(within(dialog).getByRole('button', { name: '查续作 / 剧场版' }));
    await waitFor(() => {
      expect(within(dialog).getByRole('button', { name: '加入待看' })).toBeInTheDocument();
    });
    fireEvent.click(within(dialog).getByRole('button', { name: '加入待看' }));

    await waitFor(() => {
      expect(within(dialog).getByRole('button', { name: '已在待看' })).toBeDisabled();
    });
    expect(screen.getByTestId('s2-cover')).toHaveTextContent(customCover);
    expect(screen.getByTestId('s2-original')).toHaveTextContent(customOriginalName);

    // 清空 watchingBadgeLabel 后同系列聚合角标隐藏
    fireEvent.click(screen.getByRole('button', { name: '清空在看角标' }));
    await waitFor(() => {
      expect(within(siblingsSection).queryByText('追更中')).not.toBeInTheDocument();
      expect(within(siblingsSection).queryByText('在看')).not.toBeInTheDocument();
    });
  });
});