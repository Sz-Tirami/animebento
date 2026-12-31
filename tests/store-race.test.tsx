import '@testing-library/jest-dom/vitest';
import { createElement, type ReactNode } from 'react';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFallbackData } from '../src/data/defaults';
import { readDraft, writeDraft } from '../src/store/storage';
import { AppProvider, useAppStore } from '../src/store/useAppStore';
import { PublishModal } from '../src/components/editor/PublishModal';
import * as githubPublish from '../src/services/githubPublish';

const wrapper = ({ children }: { children: ReactNode }) => createElement(AppProvider, { children });

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('useAppStore races & PublishModal hardening (M25)', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('keeps user draft intact when slow remote data.json resolves after updateData/importData (P0-2)', async () => {
    const deferred = createDeferred<{ ok: boolean; json: () => Promise<unknown> }>();
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(deferred.promise));

    const { result } = renderHook(() => useAppStore(), { wrapper });
    expect(result.current.isHydrating).toBe(true);
    expect(result.current.hasDraft).toBe(false);

    // 慢网返回前用户进行了编辑 / 导入
    const imported = createFallbackData();
    imported.meta.title = '用户导入的新标题';
    act(() => {
      const res = result.current.importData(imported);
      expect(res.ok).toBe(true);
    });
    expect(result.current.hasDraft).toBe(true);
    expect(result.current.data.meta.title).toBe('用户导入的新标题');

    // 慢网 data.json 晚归
    const remote = createFallbackData();
    remote.meta.title = '晚归的线上旧标题';
    await act(async () => {
      deferred.resolve({
        ok: true,
        json: async () => remote,
      });
      await deferred.promise;
    });

    await waitFor(() => {
      expect(result.current.publishedData.meta.title).toBe('晚归的线上旧标题');
    });

    expect(result.current.hasDraft).toBe(true);
    expect(result.current.hasRemotePublished).toBe(true);
    expect(result.current.data.meta.title).toBe('用户导入的新标题');
    expect(readDraft()?.meta.title).toBe('用户导入的新标题');
  });

  it('keeps user draft intact when slow remote data.json fails after updateData (P0-2)', async () => {
    const deferred = createDeferred<{ ok: boolean; json: () => Promise<unknown> }>();
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(deferred.promise));

    const { result } = renderHook(() => useAppStore(), { wrapper });

    act(() => {
      result.current.updateData((prev) => ({
        ...prev,
        meta: { ...prev.meta, title: '慢网失败前的新草稿' },
      }));
    });

    await act(async () => {
      deferred.reject(new Error('timeout'));
      await deferred.promise.catch(() => undefined);
    });

    await waitFor(() => {
      expect(result.current.fallbackReason).toContain('timeout');
    });

    expect(result.current.hasDraft).toBe(true);
    expect(result.current.hasRemotePublished).toBe(false);
    expect(result.current.data.meta.title).toBe('慢网失败前的新草稿');
  });

  it('keeps local draft when discardDraft runs offline, and syncs dataRef on success for same-tick updateData (P1-2)', async () => {
    const draft = createFallbackData();
    draft.meta.title = '本地草稿';
    draft.meta.description = '草稿专属简介';
    writeDraft(draft);

    const remote = createFallbackData();
    remote.meta.title = '线上远端标题';
    remote.meta.description = '线上远端简介';

    const fetchMock = vi.fn().mockRejectedValue(new Error('offline'));
    vi.stubGlobal('fetch', fetchMock);

    const { result } = renderHook(() => useAppStore(), { wrapper });
    expect(result.current.hasDraft).toBe(true);
    expect(result.current.hasRemotePublished).toBe(false);

    // 离线状态下 discardDraft：应保留草稿并返回失败结果
    let offlineRes: { ok: boolean; error?: string } | undefined;
    await act(async () => {
      offlineRes = await result.current.discardDraft();
    });

    expect(offlineRes?.ok).toBe(false);
    expect(offlineRes?.error).toContain('offline');
    expect(result.current.hasDraft).toBe(true);
    expect(result.current.data.meta.title).toBe('本地草稿');
    expect(readDraft()?.meta.title).toBe('本地草稿');

    // 恢复网络后再次 discardDraft，并在同一 tick 内立即 updateData
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => remote,
    });

    await act(async () => {
      const okRes = await result.current.discardDraft();
      expect(okRes.ok).toBe(true);
      result.current.updateData((prev) => ({
        ...prev,
        meta: { ...prev.meta, title: '基于线上版的新编辑' },
      }));
    });

    expect(result.current.hasRemotePublished).toBe(true);
    expect(result.current.hasDraft).toBe(true);
    expect(result.current.data.meta.title).toBe('基于线上版的新编辑');
    // 关键断言：不得复活旧草稿中的 description
    expect(result.current.data.meta.description).toBe('线上远端简介');
  });

  it('markPublished(snapshot) preserves newer edits made after the snapshot (P0-3)', async () => {
    const remote = createFallbackData();
    remote.meta.title = '初始线上版';
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => remote,
      }),
    );

    const { result } = renderHook(() => useAppStore(), { wrapper });
    await waitFor(() => {
      expect(result.current.hydrationSource).toBe('remote');
    });

    const snapshot = result.current.data;

    act(() => {
      result.current.updateData((prev) => ({
        ...prev,
        meta: { ...prev.meta, title: '推送期间的新改动' },
      }));
    });

    let outcome: { keptNewDraft: boolean } | undefined;
    act(() => {
      outcome = result.current.markPublished(snapshot);
    });

    expect(outcome).toEqual({ keptNewDraft: true });
    expect(result.current.hasDraft).toBe(true);
    expect(result.current.hasRemotePublished).toBe(true);
    expect(result.current.data.meta.title).toBe('推送期间的新改动');
    expect(result.current.publishedData.meta.title).toBe('初始线上版');
  });

  it('PublishModal resets isLoadingDemo on unexpected error and handles imageProxyPrefix sanitization & quick-fill (P1-7 #5, P1-12)', async () => {
    const remote = createFallbackData();
    remote.meta.githubRepo = 'alice/anime-bento';
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('demo-data.json')) {
          return Promise.reject(new Error('demo exploded'));
        }
        return Promise.resolve({
          ok: true,
          json: async () => remote,
        });
      }),
    );

    function Harness() {
      const { data } = useAppStore();
      return (
        <div>
          <div data-testid="proxy-value">{data.meta.imageProxyPrefix ?? ''}</div>
          <PublishModal open onClose={() => undefined} />
        </div>
      );
    }

    render(
      <AppProvider>
        <Harness />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('publish-modal')).toBeInTheDocument();
    });

    // 加载示范抛错后按钮必须恢复可用
    const demoBtn = screen.getByRole('button', { name: '加载精简示范' });
    fireEvent.click(demoBtn);
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(/demo exploded/);
    });
    expect(demoBtn).not.toBeDisabled();

    // 非法反代前缀会被拒绝且不写入 store
    const proxyInput = screen.getByLabelText(/Bangumi 图片反代前缀/);
    fireEvent.change(proxyInput, { target: { value: 'javascript:alert(1)' } });
    fireEvent.blur(proxyInput);
    expect(screen.getByRole('alert')).toHaveTextContent(/反代前缀格式无效/);
    expect(screen.getByTestId('proxy-value')).toHaveTextContent('');

    // 一键填入 /api/bgm-img
    fireEvent.click(screen.getByRole('button', { name: '填入 /api/bgm-img' }));
    expect(proxyInput).toHaveValue('/api/bgm-img');
    expect(screen.getByTestId('proxy-value')).toHaveTextContent('/api/bgm-img');

    // 带尾斜杠的合法前缀会被清洗规范化
    fireEvent.change(proxyInput, { target: { value: 'https://proxy.example.com/bgm///' } });
    fireEvent.blur(proxyInput);
    expect(proxyInput).toHaveValue('https://proxy.example.com/bgm');
    expect(screen.getByTestId('proxy-value')).toHaveTextContent('https://proxy.example.com/bgm');

    // 清空后移除字段
    fireEvent.change(proxyInput, { target: { value: '   ' } });
    fireEvent.blur(proxyInput);
    expect(screen.getByTestId('proxy-value')).toHaveTextContent('');
  });

  it('PublishModal locks close/conflicts during push and keeps newer edits if store changes mid-push (P0-3)', async () => {
    const remote = createFallbackData();
    remote.meta.githubRepo = 'alice/anime-bento';
    remote.meta.title = '推送前标题';
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => remote,
      }),
    );

    const pushDeferred = createDeferred<githubPublish.PublishDataToGitHubResult>();
    vi.spyOn(githubPublish, 'publishDataToGitHub').mockReturnValue(pushDeferred.promise);

    const onClose = vi.fn();

    function PushHarness() {
      const { data, hasDraft, updateData } = useAppStore();
      return (
        <div>
          <div data-testid="title-val">{data.meta.title}</div>
          <div data-testid="has-draft-val">{String(hasDraft)}</div>
          <button
            type="button"
            onClick={() =>
              updateData((prev) => ({
                ...prev,
                meta: { ...prev.meta, title: '推送途中新增改动' },
              }))
            }
          >
            外部模拟编辑
          </button>
          <PublishModal open onClose={onClose} />
        </div>
      );
    }

    render(
      <AppProvider>
        <PushHarness />
      </AppProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('title-val')).toHaveTextContent('推送前标题');
    });

    fireEvent.click(
      screen.getByRole('button', { name: /可选进阶：GitHub Fine-Grained PAT 直推/ }),
    );
    fireEvent.change(screen.getByLabelText(/Fine-Grained PAT/), {
      target: { value: 'github_pat_test_123' },
    });
    fireEvent.click(screen.getByRole('button', { name: '直推到 GitHub' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '正在推送...' })).toBeDisabled();
    });

    // 推送期间锁定关闭与冲突操作
    fireEvent.click(screen.getByRole('button', { name: '关闭弹窗' }));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: '加载精简示范' })).toBeDisabled();
    expect(screen.getByLabelText('导入 JSON 文件')).toBeDisabled();
    expect(
      screen.getByRole('checkbox', { name: '展示锁定模式（对访客隐藏编辑入口）' }),
    ).toBeDisabled();

    // 模拟推送途中发生新编辑
    fireEvent.click(screen.getByRole('button', { name: '外部模拟编辑' }));
    expect(screen.getByTestId('title-val')).toHaveTextContent('推送途中新增改动');

    await act(async () => {
      pushDeferred.resolve({
        created: false,
        sha: 'abc123',
        commitUrl: 'https://github.com/alice/anime-bento/commit/abc123',
      });
      await pushDeferred.promise;
    });

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(/已保留最新本地草稿/);
    });
    expect(screen.getByTestId('title-val')).toHaveTextContent('推送途中新增改动');
    expect(screen.getByTestId('has-draft-val')).toHaveTextContent('true');
  });
});
