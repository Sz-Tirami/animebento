import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Moon, Palette, RotateCcw, Sun, X } from 'lucide-react';
import type { ThemeConfig, ThemePresetId } from '../../types/schema';
import { DEFAULT_THEME, THEME_CONSTRAINTS } from '../../data/defaults';
import { useAppStore } from '../../store/useAppStore';
import { isSafeImageUrl } from '../../utils/imageCompress';
import {
  isTopEscapeHandler,
  popEscapeHandler,
  pushEscapeHandler,
} from '../common/ModalShell';

export interface ThemeDrawerProps {
  open: boolean;
  onClose: () => void;
}

interface PresetOption {
  id: ThemePresetId;
  name: string;
  desc: string;
  swatch: string;
  accent: string;
}

const PRESET_OPTIONS: readonly PresetOption[] = [
  {
    id: 'bento-light',
    name: '便当暖白',
    desc: '清爽纸感与玫瑰红点缀',
    swatch: 'linear-gradient(135deg, #f7f5f2 0%, #ffe4e6 100%)',
    accent: '#e11d48',
  },
  {
    id: 'midnight-nebula',
    name: '午夜星云',
    desc: '蓝紫渐变与毛玻璃星空感',
    swatch: 'linear-gradient(135deg, #0b0e1a 0%, #312e81 100%)',
    accent: '#a78bfa',
  },
  {
    id: 'sakura-glass',
    name: '樱花玻璃',
    desc: '粉雾透亮二次元糖果风',
    swatch: 'linear-gradient(135deg, #fdf2f8 0%, #fbcfe8 100%)',
    accent: '#f472b6',
  },
  {
    id: 'slate-night',
    name: '石板夜幕',
    desc: '沉稳低饱和暗夜护眼',
    swatch: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
    accent: '#38bdf8',
  },
];

const QUICK_ACCENTS = ['#e11d48', '#ec4899', '#a78bfa', '#7c3aed', '#38bdf8', '#10b981', '#f59e0b'];

const GRADIENT_PRESETS = [
  {
    label: '星云晨光',
    value: 'linear-gradient(135deg, #e0e7ff 0%, #fce7f3 50%, #fef3c7 100%)',
  },
  {
    label: '深夜极光',
    value: 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 55%, #3b0764 100%)',
  },
  {
    label: '薄荷冰蓝',
    value: 'linear-gradient(135deg, #ecfeff 0%, #e0f2fe 50%, #f0fdf4 100%)',
  },
  {
    label: '落日珊瑚',
    value: 'linear-gradient(135deg, #fff1f2 0%, #ffedd5 55%, #fef9c3 100%)',
  },
];

export function ThemeDrawer({ open, onClose }: ThemeDrawerProps) {
  const { data, updateData } = useAppStore();
  const titleId = useId();
  const escapeId = useId();
  const onCloseRef = useRef(onClose);
  const { theme } = data;
  const externalImageValue = theme.backgroundType === 'image' ? theme.backgroundValue : '';
  const [imageDraft, setImageDraft] = useState(externalImageValue);
  const [prevOpen, setPrevOpen] = useState(open);
  const [prevExternalImageValue, setPrevExternalImageValue] = useState(externalImageValue);

  if (open !== prevOpen || externalImageValue !== prevExternalImageValue) {
    setPrevOpen(open);
    setPrevExternalImageValue(externalImageValue);
    if (open) {
      setImageDraft(externalImageValue);
    }
  }

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const triggerClose = () => onCloseRef.current();
    pushEscapeHandler(escapeId, triggerClose);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && isTopEscapeHandler(escapeId)) {
        event.preventDefault();
        triggerClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
      popEscapeHandler(escapeId);
    };
  }, [open, escapeId]);

  if (!open || typeof document === 'undefined') return null;

  const patchTheme = (patch: Partial<ThemeConfig>) => {
    updateData((prev) => ({
      ...prev,
      theme: {
        ...prev.theme,
        ...patch,
      },
    }));
  };

  const trimmedImageDraft = imageDraft.trim();
  const isImageDraftValid = trimmedImageDraft.length === 0 || isSafeImageUrl(trimmedImageDraft);

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-testid="theme-drawer"
    >
      <div
        className="absolute inset-0 bg-slate-950/40 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        className="relative z-10 flex h-full w-full max-w-sm flex-col border-l shadow-2xl"
        style={{
          backgroundColor: 'var(--bg-canvas)',
          borderColor: 'var(--border-subtle)',
          color: 'var(--text-primary)',
        }}
      >
        <div
          className="flex shrink-0 items-center justify-between border-b px-5 py-4"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2">
            <Palette className="h-4.5 w-4.5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
            <h2 id={titleId} className="text-base font-bold">
              外观与换肤
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setImageDraft('');
                patchTheme(DEFAULT_THEME);
              }}
              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full border px-2.5 text-[11px] font-medium transition-opacity hover:opacity-80"
              style={{
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
              title="重置为默认外观"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>重置</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭换肤抽屉"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border transition-opacity hover:opacity-80"
              style={{
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4 text-xs">
          {/* 浅色 / 深色模式 */}
          <section className="space-y-2">
            <div className="font-semibold">明暗模式</div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={theme.mode === 'light'}
                onClick={() => patchTheme({ mode: 'light' })}
                className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border py-2 font-semibold transition-all"
                style={{
                  borderColor: theme.mode === 'light' ? 'var(--accent)' : 'var(--border-subtle)',
                  backgroundColor:
                    theme.mode === 'light'
                      ? 'color-mix(in srgb, var(--accent) 14%, transparent)'
                      : 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                }}
              >
                <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                <span>浅色</span>
              </button>
              <button
                type="button"
                aria-pressed={theme.mode === 'dark'}
                onClick={() => patchTheme({ mode: 'dark' })}
                className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border py-2 font-semibold transition-all"
                style={{
                  borderColor: theme.mode === 'dark' ? 'var(--accent)' : 'var(--border-subtle)',
                  backgroundColor:
                    theme.mode === 'dark'
                      ? 'color-mix(in srgb, var(--accent) 14%, transparent)'
                      : 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                }}
              >
                <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>深色</span>
              </button>
            </div>
          </section>

          {/* 4 套主题预设 */}
          <section className="space-y-2">
            <div className="font-semibold">主题预设</div>
            <div className="grid grid-cols-2 gap-2">
              {PRESET_OPTIONS.map((preset) => {
                const active = theme.preset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      patchTheme({
                        preset: preset.id,
                        accentColor: preset.accent,
                        mode:
                          preset.id === 'midnight-nebula' || preset.id === 'slate-night'
                            ? 'dark'
                            : 'light',
                      })
                    }
                    className="flex cursor-pointer flex-col gap-1.5 rounded-xl border p-2.5 text-left transition-all"
                    style={{
                      borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <div
                      className="h-8 w-full rounded-lg border border-black/10"
                      style={{ background: preset.swatch }}
                    />
                    <div className="font-semibold">{preset.name}</div>
                    <div className="text-[10px]" style={{ color: 'var(--text-secondary)' }}>
                      {preset.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 主色调 */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold">主色调（Accent）</span>
              <span className="font-mono text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                {theme.accentColor}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="color"
                aria-label="选择主色调"
                value={/^#[0-9a-fA-F]{6}$/.test(theme.accentColor) ? theme.accentColor : '#e11d48'}
                onChange={(event) => patchTheme({ accentColor: event.target.value })}
                className="h-8 w-10 cursor-pointer rounded-lg border bg-transparent p-0.5"
                style={{ borderColor: 'var(--border-subtle)' }}
              />
              {QUICK_ACCENTS.map((color) => (
                <button
                  key={color}
                  type="button"
                  aria-label={`使用主色 ${color}`}
                  onClick={() => patchTheme({ accentColor: color })}
                  className="h-6 w-6 cursor-pointer rounded-full border-2 transition-transform hover:scale-110"
                  style={{
                    backgroundColor: color,
                    borderColor: theme.accentColor.toLowerCase() === color ? '#ffffff' : 'transparent',
                    boxShadow:
                      theme.accentColor.toLowerCase() === color ? `0 0 0 2px ${color}` : undefined,
                  }}
                />
              ))}
            </div>
          </section>

          {/* 背景模式 */}
          <section className="space-y-2.5">
            <div className="font-semibold">页面背景</div>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'solid', label: '纯色' },
                  { id: 'gradient', label: '渐变' },
                  { id: 'image', label: '图片 URL' },
                ] as const
              ).map((option) => (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={theme.backgroundType === option.id}
                  onClick={() => {
                    if (option.id === 'solid') {
                      patchTheme({
                        backgroundType: 'solid',
                        backgroundValue:
                          theme.backgroundType === 'solid' ? theme.backgroundValue : '',
                      });
                    } else if (option.id === 'gradient') {
                      patchTheme({
                        backgroundType: 'gradient',
                        backgroundValue:
                          theme.backgroundType === 'gradient'
                            ? theme.backgroundValue
                            : GRADIENT_PRESETS[0].value,
                      });
                    } else {
                      const nextValue = isSafeImageUrl(trimmedImageDraft) ? trimmedImageDraft : '';
                      patchTheme({
                        backgroundType: 'image',
                        backgroundValue: nextValue,
                      });
                    }
                  }}
                  className="cursor-pointer rounded-xl border py-1.5 font-semibold transition-all"
                  style={{
                    borderColor:
                      theme.backgroundType === option.id ? 'var(--accent)' : 'var(--border-subtle)',
                    backgroundColor:
                      theme.backgroundType === option.id
                        ? 'color-mix(in srgb, var(--accent) 14%, transparent)'
                        : 'var(--bg-surface)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {option.label}
                </button>
              ))}
            </div>

            {theme.backgroundType === 'solid' && (
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  aria-label="选择纯色背景"
                  value={
                    /^#[0-9a-fA-F]{6}$/.test(theme.backgroundValue)
                      ? theme.backgroundValue
                      : '#f7f5f2'
                  }
                  onChange={(event) => patchTheme({ backgroundValue: event.target.value })}
                  className="h-8 w-10 cursor-pointer rounded-lg border bg-transparent p-0.5"
                  style={{ borderColor: 'var(--border-subtle)' }}
                />
                <input
                  type="text"
                  value={theme.backgroundValue}
                  onChange={(event) => patchTheme({ backgroundValue: event.target.value })}
                  placeholder="留空则跟随预设画布色，如 #f7f5f2"
                  aria-label="纯色背景值"
                  className="min-w-0 flex-1 rounded-xl border bg-transparent px-3 py-1.5 font-mono text-xs focus:border-[var(--accent)] focus:outline-none"
                  style={{ borderColor: 'var(--border-subtle)' }}
                />
              </div>
            )}

            {theme.backgroundType === 'gradient' && (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-1.5">
                  {GRADIENT_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => patchTheme({ backgroundValue: preset.value })}
                      className="flex cursor-pointer items-center gap-2 rounded-lg border p-1.5 text-left transition-opacity hover:opacity-85"
                      style={{
                        borderColor:
                          theme.backgroundValue === preset.value
                            ? 'var(--accent)'
                            : 'var(--border-subtle)',
                      }}
                    >
                      <span
                        className="h-5 w-5 shrink-0 rounded-md border border-black/10"
                        style={{ background: preset.value }}
                      />
                      <span className="truncate text-[11px]">{preset.label}</span>
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={theme.backgroundValue}
                  onChange={(event) => patchTheme({ backgroundValue: event.target.value })}
                  placeholder="linear-gradient(135deg, ...)"
                  aria-label="自定义渐变 CSS"
                  className="w-full rounded-xl border bg-transparent px-3 py-1.5 font-mono text-[11px] focus:border-[var(--accent)] focus:outline-none"
                  style={{ borderColor: 'var(--border-subtle)' }}
                />
              </div>
            )}

            {theme.backgroundType === 'image' && (
              <div className="space-y-2">
                <input
                  type="text"
                  value={imageDraft}
                  onChange={(event) => {
                    const next = event.target.value;
                    setImageDraft(next);
                    const trimmed = next.trim();
                    if (!trimmed || isSafeImageUrl(trimmed)) {
                      patchTheme({ backgroundType: 'image', backgroundValue: trimmed });
                    }
                  }}
                  placeholder="https://... 或 ./images/bg.webp"
                  aria-label="背景图片 URL"
                  className="w-full rounded-xl border bg-transparent px-3 py-1.5 text-xs focus:border-[var(--accent)] focus:outline-none"
                  style={{ borderColor: 'var(--border-subtle)' }}
                />
                {!isImageDraftValid && (
                  <div
                    role="alert"
                    className="flex items-start gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 p-2.5 text-[11px] text-rose-600 dark:text-rose-300"
                  >
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      图片地址不安全，已拦截应用。仅支持 https://、http://、相对路径或安全的 base64 位图。
                    </span>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* 卡片圆角 */}
          <section className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="theme-card-radius" className="font-semibold">
                卡片圆角
              </label>
              <span className="tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                {theme.cardRadius}px
              </span>
            </div>
            <input
              id="theme-card-radius"
              type="range"
              min={THEME_CONSTRAINTS.cardRadius.min}
              max={THEME_CONSTRAINTS.cardRadius.max}
              step={1}
              value={theme.cardRadius}
              onChange={(event) => patchTheme({ cardRadius: Number(event.target.value) })}
              className="w-full cursor-pointer accent-[var(--accent)]"
            />
          </section>

          {/* 毛玻璃模糊度 */}
          <section className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="theme-glass-blur" className="font-semibold">
                毛玻璃模糊度
              </label>
              <span className="tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                {theme.glassBlur}px
              </span>
            </div>
            <input
              id="theme-glass-blur"
              type="range"
              min={THEME_CONSTRAINTS.glassBlur.min}
              max={THEME_CONSTRAINTS.glassBlur.max}
              step={1}
              value={theme.glassBlur}
              onChange={(event) => patchTheme({ glassBlur: Number(event.target.value) })}
              className="w-full cursor-pointer accent-[var(--accent)]"
            />
          </section>

          {/* 卡片透明度 */}
          <section className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="theme-glass-opacity" className="font-semibold">
                卡片不透明度
              </label>
              <span className="tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                {theme.glassOpacity.toFixed(2)}
              </span>
            </div>
            <input
              id="theme-glass-opacity"
              type="range"
              min={THEME_CONSTRAINTS.glassOpacity.min}
              max={THEME_CONSTRAINTS.glassOpacity.max}
              step={0.02}
              value={theme.glassOpacity}
              onChange={(event) => patchTheme({ glassOpacity: Number(event.target.value) })}
              className="w-full cursor-pointer accent-[var(--accent)]"
            />
          </section>
        </div>
      </aside>
    </div>,
    document.body,
  );
}
