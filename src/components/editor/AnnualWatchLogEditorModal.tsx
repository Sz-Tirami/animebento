import { useEffect, useId, useMemo, useState } from 'react';
import { Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import type { AnimeEntity, AnnualWatchLogEntry } from '../../types/schema';
import { deterministicEntityId } from '../../data/migrate';
import { useAppStore } from '../../store/useAppStore';
import { CoverImage } from '../common/CoverImage';
import {
  ModalShell,
  isTopEscapeHandler,
  popEscapeHandler,
  pushEscapeHandler,
} from '../common/ModalShell';
import { BangumiSearchPicker, type BangumiSelectPayload } from './BangumiSearchPicker';

const DEFAULT_YEAR = '2027';
const YEAR_RE = /^\d{4}$/;
const MAX_SEASON_LEN = 20;
const MAX_REVIEW_LEN = 500;
const SEASON_PRESETS = ['1月冬番', '4月春番', '7月夏番', '10月秋番'] as const;

export interface AnnualWatchLogEditorModalProps {
  open: boolean;
  onClose: () => void;
  initialYear?: string;
}

function getReadableBadgeText(hexColor: string): string {
  const cleaned = hexColor.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) return '#FFFFFF';
  const r = Number.parseInt(cleaned.slice(0, 2), 16);
  const g = Number.parseInt(cleaned.slice(2, 4), 16);
  const b = Number.parseInt(cleaned.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? '#1F2937' : '#FFFFFF';
}

function makeUniqueAnimeId(existing: Record<string, AnimeEntity>, name: string): string {
  const base = deterministicEntityId('anime', name.trim() || 'anime');
  if (!Object.prototype.hasOwnProperty.call(existing, base)) return base;
  let counter = 2;
  while (Object.prototype.hasOwnProperty.call(existing, `${base}-${counter}`)) {
    counter += 1;
  }
  return `${base}-${counter}`;
}

function makeUniqueLogId(existing: readonly AnnualWatchLogEntry[], year: string): string {
  const used = new Set(existing.map((entry) => entry.id));
  const stamp = Date.now().toString(36);
  let counter = 1;
  let candidate = `wlog-${year}-${stamp}`;
  while (used.has(candidate)) {
    counter += 1;
    candidate = `wlog-${year}-${stamp}-${counter}`;
  }
  return candidate;
}

function trimToMaxChars(value: string, maxLen: number): string {
  return Array.from(value.trim()).slice(0, maxLen).join('');
}

function AnnualWatchLogEditorSession({
  onClose,
  initialYear,
}: {
  onClose: () => void;
  initialYear?: string;
}) {
  const { data, updateData, updateAnnualWatchLogs } = useAppStore();
  const logs = useMemo(() => data.annualWatchLogs ?? [], [data.annualWatchLogs]);
  const tiers = data.animeTierWall.tiers;
  const catalogAnime = data.catalog.anime;
  const defaultTierId = tiers[0]?.id ?? 's';

  const availableYears = useMemo(() => {
    const set = new Set<string>([DEFAULT_YEAR, String(new Date().getFullYear())]);
    if (initialYear && YEAR_RE.test(initialYear)) {
      set.add(initialYear);
    }
    for (const entry of logs) {
      if (YEAR_RE.test(entry.year)) {
        set.add(entry.year);
      }
    }
    return Array.from(set).sort((a, b) => Number(b) - Number(a));
  }, [logs, initialYear]);

  const [filterYear, setFilterYear] = useState<string>(
    initialYear && YEAR_RE.test(initialYear) ? initialYear : (availableYears[0] ?? DEFAULT_YEAR),
  );
  const [formOpen, setFormOpen] = useState<boolean>(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [yearInput, setYearInput] = useState<string>(DEFAULT_YEAR);
  const [seasonInput, setSeasonInput] = useState<string>('');
  const [animeIdInput, setAnimeIdInput] = useState<string>('');
  const [animeFilter, setAnimeFilter] = useState<string>('');
  const [tierIdInput, setTierIdInput] = useState<string>(defaultTierId);
  const [reviewInput, setReviewInput] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState<boolean>(false);
  const [pendingAnime, setPendingAnime] = useState<Record<string, AnimeEntity>>({});

  const effectiveCatalogAnime = useMemo(
    () => ({ ...catalogAnime, ...pendingAnime }),
    [catalogAnime, pendingAnime],
  );

  const pickerEscapeId = useId();
  useEffect(() => {
    if (!pickerOpen) return;
    const closePicker = () => setPickerOpen(false);
    pushEscapeHandler(pickerEscapeId, closePicker);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && isTopEscapeHandler(pickerEscapeId)) {
        event.preventDefault();
        closePicker();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      popEscapeHandler(pickerEscapeId);
    };
  }, [pickerOpen, pickerEscapeId]);

  const animeOptions = useMemo(() => {
    const q = animeFilter.trim().toLowerCase();
    return Object.values(effectiveCatalogAnime)
      .filter((anime) => {
        if (!q) return true;
        if (anime.id === animeIdInput) return true;
        if (anime.name.toLowerCase().includes(q)) return true;
        if (anime.originalName?.toLowerCase().includes(q)) return true;
        return Boolean(anime.aliases?.some((alias) => alias.toLowerCase().includes(q)));
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'));
  }, [effectiveCatalogAnime, animeFilter, animeIdInput]);

  const filteredLogs = useMemo(
    () => (filterYear === 'ALL' ? logs : logs.filter((entry) => entry.year === filterYear)),
    [logs, filterYear],
  );

  const resetForm = () => {
    setFormOpen(false);
    setEditingId(null);
    setPickerOpen(false);
    setFormError(null);
    setAnimeFilter('');
    setPendingAnime({});
  };

  const openCreateForm = () => {
    setEditingId(null);
    setYearInput(filterYear === 'ALL' ? (availableYears[0] ?? DEFAULT_YEAR) : filterYear);
    setSeasonInput('');
    setAnimeIdInput(animeOptions[0]?.id ?? Object.keys(catalogAnime)[0] ?? '');
    setAnimeFilter('');
    setTierIdInput(defaultTierId);
    setReviewInput('');
    setFormError(null);
    setPickerOpen(false);
    setFormOpen(true);
  };

  const openEditForm = (entry: AnnualWatchLogEntry) => {
    setEditingId(entry.id);
    setYearInput(entry.year);
    setSeasonInput(entry.season ?? '');
    setAnimeIdInput(entry.animeId);
    setAnimeFilter('');
    setTierIdInput(tiers.some((t) => t.id === entry.tierId) ? entry.tierId : defaultTierId);
    setReviewInput(entry.review ?? '');
    setFormError(null);
    setPickerOpen(false);
    setFormOpen(true);
  };

  const handleBangumiSelect = (payload: BangumiSelectPayload) => {
    const pickedName = payload.name?.trim() || animeFilter.trim();
    if (!pickedName) {
      setFormError('该条目缺少番剧名称，请换一个结果或手动填写搜索词');
      return;
    }

    const existing = Object.values(effectiveCatalogAnime).find(
      (item) =>
        (payload.bangumiId !== undefined && item.bangumiId === payload.bangumiId) ||
        item.name.trim().toLowerCase() === pickedName.toLowerCase(),
    );

    const targetId = existing?.id ?? makeUniqueAnimeId(effectiveCatalogAnime, pickedName);
    const prevEntity = effectiveCatalogAnime[targetId];
    const nextEntity: AnimeEntity = prevEntity
      ? {
          ...prevEntity,
          ...(!prevEntity.coverUrl?.trim() && payload.coverUrl.trim()
            ? { coverUrl: payload.coverUrl.trim() }
            : {}),
          ...(prevEntity.bangumiId === undefined && payload.bangumiId !== undefined
            ? { bangumiId: payload.bangumiId }
            : {}),
          ...(!prevEntity.originalName?.trim() && payload.originalName?.trim()
            ? { originalName: payload.originalName.trim() }
            : {}),
          ...(prevEntity.year === undefined && payload.year !== undefined
            ? { year: payload.year }
            : {}),
        }
      : {
          id: targetId,
          kind: 'anime',
          name: pickedName,
          ...(payload.originalName?.trim() ? { originalName: payload.originalName.trim() } : {}),
          ...(payload.coverUrl.trim() ? { coverUrl: payload.coverUrl.trim() } : {}),
          ...(payload.bangumiId !== undefined ? { bangumiId: payload.bangumiId } : {}),
          ...(payload.year !== undefined ? { year: payload.year } : {}),
        };

    // 仅暂存至本地 pendingAnime，用户点击「保存」时才原子写入 catalog.anime 与 annualWatchLogs
    setPendingAnime((prev) => ({ ...prev, [targetId]: nextEntity }));
    setAnimeIdInput(targetId);
    setAnimeFilter('');
    setFormError(null);
    setPickerOpen(false);
  };

  const handleSave = () => {
    const cleanYear = yearInput.trim();
    if (!YEAR_RE.test(cleanYear)) {
      setFormError('年份格式必须为 4 位数字（例如 2027）');
      return;
    }
    if (!animeIdInput || !Object.prototype.hasOwnProperty.call(effectiveCatalogAnime, animeIdInput)) {
      setFormError('请选择或搜索入库一部站内番剧');
      return;
    }
    const cleanSeason = trimToMaxChars(seasonInput, MAX_SEASON_LEN);
    const cleanReview = trimToMaxChars(reviewInput, MAX_REVIEW_LEN);
    const cleanTierId = tiers.some((tier) => tier.id === tierIdInput) ? tierIdInput : defaultTierId;

    const nextEntry: AnnualWatchLogEntry = {
      id: editingId ?? makeUniqueLogId(logs, cleanYear),
      year: cleanYear,
      animeId: animeIdInput,
      tierId: cleanTierId,
      ...(cleanSeason ? { season: cleanSeason } : {}),
      ...(cleanReview ? { review: cleanReview } : {}),
    };

    const stagedEntity = Object.prototype.hasOwnProperty.call(pendingAnime, animeIdInput)
      ? pendingAnime[animeIdInput]
      : undefined;

    if (stagedEntity) {
      updateData((prev) => {
        const prevLogs = prev.annualWatchLogs ?? [];
        const nextLogs = editingId
          ? prevLogs.map((item) => (item.id === editingId ? nextEntry : item))
          : [...prevLogs, nextEntry];
        return {
          ...prev,
          catalog: {
            ...prev.catalog,
            anime: {
              ...prev.catalog.anime,
              [stagedEntity.id]: stagedEntity,
            },
          },
          annualWatchLogs: nextLogs,
        };
      });
    } else {
      const nextLogs = editingId
        ? logs.map((item) => (item.id === editingId ? nextEntry : item))
        : [...logs, nextEntry];
      updateAnnualWatchLogs(nextLogs);
    }

    setFilterYear((prev) => (prev === 'ALL' ? 'ALL' : cleanYear));
    resetForm();
  };

  const handleDelete = (entryId: string) => {
    const nextLogs = logs.filter((item) => item.id !== entryId);
    updateAnnualWatchLogs(nextLogs);
    if (editingId === entryId) {
      resetForm();
    }
  };

  const selectedAnime = animeIdInput ? effectiveCatalogAnime[animeIdInput] : undefined;
  const seasonLength = Array.from(seasonInput).length;
  const reviewLength = Array.from(reviewInput).length;

  return (
    <ModalShell
      open
      onClose={onClose}
      title="管理年度追番志"
      subtitle="按年份新增、编辑或删除追番记录；可从站内番剧库选用或通过 Bangumi 搜索入库"
      maxWidthClassName="max-w-3xl"
      testId="annual-watch-log-editor-modal"
      footer={
        <button
          type="button"
          onClick={onClose}
          className="cursor-pointer rounded-full border px-4 py-1.5 text-xs font-medium"
          style={{
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-primary)',
          }}
        >
          完成
        </button>
      }
    >
      <div className="space-y-4 text-xs">
        {/* 年份筛选 + 新增按钮 */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="筛选年份">
            <button
              type="button"
              role="tab"
              aria-selected={filterYear === 'ALL'}
              onClick={() => setFilterYear('ALL')}
              className="cursor-pointer rounded-full px-3 py-1 font-semibold transition-all"
              style={{
                backgroundColor: filterYear === 'ALL' ? 'var(--accent)' : 'transparent',
                color: filterYear === 'ALL' ? '#ffffff' : 'var(--text-secondary)',
                border: `1px solid ${filterYear === 'ALL' ? 'var(--accent)' : 'var(--border-subtle)'}`,
              }}
            >
              全部 ({logs.length})
            </button>
            {availableYears.map((year) => {
              const active = filterYear === year;
              const count = logs.filter((entry) => entry.year === year).length;
              return (
                <button
                  key={year}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilterYear(year)}
                  className="cursor-pointer rounded-full px-3 py-1 font-semibold transition-all"
                  style={{
                    backgroundColor: active ? 'var(--accent)' : 'transparent',
                    color: active ? '#ffffff' : 'var(--text-secondary)',
                    border: `1px solid ${active ? 'var(--accent)' : 'var(--border-subtle)'}`,
                  }}
                >
                  {year} ({count})
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={openCreateForm}
            className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3.5 py-1.5 font-semibold text-white transition-opacity hover:opacity-90"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>新增记录</span>
          </button>
        </div>

        {/* 新增/编辑表单 */}
        {formOpen && (
          <div
            className="space-y-3.5 rounded-2xl border p-4"
            style={{
              borderColor: 'var(--accent)',
              backgroundColor: 'var(--bg-surface)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                {editingId ? '编辑追番记录' : '新增追番记录'}
              </h3>
              <button
                type="button"
                onClick={resetForm}
                aria-label="取消编辑"
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border hover:opacity-80"
                style={{
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {formError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-400/50 bg-rose-50 px-3 py-2 text-rose-700 dark:bg-rose-950/40 dark:text-rose-200"
              >
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="font-semibold" style={{ color: 'var(--text-secondary)' }}>
                  年份 *（4 位数字）
                </span>
                <input
                  type="text"
                  value={yearInput}
                  onChange={(event) => {
                    setYearInput(event.target.value);
                    setFormError(null);
                  }}
                  placeholder="2027"
                  aria-label="年份"
                  maxLength={4}
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-canvas)',
                    color: 'var(--text-primary)',
                  }}
                />
              </label>

              <label className="space-y-1">
                <span className="font-semibold" style={{ color: 'var(--text-secondary)' }}>
                  评级档位 *
                </span>
                <select
                  value={tierIdInput}
                  onChange={(event) => setTierIdInput(event.target.value)}
                  aria-label="评级档位"
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-canvas)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {tiers.map((tier) => (
                    <option key={tier.id} value={tier.id}>
                      {tier.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* 关联番剧选择 + Bangumi 搜索入库 */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold" style={{ color: 'var(--text-secondary)' }}>
                  关联番剧 *
                </span>
                <button
                  type="button"
                  onClick={() => setPickerOpen((prev) => !prev)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-opacity hover:opacity-85"
                  style={{
                    borderColor: 'var(--accent)',
                    color: 'var(--accent)',
                  }}
                >
                  <Search className="h-3 w-3" aria-hidden="true" />
                  <span>{pickerOpen ? '收起 Bangumi 搜索' : '从 Bangumi 搜索新番入库'}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  value={animeFilter}
                  onChange={(event) => setAnimeFilter(event.target.value)}
                  placeholder="筛选站内番剧..."
                  aria-label="筛选站内番剧"
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-canvas)',
                    color: 'var(--text-primary)',
                  }}
                />
                <select
                  value={animeIdInput}
                  onChange={(event) => {
                    setAnimeIdInput(event.target.value);
                    setFormError(null);
                  }}
                  aria-label="选择番剧"
                  className="w-full rounded-xl border px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-canvas)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <option value="">请选择番剧</option>
                  {animeOptions.map((anime) => (
                    <option key={anime.id} value={anime.id}>
                      {anime.name}
                    </option>
                  ))}
                </select>
              </div>

              {selectedAnime && (
                <div
                  className="flex items-center gap-2.5 rounded-xl border px-2.5 py-1.5"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-canvas)',
                  }}
                >
                  <CoverImage
                    src={selectedAnime.coverUrl}
                    alt={selectedAnime.name}
                    title={selectedAnime.name}
                    width={400}
                    aspectRatio="3 / 4"
                    className="w-8 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {selectedAnime.name}
                    </div>
                    {selectedAnime.year && (
                      <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                        {selectedAnime.year}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {pickerOpen && (
                <div
                  className="rounded-xl border p-3"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-canvas)',
                  }}
                >
                  <BangumiSearchPicker
                    kind="anime"
                    initialKeyword={animeFilter}
                    title="搜索 Bangumi 动画并自动入库"
                    onSelect={handleBangumiSelect}
                  />
                </div>
              )}
            </div>

            {/* 季度/月份 */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold" style={{ color: 'var(--text-secondary)' }}>
                  季度 / 月份（可选）
                </span>
                <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  {seasonLength}/{MAX_SEASON_LEN}
                </span>
              </div>
              <input
                type="text"
                value={seasonInput}
                onChange={(event) => setSeasonInput(event.target.value)}
                placeholder="例如：1月冬番、2027-03"
                aria-label="季度或月份"
                maxLength={MAX_SEASON_LEN}
                className="w-full rounded-xl border px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-[var(--accent)]"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                  color: 'var(--text-primary)',
                }}
              />
              <div className="flex flex-wrap gap-1.5">
                {SEASON_PRESETS.map((preset) => {
                  const active = seasonInput.trim() === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setSeasonInput(preset)}
                      className="cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors"
                      style={{
                        borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                        backgroundColor: active
                          ? 'color-mix(in srgb, var(--accent) 14%, transparent)'
                          : 'transparent',
                        color: active ? 'var(--accent)' : 'var(--text-secondary)',
                      }}
                    >
                      {preset}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 观后感想 */}
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold" style={{ color: 'var(--text-secondary)' }}>
                  观后感想（可选）
                </span>
                <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  {reviewLength}/{MAX_REVIEW_LEN}
                </span>
              </div>
              <textarea
                value={reviewInput}
                onChange={(event) => setReviewInput(event.target.value)}
                rows={3}
                maxLength={MAX_REVIEW_LEN}
                placeholder="记下这部番的亮点、名场面或当时的心情..."
                aria-label="观后感想"
                className="w-full rounded-xl border px-3 py-2 text-xs leading-relaxed outline-none focus:ring-2 focus:ring-[var(--accent)]"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={resetForm}
                className="cursor-pointer rounded-full border px-3.5 py-1.5 font-medium"
                style={{
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="cursor-pointer rounded-full px-4 py-1.5 font-semibold text-white hover:opacity-90"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                {editingId ? '保存修改' : '保存记录'}
              </button>
            </div>
          </div>
        )}

        {/* 记录列表 */}
        {filteredLogs.length === 0 ? (
          <div
            className="rounded-2xl border border-dashed px-4 py-8 text-center"
            style={{
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            {filterYear === 'ALL'
              ? '还没有任何追番志记录，点击右上角「新增记录」开始添加。'
              : `${filterYear} 年还没有追番志记录，点击右上角「新增记录」开始添加。`}
          </div>
        ) : (
          <div className="space-y-2">
            {filteredLogs.map((entry) => {
              const anime = catalogAnime[entry.animeId];
              const title = anime?.name ?? entry.animeId;
              const tier = tiers.find((t) => t.id === entry.tierId);
              const badgeColor = tier?.color ?? '#6366F1';
              const badgeLabel = tier?.label ?? entry.tierId;

              return (
                <div
                  key={entry.id}
                  className="flex items-center gap-3 rounded-2xl border p-2.5"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-surface-hover)',
                  }}
                >
                  <CoverImage
                    src={anime?.coverUrl}
                    alt={title}
                    title={title}
                    width={400}
                    aspectRatio="3 / 4"
                    className="w-12 shrink-0"
                  />

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className="truncate text-sm font-bold"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {title}
                      </span>
                      <span
                        className="rounded-full border px-2 py-0.5 text-[10px] font-semibold"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        {entry.year}
                      </span>
                      {entry.season && (
                        <span
                          className="rounded-full border px-2 py-0.5 text-[10px]"
                          style={{
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          {entry.season}
                        </span>
                      )}
                      <span
                        className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                        style={{
                          backgroundColor: badgeColor,
                          color: getReadableBadgeText(badgeColor),
                        }}
                      >
                        {badgeLabel}
                      </span>
                    </div>
                    {entry.review && (
                      <p
                        className="line-clamp-1 text-[11px]"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {entry.review}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEditForm(entry)}
                      aria-label={`编辑 ${title}`}
                      className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border hover:opacity-80"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(entry.id)}
                      aria-label={`删除 ${title}`}
                      className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-rose-300/60 text-rose-600 hover:bg-rose-50 dark:border-rose-500/40 dark:text-rose-300 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </ModalShell>
  );
}

export function AnnualWatchLogEditorModal({
  open,
  onClose,
  initialYear,
}: AnnualWatchLogEditorModalProps) {
  if (!open) return null;
  return <AnnualWatchLogEditorSession onClose={onClose} initialYear={initialYear} />;
}
