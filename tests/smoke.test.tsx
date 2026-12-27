import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { createFallbackData } from '../src/data/defaults';
import { clearDraft } from '../src/store/storage';

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  document.documentElement.dataset.theme = 'light';
  document.documentElement.dataset.preset = 'bento-light';
});

afterEach(() => {
  cleanup();
  clearDraft();
  vi.restoreAllMocks();
});

describe('AnimeBento smoke test', () => {
  it('renders main shell and toggles preview theme without creating a draft', async () => {
    const fixture = createFallbackData();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify(fixture), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    render(<App />);

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: fixture.meta.title }),
      ).toBeInTheDocument();
    });
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '番剧分级墙' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '本命角色推墙' })).toBeInTheDocument();
    expect(document.documentElement.dataset.preset).toBe('bento-light');
    expect(document.documentElement.dataset.theme).toBe('light');

    fireEvent.click(screen.getByRole('button', { name: '切换为深色模式' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(screen.queryByText('当前正在查看本地未发布草稿')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '切换为浅色模式' }));
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(screen.queryByText('当前正在查看本地未发布草稿')).not.toBeInTheDocument();
  });

  it('defines __BUILD_TIME__ build constant', () => {
    expect(typeof __BUILD_TIME__).toBe('string');
    expect(__BUILD_TIME__.length).toBeGreaterThan(0);
  });
});
