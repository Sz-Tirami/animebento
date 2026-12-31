import { useMemo, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import type { GuestbookConfig, GuestbookProvider } from '../../types/schema';
import { DEFAULT_GUESTBOOK, DEFAULT_LAYOUT } from '../../data/defaults';
import { useAppStore } from '../../store/useAppStore';
import {
  isSafeHttpsUrl,
  isSafeTwikooTarget,
  isValidGiscusRepo,
} from '../../utils/imageCompress';
import { ModalShell } from '../common/ModalShell';

const PROVIDER_OPTIONS: Array<{
  value: GuestbookProvider;
  label: string;
  desc: string;
}> = [
  { value: 'none', label: '不使用', desc: '彻底关闭，展示态零外网请求' },
  { value: 'waline', label: 'Waline（推荐）', desc: '轻量自托管，支持免登录自定义昵称与头像' },
  { value: 'twikoo', label: 'Twikoo', desc: '支持腾讯云 CloudBase envId 或自托管 HTTPS' },
  { value: 'giscus', label: 'Giscus', desc: '基于 GitHub Discussions，适合开源静态站' },
];

function isDangerousProtocol(value: string): boolean {
  return /^(?:javascript|vbscript|data):/i.test(value.trim());
}

function validateServerUrl(provider: GuestbookProvider, value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  if (isDangerousProtocol(trimmed)) {
    return '禁止使用 javascript: / vbscript: / data: 等危险协议';
  }

  if (provider === 'waline') {
    if (!isSafeHttpsUrl(trimmed)) {
      return 'Waline 服务地址必须为 https://（本地调试允许 http://localhost 或 http://127.0.0.1）';
    }
    return null;
  }

  if (provider === 'twikoo') {
    if (!isSafeTwikooTarget(trimmed)) {
      return /^https?:\/\//i.test(trimmed)
        ? 'Twikoo 服务端 URL 必须为 https://（本地调试允许 http://localhost 或 http://127.0.0.1）'
        : '请输入合法的 https:// 地址或 Twikoo CloudBase 环境 ID（字母/数字/_-，3-81位）';
    }
    return null;
  }

  return null;
}

export interface GuestbookConfigModalProps {
  open: boolean;
  onClose: () => void;
}

function GuestbookConfigSession({ onClose }: { onClose: () => void }) {
  const { data, updateData } = useAppStore();
  const initial: GuestbookConfig = data.guestbook ?? { ...DEFAULT_GUESTBOOK };
  const initialLayoutEnabled =
    data.layout.find((entry) => entry.id === 'guestbook')?.enabled ?? false;

  const [enabled, setEnabled] = useState<boolean>(initial.enabled);
  const [syncLayoutVisible, setSyncLayoutVisible] = useState<boolean>(true);
  const [title, setTitle] = useState<string>(initial.title ?? '访客留言板');
  const [subtitle, setSubtitle] = useState<string>(initial.subtitle ?? '');
  const [provider, setProvider] = useState<GuestbookProvider>(initial.provider);
  const [serverUrl, setServerUrl] = useState<string>(initial.serverUrl ?? '');
  const [giscusRepo, setGiscusRepo] = useState<string>(initial.giscusRepo ?? '');
  const [giscusRepoId, setGiscusRepoId] = useState<string>(initial.giscusRepoId ?? '');
  const [giscusCategory, setGiscusCategory] = useState<string>(initial.giscusCategory ?? '');
  const [giscusCategoryId, setGiscusCategoryId] = useState<string>(
    initial.giscusCategoryId ?? '',
  );
  const [allowCustomAvatar, setAllowCustomAvatar] = useState<boolean>(
    initial.allowCustomAvatar ?? true,
  );
  const [submitError, setSubmitError] = useState<string | null>(null);

  const serverUrlError = useMemo(
    () => validateServerUrl(provider, serverUrl),
    [provider, serverUrl],
  );

  const giscusRepoError = useMemo(() => {
    const trimmed = giscusRepo.trim();
    if (provider !== 'giscus' || !trimmed) return null;
    return isValidGiscusRepo(trimmed) ? null : '仓库格式应为 owner/repo';
  }, [provider, giscusRepo]);

  const hasBlockingError = Boolean(serverUrlError || giscusRepoError);

  const handleSave = () => {
    if (serverUrlError) {
      setSubmitError(serverUrlError);
      return;
    }
    if (giscusRepoError) {
      setSubmitError(giscusRepoError);
      return;
    }

    const trimmedTitle = title.trim() || '访客留言板';
    const trimmedSubtitle = subtitle.trim();
    const trimmedServerUrl = serverUrl.trim();
    const trimmedRepo = giscusRepo.trim();
    const trimmedRepoId = giscusRepoId.trim();
    const trimmedCategory = giscusCategory.trim();
    const trimmedCategoryId = giscusCategoryId.trim();

    if (enabled) {
      if (provider === 'none') {
        setSubmitError('开启留言板时请选择一个评论服务商（Waline / Twikoo / Giscus）');
        return;
      }
      if (provider === 'waline' && !trimmedServerUrl) {
        setSubmitError('开启 Waline 留言板时请填写服务端地址（serverURL）');
        return;
      }
      if (provider === 'twikoo' && !trimmedServerUrl) {
        setSubmitError('开启 Twikoo 留言板时请填写 envId 或服务端地址');
        return;
      }
      if (provider === 'giscus') {
        if (!trimmedRepo) {
          setSubmitError('开启 Giscus 留言板时请填写 GitHub 仓库（repo）');
          return;
        }
        if (!trimmedRepoId) {
          setSubmitError('开启 Giscus 留言板时请填写仓库 ID（repoId）');
          return;
        }
        if (!trimmedCategoryId) {
          setSubmitError('开启 Giscus 留言板时请填写分类 ID（categoryId）');
          return;
        }
      }
    }

    const nextConfig: GuestbookConfig = {
      enabled,
      provider,
      title: trimmedTitle,
      ...(trimmedSubtitle ? { subtitle: trimmedSubtitle } : {}),
      ...((provider === 'waline' || provider === 'twikoo') && trimmedServerUrl
        ? { serverUrl: trimmedServerUrl }
        : {}),
      ...(provider === 'waline' || provider === 'twikoo' ? { allowCustomAvatar } : {}),
      ...(provider === 'giscus'
        ? {
            ...(trimmedRepo ? { giscusRepo: trimmedRepo } : {}),
            ...(trimmedRepoId ? { giscusRepoId: trimmedRepoId } : {}),
            ...(trimmedCategory ? { giscusCategory: trimmedCategory } : {}),
            ...(trimmedCategoryId ? { giscusCategoryId: trimmedCategoryId } : {}),
          }
        : {}),
    };

    setSubmitError(null);
    updateData((prev) => {
      const shouldShowInLayout = enabled && syncLayoutVisible;
      const hasGuestbookEntry = prev.layout.some((entry) => entry.id === 'guestbook');
      const defaultSpan =
        DEFAULT_LAYOUT.find((entry) => entry.id === 'guestbook')?.span ?? 'full';
      const nextLayout = shouldShowInLayout
        ? hasGuestbookEntry
          ? prev.layout.map((entry) =>
              entry.id === 'guestbook' ? { ...entry, enabled: true } : entry,
            )
          : [...prev.layout, { id: 'guestbook' as const, enabled: true, span: defaultSpan }]
        : !enabled
          ? prev.layout.map((entry) =>
              entry.id === 'guestbook' ? { ...entry, enabled: false } : entry,
            )
          : prev.layout;

      return {
        ...prev,
        guestbook: nextConfig,
        layout: nextLayout,
      };
    });
    onClose();
  };

  return (
    <ModalShell
      open
      onClose={onClose}
      title="配置访客留言板"
      subtitle="插件化纯静态评论区（Waline / Twikoo / Giscus），默认关闭零外网请求"
      testId="guestbook-config-modal"
      maxWidthClassName="max-w-lg"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-full border px-4 py-1.5 text-xs font-medium hover:opacity-85"
            style={{
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            取消
          </button>
          <button
            type="button"
            disabled={hasBlockingError}
            onClick={handleSave}
            className="cursor-pointer rounded-full px-4 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            保存配置
          </button>
        </>
      }
    >
      <div className="space-y-4 text-xs">
        <div
          role="note"
          className="flex items-start gap-2.5 rounded-2xl border border-amber-400/50 bg-amber-50/90 px-3.5 py-3 text-amber-900 dark:border-amber-400/35 dark:bg-amber-950/55 dark:text-amber-100"
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <p className="leading-relaxed">
            管理员密码与删评权限完全在评论服务商自己的后台管理，切勿将任何密码或 Token 填入本配置或{' '}
            <code>data.json</code>。
          </p>
        </div>

        <label
          className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
          }}
        >
          <div>
            <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
              开启访客留言板
            </span>
            <p className="mt-0.5 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              关闭时展示态不加载任何评论脚本或外部请求
            </p>
          </div>
          <input
            type="checkbox"
            checked={enabled}
            onChange={(event) => {
              setEnabled(event.target.checked);
              setSubmitError(null);
            }}
            className="h-4 w-4 cursor-pointer accent-[var(--accent)]"
          />
        </label>

        {enabled && !initialLayoutEnabled && (
          <div
            className="space-y-1 rounded-xl border px-3 py-2 text-[11px]"
            style={{
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={syncLayoutVisible}
                onChange={(event) => setSyncLayoutVisible(event.target.checked)}
                className="h-3.5 w-3.5 cursor-pointer accent-[var(--accent)]"
              />
              <span>保存时同步将布局中的「访客留言板」模块设为显示中</span>
            </label>
            {!syncLayoutVisible && (
              <p className="text-amber-700 dark:text-amber-300">
                提示：当前布局中该模块仍为隐藏状态，退出编辑态后将不会显示。
              </p>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <label htmlFor="guestbook-title" className="font-medium">
              模块标题
            </label>
            <input
              id="guestbook-title"
              type="text"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="访客留言板"
              className="w-full rounded-xl border px-3 py-2 text-xs outline-none focus:border-[var(--accent)]"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="guestbook-subtitle" className="font-medium">
              副标题 / 留言提示
            </label>
            <input
              id="guestbook-subtitle"
              type="text"
              value={subtitle}
              onChange={(event) => setSubtitle(event.target.value)}
              placeholder="欢迎同好扩列留言~"
              className="w-full rounded-xl border px-3 py-2 text-xs outline-none focus:border-[var(--accent)]"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
        </div>

        <fieldset className="space-y-2">
          <legend className="font-semibold">评论服务商</legend>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {PROVIDER_OPTIONS.map((opt) => {
              const selected = provider === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    setProvider(opt.value);
                    setSubmitError(null);
                  }}
                  aria-pressed={selected}
                  className="cursor-pointer rounded-2xl border px-3 py-2.5 text-left transition-colors"
                  style={{
                    borderColor: selected ? 'var(--accent)' : 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <div className="font-semibold">{opt.label}</div>
                  <div
                    className="mt-0.5 text-[11px]"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {opt.desc}
                  </div>
                </button>
              );
            })}
          </div>
        </fieldset>

        {(provider === 'waline' || provider === 'twikoo') && (
          <div className="space-y-3">
            <div className="space-y-1">
              <label htmlFor="guestbook-server-url" className="font-medium">
                {provider === 'waline'
                  ? `Waline 服务端地址（serverURL）${enabled ? ' *' : ''}`
                  : `Twikoo envId / 服务端地址${enabled ? ' *' : ''}`}
              </label>
              <input
                id="guestbook-server-url"
                type="text"
                value={serverUrl}
                onChange={(event) => {
                  setServerUrl(event.target.value);
                  setSubmitError(null);
                }}
                placeholder={
                  provider === 'waline'
                    ? 'https://comments.example.com'
                    : 'twikoo-env-id 或 https://twikoo.example.com'
                }
                aria-invalid={Boolean(serverUrlError)}
                className="w-full rounded-xl border px-3 py-2 text-xs outline-none focus:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: serverUrlError ? '#e11d48' : 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
              {serverUrlError && (
                <p role="alert" className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                  {serverUrlError}
                </p>
              )}
            </div>

            <label
              className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-3 py-2"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
              }}
            >
              <div>
                <span className="font-medium">提示访客可自定义昵称与头像</span>
                <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  开启后在留言板下方提示免登录支持昵称与 Gravatar 头像
                </p>
              </div>
              <input
                type="checkbox"
                checked={allowCustomAvatar}
                onChange={(event) => setAllowCustomAvatar(event.target.checked)}
                className="h-4 w-4 cursor-pointer accent-[var(--accent)]"
              />
            </label>

            {provider === 'waline' && (
              <div
                role="note"
                className="space-y-1.5 rounded-xl border px-3 py-2.5 text-[11px] leading-relaxed"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-secondary)',
                }}
              >
                <p className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Waline 国内头像源与登录说明
                </p>
                <p>
                  客户端已启用 <code>login: &apos;enable&apos;</code>，匿名邮箱留言与登录自定义头像/编辑删评并存。为避免国内访客头像裂图，建议在 Waline 服务端配置环境变量：
                </p>
                <pre
                  className="overflow-x-auto rounded-lg border px-2.5 py-1.5 font-mono text-[11px]"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <code>GRAVATAR_STR=https://cravatar.cn/avatar/&#123;&#123;mail|md5&#125;&#125;</code>
                </pre>
                <p>
                  管理员密码与 Token 仅在服务端后台保管，绝不写入本配置或 <code>data.json</code>。
                </p>
                <p>
                  图片上传说明（v1.3.1）：访客选择 <code>&lt;= 5MB</code> 原图后会在浏览器端自动渐进压缩为{' '}
                  <code>&lt;= 48KB</code> 内联 DataURL（小体积 GIF <code>&lt;= 34KB</code> 直通保留动图），以适配默认 64KB{' '}
                  <code>TEXT</code> 评论列。
                </p>
              </div>
            )}
          </div>
        )}

        {provider === 'giscus' && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="guestbook-giscus-repo" className="font-medium">
                GitHub 仓库（repo）*
              </label>
              <input
                id="guestbook-giscus-repo"
                type="text"
                value={giscusRepo}
                onChange={(event) => {
                  setGiscusRepo(event.target.value);
                  setSubmitError(null);
                }}
                placeholder="owner/repo"
                aria-invalid={Boolean(giscusRepoError)}
                className="w-full rounded-xl border px-3 py-2 text-xs outline-none focus:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: giscusRepoError ? '#e11d48' : 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
              {giscusRepoError && (
                <p role="alert" className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                  {giscusRepoError}
                </p>
              )}
            </div>

            <div className="space-y-1">
              <label htmlFor="guestbook-giscus-repo-id" className="font-medium">
                仓库 ID（repoId）*
              </label>
              <input
                id="guestbook-giscus-repo-id"
                type="text"
                value={giscusRepoId}
                onChange={(event) => {
                  setGiscusRepoId(event.target.value);
                  setSubmitError(null);
                }}
                placeholder="R_kgDO..."
                className="w-full rounded-xl border px-3 py-2 text-xs outline-none focus:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="guestbook-giscus-category" className="font-medium">
                分类名称（category）
              </label>
              <input
                id="guestbook-giscus-category"
                type="text"
                value={giscusCategory}
                onChange={(event) => setGiscusCategory(event.target.value)}
                placeholder="General"
                className="w-full rounded-xl border px-3 py-2 text-xs outline-none focus:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="guestbook-giscus-category-id" className="font-medium">
                分类 ID（categoryId）*
              </label>
              <input
                id="guestbook-giscus-category-id"
                type="text"
                value={giscusCategoryId}
                onChange={(event) => {
                  setGiscusCategoryId(event.target.value);
                  setSubmitError(null);
                }}
                placeholder="DIC_kwDO..."
                className="w-full rounded-xl border px-3 py-2 text-xs outline-none focus:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>
          </div>
        )}

        {submitError && (
          <p role="alert" className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
            {submitError}
          </p>
        )}
      </div>
    </ModalShell>
  );
}

export function GuestbookConfigModal({ open, onClose }: GuestbookConfigModalProps) {
  if (!open) return null;
  return <GuestbookConfigSession onClose={onClose} />;
}
