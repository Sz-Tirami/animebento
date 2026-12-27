import { useMemo, useState } from 'react';
import { Check, Layers, ListPlus, Plus, Search, Sparkles } from 'lucide-react';
import type { Catalog, MediaKind, RankingItem } from '../../types/schema';
import { CoverImage } from '../common/CoverImage';
import {
  BangumiSearchPicker,
  type BangumiSelectPayload,
} from '../editor/BangumiSearchPicker';

export interface RankingPoolImporterProps {
  catalog: Catalog;
  existingEntityRefs?: ReadonlyArray<{ kind: MediaKind; id: string }>;
  onImportItems: (items: RankingItem[]) => void;
  className?: string;
}

type ImporterTab = 'catalog' | 'batch' | 'manual';

interface CatalogRow {
  key: string;
  kind: MediaKind;
  id: string;
  name: string;
  secondary?: string;
  coverUrl?: string;
  tags?: string[];
  searchText: string;
}

const KIND_LABEL: Record<MediaKind, string> = {
  anime: '番剧',
  character: '角色',
  voiceActor: '声优',
};

function makeItemId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `rk-${prefix}-${Date.now().toString(36)}-${rand}`;
}

export function RankingPoolImporter({
  catalog,
  existingEntityRefs = [],
  onImportItems,
  className = '',
}: RankingPoolImporterProps) {
  const [activeTab, setActiveTab] = useState<ImporterTab>('catalog');

  // Tab 1: 实体库导入
  const [kindFilter, setKindFilter] = useState<'all' | MediaKind>('all');
  const [tagFilter, setTagFilter] = useState<'ALL' | string>('ALL');
  const [query, setQuery] = useState('');
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set());

  // Tab 2: 批量文本录入
  const [batchText, setBatchText] = useState('');

  // Tab 3: 手动新增
  const [manualLabel, setManualLabel] = useState('');
  const [manualCoverUrl, setManualCoverUrl] = useState('');
  const [manualRoast, setManualRoast] = useState('');
  const [manualKind, setManualKind] = useState<MediaKind>('anime');
  const [showBangumiPicker, setShowBangumiPicker] = useState(false);

  const [feedback, setFeedback] = useState<string | null>(null);

  const existingRefSet = useMemo(() => {
    const set = new Set<string>();
    for (const ref of existingEntityRefs) {
      set.add(`${ref.kind}:${ref.id}`);
    }
    return set;
  }, [existingEntityRefs]);

  const catalogRows = useMemo<CatalogRow[]>(() => {
    const rows: CatalogRow[] = [];

    for (const entity of Object.values(catalog.anime)) {
      const normalizedTags = (entity.tags ?? []).map((t) => t.trim()).filter(Boolean);
      rows.push({
        key: `anime:${entity.id}`,
        kind: 'anime',
        id: entity.id,
        name: entity.name,
        secondary: entity.year ? `${entity.year}` : entity.originalName,
        coverUrl: entity.coverUrl,
        tags: normalizedTags,
        searchText: [
          entity.name,
          entity.originalName ?? '',
          ...normalizedTags,
          ...(entity.aliases ?? []),
        ]
          .join(' ')
          .toLowerCase(),
      });
    }

    for (const entity of Object.values(catalog.characters)) {
      rows.push({
        key: `character:${entity.id}`,
        kind: 'character',
        id: entity.id,
        name: entity.name,
        secondary: entity.sourceWork ?? entity.originalName,
        coverUrl: entity.coverUrl,
        searchText: [
          entity.name,
          entity.originalName ?? '',
          entity.sourceWork ?? '',
          ...(entity.aliases ?? []),
        ]
          .join(' ')
          .toLowerCase(),
      });
    }

    for (const entity of Object.values(catalog.voiceActors)) {
      rows.push({
        key: `voiceActor:${entity.id}`,
        kind: 'voiceActor',
        id: entity.id,
        name: entity.name,
        secondary: entity.representativeRoles?.slice(0, 2).join(' / '),
        coverUrl: entity.coverUrl,
        searchText: [
          entity.name,
          entity.originalName ?? '',
          ...(entity.representativeRoles ?? []),
          ...(entity.aliases ?? []),
        ]
          .join(' ')
          .toLowerCase(),
      });
    }

    return rows;
  }, [catalog]);

  const availableAnimeTags = useMemo(() => {
    const seen = new Set<string>();
    const tags: string[] = [];
    for (const entity of Object.values(catalog.anime)) {
      for (const raw of entity.tags ?? []) {
        const tag = raw.trim();
        if (!tag || seen.has(tag)) continue;
        seen.add(tag);
        tags.push(tag);
      }
    }
    return tags;
  }, [catalog.anime]);

  const showTagFilter =
    (kindFilter === 'anime' || kindFilter === 'all') && availableAnimeTags.length > 0;
  const effectiveTagFilter =
    showTagFilter && tagFilter !== 'ALL' && availableAnimeTags.includes(tagFilter)
      ? tagFilter
      : 'ALL';

  const filteredRows = useMemo(() => {
    const kw = query.trim().toLowerCase();
    return catalogRows.filter((row) => {
      if (kindFilter !== 'all' && row.kind !== kindFilter) return false;
      if (effectiveTagFilter !== 'ALL') {
        if (row.kind !== 'anime') return false;
        if (!row.tags?.includes(effectiveTagFilter)) return false;
      }
      if (!kw) return true;
      return row.searchText.includes(kw);
    });
  }, [catalogRows, effectiveTagFilter, kindFilter, query]);

  const pruneSelectedKeys = (
    nextKind: 'all' | MediaKind,
    nextTag: 'ALL' | string,
    nextQuery: string,
  ) => {
    const nextShowTagFilter =
      (nextKind === 'anime' || nextKind === 'all') && availableAnimeTags.length > 0;
    const nextEffectiveTag =
      nextShowTagFilter && nextTag !== 'ALL' && availableAnimeTags.includes(nextTag)
        ? nextTag
        : 'ALL';
    const kw = nextQuery.trim().toLowerCase();
    const visibleKeys = new Set<string>();
    for (const row of catalogRows) {
      if (nextKind !== 'all' && row.kind !== nextKind) continue;
      if (nextEffectiveTag !== 'ALL') {
        if (row.kind !== 'anime' || !row.tags?.includes(nextEffectiveTag)) continue;
      }
      if (kw && !row.searchText.includes(kw)) continue;
      visibleKeys.add(row.key);
    }
    setSelectedKeys((prev) => {
      let changed = false;
      const next = new Set<string>();
      for (const key of prev) {
        if (visibleKeys.has(key)) {
          next.add(key);
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  };

  const handleQueryChange = (nextQuery: string) => {
    setQuery(nextQuery);
    pruneSelectedKeys(kindFilter, tagFilter, nextQuery);
  };

  const handleKindChange = (nextKind: 'all' | MediaKind) => {
    setKindFilter(nextKind);
    pruneSelectedKeys(nextKind, tagFilter, query);
  };

  const handleTagChange = (nextTag: 'ALL' | string) => {
    setTagFilter(nextTag);
    pruneSelectedKeys(kindFilter, nextTag, query);
  };

  const filteredKeySet = useMemo(
    () => new Set(filteredRows.map((row) => row.key)),
    [filteredRows],
  );

  const visibleSelectedKeys = useMemo(() => {
    const next = new Set<string>();
    for (const key of selectedKeys) {
      if (filteredKeySet.has(key)) next.add(key);
    }
    return next;
  }, [filteredKeySet, selectedKeys]);

  const batchLines = useMemo(
    () =>
      batchText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0),
    [batchText],
  );

  const toggleKey = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };

  const handleSelectAllFiltered = () => {
    const next = new Set<string>();
    for (const row of filteredRows) {
      if (!existingRefSet.has(row.key)) {
        next.add(row.key);
      }
    }
    setSelectedKeys(next);
  };

  const handleClearSelection = () => {
    setSelectedKeys(new Set());
  };

  const handleImportCatalog = () => {
    const picked = catalogRows.filter((row) => visibleSelectedKeys.has(row.key));
    if (picked.length === 0) return;

    const newItems: RankingItem[] = picked.map((row) => ({
      id: makeItemId(row.kind === 'voiceActor' ? 'va' : row.kind),
      label: row.name,
      ...(row.coverUrl ? { coverUrl: row.coverUrl } : {}),
      entityRef: { kind: row.kind, id: row.id },
    }));

    onImportItems(newItems);
    setSelectedKeys(new Set());
    setFeedback(`已从个人库导入 ${newItems.length} 项到待排池`);
  };

  const handleImportBatch = () => {
    if (batchLines.length === 0) return;
    const newItems: RankingItem[] = batchLines.map((line) => ({
      id: makeItemId('text'),
      label: line,
    }));
    onImportItems(newItems);
    setBatchText('');
    setFeedback(`已批量录入 ${newItems.length} 项到待排池`);
  };

  const handleAddManual = () => {
    const label = manualLabel.trim();
    if (!label) return;
    const item: RankingItem = {
      id: makeItemId('manual'),
      label,
      ...(manualCoverUrl.trim() ? { coverUrl: manualCoverUrl.trim() } : {}),
      ...(manualRoast.trim() ? { roast: manualRoast.trim() } : {}),
    };
    onImportItems([item]);
    setManualLabel('');
    setManualCoverUrl('');
    setManualRoast('');
    setShowBangumiPicker(false);
    setFeedback(`已新增「${label}」到待排池`);
  };

  const handleBangumiPick = (payload: BangumiSelectPayload) => {
    if (payload.coverUrl) {
      setManualCoverUrl(payload.coverUrl);
    }
    if (payload.name && !manualLabel.trim()) {
      setManualLabel(payload.name);
    }
    setShowBangumiPicker(false);
  };

  const tabBtnClass = (tab: ImporterTab) =>
    `inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
      activeTab === tab
        ? 'bg-[var(--accent)] text-white shadow-xs'
        : 'text-[var(--text-secondary)] hover:bg-black/5 hover:text-[var(--text-primary)] dark:hover:bg-white/10'
    }`;

  return (
    <div
      className={`rounded-2xl border p-3.5 ${className}`}
      style={{
        borderColor: 'var(--border-subtle)',
        backgroundColor: 'var(--bg-surface)',
      }}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="待排池导入方式"
          className="inline-flex flex-wrap gap-1 rounded-xl border p-1"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'catalog'}
            onClick={() => {
              setActiveTab('catalog');
              setFeedback(null);
            }}
            className={tabBtnClass('catalog')}
          >
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            个人实体库
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'batch'}
            onClick={() => {
              setActiveTab('batch');
              setFeedback(null);
            }}
            className={tabBtnClass('batch')}
          >
            <ListPlus className="h-3.5 w-3.5" aria-hidden="true" />
            批量文本录入
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'manual'}
            onClick={() => {
              setActiveTab('manual');
              setFeedback(null);
            }}
            className={tabBtnClass('manual')}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            手动新增
          </button>
        </div>

        {feedback && (
          <span
            role="status"
            className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300"
          >
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            {feedback}
          </span>
        )}
      </div>

      {/* 入口 1：从个人 catalog 实体库筛选导入 */}
      {activeTab === 'catalog' && (
        <div role="tabpanel" aria-label="从个人实体库导入" className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[180px] flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 opacity-55"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => handleQueryChange(e.target.value)}
                placeholder="筛选番剧 / 角色 / 声优名称或别名..."
                aria-label="筛选个人实体库"
                className="w-full rounded-xl border bg-transparent py-1.5 pr-3 pl-8 text-xs focus:border-[var(--accent)] focus:outline-none"
                style={{ borderColor: 'var(--border-subtle)' }}
              />
            </div>

            <div className="flex flex-wrap gap-1">
              {(['all', 'anime', 'character', 'voiceActor'] as const).map((kind) => {
                const label = kind === 'all' ? '全部' : KIND_LABEL[kind];
                const active = kindFilter === kind;
                return (
                  <button
                    key={kind}
                    type="button"
                    onClick={() => handleKindChange(kind)}
                    className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                        : 'hover:opacity-80'
                    }`}
                    style={
                      active
                        ? undefined
                        : {
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--text-secondary)',
                          }
                    }
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {showTagFilter && (
            <div
              className="flex flex-wrap items-center gap-1.5"
              role="group"
              aria-label="按题材标签筛选"
            >
              <span className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                题材标签：
              </span>
              <button
                type="button"
                aria-pressed={effectiveTagFilter === 'ALL'}
                onClick={() => handleTagChange('ALL')}
                className={`cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                  effectiveTagFilter === 'ALL'
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                    : 'hover:opacity-80'
                }`}
                style={
                  effectiveTagFilter === 'ALL'
                    ? undefined
                    : {
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-secondary)',
                      }
                }
              >
                全部
              </button>
              {availableAnimeTags.map((tag) => {
                const active = effectiveTagFilter === tag;
                return (
                  <button
                    key={tag}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleTagChange(active ? 'ALL' : tag)}
                    className={`cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                        : 'hover:opacity-80'
                    }`}
                    style={
                      active
                        ? undefined
                        : {
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--text-secondary)',
                          }
                    }
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-2" style={{ color: 'var(--text-secondary)' }}>
              <span>共 {filteredRows.length} 项匹配</span>
              <button
                type="button"
                onClick={handleSelectAllFiltered}
                className="cursor-pointer font-medium text-[var(--accent)] hover:underline"
              >
                全选当前筛选结果
              </button>
              {visibleSelectedKeys.size > 0 && (
                <button
                  type="button"
                  onClick={handleClearSelection}
                  className="cursor-pointer hover:underline"
                >
                  清空已选 ({visibleSelectedKeys.size})
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={handleImportCatalog}
              disabled={visibleSelectedKeys.size === 0}
              className="inline-flex cursor-pointer items-center gap-1 rounded-xl bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              导入所选 ({visibleSelectedKeys.size})
            </button>
          </div>

          {filteredRows.length === 0 ? (
            <div
              className="rounded-xl border border-dashed py-6 text-center text-xs"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
            >
              个人实体库中暂无匹配条目
            </div>
          ) : (
            <div className="grid max-h-56 grid-cols-1 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
              {filteredRows.map((row) => {
                const alreadyInBoard = existingRefSet.has(row.key);
                const checked = selectedKeys.has(row.key);
                return (
                  <label
                    key={row.key}
                    className={`flex cursor-pointer items-center gap-2 rounded-xl border p-1.5 transition ${
                      checked
                        ? 'border-[var(--accent)] bg-[var(--accent)]/10'
                        : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                    } ${alreadyInBoard ? 'opacity-65' : ''}`}
                    style={checked ? undefined : { borderColor: 'var(--border-subtle)' }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleKey(row.key)}
                      className="h-3.5 w-3.5 shrink-0 accent-[var(--accent)]"
                    />
                    <CoverImage
                      src={row.coverUrl}
                      alt={row.name}
                      title={row.name}
                      width={200}
                      showTitleOnFallback={false}
                      className="h-9 w-7 shrink-0 rounded-md"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1">
                        <span className="truncate text-xs font-medium">{row.name}</span>
                        {alreadyInBoard && (
                          <span className="shrink-0 rounded bg-emerald-500/15 px-1 py-0.2 text-[9px] font-semibold text-emerald-700 dark:text-emerald-300">
                            已在榜
                          </span>
                        )}
                      </div>
                      <div
                        className="flex items-center gap-1 text-[10px]"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        <span className="shrink-0">{KIND_LABEL[row.kind]}</span>
                        {row.secondary && (
                          <>
                            <span>·</span>
                            <span className="truncate">{row.secondary}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 入口 2：批量文本录入 */}
      {activeTab === 'batch' && (
        <div role="tabpanel" aria-label="批量文本录入" className="space-y-2.5">
          <textarea
            value={batchText}
            onChange={(e) => setBatchText(e.target.value)}
            rows={4}
            placeholder={'每行输入一个条目，例如：\n命运石之门\n葬送的芙莉莲\nCLANNAD'}
            aria-label="批量文本录入输入框"
            className="w-full rounded-xl border bg-transparent px-3 py-2 text-xs leading-relaxed focus:border-[var(--accent)] focus:outline-none"
            style={{ borderColor: 'var(--border-subtle)' }}
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              已识别 {batchLines.length} 行有效条目（自动忽略空行）
            </span>
            <button
              type="button"
              onClick={handleImportBatch}
              disabled={batchLines.length === 0}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <ListPlus className="h-3.5 w-3.5" aria-hidden="true" />
              批量加入待排池
            </button>
          </div>
        </div>
      )}

      {/* 入口 3：手动新增（可选接 BangumiSearchPicker 搜封面） */}
      {activeTab === 'manual' && (
        <div role="tabpanel" aria-label="手动新增条目" className="space-y-2.5">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                条目名称 *
              </label>
              <input
                type="text"
                value={manualLabel}
                onChange={(e) => setManualLabel(e.target.value)}
                placeholder="输入作品 / 角色 / 自定义条目名"
                className="w-full rounded-xl border bg-transparent px-3 py-1.5 text-xs focus:border-[var(--accent)] focus:outline-none"
                style={{ borderColor: 'var(--border-subtle)' }}
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                单条锐评（可选）
              </label>
              <input
                type="text"
                value={manualRoast}
                onChange={(e) => setManualRoast(e.target.value)}
                placeholder="例如：看完直接封神 / 乐子拉满"
                className="w-full rounded-xl border bg-transparent px-3 py-1.5 text-xs focus:border-[var(--accent)] focus:outline-none"
                style={{ borderColor: 'var(--border-subtle)' }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={manualKind}
              onChange={(e) => setManualKind(e.target.value as MediaKind)}
              aria-label="Bangumi 搜索类型"
              className="rounded-xl border bg-transparent px-2.5 py-1.5 text-xs focus:border-[var(--accent)] focus:outline-none"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <option value="anime">搜番剧</option>
              <option value="character">搜角色</option>
              <option value="voiceActor">搜声优</option>
            </select>

            <button
              type="button"
              onClick={() => setShowBangumiPicker((prev) => !prev)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-medium transition hover:border-[var(--accent)]"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
              {showBangumiPicker ? '收起封面搜索' : '从 Bangumi 搜封面'}
            </button>

            {manualCoverUrl && (
              <div className="flex items-center gap-1.5 text-[11px] text-emerald-600 dark:text-emerald-400">
                <CoverImage
                  src={manualCoverUrl}
                  alt={manualLabel || '已选封面'}
                  width={100}
                  showTitleOnFallback={false}
                  className="h-7 w-5 rounded"
                />
                <span>已选取封面</span>
                <button
                  type="button"
                  onClick={() => setManualCoverUrl('')}
                  className="cursor-pointer underline opacity-75 hover:opacity-100"
                >
                  清除
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={handleAddManual}
              disabled={!manualLabel.trim()}
              className="ml-auto inline-flex cursor-pointer items-center gap-1 rounded-xl bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              添加到待排池
            </button>
          </div>

          {showBangumiPicker && (
            <BangumiSearchPicker
              kind={manualKind}
              initialKeyword={manualLabel}
              currentCoverUrl={manualCoverUrl}
              onSelect={handleBangumiPick}
              title="搜索并选择封面"
            />
          )}
        </div>
      )}
    </div>
  );
}
