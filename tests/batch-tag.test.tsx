import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearBangumiMemoryCache,
  fetchSubjectTags,
} from '../src/services/bangumi';
import { clearBgmCache, clearDraft, readBgmCache } from '../src/store/storage';
import { createFallbackData } from '../src/data/defaults';
import { AppProvider, useAppStore } from '../src/store/useAppStore';
import type { AnimeBentoData } from '../src/types/schema';
import { BatchTagWizardModal } from '../src/components/editor/BatchTagWizardModal';
import { AnimeTierWallCard } from '../src/components/modules/AnimeTierWallCard';
import { ModalShell } from '../src/components/common/ModalShell';

function makeJsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function createTagFixture(withTags = false): AnimeBentoData {
  const base = createFallbackData();
  return {
    ...base,
    catalog: {
      anime: {
        'a-1': {
          id: 'a-1',
          kind: 'anime',
          name: '葬送的芙莉莲',
          bangumiId: 400602,
          mediaFormat: 'TV',
          ...(withTags ? { tags: ['奇幻', '治愈'] } : {}),
        },
        'a-2': {
          id: 'a-2',
          kind: 'anime',
          name: '孤独摇滚！',
          mediaFormat: 'TV',
          ...(withTags ? { tags: ['乐队', '奇幻'] } : {}),
        },
        'a-3': {
          id: 'a-3',
          kind: 'anime',
          name: '铃芽之旅',
          bangumiId: 363957,
          mediaFormat: '剧场版',
          tags: ['奇幻'],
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
            { animeId: 'a-1', review: '神作' },
            { animeId: 'a-2' },
          ],
        },
        {
          id: 'tier-s',
          label: 'S',
          color: '#f59e0b',
          entries: [{ animeId: 'a-3' }],
        },
      ],
    },
  };
}

function mockDataFetch(payload: AnimeBentoData) {
  return vi.spyOn(globalThis, 'fetch').mockResolvedValue(makeJsonResponse(payload));
}

function TagInspector() {
  const { data, setEditMode } = useAppStore();
  return (
    <div>
      <button type="button" onClick={() => setEditMode(true)}>
        进入编辑态
      </button>
      <pre data-testid="catalog-tags">
        {JSON.stringify(
          Object.fromEntries(
            Object.entries(data.catalog.anime).map(([id, entity]) => [id, entity.tags ?? null]),
          ),
        )}
      </pre>
    </div>
  );
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  clearBangumiMemoryCache();
  clearBgmCache();
  document.body.style.overflow = '';
});

afterEach(() => {
  cleanup();
  clearDraft();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.style.overflow = '';
});

describe('fetchSubjectTags', () => {
  it('filters noise meta tags, sorts desc, deduplicates, limits to 12, sends no User-Agent, and caches', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      makeJsonResponse({
        tags: [
          { name: '2023', count: 999 },
          { name: '2023年', count: 800 },
          { name: '2023.10', count: 700 },
          { name: '2023年10月', count: 650 },
          { name: 'TV', count: 600 },
          { name: '剧场版', count: 550 },
          { name: 'OVA', count: 540 },
          { name: '日本', count: 530 },
          { name: '漫画改', count: 520 },
          { name: '轻小说改', count: 510 },
          { name: '游戏改', count: 500 },
          { name: '原创', count: 490 },
          { name: '动画', count: 480 },
          { name: '未确定', count: 470 },
          { name: '续作', count: 460 },
          { name: '奇幻', count: 300 },
          { name: '治愈', count: 450 },
          { name: '奇幻', count: 200 },
          { name: '冒险', count: 280 },
          { name: '日常', count: 270 },
          { name: '旅行', count: 260 },
          { name: '公路片', count: 250 },
          { name: '友情', count: 240 },
          { name: '催泪', count: 230 },
          { name: '慢热', count: 220 },
          { name: '成长', count: 210 },
          { name: '哲学', count: 190 },
          { name: '群像', count: 180 },
          { name: '多余第13个', count: 170 },
        ],
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const tags = await fetchSubjectTags(400602);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.bgm.tv/v0/subjects/400602');
    expect(init?.method).toBe('GET');

    const headers = init?.headers as Record<string, string>;
    expect(Object.keys(headers)).toEqual(['Accept']);
    expect(headers.Accept).toBe('application/json');
    expect(headers['User-Agent']).toBeUndefined();

    expect(tags).toEqual([
      '治愈',
      '奇幻',
      '冒险',
      '日常',
      '旅行',
      '公路片',
      '友情',
      '催泪',
      '慢热',
      '成长',
      '哲学',
      '群像',
    ]);
    expect(tags).toHaveLength(12);

    // 确认已写入会话缓存 bgm_cache:v1（前缀 tags:400602）
    const cachedMap = readBgmCache<Record<string, unknown>>();
    expect(cachedMap?.['tags:400602']).toEqual(tags);

    // 第二次调用命中缓存，不再发起 fetch
    const cachedResult = await fetchSubjectTags(400602);
    expect(cachedResult).toEqual(tags);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('aborts immediately when AbortSignal is already aborted', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();
    controller.abort();

    await expect(fetchSubjectTags(400602, controller.signal)).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects decimal bangumiId without calling fetch', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchSubjectTags(123.5)).resolves.toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('BatchTagWizardModal', () => {
  it('saves quick/custom tags, skips, undoes accurately, and only fetches Bangumi on manual click', async () => {
    const fixture = createTagFixture(false);
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('api.bgm.tv/v0/subjects/400602')) {
        return Promise.resolve(
          makeJsonResponse({
            tags: [
              { name: '2023', count: 999 },
              { name: '冒险', count: 400 },
              { name: '公路片', count: 300 },
            ],
          }),
        );
      }
      return Promise.resolve(makeJsonResponse(fixture));
    });

    const onClose = vi.fn();

    render(
      <AppProvider>
        <TagInspector />
        <BatchTagWizardModal open onClose={onClose} />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('batch-tag-progress')).toHaveTextContent('1/2');
    });

    // 严禁打开时自动请求 Bangumi API
    expect(
      fetchSpy.mock.calls.some(([u]) => String(u).includes('api.bgm.tv')),
    ).toBe(false);

    // 勾选快捷标签 + 添加自定义标签
    fireEvent.click(within(screen.getByRole('group', { name: '常用题材标签' })).getByRole('button', { name: '奇幻' }));
    const customInput = screen.getByLabelText('自定义标签');
    fireEvent.change(customInput, { target: { value: '公路治愈' } });
    fireEvent.click(screen.getByRole('button', { name: '添加' }));

    // 手动点击拉取 Bangumi 建议并采纳「冒险」
    fireEvent.click(screen.getByRole('button', { name: '从 Bangumi 拉取标签建议' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '冒险' })).toBeInTheDocument();
    });
    expect(
      fetchSpy.mock.calls.filter(([u]) => String(u).includes('api.bgm.tv/v0/subjects/400602')),
    ).toHaveLength(1);
    fireEvent.click(within(screen.getByRole('group', { name: 'Bangumi 建议标签' })).getByRole('button', { name: '冒险' }));

    // 保存并下一部（保留已有勾选与建议采纳）
    fireEvent.click(screen.getByRole('button', { name: '保存并下一部' }));
    await waitFor(() => {
      expect(screen.getByTestId('batch-tag-progress')).toHaveTextContent('2/2');
    });
    expect(JSON.parse(screen.getByTestId('catalog-tags').textContent ?? '{}')['a-1']).toEqual([
      '奇幻',
      '公路治愈',
      '冒险',
    ]);

    // 第二部无 bangumiId，建议按钮应禁用
    expect(screen.getByRole('button', { name: '从 Bangumi 拉取标签建议' })).toBeDisabled();

    // 跳过第二部
    fireEvent.click(screen.getByRole('button', { name: '跳过' }));
    expect(screen.getByText('本轮批量打标已完成')).toBeInTheDocument();

    // 撤回跳过 -> 回到第二部
    fireEvent.click(screen.getByRole('button', { name: '撤回上一步' }));
    expect(screen.getByTestId('batch-tag-progress')).toHaveTextContent('2/2');

    // 撤回保存 -> 回到第一部且 tags 精确还原为 null/undefined
    fireEvent.click(screen.getByRole('button', { name: '撤回上一步' }));
    expect(screen.getByTestId('batch-tag-progress')).toHaveTextContent('1/2');
    expect(JSON.parse(screen.getByTestId('catalog-tags').textContent ?? '{}')['a-1']).toBeNull();
  });

  it('respects nested Escape stack and only closes top modal', async () => {
    mockDataFetch(createTagFixture(false));
    const onCloseOuter = vi.fn();
    const onCloseWizard = vi.fn();

    render(
      <AppProvider>
        <ModalShell open onClose={onCloseOuter} title="下层弹窗">
          <div>outer</div>
        </ModalShell>
        <BatchTagWizardModal open onClose={onCloseWizard} />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('batch-tag-wizard-modal')).toBeInTheDocument();
    });

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onCloseWizard).toHaveBeenCalledTimes(1);
    expect(onCloseOuter).not.toHaveBeenCalled();
  });

  it('keeps body.style.overflow locked while stacked ModalShell remains open (M5)', async () => {
    mockDataFetch(createTagFixture(false));

    const { rerender, unmount } = render(
      <AppProvider>
        <ModalShell open onClose={vi.fn()} title="下层弹窗">
          <div>outer</div>
        </ModalShell>
        <BatchTagWizardModal open onClose={vi.fn()} />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('batch-tag-wizard-modal')).toBeInTheDocument();
    });
    expect(document.body.style.overflow).toBe('hidden');

    // 先关闭上层 BatchTagWizardModal，下层 ModalShell 仍打开 -> overflow 必须保持 hidden
    rerender(
      <AppProvider>
        <ModalShell open onClose={vi.fn()} title="下层弹窗">
          <div>outer</div>
        </ModalShell>
        <BatchTagWizardModal open={false} onClose={vi.fn()} />
      </AppProvider>,
    );
    expect(document.body.style.overflow).toBe('hidden');

    // 再卸载下层 ModalShell -> overflow 恢复
    unmount();
    expect(document.body.style.overflow).toBe('');
  });

  it('auto-tags remaining items on manual click (with searchBangumi fallback) and adopts top 5 suggestions', async () => {
    const fixture = createTagFixture(false);
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('api.bgm.tv/v0/subjects/400602')) {
        return Promise.resolve(
          makeJsonResponse({
            tags: [
              { name: '奇幻', count: 500 },
              { name: '治愈', count: 450 },
              { name: '冒险', count: 400 },
              { name: '公路片', count: 300 },
              { name: '日常', count: 250 },
              { name: '成长', count: 200 },
            ],
          }),
        );
      }
      if (url.includes('api.bgm.tv/v0/search/subjects')) {
        return Promise.resolve(
          makeJsonResponse({
            data: [{ id: 328609, name: '孤独摇滚！' }],
          }),
        );
      }
      if (url.includes('api.bgm.tv/v0/subjects/328609')) {
        return Promise.resolve(
          makeJsonResponse({
            tags: [
              { name: '乐队', count: 500 },
              { name: '音乐', count: 420 },
              { name: '社恐', count: 300 },
            ],
          }),
        );
      }
      return Promise.resolve(makeJsonResponse(fixture));
    });

    function FullInspector() {
      const { data } = useAppStore();
      return (
        <pre data-testid="catalog-full">
          {JSON.stringify(
            Object.fromEntries(
              Object.entries(data.catalog.anime).map(([id, entity]) => [
                id,
                { tags: entity.tags ?? null, bangumiId: entity.bangumiId ?? null },
              ]),
            ),
          )}
        </pre>
      );
    }

    render(
      <AppProvider>
        <FullInspector />
        <BatchTagWizardModal open onClose={vi.fn()} />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('batch-tag-progress')).toHaveTextContent('1/2');
    });

    // 打开时零自动联网请求
    expect(
      fetchSpy.mock.calls.some(([u]) => String(u).includes('api.bgm.tv')),
    ).toBe(false);

    // 手动拉取建议并测试「一键采纳前 5 个」
    fireEvent.click(screen.getByRole('button', { name: '从 Bangumi 拉取标签建议' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '一键采纳前 5 个' })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: '一键采纳前 5 个' }));
    const adoptedInGroup = within(screen.getByRole('group', { name: 'Bangumi 建议标签' }))
      .getAllByRole('button', { pressed: true });
    expect(adoptedInGroup.map((el) => el.textContent)).toEqual([
      '奇幻',
      '治愈',
      '冒险',
      '公路片',
      '日常',
    ]);

    // 点击「一键自动打标」完成剩余两部（第二部无 bangumiId 触发 searchBangumi fallback）
    fireEvent.click(screen.getByRole('button', { name: '一键自动打标' }));

    await waitFor(
      () => {
        expect(screen.getByText('本轮批量打标已完成')).toBeInTheDocument();
      },
      { timeout: 3000 },
    );

    expect(screen.getByTestId('batch-tag-auto-progress')).toHaveTextContent(
      '自动打标完成：已处理 2/2（成功 2，未命中 0）',
    );

    const parsed = JSON.parse(screen.getByTestId('catalog-full').textContent ?? '{}');
    expect(parsed['a-1']).toEqual({
      tags: ['奇幻', '治愈', '冒险', '公路片', '日常'],
      bangumiId: 400602,
    });
    expect(parsed['a-2']).toEqual({
      tags: ['乐队', '音乐', '社恐'],
      bangumiId: 328609,
    });
    expect(
      fetchSpy.mock.calls.some(([u]) => String(u).includes('api.bgm.tv/v0/search/subjects')),
    ).toBe(true);
  });

  it('aborts auto-tagging cleanly when clicking stop button mid-run', async () => {
    const fixture = createTagFixture(false);
    let resolveFirst: ((res: Response) => void) | undefined;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('api.bgm.tv/v0/subjects/400602')) {
        return new Promise<Response>((resolve, reject) => {
          resolveFirst = resolve;
          init?.signal?.addEventListener(
            'abort',
            () => {
              reject(new DOMException('The operation was aborted.', 'AbortError'));
            },
            { once: true },
          );
        });
      }
      return Promise.resolve(makeJsonResponse(fixture));
    });

    render(
      <AppProvider>
        <TagInspector />
        <BatchTagWizardModal open onClose={vi.fn()} />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('batch-tag-progress')).toHaveTextContent('1/2');
    });

    fireEvent.click(screen.getByRole('button', { name: '一键自动打标' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '停止自动打标' })).toBeInTheDocument();
      expect(fetchSpy.mock.calls.some(([u]) => String(u).includes('400602'))).toBe(true);
    });

    fireEvent.click(screen.getByRole('button', { name: '停止自动打标' }));

    await waitFor(() => {
      expect(screen.getByTestId('batch-tag-auto-progress')).toHaveTextContent(
        '已停止自动打标：已处理 0/2（成功 0，未命中 0）',
      );
      expect(screen.getByRole('button', { name: '一键自动打标' })).toBeInTheDocument();
    });

    // 即使延迟返回响应，也不应继续写入或崩溃
    resolveFirst?.(makeJsonResponse({ tags: [{ name: '奇幻', count: 500 }] }));
    expect(JSON.parse(screen.getByTestId('catalog-tags').textContent ?? '{}')['a-1']).toBeNull();
  });
});

describe('AnimeTierWallCard cold-start guide & mediaFormat filter', () => {
  it('shows cold-start tag guide only in edit mode when tagStats is empty', async () => {
    const emptyTagData = createTagFixture(false);
    // 确保全部条目均无标签
    delete emptyTagData.catalog.anime['a-3'].tags;
    mockDataFetch(emptyTagData);

    const onOpenBatchTag = vi.fn();
    render(
      <AppProvider>
        <TagInspector />
        <AnimeTierWallCard onOpenBatchTag={onOpenBatchTag} />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(screen.getAllByText('葬送的芙莉莲').length).toBeGreaterThan(0);
    });

    // 展示态不显示冷启动引导条
    expect(screen.queryByTestId('tag-cold-start-guide')).not.toBeInTheDocument();

    // 编辑态显示引导条，点击直达批量打标
    fireEvent.click(screen.getByRole('button', { name: '进入编辑态' }));
    const guide = screen.getByTestId('tag-cold-start-guide');
    expect(guide).toBeInTheDocument();
    fireEvent.click(within(guide).getByRole('button', { name: '批量打标' }));
    expect(onOpenBatchTag).toHaveBeenCalledTimes(1);
  });

  it('intersects mediaFormat filter with tag filter accurately', async () => {
    mockDataFetch(createTagFixture(true));

    render(
      <AppProvider>
        <AnimeTierWallCard />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(screen.getAllByText('葬送的芙莉莲').length).toBeGreaterThan(0);
    });

    // 先按题材「奇幻」筛选 -> 3 部均匹配
    fireEvent.click(
      within(screen.getByRole('group', { name: '题材标签筛选' })).getByRole('button', {
        name: /奇幻/,
      }),
    );
    expect(document.querySelector('[data-anime-card="a-1"]')).not.toBeNull();
    expect(document.querySelector('[data-anime-card="a-2"]')).not.toBeNull();
    expect(document.querySelector('[data-anime-card="a-3"]')).not.toBeNull();

    // 叠加形态「剧场版」筛选 -> 仅剩「铃芽之旅」
    fireEvent.click(
      within(screen.getByRole('group', { name: '作品形态筛选' })).getByRole('button', {
        name: /剧场版/,
      }),
    );
    expect(document.querySelector('[data-anime-card="a-1"]')).toBeNull();
    expect(document.querySelector('[data-anime-card="a-2"]')).toBeNull();
    expect(document.querySelector('[data-anime-card="a-3"]')).not.toBeNull();
  });

  it('hides low-frequency tags (<5) and sorts frequent tag filters by count descending', async () => {
    const base = createFallbackData();
    const animeEntries = [
      { id: 't-1', name: '作品1', tags: ['奇幻', '搞笑', '少见标签', '冷门标签'] },
      { id: 't-2', name: '作品2', tags: ['奇幻', '搞笑', '少见标签'] },
      { id: 't-3', name: '作品3', tags: ['奇幻', '搞笑', '少见标签'] },
      { id: 't-4', name: '作品4', tags: ['奇幻', '搞笑', '少见标签'] },
      { id: 't-5', name: '作品5', tags: ['奇幻', '搞笑'] },
      { id: 't-6', name: '作品6', tags: ['奇幻'] },
    ];
    const fixture: AnimeBentoData = {
      ...base,
      catalog: {
        anime: Object.fromEntries(
          animeEntries.map((item) => [
            item.id,
            {
              id: item.id,
              kind: 'anime' as const,
              name: item.name,
              mediaFormat: 'TV' as const,
              tags: item.tags,
            },
          ]),
        ),
        characters: {},
        voiceActors: {},
      },
      animeTierWall: {
        defaultView: 'poster',
        watchingBadgeLabel: '在看',
        tiers: [
          {
            id: 'tier-s',
            label: 'S',
            color: '#f59e0b',
            entries: animeEntries.map((item) => ({ animeId: item.id })),
          },
        ],
      },
    };
    mockDataFetch(fixture);

    render(
      <AppProvider>
        <AnimeTierWallCard />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(screen.getAllByText('作品1').length).toBeGreaterThan(0);
    });

    const filterGroup = screen.getByRole('group', { name: '题材标签筛选' });
    const buttons = within(filterGroup).getAllByRole('button');
    const labels = buttons.map((btn) => btn.textContent ?? '');

    expect(labels[0]).toBe('全部');
    const fantasyIndex = labels.findIndex((text) => text.includes('奇幻'));
    const comedyIndex = labels.findIndex((text) => text.includes('搞笑'));
    expect(fantasyIndex).toBeGreaterThan(0);
    expect(comedyIndex).toBeGreaterThan(fantasyIndex);
    expect(labels[fantasyIndex]).toContain('6');
    expect(labels[comedyIndex]).toContain('5');
    expect(within(filterGroup).queryByRole('button', { name: /少见标签/ })).not.toBeInTheDocument();
    expect(within(filterGroup).queryByRole('button', { name: /冷门标签/ })).not.toBeInTheDocument();
  });
});
