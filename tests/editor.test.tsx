import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFallbackData } from '../src/data/defaults';
import { serializeAnimeBentoData } from '../src/data/migrate';
import { AppProvider, useAppStore } from '../src/store/useAppStore';
import { clearDraft, clearGitHubPat, readGitHubPat } from '../src/store/storage';
import type { AnimeBentoData } from '../src/types/schema';
import { BentoGrid } from '../src/components/layout/BentoGrid';
import {
  ArchiveWatchingModal,
  applyBatchCoverToData,
} from '../src/components/editor/ModuleContentEditors';
import { BatchCoverWizardModal } from '../src/components/editor/BatchCoverWizardModal';
import { EditToolbar } from '../src/components/editor/EditToolbar';
import { FrameworkManagerModal } from '../src/components/editor/FrameworkManagerModal';
import { PublishModal } from '../src/components/editor/PublishModal';
import { ThemeDrawer } from '../src/components/editor/ThemeDrawer';
import { ModalShell } from '../src/components/common/ModalShell';
import { App } from '../src/App';

function createEditorFixture(): AnimeBentoData {
  const base = createFallbackData();
  return {
    ...base,
    meta: {
      ...base.meta,
      title: '编辑测试痛板',
      githubRepo: 'alice/anime-bento',
      githubBranch: 'main',
      dataFilePath: 'public/data.json',
      hideEditButton: false,
    },
    catalog: {
      anime: {
        'anime-watch-1': {
          id: 'anime-watch-1',
          kind: 'anime',
          name: '脑洞学生会',
        },
        'anime-tier-1': {
          id: 'anime-tier-1',
          kind: 'anime',
          name: '葬送的芙莉莲',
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
          entries: [{ animeId: 'anime-tier-1' }],
        },
        { id: 'tier-s', label: 'S', color: '#f59e0b', entries: [] },
        { id: 'tier-a', label: 'A', color: '#6366f1', entries: [] },
        { id: 'tier-b', label: 'B', color: '#10b981', entries: [] },
        {
          id: 'tier-c',
          label: 'C',
          subtitle: '创伤纪念碑',
          color: '#64748b',
          entries: [],
        },
      ],
    },
    watchStatus: {
      watching: [{ animeId: 'anime-watch-1', progress: '第 8 话' }],
      planToWatch: [],
    },
  };
}

function mockFetchFixture(payload: AnimeBentoData) {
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
  clearDraft();
  clearGitHubPat();
  document.documentElement.dataset.theme = 'light';
  document.documentElement.dataset.preset = 'bento-light';
  document.body.style.overflow = '';
});

afterEach(() => {
  cleanup();
  clearDraft();
  clearGitHubPat();
  vi.restoreAllMocks();
  document.body.style.overflow = '';
});

describe('M3 editor interactions', () => {
  it('enforces allowedSpans strictly and sets touch-action: none only on drag handles', async () => {
    const fixture = createEditorFixture();
    mockFetchFixture(fixture);

    render(
      <AppProvider>
        <BentoGrid editable showDisabled />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(screen.getByLabelText('拖拽排序 年度动画时间轴')).toBeInTheDocument();
    });

    // 不支持 half 的模块绝不能渲染宽度切换按钮
    expect(screen.queryByRole('button', { name: /切换 年度动画时间轴 宽度/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /切换 番剧分级墙 宽度/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /切换 从夯到拉排行器 宽度/ })).not.toBeInTheDocument();

    // 支持 half/full 的模块可以切换宽度
    const heroToggle = screen.getByRole('button', { name: /切换 痛板名片 宽度为半宽/ });
    fireEvent.click(heroToggle);
    expect(document.querySelector('[data-bento-item="hero"]')).toHaveAttribute(
      'data-bento-span',
      'half',
    );

    // 拖拽手柄必须设置 touch-action: none
    const dragHandle = screen.getByLabelText('拖拽排序 痛板名片');
    expect(dragHandle.style.touchAction).toBe('none');

    // 上移/下移与显隐开关可用
    const hideTimeline = screen.getByRole('button', { name: '隐藏 年度动画时间轴' });
    fireEvent.click(hideTimeline);
    expect(screen.getByRole('button', { name: '显示 年度动画时间轴' })).toBeInTheDocument();
  });

  it('archives a watching anime to target tier keeping the exact same animeId', async () => {
    const fixture = createEditorFixture();
    mockFetchFixture(fixture);

    function ArchiveHarness() {
      const { data } = useAppStore();
      return (
        <div>
          <div data-testid="watching-count">{data.watchStatus.watching.length}</div>
          <div data-testid="a-tier-ids">
            {(data.animeTierWall.tiers.find((t) => t.id === 'tier-a')?.entries ?? [])
              .map((entry) => entry.animeId)
              .join(',')}
          </div>
          <div data-testid="a-tier-reviews">
            {(data.animeTierWall.tiers.find((t) => t.id === 'tier-a')?.entries ?? [])
              .map((entry) => entry.review ?? '')
              .join(',')}
          </div>
          <div data-testid="catalog-count">{Object.keys(data.catalog.anime).length}</div>
          <ArchiveWatchingModal animeId="anime-watch-1" onClose={() => undefined} />
        </div>
      );
    }

    render(
      <AppProvider>
        <ArchiveHarness />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('watching-count')).toHaveTextContent('1');
    });
    expect(screen.getByTestId('catalog-count')).toHaveTextContent('2');

    const dialog = screen.getByTestId('archive-watching-modal');
    fireEvent.click(within(dialog).getByRole('button', { name: 'A' }));
    fireEvent.change(within(dialog).getByLabelText(/归档短评/), {
      target: { value: '非常欢乐的日常番' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: '确认归档到 A' }));

    expect(screen.getByTestId('watching-count')).toHaveTextContent('0');
    expect(screen.getByTestId('a-tier-ids')).toHaveTextContent('anime-watch-1');
    expect(screen.getByTestId('a-tier-reviews')).toHaveTextContent('非常欢乐的日常番');
    // 没有重复创建新实体
    expect(screen.getByTestId('catalog-count')).toHaveTextContent('2');
  });

  it('keeps PAT exclusively in sessionStorage and never leaks it into exported JSON', async () => {
    const fixture = createEditorFixture();
    mockFetchFixture(fixture);

    const secretPat = 'github_pat_LEAK_CHECK_987654321';

    function PublishHarness() {
      const { data } = useAppStore();
      return (
        <div>
          <pre data-testid="serialized-output">{serializeAnimeBentoData(data)}</pre>
          <PublishModal open onClose={() => undefined} />
        </div>
      );
    }

    render(
      <AppProvider>
        <PublishHarness />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('publish-modal')).toBeInTheDocument();
    });

    // GitHub 网页直达编辑按钮可见
    expect(screen.getByRole('link', { name: /在 GitHub 网页端打开编辑/ })).toHaveAttribute(
      'href',
      'https://github.com/alice/anime-bento/edit/main/public/data.json',
    );

    // 进阶 PAT 面板默认折叠
    const accordionBtn = screen.getByRole('button', {
      name: /可选进阶：GitHub Fine-Grained PAT 直推/,
    });
    expect(accordionBtn).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(accordionBtn);
    expect(accordionBtn).toHaveAttribute('aria-expanded', 'true');

    const patInput = screen.getByLabelText(/Fine-Grained PAT/);
    fireEvent.change(patInput, { target: { value: secretPat } });

    expect(readGitHubPat()).toBe(secretPat);
    expect(JSON.stringify(localStorage)).not.toContain(secretPat);
    expect(screen.getByTestId('serialized-output').textContent).not.toContain(secretPat);

    // 立即清除 PAT
    fireEvent.click(screen.getByRole('button', { name: /立即清除 PAT/ }));
    expect(readGitHubPat()).toBeNull();
  });

  it('blocks unsafe background image URLs in ThemeDrawer', async () => {
    const fixture = createEditorFixture();
    mockFetchFixture(fixture);

    render(
      <AppProvider>
        <ThemeDrawer open onClose={() => undefined} />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('theme-drawer')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: '图片 URL' }));
    const input = screen.getByLabelText('背景图片 URL');
    fireEvent.change(input, { target: { value: 'javascript:alert(1)' } });
    expect(screen.getByRole('alert')).toHaveTextContent(/图片地址不安全/);
  });

  it('wires EditToolbar and preserves h2lRankingSlot inside App', async () => {
    const fixture = createEditorFixture();
    mockFetchFixture(fixture);

    render(<App h2lRankingSlot={<div data-testid="ranking-slot-sentinel">排行插槽</div>} />);

    await waitFor(() => {
      expect(screen.getByTestId('ranking-slot-sentinel')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'DIY 编辑模式' }));
    expect(screen.getByRole('toolbar', { name: 'DIY 编辑工具条' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '外观换肤' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /批量补全封面/ })).toBeInTheDocument();
    expect(screen.getByTestId('ranking-slot-sentinel')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '退出编辑态' }));
    expect(screen.queryByRole('toolbar', { name: 'DIY 编辑工具条' })).not.toBeInTheDocument();
  });

  it('closes only the topmost modal on Escape when BatchCoverWizardModal is stacked over ModalShell', () => {
    const closeBase = vi.fn();
    const closeTop = vi.fn();

    const { rerender } = render(
      <>
        <ModalShell open onClose={closeBase} title="底层弹窗" testId="base-modal">
          <div>base</div>
        </ModalShell>
        <BatchCoverWizardModal open items={[]} onClose={closeTop} onApply={() => undefined} />
      </>,
    );

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(closeTop).toHaveBeenCalledTimes(1);
    expect(closeBase).toHaveBeenCalledTimes(0);

    rerender(
      <>
        <ModalShell open onClose={closeBase} title="底层弹窗" testId="base-modal">
          <div>base</div>
        </ModalShell>
        <BatchCoverWizardModal open={false} items={[]} onClose={closeTop} onApply={() => undefined} />
      </>,
    );

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(closeBase).toHaveBeenCalledTimes(1);
  });

  it('preserves existing coverUrl when applyBatchCoverToData receives an empty coverUrl', () => {
    const fixture = createEditorFixture();
    fixture.catalog.anime['anime-tier-1'].coverUrl = 'https://lain.bgm.tv/pic/cover/m/keep.jpg';

    const next = applyBatchCoverToData(fixture, {
      kind: 'anime',
      id: 'anime-tier-1',
      coverUrl: '   ',
      bangumiId: 42,
    });

    expect(next.catalog.anime['anime-tier-1'].coverUrl).toBe(
      'https://lain.bgm.tv/pic/cover/m/keep.jpg',
    );
    expect(next.catalog.anime['anime-tier-1'].bangumiId).toBe(42);
  });

  it('does not mark data dirty when PublishModal repo fields blur unchanged', async () => {
    const fixture = createEditorFixture();
    mockFetchFixture(fixture);

    function DirtyHarness() {
      const { hasDraft } = useAppStore();
      return (
        <div>
          <div data-testid="has-draft">{String(hasDraft)}</div>
          <PublishModal open onClose={() => undefined} />
        </div>
      );
    }

    render(
      <AppProvider>
        <DirtyHarness />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('publish-modal')).toBeInTheDocument();
    });
    expect(screen.getByTestId('has-draft')).toHaveTextContent('false');

    fireEvent.click(
      screen.getByRole('button', { name: /可选进阶：GitHub Fine-Grained PAT 直推/ }),
    );
    const repoInput = screen.getByLabelText(/GitHub 仓库/);
    const branchInput = screen.getByLabelText(/分支名/);
    const pathInput = screen.getByLabelText(/数据文件路径/);

    await waitFor(() => {
      expect(repoInput).toHaveValue('alice/anime-bento');
    });

    fireEvent.focus(repoInput);
    fireEvent.blur(repoInput);
    fireEvent.focus(branchInput);
    fireEvent.blur(branchInput);
    fireEvent.focus(pathInput);
    fireEvent.blur(pathInput);

    expect(screen.getByTestId('has-draft')).toHaveTextContent('false');
  });

  it('FrameworkManagerModal manages anime tiers, preserves all entries on preset switch and non-empty delete', async () => {
    const fixture = createEditorFixture();
    fixture.catalog.anime['anime-extra-1'] = {
      id: 'anime-extra-1',
      kind: 'anime',
      name: '命运石之门',
    };
    fixture.catalog.anime['anime-extra-2'] = {
      id: 'anime-extra-2',
      kind: 'anime',
      name: 'CLANNAD',
    };
    fixture.animeTierWall.tiers[4].entries = [{ animeId: 'anime-extra-1' }];
    fixture.animeTierWall.tiers.push({
      id: 'tier-overflow',
      label: 'D',
      color: '#0ea5e9',
      entries: [{ animeId: 'anime-extra-2' }],
    });
    mockFetchFixture(fixture);

    function FrameworkHarness() {
      const { data } = useAppStore();
      const totalAnime = data.animeTierWall.tiers.reduce((s, t) => s + t.entries.length, 0);
      return (
        <div>
          <div data-testid="tier-count">{data.animeTierWall.tiers.length}</div>
          <div data-testid="total-anime">{totalAnime}</div>
          <div data-testid="watching-badge-val">
            {JSON.stringify(data.animeTierWall.watchingBadgeLabel)}
          </div>
          <div data-testid="tier-snapshot">
            {data.animeTierWall.tiers
              .map((t) => `${t.label}:${t.color}:${t.entries.map((e) => e.animeId).join('|')}`)
              .join(';')}
          </div>
          <FrameworkManagerModal open initialTab="anime" onClose={() => undefined} />
        </div>
      );
    }

    render(
      <AppProvider>
        <FrameworkHarness />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('framework-manager-modal')).toBeInTheDocument();
      expect(screen.getByTestId('tier-count')).toHaveTextContent('6');
    });

    // 自定义「在看」角标文案 + 空串提示
    expect(screen.getByText('留空将隐藏分级墙上的自动「在看」角标')).toBeInTheDocument();
    const badgeInput = screen.getByLabelText('「在看」联动角标文案');
    fireEvent.change(badgeInput, { target: { value: '' } });
    expect(screen.getByTestId('watching-badge-val')).toHaveTextContent('""');
    fireEvent.change(badgeInput, { target: { value: '追番中' } });
    expect(screen.getByTestId('watching-badge-val')).toHaveTextContent('"追番中"');

    // 新增档位
    fireEvent.click(screen.getByRole('button', { name: '新增档位' }));
    expect(screen.getByTestId('tier-count')).toHaveTextContent('7');

    // 改名与改色
    const nameInput1 = screen.getByLabelText('档位名称 1');
    fireEvent.change(nameInput1, { target: { value: '殿堂' } });
    const colorInput1 = screen.getByLabelText('档位颜色 殿堂');
    fireEvent.change(colorInput1, { target: { value: '#123456' } });
    expect(screen.getByTestId('tier-snapshot').textContent).toContain('殿堂:#123456:anime-tier-1');

    // 删除非空档位强制选择转移目标
    fireEvent.click(screen.getByRole('button', { name: '删除档位 殿堂' }));
    const transferRegion = screen.getByRole('region', { name: '转移并删除档位 殿堂' });
    const select = within(transferRegion).getByRole('combobox');
    fireEvent.change(select, { target: { value: 'tier-s' } });
    fireEvent.click(within(transferRegion).getByRole('button', { name: '确认删除转移' }));

    expect(screen.getByTestId('tier-count')).toHaveTextContent('6');
    expect(screen.getByTestId('total-anime')).toHaveTextContent('3');
    expect(screen.getByTestId('tier-snapshot').textContent).toContain('S:#f59e0b:anime-tier-1');

    // 一键套用预设：6 档 -> 5 档（五档 A ~ E），严禁丢失条目（总条目数守恒）
    fireEvent.click(screen.getByRole('button', { name: '五档 A ~ E' }));
    expect(screen.getByTestId('tier-count')).toHaveTextContent('5');
    expect(screen.getByTestId('total-anime')).toHaveTextContent('3');
    expect(screen.getByTestId('tier-snapshot').textContent).toContain('anime-extra-1');
    expect(screen.getByTestId('tier-snapshot').textContent).toContain('anime-extra-2');
    expect(screen.getByTestId('tier-snapshot').textContent).toContain('anime-tier-1');
  });

  it('FrameworkManagerModal preserves empty input and trailing spaces while renaming tier and commits on blur', async () => {
    const fixture = createEditorFixture();
    mockFetchFixture(fixture);

    function DraftHarness() {
      const { data } = useAppStore();
      return (
        <div>
          <div data-testid="first-tier-label">{data.animeTierWall.tiers[0]?.label}</div>
          <div data-testid="first-tier-id">{data.animeTierWall.tiers[0]?.id}</div>
          <FrameworkManagerModal open initialTab="anime" onClose={() => undefined} />
        </div>
      );
    }

    render(
      <AppProvider>
        <DraftHarness />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('framework-manager-modal')).toBeInTheDocument();
    });

    const originalId = screen.getByTestId('first-tier-id').textContent;
    const nameInput = screen.getByLabelText('档位名称 1') as HTMLInputElement;

    // 清空时不回弹成 tier-id
    fireEvent.change(nameInput, { target: { value: '' } });
    expect(nameInput.value).toBe('');
    expect(nameInput.value).not.toBe(originalId);

    // 输入带尾随空格时不吞空格
    fireEvent.change(nameInput, { target: { value: 'My ' } });
    expect(nameInput.value).toBe('My ');

    // 继续输入含空格的新名称并在失焦后正确保存
    fireEvent.change(nameInput, { target: { value: 'My Tier' } });
    expect(nameInput.value).toBe('My Tier');
    fireEvent.blur(nameInput);

    expect(nameInput.value).toBe('My Tier');
    expect(screen.getByTestId('first-tier-label')).toHaveTextContent('My Tier');
  });

  it('FrameworkManagerModal manages character sections, warmStyle toggle, and transfer delete', async () => {
    const fixture = createEditorFixture();
    fixture.catalog.characters = {
      'char-1': { id: 'char-1', kind: 'character', name: '蕾姆' },
    };
    fixture.characterWall.sections = [
      { id: 'sec-1', label: '本命', color: '#e11d48', warmStyle: false, entries: [{ characterId: 'char-1' }] },
      { id: 'sec-2', label: '女儿', color: '#f97316', warmStyle: true, entries: [] },
    ];
    mockFetchFixture(fixture);

    function CharFrameworkHarness() {
      const { data } = useAppStore();
      return (
        <div>
          <div data-testid="sec-snapshot">
            {data.characterWall.sections
              .map((s) => `${s.label}:warm=${Boolean(s.warmStyle)}:${s.entries.map((e) => e.characterId).join('|')}`)
              .join(';')}
          </div>
          <FrameworkManagerModal open initialTab="character" onClose={() => undefined} />
        </div>
      );
    }

    render(
      <AppProvider>
        <CharFrameworkHarness />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(screen.getByLabelText('分区暖色调 本命')).toBeInTheDocument();
    });

    // 切换 warmStyle
    fireEvent.click(screen.getByLabelText('分区暖色调 本命'));
    expect(screen.getByTestId('sec-snapshot').textContent).toContain('本命:warm=true:char-1');

    // 删除非空分区并转移角色到「女儿」
    fireEvent.click(screen.getByRole('button', { name: '删除分区 本命' }));
    const transferRegion = screen.getByRole('region', { name: '转移并删除分区 本命' });
    fireEvent.click(within(transferRegion).getByRole('button', { name: '确认删除转移' }));
    expect(screen.getByTestId('sec-snapshot').textContent).toBe('女儿:warm=true:char-1');

    // 仅剩 1 个分区时禁止删除
    expect(screen.getByRole('button', { name: '删除分区 女儿' })).toBeDisabled();
  });

  it('EditToolbar highlights pending missing covers and shows soft complete state at zero', () => {
    const onOpenFramework = vi.fn();
    const { rerender } = render(
      <EditToolbar
        missingCoverCount={3}
        onOpenTheme={() => undefined}
        onOpenFramework={onOpenFramework}
        onOpenBatchCover={() => undefined}
        onOpenPublish={() => undefined}
        onExitEdit={() => undefined}
      />,
    );

    const pendingBtn = screen.getByRole('button', { name: /批量补全封面/ });
    expect(pendingBtn).toHaveAttribute('data-state', 'pending');
    expect(pendingBtn).toHaveTextContent('批量补全封面 · 待补 3 项');

    fireEvent.click(screen.getByRole('button', { name: '管理档位/分区' }));
    expect(onOpenFramework).toHaveBeenCalledTimes(1);

    rerender(
      <EditToolbar
        missingCoverCount={0}
        onOpenTheme={() => undefined}
        onOpenFramework={onOpenFramework}
        onOpenBatchCover={() => undefined}
        onOpenPublish={() => undefined}
        onExitEdit={() => undefined}
      />,
    );

    const completeBtn = screen.getByRole('button', { name: /批量补全封面/ });
    expect(completeBtn).toHaveAttribute('data-state', 'complete');
    expect(completeBtn).toHaveTextContent('批量补全封面 · 已完成');
  });

  it('TopBar hides publish button when hideEditButton is true and not in edit mode', async () => {
    const fixture = createEditorFixture();
    fixture.meta.hideEditButton = true;
    mockFetchFixture(fixture);

    render(<App h2lRankingSlot={<div>slot</div>} />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: fixture.meta.title })).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: '导入与发布' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'DIY 编辑模式' })).not.toBeInTheDocument();
  });

  it('PublishModal toggles meta.hideEditButton and persists it in serialized JSON', async () => {
    const fixture = createEditorFixture();
    mockFetchFixture(fixture);

    function LockModeHarness() {
      const { data } = useAppStore();
      return (
        <div>
          <pre data-testid="serialized-lock-output">{serializeAnimeBentoData(data)}</pre>
          <PublishModal open onClose={() => undefined} />
        </div>
      );
    }

    render(
      <AppProvider>
        <LockModeHarness />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('publish-modal')).toBeInTheDocument();
    });

    const toggle = screen.getByRole('checkbox', {
      name: '展示锁定模式（对访客隐藏编辑入口）',
    });
    expect(toggle).not.toBeChecked();

    fireEvent.click(toggle);
    expect(toggle).toBeChecked();

    const parsed = JSON.parse(screen.getByTestId('serialized-lock-output').textContent ?? '{}');
    expect(parsed.meta.hideEditButton).toBe(true);
  });
});
