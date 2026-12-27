import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFallbackData } from '../src/data/defaults';
import { AppProvider } from '../src/store/useAppStore';
import { clearDraft, writeDraft } from '../src/store/storage';
import type { AnimeBentoData } from '../src/types/schema';
import { CoverImage, normalizeCoverUrl } from '../src/components/common/CoverImage';
import { isSafeImageUrl } from '../src/utils/imageCompress';
import { TopBar } from '../src/components/layout/TopBar';
import { BentoGrid } from '../src/components/layout/BentoGrid';
import { AnimeTierWallCard } from '../src/components/modules/AnimeTierWallCard';
import { CharacterWallCard } from '../src/components/modules/CharacterWallCard';
import { WatchStatusCard } from '../src/components/modules/WatchStatusCard';
import { HeroCard } from '../src/components/modules/HeroCard';
import { AnnualTimelineCard } from '../src/components/modules/AnnualTimelineCard';
import { App } from '../src/App';

function createFixtureData(overrides?: Partial<AnimeBentoData>): AnimeBentoData {
  const base = createFallbackData();
  return {
    ...base,
    meta: {
      ...base.meta,
      title: '测试痛板站点',
      hideEditButton: false,
    },
    profile: {
      nickname: '星云猫娘',
      otakuSinceYear: 2018,
      bio: '追番与收集本命的快乐基地',
      favoriteVoiceActorIds: ['va-aochan'],
      tags: ['剧情党', '声优控'],
    },
    catalog: {
      anime: {
        'anime-frieren': {
          id: 'anime-frieren',
          kind: 'anime',
          name: '葬送的芙莉莲',
          originalName: '葬送のフリーレン',
          aliases: ['芙莉莲', 'frieren'],
          coverUrl: 'https://lain.bgm.tv/pic/cover/l/11/22/frieren.jpg',
          year: 2023,
        },
        'anime-jojo': {
          id: 'anime-jojo',
          kind: 'anime',
          name: 'JOJO',
          aliases: ['jojo', '奇妙冒险'],
        },
        'anime-trauma': {
          id: 'anime-trauma',
          kind: 'anime',
          name: '黑历史某作',
        },
        'anime-watching': {
          id: 'anime-watching',
          kind: 'anime',
          name: '脑洞学生会',
        },
        'anime-plan': {
          id: 'anime-plan',
          kind: 'anime',
          name: '勇者处刑',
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
        'char-anya': {
          id: 'char-anya',
          kind: 'character',
          name: '阿尼亚',
          sourceWork: '间谍过家家',
        },
      },
      voiceActors: {
        'va-aochan': {
          id: 'va-aochan',
          kind: 'voiceActor',
          name: '凹酱',
          representativeRoles: ['谭雅', '鹿目圆'],
        },
      },
    },
    annualAnime: [
      { year: '17前', animeId: 'anime-jojo', comment: '燃到起飞' },
      { year: '24', animeId: 'anime-frieren', comment: '温柔治愈的神作' },
    ],
    animeTierWall: {
      defaultView: 'poster',
      watchingBadgeLabel: '在看',
      tiers: [
        {
          id: 'tier-s-plus',
          label: 'S++',
          color: '#e11d48',
          entries: [
            {
              animeId: 'anime-frieren',
              remark: '动画第一季',
              review: '后劲极大的奇幻公路片',
            },
          ],
        },
        {
          id: 'tier-s',
          label: 'S',
          color: '#f59e0b',
          entries: [{ animeId: 'anime-jojo', review: '姿势艺术巅峰' }],
        },
        { id: 'tier-a', label: 'A', color: '#6366f1', entries: [] },
        { id: 'tier-b', label: 'B', color: '#10b981', entries: [] },
        {
          id: 'tier-c',
          label: 'C',
          subtitle: '创伤纪念碑',
          color: '#64748b',
          entries: [{ animeId: 'anime-trauma', review: '看完需要心理辅导' }],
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
          entries: [{ characterId: 'char-frieren', comment: '千年精灵反差萌' }],
        },
        { id: 'sec-s', label: 'S', color: '#f59e0b', entries: [] },
        { id: 'sec-a', label: 'A', color: '#6366f1', entries: [] },
        { id: 'sec-male', label: '男主', color: '#0ea5e9', entries: [] },
        {
          id: 'sec-daughter',
          label: '女儿',
          color: '#f97316',
          warmStyle: true,
          entries: [{ characterId: 'char-anya', comment: '哇库哇库！' }],
        },
      ],
    },
    watchStatus: {
      watching: [{ animeId: 'anime-watching', progress: '第 6 话', note: '笑到捶桌' }],
      planToWatch: [{ animeId: 'anime-plan', priority: 'high', note: '周末开补' }],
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

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  document.documentElement.dataset.theme = 'light';
  document.documentElement.dataset.preset = 'bento-light';
  document.body.style.overflow = '';
});

afterEach(() => {
  cleanup();
  clearDraft();
  vi.restoreAllMocks();
  document.body.style.overflow = '';
});

describe('CoverImage', () => {
  it('normalizes Bangumi image URLs and applies CORS & lazy attributes', () => {
    expect(normalizeCoverUrl('http://lain.bgm.tv/pic/cover/l/12/34/test.jpg', 400)).toBe(
      'https://lain.bgm.tv/r/400/pic/cover/l/12/34/test.jpg',
    );
    expect(normalizeCoverUrl('https://lain.bgm.tv/r/200/pic/cover/l/12/34/test.jpg', 800)).toBe(
      'https://lain.bgm.tv/r/800/pic/cover/l/12/34/test.jpg',
    );

    render(
      <CoverImage
        src="https://lain.bgm.tv/pic/cover/l/12/34/test.jpg"
        alt="芙莉莲封面"
        width={400}
      />,
    );

    const img = screen.getByRole('img', { name: '芙莉莲封面' });
    expect(img).toHaveAttribute('src', 'https://lain.bgm.tv/r/400/pic/cover/l/12/34/test.jpg');
    expect(img).toHaveAttribute('crossorigin', 'anonymous');
    expect(img).toHaveAttribute('referrerpolicy', 'no-referrer');
    expect(img).toHaveAttribute('loading', 'lazy');
  });

  it('blocks unsafe URL schemes and degrades cleanly to fallback card', () => {
    expect(isSafeImageUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeImageUrl('vbscript:msgbox(1)')).toBe(false);
    expect(isSafeImageUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeImageUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
    expect(isSafeImageUrl('data:image/webp;base64,UklGRh4AAABXRUJQ')).toBe(true);
    expect(isSafeImageUrl('./images/demo.png')).toBe(true);

    const { rerender } = render(<CoverImage src="javascript:alert(1)" alt="危险链接" />);
    expect(screen.queryByRole('img', { name: '危险链接' })).toHaveAttribute(
      'data-testid',
      'cover-fallback',
    );
    expect(document.querySelector('img')).toBeNull();

    rerender(<CoverImage src={undefined} alt="无封面番剧" title="无封面番剧" />);
    expect(screen.getByTestId('cover-fallback')).toHaveTextContent('无封面番剧');
  });

  it('applies coverFit class mapping cleanly', () => {
    const { rerender } = render(
      <CoverImage src="https://example.com/a.jpg" alt="裁切测试" />,
    );
    expect(screen.getByRole('img', { name: '裁切测试' })).toHaveClass('object-cover', 'object-center');

    rerender(<CoverImage src="https://example.com/a.jpg" alt="裁切测试" coverFit="cover-top" />);
    expect(screen.getByRole('img', { name: '裁切测试' })).toHaveClass('object-cover', 'object-top');

    rerender(<CoverImage src="https://example.com/a.jpg" alt="裁切测试" coverFit="contain" />);
    expect(screen.getByRole('img', { name: '裁切测试' })).toHaveClass('object-contain');
  });

  it('falls back to typography card when image errors', () => {
    render(<CoverImage src="https://example.com/broken.jpg" alt="加载失败封面" />);
    const img = screen.getByRole('img', { name: '加载失败封面' });
    fireEvent.error(img);
    expect(document.querySelector('img')).toBeNull();
    expect(screen.getByTestId('cover-fallback')).toBeInTheDocument();
  });
});

describe('TopBar', () => {
  it('hides DIY edit button when meta.hideEditButton is true', async () => {
    const data = createFixtureData({
      meta: { title: '隐藏编辑按钮站', hideEditButton: true },
    });
    mockFetchWithData(data);

    render(
      <AppProvider>
        <TopBar />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: '隐藏编辑按钮站' })).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: /DIY 编辑模式/ })).not.toBeInTheDocument();
  });

  it('shows DIY edit button, draft banner, and toggles preview theme without creating draft', async () => {
    const data = createFixtureData();
    mockFetchWithData(data);

    render(
      <AppProvider>
        <TopBar />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: '测试痛板站点' })).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'DIY 编辑模式' })).toBeInTheDocument();
    expect(screen.queryByText('当前正在查看本地未发布草稿')).not.toBeInTheDocument();

    // 展示态切深色不触发未发布草稿
    fireEvent.click(screen.getByRole('button', { name: '切换为深色模式' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(screen.queryByText('当前正在查看本地未发布草稿')).not.toBeInTheDocument();
  });

  it('renders draft banner when local draft exists', () => {
    const draft = createFixtureData();
    writeDraft(draft);
    mockFetchWithData(draft);

    const onOpenPublish = vi.fn();
    render(
      <AppProvider>
        <TopBar onOpenPublish={onOpenPublish} />
      </AppProvider>,
    );

    expect(screen.getByText('当前正在查看本地未发布草稿')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '导出 / 发布' }));
    expect(onOpenPublish).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: '放弃草稿' })).toBeInTheDocument();
  });
});

describe('AnimeTierWallCard', () => {
  it('supports search, tier filtering, view toggle, C tier custom label, and modal details', async () => {
    const data = createFixtureData();
    mockFetchWithData(data);

    render(
      <AppProvider>
        <AnimeTierWallCard />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('葬送的芙莉莲')).toBeInTheDocument();
    });

    // C 档自定义梗名可见
    expect(screen.getAllByText(/创伤纪念碑/).length).toBeGreaterThanOrEqual(2);

    // 视图切换：海报墙 -> 紧凑文字墙
    const compactBtn = screen.getByRole('button', { name: '紧凑文字墙' });
    fireEvent.click(compactBtn);
    expect(compactBtn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('(动画第一季)')).toBeInTheDocument();

    // 实时搜索：匹配别名/评价
    const searchInput = screen.getByRole('searchbox', { name: '搜索番剧' });
    fireEvent.change(searchInput, { target: { value: '心理辅导' } });
    expect(screen.getByText('黑历史某作')).toBeInTheDocument();
    expect(screen.queryByText('葬送的芙莉莲')).not.toBeInTheDocument();

    // 清空搜索并点击条目弹出详情 ModalShell（验证 remark / review / Escape 关闭）
    fireEvent.click(screen.getByRole('button', { name: '清空搜索' }));
    expect(screen.getByText('葬送的芙莉莲')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /葬送的芙莉莲/ }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('动画第一季')).toBeInTheDocument();
    expect(within(dialog).getByText('后劲极大的奇幻公路片')).toBeInTheDocument();
    expect(document.body.style.overflow).toBe('hidden');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe('');
  });
});

describe('CharacterWallCard', () => {
  it('switches card/badge style and applies warm styling to 女儿 section', async () => {
    const data = createFixtureData();
    mockFetchWithData(data);

    render(
      <AppProvider>
        <CharacterWallCard />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(screen.getAllByText('阿尼亚').length).toBeGreaterThan(0);
    });

    const daughterSection = document.querySelector('[data-section="sec-daughter"]');
    expect(daughterSection).not.toBeNull();
    expect(daughterSection).toHaveClass('daughter-warm-surface');

    // 默认传 object-top 优先保住人物头部
    const frierenImg = screen.getByRole('img', { name: '芙莉莲' });
    expect(frierenImg).toHaveClass('object-cover', 'object-top');

    // 切换为圆形吧唧后仍保持 object-top
    const badgeBtn = screen.getByRole('button', { name: '圆形吧唧' });
    fireEvent.click(badgeBtn);
    expect(badgeBtn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('img', { name: '芙莉莲' })).toHaveClass('object-cover', 'object-top');

    // 点击角色弹出详情
    fireEvent.click(screen.getByRole('button', { name: /阿尼亚/ }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getAllByText('间谍过家家').length).toBeGreaterThanOrEqual(1);
    expect(within(dialog).getByText('哇库哇库！')).toBeInTheDocument();
  });
});

describe('WatchStatusCard, HeroCard, AnnualTimelineCard & App integration', () => {
  it('renders watching/planToWatch and triggers onArchiveClick', async () => {
    const data = createFixtureData();
    mockFetchWithData(data);
    const onArchiveClick = vi.fn();

    render(
      <AppProvider>
        <WatchStatusCard onArchiveClick={onArchiveClick} />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('脑洞学生会')).toBeInTheDocument();
    });
    expect(screen.getByText('第 6 话')).toBeInTheDocument();
    expect(screen.getByText('高优')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '归档 脑洞学生会' }));
    expect(onArchiveClick).toHaveBeenCalledWith('anime-watching');
  });

  it('renders HeroCard otaku age & VA tags and AnnualTimelineCard jump pills', async () => {
    const data = createFixtureData();
    mockFetchWithData(data);

    render(
      <AppProvider>
        <HeroCard />
        <AnnualTimelineCard />
      </AppProvider>,
    );

    const expectedAge = Math.max(1, new Date().getFullYear() - 2018);
    await waitFor(() => {
      expect(screen.getByTestId('otaku-age-badge')).toHaveTextContent(`宅龄 ${expectedAge} 年`);
    });
    expect(screen.getByText('声优控 · 凹酱')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: '17前' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: '24' })).toBeInTheDocument();
  });

  it('mounts BentoGrid ranking slot and renders App with synced theme vars', async () => {
    const data = createFixtureData();
    mockFetchWithData(data);

    render(
      <AppProvider>
        <BentoGrid h2lRankingSlot={<div data-testid="custom-ranking-slot">自定义排行槽</div>} />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('custom-ranking-slot')).toBeInTheDocument();
    });

    cleanup();
    mockFetchWithData(data);
    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: '测试痛板站点' })).toBeInTheDocument();
    });
    expect(document.documentElement.dataset.preset).toBe('bento-light');
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(document.documentElement.style.getPropertyValue('--card-radius')).toBe('20px');
  });
});
