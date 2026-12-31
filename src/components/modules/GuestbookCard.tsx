import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  MessageSquare,
  Power,
  RefreshCw,
  Settings2,
  ShieldAlert,
} from 'lucide-react';
import type { GuestbookConfig, GuestbookProvider } from '../../types/schema';
import { DEFAULT_GUESTBOOK } from '../../data/defaults';
import { useAppStore } from '../../store/useAppStore';
import {
  compressImageToWebP,
  isSafeHttpsUrl,
  isSafeTwikooTarget,
  isValidGiscusRepo,
} from '../../utils/imageCompress';

const WALINE_CSS_URL = 'https://unpkg.com/@waline/client@v3/dist/waline.css';
const WALINE_ESM_URL = 'https://unpkg.com/@waline/client@v3/dist/waline.js';
const TWIKOO_SCRIPT_URL = 'https://cdn.jsdelivr.net/npm/twikoo@1.6.39/dist/twikoo.all.min.js';
const GISCUS_SCRIPT_URL = 'https://giscus.app/client.js';

const WALINE_CSS_ATTR = 'data-animebento-waline-css';
const TWIKOO_SCRIPT_ATTR = 'data-animebento-twikoo-script';
const GISCUS_SCRIPT_ATTR = 'data-animebento-giscus-script';

export const WALINE_MAX_RAW_IMAGE_BYTES = 5 * 1024 * 1024;
/** 兼顾 MySQL / TiDB wl_Comment.comment 默认 TEXT 列 64KB 硬上限，预留 ~16KB 正文与 HTML 余量 */
export const WALINE_MAX_DATAURL_BYTES = 48 * 1024;
/** 34KB 原始 GIF 转 Base64 后约 45KB，<= 48KB 时直通保留动图帧 */
export const WALINE_GIF_PASSTHROUGH_BYTES = 34 * 1024;

const WALINE_COMPRESS_STEPS: ReadonlyArray<{ maxWidth: number; quality: number }> = [
  { maxWidth: 800, quality: 0.75 },
  { maxWidth: 640, quality: 0.65 },
  { maxWidth: 520, quality: 0.55 },
  { maxWidth: 400, quality: 0.45 },
  { maxWidth: 320, quality: 0.35 },
];

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('读取图片文件失败'));
      }
    };
    reader.onerror = () => reject(new Error('读取图片文件失败'));
    reader.readAsDataURL(file);
  });
}

function measureUtf8Bytes(value: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(value).length;
  }
  return value.length;
}

/**
 * Waline 自定义图片上传器：
 * - 绕过 @waline/client 默认 128KB Base64 硬限制，同时适配 MySQL/TiDB TEXT 列 64KB 存储上限；
 * - 允许最大 5MB 原图上传（拦截非图片与 SVG）；
 * - 小体积 GIF（<= 34KB）直通保留动图帧；其余图片渐进压缩为 WebP/JPEG 至 <= 48KB DataURL。
 */
export async function uploadWalineImage(file: File): Promise<string> {
  if (!file || typeof file.type !== 'string' || !file.type.startsWith('image/')) {
    throw new Error('请选择有效的图片文件（PNG / JPG / WebP / GIF）');
  }
  const mime = file.type.toLowerCase();
  if (mime === 'image/svg+xml') {
    throw new Error('出于安全考虑，不支持上传 SVG 图片');
  }
  if (file.size > WALINE_MAX_RAW_IMAGE_BYTES) {
    throw new Error('图片原文件不能超过 5MB，请压缩后再上传');
  }

  if (mime === 'image/gif' && file.size <= WALINE_GIF_PASSTHROUGH_BYTES) {
    const gifDataUrl = await readFileAsDataUrl(file);
    if (
      /^data:image\/gif;base64,/i.test(gifDataUrl) &&
      measureUtf8Bytes(gifDataUrl) <= WALINE_MAX_DATAURL_BYTES
    ) {
      return gifDataUrl;
    }
  }

  for (const step of WALINE_COMPRESS_STEPS) {
    const result = await compressImageToWebP(file, {
      maxWidth: step.maxWidth,
      quality: step.quality,
      warnBytes: WALINE_MAX_DATAURL_BYTES,
    });
    if (result.byteSize <= WALINE_MAX_DATAURL_BYTES) {
      return result.dataUrl;
    }
  }

  throw new Error('图片压缩后仍超过 48KB 评论库存储上限，请裁剪或换用较小图片');
}

const PROVIDER_LABELS: Record<GuestbookProvider, string> = {
  none: '未启用',
  waline: 'Waline',
  twikoo: 'Twikoo',
  giscus: 'Giscus',
};

interface WalineInstance {
  destroy?: () => void;
}

interface WalineModule {
  init?: (options: Record<string, unknown>) => WalineInstance | void;
}

declare global {
  interface Window {
    twikoo?: {
      init?: (options: { envId: string; el: HTMLElement }) => Promise<unknown> | unknown;
    };
  }
}

export interface GuestbookCardProps {
  headerAction?: ReactNode;
  themeMode: 'light' | 'dark';
  onOpenConfig?: () => void;
  /** 仅用于测试注入，缺省动态加载官方 Waline ESM CDN */
  walineLoader?: () => Promise<WalineModule>;
}

function isDangerousProtocol(value: string): boolean {
  return /^(?:javascript|vbscript|data):/i.test(value.trim());
}

interface ReadinessResult {
  ready: boolean;
  isInvalidUrl: boolean;
  reason?: string;
}

function checkGuestbookReadiness(config?: GuestbookConfig): ReadinessResult {
  if (!config || !config.enabled) {
    return { ready: false, isInvalidUrl: false, reason: '评论区当前已关闭' };
  }
  if (config.provider === 'none') {
    return { ready: false, isInvalidUrl: false, reason: '尚未选择留言板服务商' };
  }

  if (config.provider === 'waline') {
    const rawUrl = config.serverUrl?.trim() ?? '';
    if (!rawUrl) {
      return { ready: false, isInvalidUrl: false, reason: '尚未填写 Waline 服务端地址' };
    }
    if (isDangerousProtocol(rawUrl) || !isSafeHttpsUrl(rawUrl)) {
      return {
        ready: false,
        isInvalidUrl: true,
        reason:
          '已拦截非法的 Waline 服务端地址：仅允许 https:// 或本地 http://localhost / http://127.0.0.1',
      };
    }
    return { ready: true, isInvalidUrl: false };
  }

  if (config.provider === 'twikoo') {
    const rawUrl = config.serverUrl?.trim() ?? '';
    if (!rawUrl) {
      return { ready: false, isInvalidUrl: false, reason: '尚未填写 Twikoo envId 或服务端地址' };
    }
    if (!isSafeTwikooTarget(rawUrl)) {
      return {
        ready: false,
        isInvalidUrl: true,
        reason:
          '已拦截非法的 Twikoo envId / 服务端地址：拒绝 javascript: / vbscript: / data: 等危险协议，仅允许 https://、本地调试地址或 CloudBase 环境 ID',
      };
    }
    return { ready: true, isInvalidUrl: false };
  }

  if (config.provider === 'giscus') {
    const repo = config.giscusRepo?.trim() ?? '';
    const repoId = config.giscusRepoId?.trim() ?? '';
    const categoryId = config.giscusCategoryId?.trim() ?? '';
    if (!repo || !repoId || !categoryId) {
      return {
        ready: false,
        isInvalidUrl: false,
        reason: '尚未填写完整的 Giscus 必填参数（repo / repoId / categoryId）',
      };
    }
    if (!isValidGiscusRepo(repo)) {
      return {
        ready: false,
        isInvalidUrl: true,
        reason: '已拦截非法的 Giscus 仓库格式，请填写 owner/repo',
      };
    }
    return { ready: true, isInvalidUrl: false };
  }

  return { ready: false, isInvalidUrl: false, reason: '未知留言板服务商' };
}

const twikooScriptPromises = new Map<string, Promise<void>>();

function loadTwikooScript(src: string): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('Twikoo 评论脚本加载失败（CDN 不可达或被浏览器拦截）。'));
  }
  if (window.twikoo && typeof window.twikoo.init === 'function') {
    return Promise.resolve();
  }
  const existingPromise = twikooScriptPromises.get(src);
  if (existingPromise) {
    return existingPromise;
  }

  const staleScript = document.querySelector(
    `script[${TWIKOO_SCRIPT_ATTR}]`,
  ) as HTMLScriptElement | null;
  if (staleScript?.getAttribute('data-loaded') === 'true') {
    return Promise.resolve();
  }
  if (staleScript?.getAttribute('data-error') === 'true') {
    staleScript.remove();
  }

  const existing = document.querySelector(
    `script[${TWIKOO_SCRIPT_ATTR}]`,
  ) as HTMLScriptElement | null;
  const script = existing ?? document.createElement('script');

  const promise = new Promise<void>((resolve, reject) => {
    const cleanupListeners = () => {
      script.removeEventListener('load', onLoad);
      script.removeEventListener('error', onError);
    };
    const onLoad = () => {
      cleanupListeners();
      script.setAttribute('data-loaded', 'true');
      script.removeAttribute('data-error');
      twikooScriptPromises.delete(src);
      resolve();
    };
    const onError = () => {
      cleanupListeners();
      script.setAttribute('data-error', 'true');
      script.removeAttribute('data-loaded');
      script.remove();
      twikooScriptPromises.delete(src);
      reject(new Error('Twikoo 评论脚本加载失败（CDN 不可达或被浏览器拦截）。'));
    };

    script.addEventListener('load', onLoad, { once: true });
    script.addEventListener('error', onError, { once: true });
    if (!existing) {
      script.src = src;
      script.async = true;
      script.crossOrigin = 'anonymous';
      script.setAttribute(TWIKOO_SCRIPT_ATTR, 'true');
      document.head.appendChild(script);
    }
  });

  twikooScriptPromises.set(src, promise);
  return promise;
}

function ensureWalineStylesheet(): void {
  if (typeof document === 'undefined') return;
  if (document.querySelector(`link[${WALINE_CSS_ATTR}]`)) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = WALINE_CSS_URL;
  link.crossOrigin = 'anonymous';
  link.setAttribute(WALINE_CSS_ATTR, 'true');
  document.head.appendChild(link);
}

export function GuestbookCard({
  headerAction,
  themeMode,
  onOpenConfig,
  walineLoader,
}: GuestbookCardProps) {
  const { data, isEditMode, updateData } = useAppStore();
  const config = data.guestbook;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [showAdminGuide, setShowAdminGuide] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [errorState, setErrorState] = useState<{ key: string; message: string } | null>(null);

  const readiness = useMemo(() => checkGuestbookReadiness(config), [config]);

  const layoutItem = data.layout.find((entry) => entry.id === 'guestbook');
  const isLayoutHidden = layoutItem ? !layoutItem.enabled : false;

  const provider: GuestbookProvider = config?.provider ?? 'none';
  const serverUrl = config?.serverUrl?.trim() ?? '';
  const giscusRepo = config?.giscusRepo?.trim() ?? '';
  const giscusRepoId = config?.giscusRepoId?.trim() ?? '';
  const giscusCategory = config?.giscusCategory?.trim() ?? '';
  const giscusCategoryId = config?.giscusCategoryId?.trim() ?? '';
  const title = config?.title?.trim() || '访客留言板';
  const subtitle = config?.subtitle?.trim() || '欢迎同好扩列留言，留下你的追番推荐~';
  const allowCustomAvatar = config?.allowCustomAvatar !== false;
  const isEnabled = Boolean(config?.enabled);

  const mountKey = useMemo(
    () =>
      [
        provider,
        serverUrl,
        giscusRepo,
        giscusRepoId,
        giscusCategory,
        giscusCategoryId,
        themeMode,
        retryCount,
      ].join('|'),
    [
      provider,
      serverUrl,
      giscusRepo,
      giscusRepoId,
      giscusCategory,
      giscusCategoryId,
      themeMode,
      retryCount,
    ],
  );

  const shouldMountWidget = readiness.ready;

  useEffect(() => {
    if (!shouldMountWidget) return;
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    let walineInstance: WalineInstance | null = null;
    let observedScript: HTMLScriptElement | null = null;
    let twikooMountNode: HTMLDivElement | null = null;
    let handleScriptError: (() => void) | null = null;

    const reportError = (message: string) => {
      if (!cancelled) {
        setErrorState({ key: mountKey, message });
      }
    };

    if (provider === 'waline') {
      ensureWalineStylesheet();
      const mountWaline = async () => {
        try {
          const mod = walineLoader
            ? await walineLoader()
            : ((await import(/* @vite-ignore */ WALINE_ESM_URL)) as WalineModule);
          if (cancelled || !containerRef.current) return;
          if (typeof mod?.init !== 'function') {
            reportError('Waline 脚本加载成功但未找到 init 入口，请稍后重试或检查 CDN 地址。');
            return;
          }
          const created = mod.init({
            el: containerRef.current,
            serverURL: serverUrl,
            dark: themeMode === 'dark',
            lang: 'zh-CN',
            meta: ['nick', 'mail', 'link'],
            login: 'enable',
            imageUploader: uploadWalineImage,
          });
          if (created && typeof created.destroy === 'function') {
            walineInstance = created;
          }
        } catch {
          reportError('Waline 评论组件加载失败（网络受限或 CDN 不可达），页面其余内容不受影响。');
        }
      };
      void mountWaline();
    } else if (provider === 'twikoo') {
      const mountNode = document.createElement('div');
      mountNode.setAttribute('data-twikoo-instance', 'true');
      twikooMountNode = mountNode;
      container.replaceChildren(mountNode);

      const initTwikoo = () => {
        if (cancelled || !mountNode.isConnected) return;
        const twikooApi = window.twikoo;
        if (!twikooApi || typeof twikooApi.init !== 'function') {
          reportError('Twikoo 脚本加载完成但初始化接口不可用，请检查 envId 或网络环境。');
          return;
        }
        try {
          container.setAttribute('data-twikoo-mounted', 'true');
          const result = twikooApi.init({
            envId: serverUrl,
            el: mountNode,
          });
          if (result && typeof (result as Promise<unknown>).catch === 'function') {
            (result as Promise<unknown>).catch(() => {
              reportError('Twikoo 评论区初始化失败，请确认 envId 或服务端地址可用。');
            });
          }
        } catch {
          reportError('Twikoo 评论区初始化失败，请确认 envId 或服务端地址可用。');
        }
      };

      if (window.twikoo && typeof window.twikoo.init === 'function') {
        initTwikoo();
      } else {
        void loadTwikooScript(TWIKOO_SCRIPT_URL)
          .then(() => {
            if (!cancelled) {
              initTwikoo();
            }
          })
          .catch((error: unknown) => {
            reportError(
              error instanceof Error
                ? error.message
                : 'Twikoo 评论脚本加载失败（CDN 不可达或被浏览器拦截）。',
            );
          });
      }
    } else if (provider === 'giscus') {
      container.replaceChildren();
      const script = document.createElement('script');
      script.src = GISCUS_SCRIPT_URL;
      script.async = true;
      script.crossOrigin = 'anonymous';
      script.setAttribute('data-repo', giscusRepo);
      script.setAttribute('data-repo-id', giscusRepoId);
      if (giscusCategory) {
        script.setAttribute('data-category', giscusCategory);
      }
      script.setAttribute('data-category-id', giscusCategoryId);
      script.setAttribute('data-mapping', 'pathname');
      script.setAttribute('data-strict', '0');
      script.setAttribute('data-reactions-enabled', '1');
      script.setAttribute('data-emit-metadata', '0');
      script.setAttribute('data-input-position', 'top');
      script.setAttribute('data-theme', themeMode === 'dark' ? 'dark' : 'light');
      script.setAttribute('data-lang', 'zh-CN');
      script.setAttribute(GISCUS_SCRIPT_ATTR, 'true');
      handleScriptError = () => {
        reportError('Giscus 评论脚本加载失败（GitHub / giscus.app 不可达或被拦截）。');
      };
      script.addEventListener('error', handleScriptError, { once: true });
      observedScript = script;
      container.appendChild(script);
    }

    return () => {
      cancelled = true;
      if (walineInstance?.destroy) {
        try {
          walineInstance.destroy();
        } catch {
          // 忽略第三方实例销毁异常
        }
      }
      if (observedScript && handleScriptError) {
        observedScript.removeEventListener('error', handleScriptError);
      }
      if (twikooMountNode && twikooMountNode.parentNode) {
        twikooMountNode.parentNode.removeChild(twikooMountNode);
      }
      container.removeAttribute('data-twikoo-mounted');
      container.replaceChildren();
    };
  }, [
    shouldMountWidget,
    provider,
    serverUrl,
    giscusRepo,
    giscusRepoId,
    giscusCategory,
    giscusCategoryId,
    themeMode,
    mountKey,
    walineLoader,
  ]);

  const activeError = errorState && errorState.key === mountKey ? errorState.message : null;

  // 零干扰硬红线：展示态下未开启、未选服务商或缺少合法必填参数时，直接返回 null（零 DOM、零脚本、零网络请求）
  if (!readiness.ready && !isEditMode) {
    return null;
  }

  const handleToggleEnabled = () => {
    const nextEnabled = !isEnabled;
    updateData((prev) => ({
      ...prev,
      guestbook: {
        ...(prev.guestbook ?? DEFAULT_GUESTBOOK),
        enabled: nextEnabled,
      },
      layout: nextEnabled
        ? prev.layout.map((entry) =>
            entry.id === 'guestbook' ? { ...entry, enabled: true } : entry,
          )
        : prev.layout,
    }));
  };

  return (
    <section
      className="bento-surface flex flex-col gap-4 p-5 sm:p-6"
      data-module="guestbook"
      aria-label={title}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white"
            style={{ backgroundColor: 'var(--accent)' }}
            aria-hidden="true"
          >
            <MessageSquare className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold tracking-tight sm:text-lg">{title}</h2>
              {provider !== 'none' && (
                <span
                  className="rounded-full border px-2 py-0.5 text-[10px] font-medium"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {PROVIDER_LABELS[provider]}
                </span>
              )}
              {isEditMode && isLayoutHidden && (
                <span className="rounded-full border border-amber-400/50 bg-amber-50/80 px-2 py-0.5 text-[10px] font-medium text-amber-800 dark:border-amber-400/35 dark:bg-amber-950/50 dark:text-amber-200">
                  布局已隐藏
                </span>
              )}
            </div>
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              {subtitle}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isEditMode && (
            <>
              <button
                type="button"
                onClick={handleToggleEnabled}
                aria-pressed={isEnabled}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors hover:opacity-85"
                style={{
                  borderColor: isEnabled ? 'var(--border-subtle)' : 'var(--accent)',
                  color: isEnabled ? 'var(--text-primary)' : 'var(--accent)',
                }}
              >
                <Power className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isEnabled ? '暂时关闭评论区' : '开启评论区'}</span>
              </button>

              {onOpenConfig && (
                <button
                  type="button"
                  onClick={onOpenConfig}
                  className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-white transition-opacity hover:opacity-90"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>配置留言板</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowAdminGuide((prev) => !prev)}
                aria-expanded={showAdminGuide}
                className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full border px-3 text-xs font-medium transition-colors hover:opacity-85"
                style={{
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
                <span>管理说明</span>
              </button>
            </>
          )}
          {headerAction}
        </div>
      </div>

      {isEditMode && showAdminGuide && (
        <div
          className="rounded-2xl border px-4 py-3 text-xs leading-relaxed"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
            color: 'var(--text-secondary)',
          }}
        >
          <p className="font-semibold" style={{ color: 'var(--text-primary)' }}>
            删评、审评与管理员权限说明
          </p>
          <p className="mt-1">
            评论数据的审核、删评、反垃圾与管理员密码均完全在所选服务商（Waline / Twikoo / GitHub
            Discussions）自己的管理后台操作。AnimeBento 不存储、也不向 data.json 写入任何密码或 Token。
          </p>
        </div>
      )}

      {readiness.ready && (provider === 'waline' || provider === 'twikoo') && allowCustomAvatar && (
        <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
          {provider === 'waline'
            ? '支持免登录邮箱留言（自动匹配头像），也支持登录账号自定义头像并编辑/删除自己的评论。'
            : '免登录支持自定义昵称与邮箱留言（Twikoo 将按邮箱自动匹配 Gravatar 或默认头像）。'}
        </p>
      )}

      {!readiness.ready ? (
        readiness.isInvalidUrl ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-400/45 bg-rose-50/85 px-4 py-3.5 text-xs text-rose-900 dark:border-rose-400/35 dark:bg-rose-950/50 dark:text-rose-100"
          >
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <div className="space-y-0.5">
                <p className="font-semibold">留言板地址安全校验未通过，已拒绝挂载</p>
                <p className="opacity-90">{readiness.reason}</p>
              </div>
            </div>
            {onOpenConfig && (
              <button
                type="button"
                onClick={onOpenConfig}
                className="cursor-pointer rounded-full border border-rose-400/60 px-3 py-1 text-xs font-semibold hover:opacity-85"
              >
                前往修正
              </button>
            )}
          </div>
        ) : (
          <div
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed px-4 py-5 text-xs"
            style={{
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <div className="space-y-1">
              <p className="font-medium" style={{ color: 'var(--text-primary)' }}>
                {isEnabled ? '留言板待配置' : '访客留言板默认关闭（展示态零外网请求）'}
              </p>
              <p>{readiness.reason}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleToggleEnabled}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-medium hover:opacity-85"
                style={{
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <Power className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isEnabled ? '关闭评论区' : '一键开启'}</span>
              </button>
              {onOpenConfig && (
                <button
                  type="button"
                  onClick={onOpenConfig}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>配置留言板</span>
                </button>
              )}
            </div>
          </div>
        )
      ) : (
        <>
          {activeError && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/45 bg-amber-50/85 px-4 py-3 text-xs text-amber-900 dark:border-amber-400/35 dark:bg-amber-950/50 dark:text-amber-100"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>{activeError}</span>
              </div>
              <button
                type="button"
                onClick={() => setRetryCount((count) => count + 1)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-amber-500/50 px-3 py-1 text-xs font-semibold hover:opacity-85"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                <span>重试加载</span>
              </button>
            </div>
          )}
          <div
            ref={containerRef}
            data-testid={`guestbook-container-${provider}`}
            className="min-h-[48px] w-full"
          />
        </>
      )}
    </section>
  );
}
