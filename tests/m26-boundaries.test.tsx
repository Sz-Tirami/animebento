import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFallbackData } from '../src/data/defaults';
import { getStorageKey, STORAGE_NAMES } from '../src/store/storage';
import { AppProvider, useAppStore } from '../src/store/useAppStore';
import { MiniBgmPlayer } from '../src/components/common/MiniBgmPlayer';
import { GuestbookCard } from '../src/components/modules/GuestbookCard';
import { BangumiSearchPicker } from '../src/components/editor/BangumiSearchPicker';
import { GuestbookConfigModal } from '../src/components/editor/GuestbookConfigModal';
import { AnnualWatchLogEditorModal } from '../src/components/editor/AnnualWatchLogEditorModal';
import type { AnimeBentoData, BgmConfig } from '../src/types/schema';

function seedDraft(mutator: (draft: AnimeBentoData) => void): void {
  const draft = createFallbackData();
  mutator(draft);
  window.localStorage.setItem(getStorageKey(STORAGE_NAMES.draft), JSON.stringify(draft));
}

function StoreInspector() {
  const { data } = useAppStore();
  return (
    <div data-testid="store-inspector">
      <span data-testid="anime-count">{Object.keys(data.catalog.anime).length}</span>
      <span data-testid="has-guestbook-layout">
        {String(data.layout.some((item) => item.id === 'guestbook' && item.enabled))}
      </span>
    </div>
  );
}

describe('M26 media, guestbook & editor boundary fixes', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    document.head
      .querySelectorAll('script[data-animebento-twikoo-script]')
      .forEach((el) => el.remove());
    delete window.twikoo;
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('MiniBgmPlayer ignores AbortError, avoids imperative src/load on track switch, and clears stale error (P1-3)', async () => {
    const tracksV1: BgmConfig = {
      enabled: true,
      tracks: [
        { id: 't1', title: 'Track One', url: 'https://cdn.example/one.mp3' },
        { id: 't2', title: 'Track Two', url: 'https://cdn.example/two.mp3' },
      ],
    };

    const playMock = vi.fn<() => Promise<void>>();
    playMock.mockRejectedValueOnce(new DOMException('aborted', 'AbortError'));
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(playMock);
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
    const loadSpy = vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => undefined);

    const { rerender, unmount } = render(<MiniBgmPlayer bgm={tracksV1} />);

    fireEvent.click(screen.getByRole('button', { name: '播放音乐' }));
    await waitFor(() => {
      expect(playMock).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    playMock.mockResolvedValueOnce(undefined);
    fireEvent.click(screen.getByRole('button', { name: '播放音乐' }));
    await waitFor(() => {
      expect(playMock).toHaveBeenCalledTimes(2);
    });

    // Switching while playing uses pendingAutoPlayRef + effect, never imperative audio.load()
    playMock.mockResolvedValueOnce(undefined);
    fireEvent.click(screen.getByRole('button', { name: '下一首' }));
    await waitFor(() => {
      expect(playMock).toHaveBeenCalledTimes(3);
    });
    expect(loadSpy).not.toHaveBeenCalled();

    // Verify stale error clears when bgm.tracks changes
    playMock.mockRejectedValueOnce(new Error('network down'));
    fireEvent.click(screen.getByRole('button', { name: '下一首' }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('音频播放失败');
    });

    rerender(
      <MiniBgmPlayer
        bgm={{
          enabled: true,
          tracks: [{ id: 't3', title: 'Track Three', url: 'https://cdn.example/three.mp3' }],
        }}
      />,
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    unmount();
  });

  it('GuestbookCard (Twikoo) single-flight script loader survives unmount/remount mid-load (P1-4)', async () => {
    const initMock = vi.fn().mockResolvedValue(undefined);
    seedDraft((draft) => {
      draft.guestbook = {
        enabled: true,
        provider: 'twikoo',
        serverUrl: 'twikoo-env-singleflight',
      };
    });

    const first = render(
      <AppProvider>
        <GuestbookCard themeMode="light" />
      </AppProvider>,
    );

    const scriptsAfterFirst = document.head.querySelectorAll('script[data-animebento-twikoo-script]');
    expect(scriptsAfterFirst).toHaveLength(1);
    const scriptEl = scriptsAfterFirst[0] as HTMLScriptElement;

    // Unmount mid-load before load event fires
    first.unmount();

    // Remount while same script is still in flight
    render(
      <AppProvider>
        <GuestbookCard themeMode="dark" />
      </AppProvider>,
    );
    expect(document.head.querySelectorAll('script[data-animebento-twikoo-script]')).toHaveLength(1);

    window.twikoo = { init: initMock };
    fireEvent.load(scriptEl);

    await waitFor(() => {
      expect(initMock).toHaveBeenCalledTimes(1);
    });
  });

  it('BangumiSearchPicker discards stale slow responses after newer Enter search (P1-7 #1)', async () => {
    let resolveOld!: (res: Response) => void;
    let resolveNew!: (res: Response) => void;
    const oldPromise = new Promise<Response>((res) => {
      resolveOld = res;
    });
    const newPromise = new Promise<Response>((res) => {
      resolveNew = res;
    });

    const fetchMock = vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
      const bodyStr = typeof init?.body === 'string' ? init.body : '';
      if (bodyStr.includes('"old"')) return oldPromise;
      if (bodyStr.includes('"new"')) return newPromise;
      return Promise.resolve(new Response(JSON.stringify({ data: [] }), { status: 200 }));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <BangumiSearchPicker
        kind="anime"
        initialKeyword=""
        onSelect={vi.fn()}
      />,
    );

    const input = screen.getByPlaceholderText(/搜索/i);
    fireEvent.change(input, { target: { value: 'old' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    fireEvent.change(input, { target: { value: 'new' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    await act(async () => {
      resolveNew(
        new Response(
          JSON.stringify({
            data: [{ id: 2, name: 'New Title', name_cn: '新结果', images: { common: '' } }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );
    });

    await waitFor(() => {
      expect(screen.getByText('新结果')).toBeInTheDocument();
    });

    await act(async () => {
      resolveOld(
        new Response(
          JSON.stringify({
            data: [{ id: 1, name: 'Old Title', name_cn: '旧结果', images: { common: '' } }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );
    });

    expect(screen.getByText('新结果')).toBeInTheDocument();
    expect(screen.queryByText('旧结果')).not.toBeInTheDocument();
  });

  it('GuestbookConfigModal blocks save when enabled with missing required fields and appends missing layout item (P1-7 #4)', async () => {
    seedDraft((draft) => {
      draft.guestbook = { enabled: false, provider: 'waline', serverUrl: '' };
      draft.layout = draft.layout.filter((item) => item.id !== 'guestbook');
    });

    const onClose = vi.fn();
    render(
      <AppProvider>
        <StoreInspector />
        <GuestbookConfigModal open onClose={onClose} />
      </AppProvider>,
    );

    const enableCheckbox = screen.getByRole('checkbox', { name: /开启访客留言板/i });
    fireEvent.click(enableCheckbox);
    fireEvent.click(screen.getByRole('button', { name: '保存配置' }));

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(/Waline|服务端|必填|请填写/i);

    const serverInput = screen.getByPlaceholderText('https://comments.example.com');
    fireEvent.change(serverInput, { target: { value: 'https://comments.example.com' } });
    fireEvent.click(screen.getByRole('button', { name: '保存配置' }));

    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByTestId('has-guestbook-layout')).toHaveTextContent('true');
  });

  it('AnnualWatchLogEditorModal stages new Bangumi anime locally so Cancel leaves zero orphan entries (P1-7 #6)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (String(url).includes('data.json')) {
          return Promise.resolve(
            new Response(JSON.stringify(createFallbackData()), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            }),
          );
        }
        return Promise.resolve(
          new Response(
            JSON.stringify({
              data: [
                {
                  id: 999001,
                  name: 'Orphan Check Anime',
                  name_cn: '孤儿检查番剧',
                  images: { common: 'https://lain.bgm.tv/pic/cover/c/ab/cd/999001.jpg' },
                  date: '2027-01-10',
                },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }),
    );

    const onClose = vi.fn();
    render(
      <AppProvider>
        <StoreInspector />
        <AnnualWatchLogEditorModal open onClose={onClose} />
      </AppProvider>,
    );

    const initialCount = Number(screen.getByTestId('anime-count').textContent ?? '0');
    fireEvent.click(screen.getByRole('button', { name: '新增记录' }));
    fireEvent.click(screen.getByRole('button', { name: '从 Bangumi 搜索新番入库' }));

    const searchInput = screen.getByPlaceholderText(/搜索/i);
    fireEvent.change(searchInput, { target: { value: '孤儿检查' } });
    fireEvent.keyDown(searchInput, { key: 'Enter' });

    await waitFor(() => {
      expect(screen.getByText('孤儿检查番剧')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByText('孤儿检查番剧'));

    // Still not committed before clicking Save
    expect(Number(screen.getByTestId('anime-count').textContent ?? '0')).toBe(initialCount);

    // Cancel form -> still zero orphan entries
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    expect(Number(screen.getByTestId('anime-count').textContent ?? '0')).toBe(initialCount);
  });
});
