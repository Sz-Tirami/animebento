import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, KeyboardEvent } from 'react';
import {
  AlertTriangle,
  Check,
  Image as ImageIcon,
  Link2,
  Loader2,
  Search,
  Upload,
} from 'lucide-react';
import type { BangumiSearchCategory, MediaKind } from '../../types/schema';
import {
  normalizeBangumiImageUrl,
  searchBangumi,
  type BangumiSearchResult,
} from '../../services/bangumi';
import {
  compressImageToWebP,
  isSafeImageUrl,
  normalizeLocalImageHint,
} from '../../utils/imageCompress';

export type BangumiPickerTab = 'bangumi' | 'url' | 'upload';

export interface BangumiSelectPayload {
  coverUrl: string;
  bangumiId?: number;
  name?: string;
  originalName?: string;
  year?: number;
  summary?: string;
  source: BangumiPickerTab;
}

export interface BangumiSearchPickerProps {
  /** 搜索实体类型 */
  kind: MediaKind;
  /** 初始搜索关键词（如番剧/角色/声优名） */
  initialKeyword?: string;
  /** 当前已有的封面地址（用于 URL 输入框初始值） */
  currentCoverUrl?: string;
  /** 用户确认采用某个封面/条目时回调 */
  onSelect: (payload: BangumiSelectPayload) => void;
  /** 可选：标题文案 */
  title?: string;
  /** 可选：默认激活的选项卡 */
  defaultTab?: BangumiPickerTab;
  /** 可选：外层容器附加样式类 */
  className?: string;
}

export const BANGUMI_CATEGORY_OPTIONS: readonly {
  value: BangumiSearchCategory;
  label: string;
}[] = [
  { value: 'anime', label: '动画' },
  { value: 'book', label: '漫画' },
  { value: 'game', label: '游戏' },
  { value: 'character', label: '角色' },
  { value: 'voiceActor', label: '声优' },
] as const;

export const BANGUMI_CATEGORY_LABEL: Record<BangumiSearchCategory, string> = {
  anime: '动画',
  book: '漫画',
  game: '游戏',
  character: '角色',
  voiceActor: '声优 / 人物',
};

const DEBOUNCE_MS = 400;

function isHttpUrl(url: string): boolean {
  return /^https?:\/\//i.test(url.trim());
}

function isAbortError(error: unknown): boolean {
  return (
    (typeof DOMException === 'function' &&
      error instanceof DOMException &&
      error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError')
  );
}

function formatBytesKB(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export function BangumiSearchPicker({
  kind,
  initialKeyword = '',
  currentCoverUrl = '',
  onSelect,
  title,
  defaultTab = 'bangumi',
  className = '',
}: BangumiSearchPickerProps) {
  const [activeTab, setActiveTab] = useState<BangumiPickerTab>(defaultTab);

  // Tab 1: Bangumi 搜索状态
  const [searchCategory, setSearchCategory] = useState<BangumiSearchCategory>(kind);
  const [prevKind, setPrevKind] = useState<MediaKind>(kind);
  const [keyword, setKeyword] = useState(initialKeyword);
  const [results, setResults] = useState<BangumiSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const debounceTimerRef = useRef<number | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const immediateSearchRef = useRef(false);
  const searchSeqRef = useRef(0);

  if (kind !== prevKind) {
    setPrevKind(kind);
    setSearchCategory(kind);
  }

  // Tab 2: 外链 / 本地路径状态
  const [urlInput, setUrlInput] = useState(currentCoverUrl);
  const [urlPreviewError, setUrlPreviewError] = useState(false);

  // Tab 3: 本地图片上传压缩状态
  const [isCompressing, setIsCompressing] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [compressedResult, setCompressedResult] = useState<{
    dataUrl: string;
    byteSize: number;
    warning?: string;
    fileName: string;
  } | null>(null);
  const uploadTokenRef = useRef(0);

  const cancelPendingSearch = () => {
    searchSeqRef.current += 1;
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
  };

  const executeSearch = (
    rawKeyword: string,
    targetCategory: BangumiSearchCategory = searchCategory,
  ) => {
    const trimmed = rawKeyword.trim();
    cancelPendingSearch();

    if (!trimmed) {
      setResults([]);
      setSearchError(null);
      setIsSearching(false);
      setHasSearched(false);
      return;
    }

    const seq = searchSeqRef.current;
    const controller = new AbortController();
    abortControllerRef.current = controller;
    setIsSearching(true);
    setSearchError(null);

    void searchBangumi(targetCategory, trimmed, controller.signal)
      .then((items) => {
        if (controller.signal.aborted || searchSeqRef.current !== seq) return;
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        setResults(items);
        setHasSearched(true);
        setIsSearching(false);
      })
      .catch((error: unknown) => {
        if (isAbortError(error) || controller.signal.aborted || searchSeqRef.current !== seq) return;
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        setResults([]);
        setHasSearched(true);
        setIsSearching(false);
        setSearchError(error instanceof Error ? error.message : '搜索失败，请稍后重试');
      });
  };

  // 组件卸载时清理防抖定时器、在途请求与过期上传回调
  useEffect(() => {
    return () => {
      uploadTokenRef.current += 1;
      searchSeqRef.current += 1;
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
    };
  }, []);

  // 防抖自动检索（仅在 Bangumi 搜索 tab 激活且有关键词时；切换类型时立即重搜）
  useEffect(() => {
    if (activeTab !== 'bangumi') {
      cancelPendingSearch();
      return;
    }
    const trimmed = keyword.trim();
    if (!trimmed) {
      cancelPendingSearch();
      immediateSearchRef.current = false;
      return;
    }

    // 取消任何先前由回车手动搜索或旧防抖发起的在途请求
    cancelPendingSearch();
    const seq = searchSeqRef.current;
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const delayMs = immediateSearchRef.current ? 0 : DEBOUNCE_MS;
    immediateSearchRef.current = false;

    const timer = window.setTimeout(() => {
      debounceTimerRef.current = null;
      if (controller.signal.aborted || searchSeqRef.current !== seq) return;
      setIsSearching(true);
      setSearchError(null);

      void searchBangumi(searchCategory, trimmed, controller.signal)
        .then((items) => {
          if (controller.signal.aborted || searchSeqRef.current !== seq) return;
          if (abortControllerRef.current === controller) {
            abortControllerRef.current = null;
          }
          setResults(items);
          setHasSearched(true);
          setIsSearching(false);
        })
        .catch((error: unknown) => {
          if (isAbortError(error) || controller.signal.aborted || searchSeqRef.current !== seq) {
            return;
          }
          if (abortControllerRef.current === controller) {
            abortControllerRef.current = null;
          }
          setResults([]);
          setHasSearched(true);
          setIsSearching(false);
          setSearchError(error instanceof Error ? error.message : '搜索失败，请稍后重试');
        });
    }, delayMs);

    debounceTimerRef.current = timer;

    return () => {
      window.clearTimeout(timer);
      if (debounceTimerRef.current === timer) {
        debounceTimerRef.current = null;
      }
      controller.abort();
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
        searchSeqRef.current += 1;
      }
    };
  }, [activeTab, searchCategory, keyword]);

  const handleCategoryChange = (nextCategory: BangumiSearchCategory) => {
    if (nextCategory === searchCategory) return;
    setSearchCategory(nextCategory);
    if (keyword.trim()) {
      immediateSearchRef.current = true;
      setResults([]);
      setSearchError(null);
      setHasSearched(false);
    }
  };

  const handleKeywordChange = (event: ChangeEvent<HTMLInputElement>) => {
    const nextValue = event.target.value;
    setKeyword(nextValue);
    if (!nextValue.trim()) {
      cancelPendingSearch();
      setResults([]);
      setSearchError(null);
      setIsSearching(false);
      setHasSearched(false);
    }
  };

  const handleSearchSubmit = () => {
    executeSearch(keyword);
  };

  const handleSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      executeSearch(keyword);
    }
  };

  const handleTabSwitch = (tab: BangumiPickerTab) => {
    if (tab !== 'bangumi') {
      cancelPendingSearch();
      setIsSearching(false);
    }
    setActiveTab(tab);
  };

  const urlEvaluation = useMemo(() => {
    const raw = urlInput.trim();
    if (!raw) {
      return {
        raw: '',
        hintedUrl: '',
        strippedPublicPrefix: false,
        safe: false,
        resolvedUrl: '',
        rewrittenBangumi: false,
      };
    }
    const hint = normalizeLocalImageHint(raw);
    const safe = isSafeImageUrl(hint.url);
    const resolvedUrl = safe ? normalizeBangumiImageUrl(hint.url, 400) : '';
    const rewrittenBangumi = safe && resolvedUrl !== hint.url;
    return {
      raw,
      hintedUrl: hint.url,
      strippedPublicPrefix: hint.strippedPublicPrefix,
      safe,
      resolvedUrl,
      rewrittenBangumi,
    };
  }, [urlInput]);

  const handleUrlInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    setUrlInput(event.target.value);
    setUrlPreviewError(false);
  };

  const handleApplyUrl = () => {
    if (!urlEvaluation.safe || !urlEvaluation.resolvedUrl) return;
    onSelect({
      coverUrl: urlEvaluation.resolvedUrl,
      source: 'url',
    });
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const currentToken = ++uploadTokenRef.current;
    setIsCompressing(true);
    setUploadError(null);
    setCompressedResult(null);

    try {
      const result = await compressImageToWebP(file);
      if (uploadTokenRef.current !== currentToken) return;
      setCompressedResult({
        ...result,
        fileName: file.name,
      });
    } catch (error: unknown) {
      if (uploadTokenRef.current !== currentToken) return;
      setUploadError(error instanceof Error ? error.message : '图片压缩失败，请重试');
    } finally {
      if (uploadTokenRef.current === currentToken) {
        setIsCompressing(false);
      }
    }
  };

  const handleApplyCompressed = () => {
    if (!compressedResult) return;
    onSelect({
      coverUrl: compressedResult.dataUrl,
      source: 'upload',
    });
  };

  const tabClass = (tab: BangumiPickerTab) =>
    `inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
      activeTab === tab
        ? 'bg-[var(--accent)] text-white shadow-sm'
        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]'
    }`;

  return (
    <div
      className={`rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 ${className}`}
    >
      {title && (
        <div className="mb-3 text-sm font-semibold text-[var(--text-primary)]">{title}</div>
      )}

      {/* 三种填入方式切换栏 */}
      <div
        role="tablist"
        aria-label="封面填入方式"
        className="mb-4 flex flex-wrap gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-black/5 p-1 dark:bg-white/5"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'bangumi'}
          onClick={() => handleTabSwitch('bangumi')}
          className={tabClass('bangumi')}
        >
          <Search className="h-3.5 w-3.5" aria-hidden="true" />
          Bangumi 搜索
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'url'}
          onClick={() => handleTabSwitch('url')}
          className={tabClass('url')}
        >
          <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
          外链 / 本地路径
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'upload'}
          onClick={() => handleTabSwitch('upload')}
          className={tabClass('upload')}
        >
          <Upload className="h-3.5 w-3.5" aria-hidden="true" />
          上传压缩图片
        </button>
      </div>

      {/* Tab 1: Bangumi 搜索 */}
      {activeTab === 'bangumi' && (
        <div role="tabpanel" aria-label="Bangumi 搜索">
          <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="flex min-w-0 flex-1 gap-2">
              <input
                type="search"
                value={keyword}
                onChange={handleKeywordChange}
                onKeyDown={handleSearchKeyDown}
                placeholder={`输入${BANGUMI_CATEGORY_LABEL[searchCategory]}关键词搜索 Bangumi...`}
                aria-label={`搜索${BANGUMI_CATEGORY_LABEL[searchCategory]}关键词`}
                className="min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--accent)] focus:outline-none"
              />
              <button
                type="button"
                onClick={handleSearchSubmit}
                disabled={!keyword.trim() || isSearching}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 py-2 text-sm font-medium text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isSearching ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Search className="h-4 w-4" aria-hidden="true" />
                )}
                搜索
              </button>
            </div>
            <div
              role="group"
              aria-label="条目类型筛选"
              className="flex flex-wrap gap-1"
            >
              {BANGUMI_CATEGORY_OPTIONS.map((option) => {
                const active = searchCategory === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleCategoryChange(option.value)}
                    className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-white shadow-xs'
                        : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          {isSearching && (
            <div className="flex items-center justify-center gap-2 py-8 text-xs text-[var(--text-secondary)]">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              正在直连 Bangumi 检索「{keyword.trim()}」...
            </div>
          )}

          {!isSearching && searchError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{searchError}</span>
            </div>
          )}

          {!isSearching && !searchError && hasSearched && results.length === 0 && (
            <div className="rounded-xl border border-dashed border-[var(--border-subtle)] py-8 text-center text-xs text-[var(--text-secondary)]">
              未找到匹配结果，请尝试缩短关键词或使用日文原名重试。
            </div>
          )}

          {!isSearching && !searchError && !hasSearched && !keyword.trim() && (
            <div className="rounded-xl border border-dashed border-[var(--border-subtle)] py-8 text-center text-xs text-[var(--text-secondary)]">
              输入关键词后将自动防抖检索 Bangumi 条目（封面自动规范化为 /r/400/）。
            </div>
          )}

          {!isSearching && results.length > 0 && (
            <div className="grid max-h-72 grid-cols-2 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-3">
              {results.map((item) => (
                <button
                  key={`${searchCategory}-${item.bangumiId}`}
                  type="button"
                  onClick={() =>
                    onSelect({
                      coverUrl: item.coverUrl ?? '',
                      bangumiId: item.bangumiId,
                      name: item.name,
                      originalName: item.originalName,
                      year: item.year,
                      summary: item.summary,
                      source: 'bangumi',
                    })
                  }
                  className="group flex cursor-pointer flex-col overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-left transition hover:border-[var(--accent)] hover:shadow-sm"
                >
                  <div className="relative aspect-[3/4] w-full overflow-hidden bg-black/5 dark:bg-white/5">
                    {item.coverUrl ? (
                      <img
                        src={item.coverUrl}
                        alt={item.name}
                        crossOrigin="anonymous"
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        className="h-full w-full object-cover transition duration-200 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-[var(--text-secondary)]">
                        <ImageIcon className="h-6 w-6 opacity-50" aria-hidden="true" />
                        <span className="text-[11px]">无封面</span>
                      </div>
                    )}
                    {item.year && (
                      <span className="absolute right-1.5 bottom-1.5 rounded-md bg-black/65 px-1.5 py-0.5 text-[10px] font-medium text-white">
                        {item.year}
                      </span>
                    )}
                  </div>
                  <div className="p-2">
                    <div className="line-clamp-1 text-xs font-medium text-[var(--text-primary)]">
                      {item.name}
                    </div>
                    {item.originalName && (
                      <div className="line-clamp-1 text-[10px] text-[var(--text-secondary)]">
                        {item.originalName}
                      </div>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: 外链 / 本地路径 */}
      {activeTab === 'url' && (
        <div role="tabpanel" aria-label="外链或本地路径" className="space-y-3">
          <div>
            <label
              htmlFor="animebento-url-input"
              className="mb-1.5 block text-xs text-[var(--text-secondary)]"
            >
              粘贴 https:// 外链，或相对路径（如 images/cover.webp、public/images/cover.webp）
            </label>
            <input
              id="animebento-url-input"
              type="text"
              value={urlInput}
              onChange={handleUrlInputChange}
              placeholder="https://lain.bgm.tv/pic/... 或 images/demo.webp"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          {urlEvaluation.raw && !urlEvaluation.safe && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                检测到不安全或不支持的图片地址。仅允许 https://、http://、相对路径（./...、images/...、public/images/...）或安全的 base64 位图。
              </span>
            </div>
          )}

          {urlEvaluation.strippedPublicPrefix && urlEvaluation.safe && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
              已自动去掉前导 public/ 前缀，线上引用路径为：
              <code className="ml-1 rounded bg-black/10 px-1 py-0.5">{urlEvaluation.hintedUrl}</code>
            </div>
          )}

          {urlEvaluation.rewrittenBangumi && (
            <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-700 dark:text-sky-300">
              已自动将 Bangumi 图片规范化为支持 CORS 的缩放地址：
              <div className="mt-1 break-all font-mono text-[11px]">{urlEvaluation.resolvedUrl}</div>
            </div>
          )}

          {urlEvaluation.safe && (
            <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center">
              <div className="h-28 w-20 shrink-0 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-black/5 dark:bg-white/5">
                {urlPreviewError ? (
                  <div className="flex h-full w-full flex-col items-center justify-center p-1 text-center text-[10px] text-[var(--text-secondary)]">
                    <ImageIcon className="mb-1 h-4 w-4 opacity-60" aria-hidden="true" />
                    预览失败
                  </div>
                ) : (
                  <img
                    src={urlEvaluation.resolvedUrl}
                    alt="外链封面预览"
                    crossOrigin={isHttpUrl(urlEvaluation.resolvedUrl) ? 'anonymous' : undefined}
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    onError={() => setUrlPreviewError(true)}
                    className="h-full w-full object-cover"
                  />
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-2">
                <div className="break-all text-xs text-[var(--text-secondary)]">
                  最终地址：{urlEvaluation.resolvedUrl}
                </div>
                <button
                  type="button"
                  onClick={handleApplyUrl}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 py-1.5 text-xs font-medium text-white transition hover:opacity-90"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  使用此地址
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab 3: 上传压缩图片 */}
      {activeTab === 'upload' && (
        <div role="tabpanel" aria-label="上传压缩图片" className="space-y-3">
          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-subtle)] bg-black/[0.02] px-4 py-6 text-center transition hover:border-[var(--accent)] dark:bg-white/[0.02]">
            {isCompressing ? (
              <Loader2 className="h-6 w-6 animate-spin text-[var(--accent)]" aria-hidden="true" />
            ) : (
              <Upload className="h-6 w-6 text-[var(--text-secondary)]" aria-hidden="true" />
            )}
            <div className="text-xs font-medium text-[var(--text-primary)]">
              {isCompressing ? '正在压缩为 WebP...' : '点击选择本地图片（自动缩放至 ≤600px 并转 WebP）'}
            </div>
            <div className="text-[11px] text-[var(--text-secondary)]">
              支持 PNG / JPG / WebP / GIF（超过 120 KB 会提示改放 public/images/）
            </div>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={(event) => {
                void handleFileChange(event);
              }}
              className="sr-only"
              disabled={isCompressing}
            />
          </label>

          {uploadError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{uploadError}</span>
            </div>
          )}

          {compressedResult && (
            <div className="space-y-2.5 rounded-xl border border-[var(--border-subtle)] p-3">
              <div className="flex items-center gap-3">
                <img
                  src={compressedResult.dataUrl}
                  alt={compressedResult.fileName}
                  loading="lazy"
                  className="h-24 w-18 shrink-0 rounded-lg border border-[var(--border-subtle)] object-cover"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                    {compressedResult.fileName}
                  </div>
                  <div className="text-xs text-[var(--text-secondary)]">
                    压缩后体积：{formatBytesKB(compressedResult.byteSize)}
                  </div>
                  <button
                    type="button"
                    onClick={handleApplyCompressed}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-white transition hover:opacity-90"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    使用此图片
                  </button>
                </div>
              </div>

              {compressedResult.warning && (
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-700 dark:text-amber-300"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{compressedResult.warning}</span>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
