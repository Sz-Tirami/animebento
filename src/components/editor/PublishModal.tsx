import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  FileJson,
  Loader2,
  Lock,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  UploadCloud,
} from 'lucide-react';
import { serializeAnimeBentoData } from '../../data/migrate';
import { sanitizeImageProxyPrefix } from '../../utils/imageCompress';
import { useAppStore } from '../../store/useAppStore';
import {
  clearGitHubPat,
  readGitHubPat,
  writeGitHubPat,
} from '../../store/storage';
import {
  buildGitHubEditUrl,
  publishDataToGitHub,
  validateDataFilePath,
  validateRepoSlug,
} from '../../services/githubPublish';
import { ModalShell } from '../common/ModalShell';

export interface PublishModalProps {
  open: boolean;
  onClose: () => void;
}

function triggerJsonDownload(filename: string, content: string) {
  const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

function PublishModalSession({ onClose }: { onClose: () => void }) {
  const { data, hasDraft, importData, loadDemoData, discardDraft, markPublished, updateData } =
    useAppStore();

  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const copiedTimerRef = useRef<number | null>(null);
  const isMountedRef = useRef(true);
  const pushAbortRef = useRef<AbortController | null>(null);
  const [isLoadingDemo, setIsLoadingDemo] = useState(false);
  const [isDiscarding, setIsDiscarding] = useState(false);
  const [proxyError, setProxyError] = useState<string | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = null;
      }
      if (pushAbortRef.current) {
        pushAbortRef.current.abort();
        pushAbortRef.current = null;
      }
    };
  }, []);

  // 进阶直推面板默认折叠
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [patInput, setPatInput] = useState(() => readGitHubPat() ?? '');
  const externalRepo = data.meta.githubRepo ?? '';
  const externalBranch = data.meta.githubBranch || 'main';
  const externalFilePath = data.meta.dataFilePath || 'public/data.json';
  const externalProxyPrefix = data.meta.imageProxyPrefix ?? '';
  const [repoInput, setRepoInput] = useState(externalRepo);
  const [branchInput, setBranchInput] = useState(externalBranch);
  const [filePathInput, setFilePathInput] = useState(externalFilePath);
  const [proxyInput, setProxyInput] = useState(externalProxyPrefix);
  const [prevExternalMeta, setPrevExternalMeta] = useState({
    repo: externalRepo,
    branch: externalBranch,
    filePath: externalFilePath,
    proxyPrefix: externalProxyPrefix,
  });

  if (
    externalRepo !== prevExternalMeta.repo ||
    externalBranch !== prevExternalMeta.branch ||
    externalFilePath !== prevExternalMeta.filePath ||
    externalProxyPrefix !== prevExternalMeta.proxyPrefix
  ) {
    setPrevExternalMeta({
      repo: externalRepo,
      branch: externalBranch,
      filePath: externalFilePath,
      proxyPrefix: externalProxyPrefix,
    });
    setRepoInput(externalRepo);
    setBranchInput(externalBranch);
    setFilePathInput(externalFilePath);
    setProxyInput(externalProxyPrefix);
    setProxyError(null);
  }
  const [commitMessage, setCommitMessage] = useState('chore: update AnimeBento data.json');
  const [isPushing, setIsPushing] = useState(false);
  const [pushResult, setPushResult] = useState<{
    kind: 'ok' | 'error';
    text: string;
    commitUrl?: string;
  } | null>(null);

  // 确定性白名单序列化（绝不包含 PAT 或临时 UI 字段）
  const serializedJson = useMemo(() => serializeAnimeBentoData(data), [data]);

  const githubEditUrl = useMemo(() => {
    const repo = (data.meta.githubRepo ?? '').trim();
    const branch = (data.meta.githubBranch ?? 'main').trim() || 'main';
    const filePath = (data.meta.dataFilePath ?? 'public/data.json').trim() || 'public/data.json';
    if (!validateRepoSlug(repo) || !validateDataFilePath(filePath)) return null;
    try {
      return buildGitHubEditUrl({ repo, branch, filePath });
    } catch {
      return null;
    }
  }, [data.meta.githubRepo, data.meta.githubBranch, data.meta.dataFilePath]);

  const handleDownload = () => {
    triggerJsonDownload('data.json', serializedJson);
    setNotice({ kind: 'ok', text: '已生成并下载确定性键序的 data.json（已严格脱敏，不含密钥）。' });
  };

  const handleCopyJson = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(serializedJson);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = serializedJson;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      if (!isMountedRef.current) return;
      setCopied(true);
      setNotice({ kind: 'ok', text: '已复制完整 data.json 到剪贴板。' });
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
      copiedTimerRef.current = window.setTimeout(() => {
        copiedTimerRef.current = null;
        if (isMountedRef.current) {
          setCopied(false);
        }
      }, 1800);
    } catch {
      if (!isMountedRef.current) return;
      setNotice({ kind: 'error', text: '复制失败，请使用「下载 data.json」按钮导出。' });
    }
  };

  const handleImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || isPushing) return;

    try {
      const text = await file.text();
      if (!isMountedRef.current) return;
      const parsed: unknown = JSON.parse(text);
      const res = importData(parsed);
      if (res.ok) {
        setNotice({
          kind: 'ok',
          text: `已成功导入「${file.name}」（兼容 v1 与旧版扁平 initial-data.json）。`,
        });
      } else {
        setNotice({ kind: 'error', text: `导入失败：${res.error}` });
      }
    } catch (error) {
      if (!isMountedRef.current) return;
      setNotice({
        kind: 'error',
        text: error instanceof Error ? `JSON 解析失败：${error.message}` : 'JSON 文件解析失败。',
      });
    }
  };

  const handleLoadDemo = async () => {
    if (isPushing) return;
    setIsLoadingDemo(true);
    setNotice(null);
    try {
      const res = await loadDemoData();
      if (!isMountedRef.current) return;
      if (res.ok) {
        setNotice({ kind: 'ok', text: '已加载精简示范数据 demo-data.json 到本地草稿。' });
      } else {
        setNotice({ kind: 'error', text: res.error });
      }
    } catch (error) {
      if (!isMountedRef.current) return;
      setNotice({
        kind: 'error',
        text: error instanceof Error ? `加载示范数据失败：${error.message}` : '加载示范数据失败。',
      });
    } finally {
      if (isMountedRef.current) {
        setIsLoadingDemo(false);
      }
    }
  };

  const handleDiscardDraft = async () => {
    if (isPushing) return;
    setIsDiscarding(true);
    try {
      const res = await discardDraft();
      if (!isMountedRef.current) return;
      if (res.ok) {
        setNotice({ kind: 'ok', text: '已放弃本地草稿并还原为线上版本。' });
      } else {
        setNotice({ kind: 'error', text: res.error });
      }
    } finally {
      if (isMountedRef.current) {
        setIsDiscarding(false);
      }
    }
  };

  const commitImageProxyPrefix = (rawValue: string) => {
    if (isPushing) return;
    const trimmed = rawValue.trim();
    if (!trimmed) {
      setProxyError(null);
      setProxyInput('');
      if (data.meta.imageProxyPrefix !== undefined) {
        updateData((prev) => ({
          ...prev,
          meta: {
            ...prev.meta,
            imageProxyPrefix: undefined,
          },
        }));
      }
      return;
    }

    const sanitized = sanitizeImageProxyPrefix(trimmed);
    if (!sanitized) {
      setProxyError('反代前缀格式无效：请填写以 / 开头的安全相对路径或 https:// 地址。');
      return;
    }

    setProxyError(null);
    setProxyInput(sanitized);
    if (data.meta.imageProxyPrefix !== sanitized) {
      updateData((prev) => ({
        ...prev,
        meta: {
          ...prev.meta,
          imageProxyPrefix: sanitized,
        },
      }));
    }
  };

  const handlePatChange = (nextValue: string) => {
    setPatInput(nextValue);
    writeGitHubPat(nextValue);
  };

  const handleClearPat = () => {
    clearGitHubPat();
    setPatInput('');
    setPushResult({ kind: 'ok', text: '已立即清除会话内存中的 PAT。' });
  };

  const handleToggleHideEditButton = (checked: boolean) => {
    updateData((prev) => ({
      ...prev,
      meta: {
        ...prev.meta,
        hideEditButton: checked,
      },
    }));
  };

  const handleSaveRepoMeta = () => {
    const repo = repoInput.trim();
    const branch = branchInput.trim() || 'main';
    const filePath = filePathInput.trim() || 'public/data.json';
    const nextRepo = repo || undefined;
    const prevRepo = data.meta.githubRepo?.trim() || undefined;
    const prevBranch = data.meta.githubBranch?.trim() || 'main';
    const prevFilePath = data.meta.dataFilePath?.trim() || 'public/data.json';

    if (nextRepo === prevRepo && branch === prevBranch && filePath === prevFilePath) {
      return;
    }

    updateData((prev) => ({
      ...prev,
      meta: {
        ...prev.meta,
        githubRepo: nextRepo,
        githubBranch: branch,
        dataFilePath: filePath,
      },
    }));
  };

  const handlePushToGitHub = async () => {
    setPushResult(null);
    const repo = repoInput.trim();
    const branch = branchInput.trim() || 'main';
    const filePath = filePathInput.trim() || 'public/data.json';
    const token = patInput.trim();

    if (!validateRepoSlug(repo)) {
      setPushResult({ kind: 'error', text: '仓库名格式无效，请使用 "owner/repo" 形式。' });
      return;
    }
    if (!validateDataFilePath(filePath)) {
      setPushResult({ kind: 'error', text: '文件路径无效，禁止包含 ".." 或以前导 "/" 开头。' });
      return;
    }
    if (!token) {
      setPushResult({ kind: 'error', text: '请先输入 GitHub Fine-Grained PAT。' });
      return;
    }

    const prePushData = data;
    const nextData = {
      ...prePushData,
      meta: {
        ...prePushData.meta,
        githubRepo: repo,
        githubBranch: branch,
        dataFilePath: filePath,
      },
    };
    const jsonToPush = serializeAnimeBentoData(nextData);

    const controller = new AbortController();
    pushAbortRef.current = controller;
    setIsPushing(true);
    try {
      const result = await publishDataToGitHub({
        repo,
        branch,
        filePath,
        token,
        jsonContent: jsonToPush,
        commitMessage,
        signal: controller.signal,
      });
      if (!isMountedRef.current || controller.signal.aborted) return;
      const outcome = markPublished(nextData, prePushData);
      setPushResult({
        kind: 'ok',
        text: outcome.keptNewDraft
          ? '已提交推送快照至 GitHub，但检测到推送期间有新编辑，已保留最新本地草稿。'
          : result.created
            ? '首次创建并推送 data.json 成功！等待 GitHub Pages 自动部署生效。'
            : '已成功更新远端 data.json！等待 GitHub Pages 自动部署生效。',
        commitUrl: result.commitUrl,
      });
    } catch (error) {
      if (!isMountedRef.current || controller.signal.aborted) return;
      setPushResult({
        kind: 'error',
        text: error instanceof Error ? error.message : '推送失败，请稍后重试。',
      });
    } finally {
      if (pushAbortRef.current === controller) {
        pushAbortRef.current = null;
      }
      if (isMountedRef.current) {
        setIsPushing(false);
      }
    }
  };

  return (
    <ModalShell
      open
      onClose={() => {
        if (!isPushing) onClose();
      }}
      title="导出、导入与发布"
      subtitle="纯静态方案：默认零密钥下载 data.json，也可选用会话级 PAT 直推仓库"
      maxWidthClassName="max-w-2xl"
      testId="publish-modal"
    >
      <div className="space-y-4 text-xs">
        {notice && (
          <div
            role="status"
            className={`flex items-start gap-2 rounded-xl border p-3 ${
              notice.kind === 'ok'
                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'border-rose-500/35 bg-rose-500/10 text-rose-600 dark:text-rose-300'
            }`}
          >
            {notice.kind === 'ok' ? (
              <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>{notice.text}</span>
          </div>
        )}

        {/* 主通道：零门槛导出 / 导入 / 网页端直达 */}
        <section
          className="space-y-3 rounded-2xl border p-4"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileJson className="h-4 w-4" style={{ color: 'var(--accent)' }} aria-hidden="true" />
              <h3 className="text-sm font-bold">零门槛主通道（推荐）</h3>
            </div>
            <span
              className="rounded-full border px-2 py-0.5 text-[10px] font-medium"
              style={{
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              无需令牌
            </span>
          </div>

          <p style={{ color: 'var(--text-secondary)' }}>
            下载确定性键序的 <code className="font-mono">data.json</code>，替换仓库中的{' '}
            <code className="font-mono">{data.meta.dataFilePath || 'public/data.json'}</code> 即可完成更新。
          </p>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 font-semibold text-white transition-opacity hover:opacity-90"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>下载 data.json</span>
            </button>

            <button
              type="button"
              onClick={() => void handleCopyJson()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-4 py-2 font-semibold transition-opacity hover:opacity-85"
              style={{
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{copied ? '已复制' : '复制 JSON'}</span>
            </button>

            <label
              className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 font-semibold transition-opacity ${
                isPushing ? 'cursor-not-allowed opacity-50' : 'cursor-pointer hover:opacity-85'
              }`}
              style={{
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>导入 JSON 文件</span>
              <input
                type="file"
                accept=".json,application/json"
                aria-label="导入 JSON 文件"
                disabled={isPushing}
                onChange={(event) => void handleImportFile(event)}
                className="sr-only"
              />
            </label>

            <button
              type="button"
              disabled={isLoadingDemo || isPushing}
              onClick={() => void handleLoadDemo()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-4 py-2 font-medium transition-opacity hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-50"
              style={{
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              {isLoadingDemo ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>加载精简示范</span>
            </button>

            {hasDraft && (
              <button
                type="button"
                disabled={isPushing || isDiscarding}
                onClick={() => void handleDiscardDraft()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-4 py-2 font-medium text-rose-500 transition-opacity hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-50"
                style={{ borderColor: 'rgba(244, 63, 94, 0.35)' }}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>放弃草稿还原线上版</span>
              </button>
            )}
          </div>

          {githubEditUrl && (
            <a
              href={githubEditUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 font-semibold transition-opacity hover:opacity-85"
              style={{
                borderColor: 'var(--accent)',
                color: 'var(--accent)',
              }}
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              <span>在 GitHub 网页端打开编辑</span>
            </a>
          )}
        </section>

        {/* 展示锁定模式开关 */}
        <section
          className="space-y-2 rounded-2xl border p-4"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
          }}
        >
          <label className="flex cursor-pointer items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-sm font-bold">
              <Lock className="h-4 w-4" style={{ color: 'var(--accent)' }} aria-hidden="true" />
              <span>展示锁定模式（对访客隐藏编辑入口）</span>
            </span>
            <input
              type="checkbox"
              disabled={isPushing}
              checked={Boolean(data.meta.hideEditButton)}
              onChange={(event) => handleToggleHideEditButton(event.target.checked)}
              aria-label="展示锁定模式（对访客隐藏编辑入口）"
              className="h-4 w-4 cursor-pointer accent-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
            />
          </label>
          <p className="text-[11px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            开启后访客顶栏将隐藏「DIY 编辑模式」与「导出 / 发布」按钮；站长随时可通过网址后追加 ?edit=1 或快捷键 Ctrl+Shift+E（Mac Cmd+Shift+E）重新进入编辑模式。修改后记得下载或直推 data.json 生效。
          </p>

          <div
            className="space-y-1.5 border-t pt-3"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <label htmlFor="bgm-img-proxy-input" className="block font-semibold">
              Bangumi 图片反代前缀（可选）
            </label>
            <div className="flex gap-2">
              <input
                id="bgm-img-proxy-input"
                type="text"
                disabled={isPushing}
                value={proxyInput}
                onChange={(event) => {
                  setProxyInput(event.target.value);
                  if (proxyError) setProxyError(null);
                }}
                onBlur={() => commitImageProxyPrefix(proxyInput)}
                placeholder="留空禁用，或填入 /api/bgm-img"
                className="min-w-0 flex-1 rounded-xl border bg-transparent px-3 py-1.5 font-mono text-xs focus:border-[var(--accent)] focus:outline-none disabled:opacity-50"
                style={{ borderColor: 'var(--border-subtle)' }}
              />
              <button
                type="button"
                disabled={isPushing}
                onClick={() => commitImageProxyPrefix('/api/bgm-img')}
                className="inline-flex shrink-0 cursor-pointer items-center rounded-xl border px-3 py-1.5 font-medium transition-opacity hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-50"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                填入 /api/bgm-img
              </button>
            </div>
            {proxyError && (
              <p role="alert" className="text-[11px] text-rose-500">
                {proxyError}
              </p>
            )}
            <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              仅代理 <code className="font-mono">lain.bgm.tv</code> 封面；留空禁用。
            </p>
          </div>
        </section>

        {/* 可选进阶通道：默认折叠 accordion */}
        <section
          className="overflow-hidden rounded-2xl border"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
          }}
        >
          <button
            type="button"
            aria-expanded={showAdvanced}
            onClick={() => setShowAdvanced((v) => !v)}
            className="flex w-full cursor-pointer items-center justify-between gap-2 px-4 py-3 text-left font-bold transition-opacity hover:opacity-85"
            style={{ color: 'var(--text-primary)' }}
          >
            <div className="flex items-center gap-2">
              <UploadCloud className="h-4 w-4" style={{ color: 'var(--accent)' }} aria-hidden="true" />
              <span>可选进阶：GitHub Fine-Grained PAT 直推</span>
            </div>
            {showAdvanced ? (
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          {showAdvanced && (
            <div
              className="space-y-3 border-t px-4 py-4"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <div className="flex items-start gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-[11px] text-amber-800 dark:text-amber-200">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div className="space-y-0.5">
                  <div className="font-semibold">最小权限与安全声明</div>
                  <div>
                    创建 Fine-Grained PAT 时请仅勾选 <strong>Only select repositories</strong> +{' '}
                    <strong>Contents: Read and write</strong>。PAT <strong>仅存于当前标签页 sessionStorage</strong>，关闭标签页自动失效，绝不会写入{' '}
                    <code>localStorage</code> 或导出的 <code>data.json</code>。
                  </div>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1">
                  <span className="font-semibold">GitHub 仓库（owner/repo）</span>
                  <input
                    type="text"
                    value={repoInput}
                    onChange={(event) => setRepoInput(event.target.value)}
                    onBlur={handleSaveRepoMeta}
                    placeholder="username/anime-bento"
                    className="w-full rounded-xl border bg-transparent px-3 py-1.5 font-mono text-xs focus:border-[var(--accent)] focus:outline-none"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-semibold">分支名</span>
                  <input
                    type="text"
                    value={branchInput}
                    onChange={(event) => setBranchInput(event.target.value)}
                    onBlur={handleSaveRepoMeta}
                    placeholder="main"
                    className="w-full rounded-xl border bg-transparent px-3 py-1.5 font-mono text-xs focus:border-[var(--accent)] focus:outline-none"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-semibold">数据文件路径</span>
                  <input
                    type="text"
                    value={filePathInput}
                    onChange={(event) => setFilePathInput(event.target.value)}
                    onBlur={handleSaveRepoMeta}
                    placeholder="public/data.json"
                    className="w-full rounded-xl border bg-transparent px-3 py-1.5 font-mono text-xs focus:border-[var(--accent)] focus:outline-none"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-semibold">提交说明（Commit Message）</span>
                  <input
                    type="text"
                    value={commitMessage}
                    onChange={(event) => setCommitMessage(event.target.value)}
                    className="w-full rounded-xl border bg-transparent px-3 py-1.5 text-xs focus:border-[var(--accent)] focus:outline-none"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  />
                </label>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="gh-pat-input" className="block font-semibold">
                  Fine-Grained PAT（仅会话内存）
                </label>
                <div className="flex gap-2">
                  <input
                    id="gh-pat-input"
                    type="password"
                    autoComplete="off"
                    value={patInput}
                    onChange={(event) => handlePatChange(event.target.value)}
                    placeholder="github_pat_..."
                    className="min-w-0 flex-1 rounded-xl border bg-transparent px-3 py-1.5 font-mono text-xs focus:border-[var(--accent)] focus:outline-none"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  />
                  <button
                    type="button"
                    onClick={handleClearPat}
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-xl border px-3 py-1.5 font-medium text-rose-500 transition-opacity hover:opacity-85"
                    style={{ borderColor: 'rgba(244, 63, 94, 0.35)' }}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>立即清除 PAT</span>
                  </button>
                </div>
              </div>

              {pushResult && (
                <div
                  role={pushResult.kind === 'error' ? 'alert' : 'status'}
                  className={`rounded-xl border p-3 ${
                    pushResult.kind === 'ok'
                      ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : 'border-rose-500/35 bg-rose-500/10 text-rose-600 dark:text-rose-300'
                  }`}
                >
                  <div>{pushResult.text}</div>
                  {pushResult.commitUrl && (
                    <a
                      href={pushResult.commitUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 inline-flex items-center gap-1 font-semibold underline"
                    >
                      <span>查看本次提交</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  )}
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={isPushing}
                  onClick={() => void handlePushToGitHub()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  {isPushing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{isPushing ? '正在推送...' : '直推到 GitHub'}</span>
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </ModalShell>
  );
}

export function PublishModal({ open, onClose }: PublishModalProps) {
  if (!open) return null;
  return <PublishModalSession onClose={onClose} />;
}
