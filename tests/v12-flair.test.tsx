import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFallbackData } from '../src/data/defaults';
import { AppProvider } from '../src/store/useAppStore';
import { clearDraft, writeDraft } from '../src/store/storage';
import type { AnimeBentoData, BgmConfig } from '../src/types/schema';
import { CharacterWallCard } from '../src/components/modules/CharacterWallCard';
import { HeroCard } from '../src/components/modules/HeroCard';
import { MiniBgmPlayer } from '../src/components/common/MiniBgmPlayer';
import { ModuleContentEditorModal } from '../src/components/editor/ModuleContentEditors';

function createFlairFixture(overrides?: Partial<AnimeBentoData>): AnimeBentoData {
  const base = createFallbackData();
  return {
    ...base,
    meta: {
      ...base.meta,
      title: 'M15 测试痛板',
    },
    profile: {
      nickname: '星云猫娘',
      otakuSinceYear: 2019,
      bio: '测试签名',
      favoriteVoiceActorIds: [],
      tags: ['剧情党'],
      avatarQuotes: ['第一句名台词', '第二句名台词', '第三句名台词'],
    },
    catalog: {
      anime: {},
      characters: {
        'char-frieren': {
          id: 'char-frieren',
          kind: 'character',
          name: '芙莉莲',
          sourceWork: '葬送的芙莉莲',
        },
        'char-fern': {
          id: 'char-fern',
          kind: 'character',
          name: '菲伦',
          sourceWork: '葬送的芙莉莲',
        },
      },
      voiceActors: {},
    },
    annualAnime: [],
    animeTierWall: {
      defaultView: 'poster',
      watchingBadgeLabel: '在看',
      tiers: [{ id: 'tier-s', label: 'S', color: '#e11d48', entries: [] }],
    },
    characterWall: {
      displayStyle: 'card',
      enableHoloEffect: true,
      sections: [
        {
          id: 'sec-main',
          label: '本命',
          color: '#ec4899',
          entries: [{ characterId: 'char-frieren' }],
        },
        {
          id: 'sec-sub',
          label: '副推',
          color: '#6366f1',
          entries: [{ characterId: 'char-fern' }],
        },
      ],
    },
    watchStatus: { watching: [], planToWatch: [] },
    bgm: { enabled: false, tracks: [] },
    ...overrides,
  };
}

describe('M15 3D 全息吧唧 / 头像台词气泡 / 轻量静态 BGM 播放器', () => {
  beforeEach(() => {
    clearDraft();
    window.history.replaceState({}, '', '/');
  });

  afterEach(() => {
    cleanup();
    clearDraft();
    vi.useRealTimers();
    vi.restoreAllMocks();
    window.history.replaceState({}, '', '/');
  });

  describe('CharacterWallCard 全息镭射光效', () => {
    it('enableHoloEffect=true 时挂载全息类名并在指针移动/离开时更新与复位 CSS 变量', () => {
      const fixture = createFlairFixture({
        characterWall: {
          ...createFlairFixture().characterWall,
          displayStyle: 'card',
          enableHoloEffect: true,
        },
      });
      writeDraft(fixture);

      const { container } = render(
        <AppProvider>
          <CharacterWallCard />
        </AppProvider>,
      );

      const holoItems = container.querySelectorAll('.holo-item');
      expect(holoItems.length).toBe(2);

      const target = holoItems[0] as HTMLElement;
      vi.spyOn(target, 'getBoundingClientRect').mockReturnValue({
        x: 0,
        y: 0,
        left: 0,
        top: 0,
        width: 100,
        height: 100,
        right: 100,
        bottom: 100,
        toJSON: () => ({}),
      });

      fireEvent.pointerMove(target, { clientX: 80, clientY: 20 });
      expect(target.style.getPropertyValue('--holo-x')).toBe('80.00');
      expect(target.style.getPropertyValue('--holo-y')).toBe('20.00');

      fireEvent.pointerLeave(target);
      expect(target.style.getPropertyValue('--holo-x')).toBe('50');
      expect(target.style.getPropertyValue('--holo-y')).toBe('50');
    });

    it('圆形吧唧模式在 enableHoloEffect=true 时挂载 .holo-item--badge', () => {
      const fixture = createFlairFixture({
        characterWall: {
          ...createFlairFixture().characterWall,
          displayStyle: 'badge',
          enableHoloEffect: true,
        },
      });
      writeDraft(fixture);

      const { container } = render(
        <AppProvider>
          <CharacterWallCard />
        </AppProvider>,
      );

      expect(container.querySelectorAll('.holo-item.holo-item--badge').length).toBe(2);
    });

    it('enableHoloEffect=false 时移除全息类名，编辑态点击「全息光效」开关可实时切换', () => {
      window.history.replaceState({}, '', '/?edit=1');
      const fixture = createFlairFixture({
        characterWall: {
          ...createFlairFixture().characterWall,
          enableHoloEffect: false,
        },
      });
      writeDraft(fixture);

      const { container } = render(
        <AppProvider>
          <CharacterWallCard />
        </AppProvider>,
      );

      expect(container.querySelectorAll('.holo-item').length).toBe(0);

      const toggleBtn = screen.getByRole('button', { name: '全息光效' });
      expect(toggleBtn).toHaveAttribute('aria-pressed', 'false');

      fireEvent.click(toggleBtn);
      expect(toggleBtn).toHaveAttribute('aria-pressed', 'true');
      expect(container.querySelectorAll('.holo-item').length).toBe(2);

      fireEvent.click(toggleBtn);
      expect(toggleBtn).toHaveAttribute('aria-pressed', 'false');
      expect(container.querySelectorAll('.holo-item').length).toBe(0);
    });
  });

  describe('HeroCard 头像名台词气泡', () => {
    it('点击头像弹出台词，连续点击不立即重复，3500ms 后自动收起且卸载清理定时器', () => {
      vi.useFakeTimers();
      const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
      const fixture = createFlairFixture();
      const quotes = fixture.profile.avatarQuotes!;
      writeDraft(fixture);

      const { unmount } = render(
        <AppProvider>
          <HeroCard />
        </AppProvider>,
      );

      const avatarBtn = screen.getByRole('button', { name: /点击查看 星云猫娘 的名台词/ });
      expect(screen.queryByTestId('avatar-quote-bubble')).not.toBeInTheDocument();

      fireEvent.click(avatarBtn);
      const firstBubble = screen.getByTestId('avatar-quote-bubble');
      const firstText = firstBubble.textContent?.trim() ?? '';
      expect(quotes).toContain(firstText);

      // 连续点击 10 次，验证每次均不与上一句相同
      let prevText = firstText;
      for (let i = 0; i < 10; i += 1) {
        act(() => {
          vi.advanceTimersByTime(1000);
        });
        fireEvent.click(avatarBtn);
        const currentText = screen.getByTestId('avatar-quote-bubble').textContent?.trim() ?? '';
        expect(quotes).toContain(currentText);
        expect(currentText).not.toBe(prevText);
        prevText = currentText;
      }

      // 最后一次点击重置了计时器：3000ms 内仍存在，满 3500ms 后自动消失
      act(() => {
        vi.advanceTimersByTime(3000);
      });
      expect(screen.getByTestId('avatar-quote-bubble')).toBeInTheDocument();

      act(() => {
        vi.advanceTimersByTime(500);
      });
      expect(screen.queryByTestId('avatar-quote-bubble')).not.toBeInTheDocument();

      // 再次点击后直接卸载，必须调用 clearTimeout 防止泄漏
      fireEvent.click(avatarBtn);
      expect(screen.getByTestId('avatar-quote-bubble')).toBeInTheDocument();
      const callsBeforeUnmount = clearTimeoutSpy.mock.calls.length;
      unmount();
      expect(clearTimeoutSpy.mock.calls.length).toBeGreaterThan(callsBeforeUnmount);
    });

    it('空 avatarQuotes 时头像不可点击弹出空气泡', () => {
      const fixture = createFlairFixture({
        profile: {
          ...createFlairFixture().profile,
          avatarQuotes: [],
        },
      });
      writeDraft(fixture);

      const { container } = render(
        <AppProvider>
          <HeroCard />
        </AppProvider>,
      );

      expect(screen.queryByRole('button', { name: /名台词/ })).not.toBeInTheDocument();
      const avatar = container.querySelector('img, [role="img"]');
      if (avatar) {
        fireEvent.click(avatar);
      }
      expect(screen.queryByTestId('avatar-quote-bubble')).not.toBeInTheDocument();
    });
  });

  describe('MiniBgmPlayer 轻量静态 BGM 播放器', () => {
    it('未启用或歌单为空时返回 null（零 DOM、零请求）', () => {
      const { container: c1 } = render(<MiniBgmPlayer bgm={undefined} />);
      expect(c1.firstChild).toBeNull();

      const { container: c2 } = render(
        <MiniBgmPlayer
          bgm={{
            enabled: false,
            tracks: [{ id: 't1', title: '曲目 A', url: './audio/a.mp3' }],
          }}
        />,
      );
      expect(c2.firstChild).toBeNull();

      const { container: c3 } = render(<MiniBgmPlayer bgm={{ enabled: true, tracks: [] }} />);
      expect(c3.firstChild).toBeNull();
    });

    it('拒绝 javascript: / data: / blob: 等非安全音频 URL', () => {
      const unsafeOnly: BgmConfig = {
        enabled: true,
        tracks: [
          { id: 'u1', title: 'XSS1', url: 'javascript:alert(1)' },
          { id: 'u2', title: 'XSS2', url: 'data:audio/mp3;base64,AAAA' },
          { id: 'u3', title: 'Blob', url: 'blob:https://example.com/123' },
        ],
      };

      const { container } = render(<MiniBgmPlayer bgm={unsafeOnly} />);
      expect(container.firstChild).toBeNull();

      const mixed: BgmConfig = {
        enabled: true,
        tracks: [
          ...unsafeOnly.tracks,
          { id: 's1', title: '安全曲目', artist: '某社团', url: './audio/safe.mp3' },
        ],
      };

      render(<MiniBgmPlayer bgm={mixed} />);
      expect(screen.getByTestId('mini-bgm-player')).toBeInTheDocument();
      expect(screen.getByText('安全曲目')).toBeInTheDocument();
      expect(screen.queryByText('XSS1')).not.toBeInTheDocument();
      expect(screen.queryByText('Blob')).not.toBeInTheDocument();
    });

    it('严禁 autoplay、preload="none"，且卸载时调用 audio.pause()', () => {
      const pauseSpy = vi
        .spyOn(window.HTMLMediaElement.prototype, 'pause')
        .mockImplementation(() => {});

      const { container, unmount } = render(
        <MiniBgmPlayer
          bgm={{
            enabled: true,
            tracks: [
              { id: 't1', title: '第一首', url: 'https://example.com/a.mp3' },
              { id: 't2', title: '第二首', url: './audio/b.mp3' },
            ],
          }}
        />,
      );

      const audio = container.querySelector('audio') as HTMLAudioElement;
      expect(audio).not.toBeNull();
      expect(audio.autoplay).toBe(false);
      expect(audio).not.toHaveAttribute('autoplay');
      expect(audio.getAttribute('preload')).toBe('none');

      // 展开列表验证曲目渲染与切歌控件存在
      fireEvent.click(screen.getByRole('button', { name: '展开曲目列表' }));
      expect(screen.getByText('第二首')).toBeInTheDocument();

      pauseSpy.mockClear();
      unmount();
      expect(pauseSpy).toHaveBeenCalledTimes(1);
    });

    it('将 public/audio/... 前缀规范化为 ./audio/...（M4）', () => {
      const { container } = render(
        <MiniBgmPlayer
          bgm={{
            enabled: true,
            tracks: [{ id: 'pub-1', title: '本地BGM', url: 'public/audio/opening.mp3' }],
          }}
        />,
      );

      const audio = container.querySelector('audio') as HTMLAudioElement;
      expect(audio).not.toBeNull();
      expect(audio.getAttribute('src')).toBe('./audio/opening.mp3');
    });
  });

  describe('HeroEditor 台词与 BGM 配置编辑', () => {
    it('保存名台词时自动 trim 去空并拦截非法 BGM URL', () => {
      const fixture = createFlairFixture();
      writeDraft(fixture);

      render(
        <AppProvider>
          <ModuleContentEditorModal activeModule="hero" onClose={() => {}} />
        </AppProvider>,
      );

      const quotesInput = screen.getByLabelText(/头像名台词/);
      fireEvent.change(quotesInput, {
        target: { value: '  你好世界  \n\n  第二句台词  ' },
      });
      fireEvent.click(screen.getByRole('button', { name: '保存台词' }));
      expect(screen.getByText('已保存台词')).toBeInTheDocument();
      expect((quotesInput as HTMLTextAreaElement).value).toBe('你好世界\n第二句台词');

      fireEvent.change(screen.getByLabelText('BGM 曲目标题'), {
        target: { value: '危险曲目' },
      });
      fireEvent.change(screen.getByLabelText('BGM 音频地址'), {
        target: { value: 'javascript:alert(1)' },
      });
      fireEvent.click(screen.getByRole('button', { name: '添加曲目' }));
      expect(screen.getByRole('alert')).toHaveTextContent('音频地址不安全或格式无效');

      fireEvent.change(screen.getByLabelText('BGM 曲目标题'), {
        target: { value: '合法曲目' },
      });
      fireEvent.change(screen.getByLabelText('BGM 音频地址'), {
        target: { value: './audio/theme.mp3' },
      });
      fireEvent.click(screen.getByRole('button', { name: '添加曲目' }));
      expect(screen.getByText('合法曲目')).toBeInTheDocument();
    });
  });
});
