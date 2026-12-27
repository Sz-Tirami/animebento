import '@testing-library/jest-dom/vitest';
import { createElement } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearBangumiMemoryCache } from '../src/services/bangumi';
import { clearBgmCache } from '../src/store/storage';
import * as imageCompress from '../src/utils/imageCompress';
import {
  BatchCoverWizardModal,
  type BatchCoverEntitySnapshot,
  type BatchCoverQueueItem,
} from '../src/components/editor/BatchCoverWizardModal';

function makeJsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('BatchCoverWizardModal (v1.1 upgrades)', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    clearBangumiMemoryCache();
    clearBgmCache();
    fetchMock.mockReset();
    document.body.style.overflow = '';
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    document.body.style.overflow = '';
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('restores exact snapshot via onRevertEntity when undoing an applied cover', async () => {
    fetchMock
      .mockResolvedValueOnce(
        makeJsonResponse({
          data: [
            {
              id: 101,
              name: '葬送的芙莉莲',
              originalName: '葬送のフリーレン',
              date: '2023-09-29',
              images: { medium: 'https://lain.bgm.tv/pic/cover/m/frieren.jpg' },
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        makeJsonResponse({
          data: [
            {
              id: 102,
              name: '孤独摇滚！',
              images: { medium: 'https://lain.bgm.tv/pic/cover/m/bocchi.jpg' },
            },
          ],
        }),
      );

    const prevSnapshot: BatchCoverEntitySnapshot = {
      coverUrl: undefined,
      bangumiId: 88,
      originalName: '旧原名',
      year: 2022,
    };
    const items: BatchCoverQueueItem[] = [
      { kind: 'anime', id: 'anime-1', name: '葬送的芙莉莲' },
      { kind: 'anime', id: 'anime-2', name: '孤独摇滚！' },
    ];
    const onApply = vi.fn();
    const getEntitySnapshot = vi.fn(() => prevSnapshot);
    const onRevertEntity = vi.fn();

    render(
      createElement(BatchCoverWizardModal, {
        open: true,
        items,
        onApply,
        getEntitySnapshot,
        onRevertEntity,
        onClose: vi.fn(),
        minIntervalMs: 450,
      }),
    );

    const undoBtn = screen.getByRole('button', { name: '撤回上一步' });
    expect(undoBtn).toBeDisabled();

    const applyBtn = await screen.findByRole('button', { name: '采用' });
    fireEvent.click(applyBtn);

    expect(getEntitySnapshot).toHaveBeenCalledWith(items[0]);
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(screen.getByText('已采用 1')).toBeInTheDocument();
    expect(screen.getByText('孤独摇滚！')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '撤回上一步' }));

    expect(onRevertEntity).toHaveBeenCalledTimes(1);
    expect(onRevertEntity).toHaveBeenCalledWith(items[0], prevSnapshot);
    expect(screen.getByText('已采用 0')).toBeInTheDocument();
    expect(screen.getByText('葬送的芙莉莲')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '撤回上一步' })).toBeDisabled();
  });

  it('rewinds cursor without calling onRevertEntity when undoing a skipped item (including from completion screen)', async () => {
    fetchMock.mockResolvedValue(
      makeJsonResponse({
        data: [],
      }),
    );

    const items: BatchCoverQueueItem[] = [
      { kind: 'character', id: 'char-1', name: '费伦' },
    ];
    const onRevertEntity = vi.fn();

    render(
      createElement(BatchCoverWizardModal, {
        open: true,
        items,
        onApply: vi.fn(),
        onRevertEntity,
        onClose: vi.fn(),
      }),
    );

    fireEvent.click(screen.getByRole('button', { name: '跳过' }));
    expect(screen.getByText('本轮封面补全已完成')).toBeInTheDocument();
    expect(screen.getByText('已跳过 1')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '撤回上一步' }));
    expect(onRevertEntity).not.toHaveBeenCalled();
    expect(screen.getByText('已跳过 0')).toBeInTheDocument();
    expect(screen.getByText('费伦')).toBeInTheDocument();
  });

  it('switches Bangumi search category pills and re-searches current item', async () => {
    fetchMock
      .mockResolvedValueOnce(
        makeJsonResponse({
          data: [
            {
              id: 301,
              name: '电锯人（动画）',
              images: { medium: 'https://lain.bgm.tv/pic/cover/m/csm_a.jpg' },
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        makeJsonResponse({
          data: [
            {
              id: 302,
              name: '电锯人（漫画）',
              images: { medium: 'https://lain.bgm.tv/pic/cover/m/csm_m.jpg' },
            },
          ],
        }),
      );

    render(
      createElement(BatchCoverWizardModal, {
        open: true,
        items: [{ kind: 'anime', id: 'anime-csm', name: '电锯人' }],
        onApply: vi.fn(),
        onClose: vi.fn(),
      }),
    );

    expect(await screen.findByText('电锯人（动画）')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '动画' })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: '漫画' }));
    expect(screen.getByRole('button', { name: '漫画' })).toHaveAttribute('aria-pressed', 'true');
    expect(await screen.findByText('电锯人（漫画）')).toBeInTheDocument();

    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toEqual({
      keyword: '电锯人',
      filter: { type: [1] },
    });
  });

  it('validates unsafe external URLs, normalizes valid Bangumi URLs, and applies them', async () => {
    fetchMock.mockResolvedValue(makeJsonResponse({ data: [] }));
    const onApply = vi.fn();

    render(
      createElement(BatchCoverWizardModal, {
        open: true,
        items: [
          { kind: 'anime', id: 'anime-url', name: '测试番剧' },
          { kind: 'voiceActor', id: 'va-next', name: '下一位声优' },
        ],
        onApply,
        onClose: vi.fn(),
      }),
    );

    fireEvent.click(screen.getByRole('tab', { name: '粘贴外链' }));
    const urlInput = screen.getByLabelText(/粘贴 https:\/\//);

    fireEvent.change(urlInput, { target: { value: 'javascript:alert(1)' } });
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '采用此地址' })).not.toBeInTheDocument();

    fireEvent.change(urlInput, {
      target: { value: 'https://lain.bgm.tv/pic/cover/l/demo_cover.jpg' },
    });
    const preview = screen.getByAltText('外链封面预览');
    expect(preview).toHaveAttribute(
      'src',
      'https://lain.bgm.tv/r/400/pic/cover/l/demo_cover.jpg',
    );
    expect(preview).toHaveAttribute('crossorigin', 'anonymous');
    expect(preview).toHaveAttribute('referrerpolicy', 'no-referrer');

    fireEvent.click(screen.getByRole('button', { name: '采用此地址' }));
    expect(onApply).toHaveBeenCalledWith({
      kind: 'anime',
      id: 'anime-url',
      coverUrl: 'https://lain.bgm.tv/r/400/pic/cover/l/demo_cover.jpg',
      bangumiId: undefined,
      originalName: undefined,
      year: undefined,
    });
    // 切换到下一条后应清空临时外链输入
    expect(screen.getByText('下一位声优')).toBeInTheDocument();
    expect(screen.getByLabelText(/粘贴 https:\/\//)).toHaveValue('');
  });

  it('supports local image upload with compressed size warning and apply flow', async () => {
    fetchMock.mockResolvedValue(makeJsonResponse({ data: [] }));
    const compressSpy = vi
      .spyOn(imageCompress, 'compressImageToWebP')
      .mockResolvedValueOnce({
        dataUrl: 'data:image/webp;base64,UklGRg==',
        byteSize: 135 * 1024,
        warning: '压缩后体积超过 120 KB 建议值，建议改放 public/images/。',
      });

    const onApply = vi.fn();

    render(
      createElement(BatchCoverWizardModal, {
        open: true,
        items: [{ kind: 'anime', id: 'anime-up', name: '上传测试' }],
        onApply,
        onClose: vi.fn(),
      }),
    );

    fireEvent.click(screen.getByRole('tab', { name: '本地上传' }));
    const fileInput = screen.getByLabelText('上传本地封面图片');
    const file = new File(['mock-bytes'], 'cover.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(compressSpy).toHaveBeenCalledWith(file);
    });
    expect(await screen.findByText('压缩后体积：135.0 KB')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('120 KB');

    fireEvent.click(screen.getByRole('button', { name: '采用此图片' }));
    expect(onApply).toHaveBeenCalledWith({
      kind: 'anime',
      id: 'anime-up',
      coverUrl: 'data:image/webp;base64,UklGRg==',
      bangumiId: undefined,
      originalName: undefined,
      year: undefined,
    });
  });
});
