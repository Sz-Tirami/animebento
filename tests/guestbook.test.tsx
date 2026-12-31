import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AnimeBentoData, GuestbookConfig } from '../src/types/schema';
import { createFallbackData } from '../src/data/defaults';
import { AppProvider, useAppStore } from '../src/store/useAppStore';
import { getStorageKey, STORAGE_NAMES } from '../src/store/storage';
import { BentoGrid } from '../src/components/layout/BentoGrid';
import {
  GuestbookCard,
  WALINE_MAX_DATAURL_BYTES,
  WALINE_MAX_RAW_IMAGE_BYTES,
  uploadWalineImage,
} from '../src/components/modules/GuestbookCard';
import { GuestbookConfigModal } from '../src/components/editor/GuestbookConfigModal';
import { useState } from 'react';

function seedDraft(mutator: (draft: AnimeBentoData) => void): void {
  const draft = createFallbackData();
  mutator(draft);
  window.localStorage.setItem(getStorageKey(STORAGE_NAMES.draft), JSON.stringify(draft));
}

function getInjectedExternalScripts(): HTMLScriptElement[] {
  return Array.from(document.querySelectorAll('script')).filter((el) => {
    const src = el.getAttribute('src') ?? '';
    return src.includes('waline') || src.includes('twikoo') || src.includes('giscus');
  });
}

function getInjectedWalineLinks(): HTMLLinkElement[] {
  return Array.from(document.querySelectorAll('link[data-animebento-waline-css]'));
}

function StoreGuestbookHarness({
  editMode,
  themeMode = 'light',
}: {
  editMode: boolean;
  themeMode?: 'light' | 'dark';
}) {
  const { data, setEditMode } = useAppStore();
  const [configOpen, setConfigOpen] = useState(false);

  return (
    <div>
      <button type="button" onClick={() => setEditMode(editMode)}>
        sync-mode
      </button>
      <div data-testid="store-enabled">{String(Boolean(data.guestbook?.enabled))}</div>
      <div data-testid="store-provider">{data.guestbook?.provider ?? 'missing'}</div>
      <div data-testid="store-server">{data.guestbook?.serverUrl ?? ''}</div>
      <div data-testid="store-title">{data.guestbook?.title ?? ''}</div>
      <div data-testid="store-layout-enabled">
        {String(Boolean(data.layout.find((item) => item.id === 'guestbook')?.enabled))}
      </div>
      <GuestbookCard themeMode={themeMode} onOpenConfig={() => setConfigOpen(true)} />
      <GuestbookConfigModal open={configOpen} onClose={() => setConfigOpen(false)} />
    </div>
  );
}

describe('GuestbookCard & GuestbookConfigModal (M14)', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    window.localStorage.clear();
    document.head.querySelectorAll('[data-animebento-waline-css]').forEach((el) => el.remove());
    document.head.querySelectorAll('[data-animebento-twikoo-script]').forEach((el) => el.remove());
    document.body.style.overflow = '';
    fetchMock.mockReset();
    // 仅响应本地 data.json 水合请求，用于断言零外网请求
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify(createFallbackData()), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    window.localStorage.clear();
    document.head.querySelectorAll('[data-animebento-waline-css]').forEach((el) => el.remove());
    document.head.querySelectorAll('[data-animebento-twikoo-script]').forEach((el) => el.remove());
    document.body.style.overflow = '';
    delete window.twikoo;
  });

  it('renders nothing and injects zero external scripts or network calls when disabled or provider is none', async () => {
    seedDraft((draft) => {
      draft.guestbook = { enabled: false, provider: 'none', title: '访客留言板' };
      draft.layout = draft.layout.map((item) =>
        item.id === 'guestbook' ? { ...item, enabled: true } : item,
      );
    });

    const { container } = render(
      <AppProvider>
        <GuestbookCard themeMode="light" />
      </AppProvider>,
    );

    expect(container.firstChild).toBeNull();
    expect(getInjectedExternalScripts()).toHaveLength(0);
    expect(getInjectedWalineLinks()).toHaveLength(0);

    await waitFor(() => {
      // 仅允许 AppProvider 对相对路径 data.json 的水合请求，零外部评论请求
      for (const [input] of fetchMock.mock.calls) {
        const url = String(input);
        expect(url).not.toMatch(/^https?:\/\//i);
      }
    });

    // 再测 provider: 'none' 但 enabled: true 的情况
    cleanup();
    fetchMock.mockClear();
    seedDraft((draft) => {
      draft.guestbook = { enabled: true, provider: 'none' };
    });

    const second = render(
      <AppProvider>
        <GuestbookCard themeMode="light" />
      </AppProvider>,
    );
    expect(second.container.firstChild).toBeNull();
    expect(getInjectedExternalScripts()).toHaveLength(0);
    expect(getInjectedWalineLinks()).toHaveLength(0);
  });

  it('skips outer bento wrapper in display mode when guestbookSlot returns null', () => {
    seedDraft((draft) => {
      draft.layout = draft.layout.map((item) =>
        item.id === 'guestbook' ? { ...item, enabled: true } : item,
      );
    });

    const { container } = render(
      <AppProvider>
        <BentoGrid editable={false} guestbookSlot={null} />
      </AppProvider>,
    );

    expect(container.querySelector('[data-bento-item="guestbook"]')).toBeNull();
    expect(getInjectedExternalScripts()).toHaveLength(0);
  });

  it('blocks malicious javascript: serverUrl in GuestbookConfigModal with real-time Chinese error', () => {
    seedDraft((draft) => {
      draft.guestbook = { enabled: true, provider: 'waline', serverUrl: '' };
    });

    render(
      <AppProvider>
        <GuestbookConfigModal open onClose={vi.fn()} />
      </AppProvider>,
    );

    expect(screen.getByText(/切勿将任何密码或 Token 填入本配置或/i)).toBeInTheDocument();

    const urlInput = screen.getByLabelText(/Waline 服务端地址/i);
    fireEvent.change(urlInput, { target: { value: 'javascript:alert(1)' } });

    expect(screen.getByRole('alert')).toHaveTextContent(/禁止使用 javascript:/i);
    expect(screen.getByRole('button', { name: '保存配置' })).toBeDisabled();

    // 切换为 Twikoo 同样拦截 javascript:
    fireEvent.click(screen.getByRole('button', { name: /Twikoo/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/禁止使用 javascript:/i);
    expect(screen.getByRole('button', { name: '保存配置' })).toBeDisabled();

    // 合法 CloudBase envId 允许保存
    fireEvent.change(screen.getByLabelText(/Twikoo envId/i), {
      target: { value: 'twikoo-0g123456' },
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '保存配置' })).toBeEnabled();
    expect(getInjectedExternalScripts()).toHaveLength(0);
  });

  it('rejects untrusted javascript: serverUrl inside GuestbookCard without injecting scripts', async () => {
    vi.resetModules();
    const fakeGuestbook: GuestbookConfig = {
      enabled: true,
      provider: 'waline',
      serverUrl: 'javascript:alert(1)',
    };
    const fakeData = createFallbackData();
    fakeData.guestbook = fakeGuestbook;

    vi.doMock('../src/store/useAppStore', () => ({
      useAppStore: () => ({
        data: fakeData,
        isEditMode: true,
        updateData: vi.fn(),
        updateGuestbookConfig: vi.fn(),
      }),
    }));

    const { GuestbookCard: IsolatedGuestbookCard } = await import(
      '../src/components/modules/GuestbookCard'
    );

    render(<IsolatedGuestbookCard themeMode="light" />);
    expect(screen.getByRole('alert')).toHaveTextContent(/已拦截非法的 Waline 服务端地址/i);
    expect(getInjectedExternalScripts()).toHaveLength(0);
    expect(getInjectedWalineLinks()).toHaveLength(0);

    vi.doUnmock('../src/store/useAppStore');
    vi.resetModules();
  });

  it('allows edit-mode quick toggle, admin guide toggle, and modal config save back to store', () => {
    seedDraft((draft) => {
      draft.guestbook = { enabled: false, provider: 'none', title: '访客留言板' };
      draft.layout = draft.layout.map((item) =>
        item.id === 'guestbook' ? { ...item, enabled: false } : item,
      );
    });

    render(
      <AppProvider>
        <StoreGuestbookHarness editMode />
      </AppProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'sync-mode' }));

    // 编辑态展示未启用引导卡片
    expect(screen.getByText(/访客留言板默认关闭/i)).toBeInTheDocument();

    // 一键开启同步开启 layout 可见性；关闭评论区后保留可选切换
    fireEvent.click(screen.getByRole('button', { name: '开启评论区' }));
    expect(screen.getByTestId('store-enabled')).toHaveTextContent('true');
    expect(screen.getByTestId('store-layout-enabled')).toHaveTextContent('true');

    fireEvent.click(screen.getByRole('button', { name: '暂时关闭评论区' }));
    expect(screen.getByTestId('store-enabled')).toHaveTextContent('false');

    // 管理说明展开
    fireEvent.click(screen.getByRole('button', { name: '管理说明' }));
    expect(screen.getByText(/删评、审评与管理员权限说明/i)).toBeInTheDocument();

    // 打开配置弹窗并修改写回 Store
    fireEvent.click(screen.getAllByRole('button', { name: '配置留言板' })[0]);
    expect(screen.getByTestId('guestbook-config-modal')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText(/开启访客留言板/i));
    fireEvent.change(screen.getByLabelText('模块标题'), { target: { value: '同好茶话会' } });
    fireEvent.click(screen.getByRole('button', { name: /Waline（推荐）/i }));
    fireEvent.change(screen.getByLabelText(/Waline 服务端地址/i), {
      target: { value: 'https://comments.example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: '保存配置' }));

    expect(screen.queryByTestId('guestbook-config-modal')).not.toBeInTheDocument();
    expect(screen.getByTestId('store-enabled')).toHaveTextContent('true');
    expect(screen.getByTestId('store-provider')).toHaveTextContent('waline');
    expect(screen.getByTestId('store-server')).toHaveTextContent('https://comments.example.com');
    expect(screen.getByTestId('store-title')).toHaveTextContent('同好茶话会');
    expect(screen.getByTestId('store-layout-enabled')).toHaveTextContent('true');
  });

  it('mounts giscus script with accurate data-* attributes, syncs light/dark theme, and cleans up on unmount', () => {
    seedDraft((draft) => {
      draft.guestbook = {
        enabled: true,
        provider: 'giscus',
        giscusRepo: 'anime-fan/animebento',
        giscusRepoId: 'R_kgDO12345',
        giscusCategory: 'Announcements',
        giscusCategoryId: 'DIC_kwDO67890',
      };
    });

    const { rerender, unmount } = render(
      <AppProvider>
        <GuestbookCard themeMode="light" />
      </AppProvider>,
    );

    const giscusContainer = screen.getByTestId('guestbook-container-giscus');
    const lightScript = giscusContainer.querySelector('script');
    expect(lightScript).not.toBeNull();
    expect(lightScript).toHaveAttribute('src', 'https://giscus.app/client.js');
    expect(lightScript).toHaveAttribute('data-repo', 'anime-fan/animebento');
    expect(lightScript).toHaveAttribute('data-repo-id', 'R_kgDO12345');
    expect(lightScript).toHaveAttribute('data-category', 'Announcements');
    expect(lightScript).toHaveAttribute('data-category-id', 'DIC_kwDO67890');
    expect(lightScript).toHaveAttribute('data-mapping', 'pathname');
    expect(lightScript).toHaveAttribute('data-lang', 'zh-CN');
    expect(lightScript).toHaveAttribute('data-theme', 'light');
    expect(lightScript).toHaveAttribute('crossorigin', 'anonymous');
    expect(lightScript?.async).toBe(true);

    // 切换深色主题，重新挂载同步 data-theme="dark"
    rerender(
      <AppProvider>
        <GuestbookCard themeMode="dark" />
      </AppProvider>,
    );

    const scriptsAfterToggle = giscusContainer.querySelectorAll('script');
    expect(scriptsAfterToggle).toHaveLength(1);
    expect(scriptsAfterToggle[0]).toHaveAttribute('data-theme', 'dark');

    // 卸载时清空容器
    unmount();
    expect(giscusContainer.childNodes).toHaveLength(0);
    expect(getInjectedExternalScripts()).toHaveLength(0);
  });

  it('shows Chinese fallback error without throwing when Twikoo script fails to load', async () => {
    seedDraft((draft) => {
      draft.guestbook = {
        enabled: true,
        provider: 'twikoo',
        serverUrl: 'twikoo-env-demo',
      };
    });

    render(
      <AppProvider>
        <GuestbookCard themeMode="light" />
      </AppProvider>,
    );

    const script = document.head.querySelector('script[data-animebento-twikoo-script]');
    expect(script).not.toBeNull();
    fireEvent.error(script!);

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Twikoo 评论脚本加载失败/i);
    });
  });

  it('replaces previously failed Twikoo script, isolates mount containers, and avoids stale listener leak (M7)', async () => {
    const staleFailed = document.createElement('script');
    staleFailed.setAttribute('data-animebento-twikoo-script', 'true');
    staleFailed.setAttribute('data-error', 'true');
    document.head.appendChild(staleFailed);

    const initMock = vi.fn().mockResolvedValue(undefined);
    seedDraft((draft) => {
      draft.guestbook = {
        enabled: true,
        provider: 'twikoo',
        serverUrl: 'twikoo-env-demo',
      };
    });

    const { rerender, unmount } = render(
      <AppProvider>
        <GuestbookCard themeMode="light" />
      </AppProvider>,
    );

    const freshScript = document.head.querySelector('script[data-animebento-twikoo-script]');
    expect(freshScript).not.toBeNull();
    expect(freshScript).not.toBe(staleFailed);

    // 模拟脚本成功加载并挂载到独立子 div
    window.twikoo = { init: initMock };
    fireEvent.load(freshScript!);
    expect(freshScript).toHaveAttribute('data-loaded', 'true');
    await waitFor(() => {
      expect(initMock).toHaveBeenCalledTimes(1);
    });
    const firstEl = initMock.mock.calls[0][0].el as HTMLElement;
    expect(firstEl.getAttribute('data-twikoo-instance')).toBe('true');

    // 切换主题触发重新挂载：必须使用全新子容器且不挂死
    rerender(
      <AppProvider>
        <GuestbookCard themeMode="dark" />
      </AppProvider>,
    );
    await waitFor(() => {
      expect(initMock).toHaveBeenCalledTimes(2);
    });
    const secondEl = initMock.mock.calls[1][0].el as HTMLElement;
    expect(secondEl).not.toBe(firstEl);
    expect(firstEl.isConnected).toBe(false);
    expect(secondEl.isConnected).toBe(true);

    unmount();
    expect(secondEl.isConnected).toBe(false);
  });

  it('clears cross-provider fields when switching provider and saving GuestbookConfigModal (M3)', () => {
    seedDraft((draft) => {
      draft.guestbook = {
        enabled: true,
        provider: 'giscus',
        giscusRepo: 'anime-fan/animebento',
        giscusRepoId: 'R_kgDO123',
        giscusCategory: 'General',
        giscusCategoryId: 'DIC_kwDO456',
      };
      draft.layout = draft.layout.map((item) =>
        item.id === 'guestbook' ? { ...item, enabled: false } : item,
      );
    });

    function Inspector() {
      const { data } = useAppStore();
      return (
        <>
          <pre data-testid="gb-json">{JSON.stringify(data.guestbook)}</pre>
          <div data-testid="layout-flag">
            {String(Boolean(data.layout.find((i) => i.id === 'guestbook')?.enabled))}
          </div>
          <GuestbookConfigModal open onClose={vi.fn()} />
        </>
      );
    }

    render(
      <AppProvider>
        <Inspector />
      </AppProvider>,
    );

    // initial.enabled === true && !initialLayoutEnabled 时默认勾选同步显示
    const syncCheckbox = screen.getByLabelText(/保存时同步将布局中的「访客留言板」模块设为显示中/);
    expect(syncCheckbox).toBeChecked();

    fireEvent.click(screen.getByRole('button', { name: /Waline（推荐）/i }));
    fireEvent.change(screen.getByLabelText(/Waline 服务端地址/i), {
      target: { value: 'https://waline.example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: '保存配置' }));

    const saved = JSON.parse(screen.getByTestId('gb-json').textContent ?? '{}');
    expect(saved.provider).toBe('waline');
    expect(saved.serverUrl).toBe('https://waline.example.com');
    expect(saved.giscusRepo).toBeUndefined();
    expect(saved.giscusRepoId).toBeUndefined();
    expect(saved.giscusCategory).toBeUndefined();
    expect(saved.giscusCategoryId).toBeUndefined();
    expect(screen.getByTestId('layout-flag')).toHaveTextContent('true');
  });

  it('passes login: enable to Waline init and renders GRAVATAR_STR tip in GuestbookConfigModal (M22)', async () => {
    const walineDestroy = vi.fn();
    const walineInit = vi.fn(() => ({ destroy: walineDestroy }));
    const walineLoader = vi.fn(async () => ({ init: walineInit }));

    seedDraft((draft) => {
      draft.guestbook = {
        enabled: true,
        provider: 'waline',
        serverUrl: 'https://comments.example.com',
        allowCustomAvatar: true,
      };
    });

    const { unmount } = render(
      <AppProvider>
        <GuestbookCard themeMode="dark" walineLoader={walineLoader} />
        <GuestbookConfigModal open onClose={vi.fn()} />
      </AppProvider>,
    );

    expect(
      screen.getByText(/GRAVATAR_STR=https:\/\/cravatar\.cn\/avatar\/\{\{mail\|md5\}\}/),
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(walineInit).toHaveBeenCalledTimes(1);
    });
    expect(walineLoader).toHaveBeenCalledTimes(1);
    expect(walineInit).toHaveBeenCalledWith(
      expect.objectContaining({
        serverURL: 'https://comments.example.com',
        dark: true,
        lang: 'zh-CN',
        meta: ['nick', 'mail', 'link'],
        login: 'enable',
        imageUploader: uploadWalineImage,
      }),
    );

    unmount();
    expect(walineDestroy).toHaveBeenCalledTimes(1);
  });

  it('rejects oversized (>5MB) and SVG files in uploadWalineImage', async () => {
    const svgFile = new File(['<svg></svg>'], 'bad.svg', { type: 'image/svg+xml' });
    await expect(uploadWalineImage(svgFile)).rejects.toThrow(/SVG/i);

    const tooLargeBytes = new Uint8Array(WALINE_MAX_RAW_IMAGE_BYTES + 1);
    const largeFile = new File([tooLargeBytes], 'huge.png', { type: 'image/png' });
    await expect(uploadWalineImage(largeFile)).rejects.toThrow(/5MB/);

    const nonImage = new File(['hello'], 'note.txt', { type: 'text/plain' });
    await expect(uploadWalineImage(nonImage)).rejects.toThrow(/有效的图片文件/);
  });

  it('compresses >128KB PNG images via progressive Canvas steps down to <=48KB DataURL', async () => {
    const originalImage = globalThis.Image;
    class MockImage {
      naturalWidth = 1600;
      naturalHeight = 900;
      width = 1600;
      height = 900;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_value: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    vi.stubGlobal('Image', MockImage);

    // 模拟首档超过 48KB，第二档自动降档压缩至 <=48KB
    let calls = 0;
    const toDataURLMock = vi.fn(() => {
      calls += 1;
      const payload = 'A'.repeat(calls === 1 ? 60_000 : 32_000);
      return `data:image/webp;base64,${payload}`;
    });
    const drawImageMock = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: drawImageMock,
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(toDataURLMock);

    try {
      const pngBytes = new Uint8Array(300 * 1024);
      const pngFile = new File([pngBytes], 'screenshot.png', { type: 'image/png' });
      const result = await uploadWalineImage(pngFile);

      expect(result.startsWith('data:image/webp;base64,')).toBe(true);
      expect(result.length).toBeLessThanOrEqual(WALINE_MAX_DATAURL_BYTES);
      expect(drawImageMock).toHaveBeenCalledTimes(2);
    } finally {
      vi.stubGlobal('Image', originalImage);
    }
  });

  it('passes small GIF files (<=34KB) through directly to preserve animation', async () => {
    const gifBytes = new Uint8Array(24 * 1024);
    gifBytes[0] = 0x47;
    gifBytes[1] = 0x49;
    gifBytes[2] = 0x46;
    const gifFile = new File([gifBytes], 'reaction.gif', { type: 'image/gif' });

    const result = await uploadWalineImage(gifFile);
    expect(result.startsWith('data:image/gif;base64,')).toBe(true);
    expect(result.length).toBeLessThanOrEqual(WALINE_MAX_DATAURL_BYTES);
  });
});
