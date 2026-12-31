import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCorners,
  pointerWithin,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  BookmarkPlus,
  ChevronDown,
  ChevronRight,
  Eye,
  GripVertical,
  ImagePlus,
  Layers,
  LayoutGrid,
  LayoutList,
  Link2,
  List,
  Loader2,
  MessageSquareText,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import type {
  AnimeEntity,
  AnimeMediaFormat,
  AnimeTierEntry,
  AnimeTierGroup,
} from '../../types/schema';
import { useAppStore } from '../../store/useAppStore';
import {
  fetchSubjectRelations,
  type BangumiRelationItem,
} from '../../services/bangumi';
import { CoverImage } from '../common/CoverImage';
import { ModalShell } from '../common/ModalShell';
import { EntityQuickEditForm } from '../editor/EntityQuickEditForm';

const MEDIA_FORMAT_ORDER: readonly AnimeMediaFormat[] = [
  'TV',
  '剧场版',
  'OVA',
  '漫画',
  '系列',
] as const;

const MIN_TAG_FILTER_COUNT = 5;

type TierSortBy = 'default' | 'year-desc' | 'year-asc' | 'name-asc';

function getValidYear(anime?: AnimeEntity): number | undefined {
  return typeof anime?.year === 'number' && Number.isFinite(anime.year) && anime.year > 0
    ? anime.year
    : undefined;
}

const tierCollisionDetection: CollisionDetection = (args) => {
  const pointerHits = pointerWithin(args);
  if (pointerHits.length > 0) return pointerHits;
  return closestCorners(args);
};

export interface AnimeTierWallCardProps {
  headerAction?: ReactNode;
  onOpenFramework?: (tab: 'anime' | 'character') => void;
  onOpenBatchCover?: (kindFilter: 'anime' | 'character') => void;
  onOpenBatchTag?: () => void;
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

interface SelectedAnimeState {
  animeId: string;
  tierId?: string;
  entry: AnimeTierEntry;
}

function normalizeQuery(text: string): string {
  return text.trim().toLowerCase();
}

function isAbortError(error: unknown): boolean {
  return (
    (typeof DOMException === 'function' &&
      error instanceof DOMException &&
      error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError')
  );
}

function findMatchingCatalogAnime(
  catalogAnime: Record<string, AnimeEntity>,
  item: BangumiRelationItem,
): AnimeEntity | undefined {
  const values = Object.values(catalogAnime);
  const byBangumiId = values.find((anime) => anime.bangumiId === item.bangumiId);
  if (byBangumiId) return byBangumiId;
  const targetName = item.name.trim().toLowerCase();
  return values.find((anime) => anime.name.trim().toLowerCase() === targetName);
}

function matchesAnimeIdList(
  ids: Iterable<string>,
  catalogAnime: Record<string, AnimeEntity>,
  item: BangumiRelationItem,
): boolean {
  const targetName = item.name.trim().toLowerCase();
  for (const id of ids) {
    const entity = catalogAnime[id];
    if (!entity) continue;
    if (entity.bangumiId === item.bangumiId) return true;
    if (entity.name.trim().toLowerCase() === targetName) return true;
  }
  return false;
}

function SortableAnimePosterCard({
  sortableId,
  tierId,
  entry,
  anime,
  canDrag,
  isEditMode,
  showYear,
  showWatchingBadge,
  watchingBadgeText,
  tiers,
  onOpenDetail,
  onQuickMove,
}: {
  sortableId: string;
  tierId: string;
  entry: AnimeTierEntry;
  anime: AnimeEntity | undefined;
  canDrag: boolean;
  isEditMode: boolean;
  showYear: boolean;
  showWatchingBadge: boolean;
  watchingBadgeText: string;
  tiers: AnimeTierGroup[];
  onOpenDetail: () => void;
  onQuickMove: (toTierId: string) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: sortableId,
    disabled: !canDrag,
    data: { type: 'anime', animeId: entry.animeId, tierId },
  });

  const name = anime?.name ?? entry.animeId;
  const cornerBadge = anime?.customBadge?.trim() || anime?.mediaFormat;
  const reviewText = entry.review?.trim() ?? '';
  const year = showYear ? getValidYear(anime) : undefined;

  const dragStyle = canDrag
    ? {
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.4 : 1,
      }
    : undefined;

  return (
    <div
      ref={canDrag ? setNodeRef : undefined}
      style={{
        borderColor: 'var(--border-subtle)',
        backgroundColor: 'var(--bg-canvas)',
        ...dragStyle,
      }}
      data-anime-card={entry.animeId}
      className={`group flex flex-col gap-1.5 rounded-xl border p-2 text-left transition-all ${
        isDragging ? 'shadow-lg ring-2 ring-[var(--accent)]' : 'hover:-translate-y-0.5 hover:shadow-md'
      }`}
    >
      <button
        type="button"
        onClick={onOpenDetail}
        className="flex w-full cursor-pointer flex-col gap-2 text-left"
      >
        <div className="relative">
          <CoverImage
            src={anime?.coverUrl}
            alt={name}
            title={name}
            subtitle={entry.remark}
            width={400}
            coverFit={anime?.coverFit ?? 'cover-center'}
            aspectRatio="3 / 4"
            className="w-full"
          />

          {/* 左上角：联动「正在追番」自动角标 */}
          {showWatchingBadge && (
            <span
              data-badge="watching"
              className="pointer-events-none absolute top-1.5 left-1.5 rounded-md px-1.5 py-0.5 text-[10px] font-bold text-white shadow-sm"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              {watchingBadgeText}
            </span>
          )}

          {/* 右上角：customBadge 优先于 mediaFormat */}
          {cornerBadge && (
            <span
              data-badge="format"
              className="pointer-events-none absolute top-1.5 right-1.5 max-w-[65%] truncate rounded-md bg-slate-900/78 px-1.5 py-0.5 text-[10px] font-semibold text-white shadow-sm backdrop-blur-xs"
            >
              {cornerBadge}
            </span>
          )}

          {year !== undefined && (
            <span
              data-badge="year"
              className="pointer-events-none absolute bottom-1.5 left-1.5 rounded-md bg-slate-900/72 px-1.5 py-0.5 text-[10px] font-semibold text-white tabular-nums shadow-sm"
            >
              {year}
            </span>
          )}

          {reviewText && (
            <span
              className="absolute right-1.5 bottom-1.5 flex h-6 w-6 items-center justify-center rounded-full text-white shadow-sm"
              style={{ backgroundColor: 'var(--accent)' }}
              title="含评分理由"
              aria-hidden="true"
            >
              <MessageSquareText className="h-3 w-3" />
            </span>
          )}
        </div>
        <div className="min-w-0 space-y-0.5">
          <div
            className="line-clamp-2 text-xs leading-snug font-bold"
            style={{ color: 'var(--text-primary)' }}
          >
            {name}
          </div>
          {entry.remark && (
            <div
              className="truncate text-[10px]"
              style={{ color: 'var(--text-secondary)' }}
            >
              {entry.remark}
            </div>
          )}
          {reviewText && (
            <div
              data-review-excerpt=""
              title={reviewText}
              className="line-clamp-1 text-[10px] leading-snug"
              style={{ color: 'var(--text-secondary)' }}
            >
              {reviewText}
            </div>
          )}
        </div>
      </button>

      {isEditMode && (canDrag || tiers.length > 1) && (
        <div
          className="mt-auto flex items-center gap-1 border-t pt-1.5"
          style={{ borderColor: 'var(--border-subtle)' }}
          onClick={(event) => event.stopPropagation()}
        >
          {canDrag && (
            <button
              type="button"
              ref={setActivatorNodeRef}
              {...attributes}
              {...listeners}
              aria-label="拖拽排序"
              title="拖拽排序"
              onClick={(event) => event.stopPropagation()}
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-secondary)',
                touchAction: 'none',
              }}
              className="flex h-6 w-6 shrink-0 cursor-grab touch-none items-center justify-center rounded-md border opacity-75 transition-opacity hover:opacity-100 focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:outline-none active:cursor-grabbing"
            >
              <GripVertical className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
          {tiers.length > 1 && (
            <select
              value={tierId}
              aria-label={`快速移档 ${name}`}
              onPointerDown={(event) => event.stopPropagation()}
              onChange={(event) => {
                const nextTierId = event.target.value;
                if (nextTierId && nextTierId !== tierId) {
                  onQuickMove(nextTierId);
                }
              }}
              className="w-full min-w-0 cursor-pointer rounded-md border px-1 py-0.5 text-[10px] font-medium outline-none focus:border-[var(--accent)]"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-secondary)',
              }}
            >
              {tiers.map((t) => (
                <option key={t.id} value={t.id}>
                  移至 {t.label}
                </option>
              ))}
            </select>
          )}
        </div>
      )}
    </div>
  );
}

function SortableAnimeCompactPill({
  sortableId,
  tierId,
  badgeBg,
  entry,
  anime,
  canDrag,
  isEditMode,
  showYear,
  showWatchingBadge,
  watchingBadgeText,
  tiers,
  onOpenDetail,
  onQuickMove,
}: {
  sortableId: string;
  tierId: string;
  badgeBg: string;
  entry: AnimeTierEntry;
  anime: AnimeEntity | undefined;
  canDrag: boolean;
  isEditMode: boolean;
  showYear: boolean;
  showWatchingBadge: boolean;
  watchingBadgeText: string;
  tiers: AnimeTierGroup[];
  onOpenDetail: () => void;
  onQuickMove: (toTierId: string) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: sortableId,
    disabled: !canDrag,
    data: { type: 'anime', animeId: entry.animeId, tierId },
  });

  const name = anime?.name ?? entry.animeId;
  const cornerBadge = anime?.customBadge?.trim() || anime?.mediaFormat;
  const reviewText = entry.review?.trim() ?? '';
  const year = showYear ? getValidYear(anime) : undefined;

  const dragStyle = canDrag
    ? {
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.4 : 1,
      }
    : undefined;

  return (
    <div
      ref={canDrag ? setNodeRef : undefined}
      style={{
        borderColor: 'var(--border-subtle)',
        backgroundColor: 'var(--bg-canvas)',
        color: 'var(--text-primary)',
        ...dragStyle,
      }}
      data-anime-card={entry.animeId}
      className={`inline-flex max-w-full items-center gap-1 rounded-full border transition-all ${
        isDragging ? 'shadow-md ring-2 ring-[var(--accent)]' : 'hover:opacity-90'
      }`}
    >
      {canDrag && (
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          aria-label="拖拽排序"
          title="拖拽排序"
          onClick={(event) => event.stopPropagation()}
          style={{
            color: 'var(--text-secondary)',
            touchAction: 'none',
          }}
          className="ml-1.5 flex h-5 w-5 shrink-0 cursor-grab touch-none items-center justify-center rounded-full opacity-65 transition-opacity hover:opacity-100 focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:outline-none active:cursor-grabbing"
        >
          <GripVertical className="h-3 w-3" aria-hidden="true" />
        </button>
      )}
      <button
        type="button"
        onClick={onOpenDetail}
        className={`inline-flex min-w-0 cursor-pointer items-center gap-1.5 rounded-full py-1.5 text-xs font-medium ${
          canDrag ? 'pr-3 pl-0.5' : 'px-3'
        }`}
      >
        <span
          className="h-2 w-2 shrink-0 rounded-full"
          style={{ backgroundColor: badgeBg }}
          aria-hidden="true"
        />
        {showWatchingBadge && (
          <span
            data-badge="watching"
            className="shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold text-white"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            {watchingBadgeText}
          </span>
        )}
        <span className="truncate font-semibold">{name}</span>
        {year !== undefined && (
          <span
            data-badge="year"
            className="shrink-0 text-[10px] tabular-nums"
            style={{ color: 'var(--text-secondary)' }}
          >
            {year}
          </span>
        )}
        {cornerBadge && (
          <span
            data-badge="format"
            className="shrink-0 rounded-md bg-slate-900/12 px-1.5 py-0.5 text-[10px] font-semibold dark:bg-white/15"
            style={{ color: 'var(--text-secondary)' }}
          >
            {cornerBadge}
          </span>
        )}
        {entry.remark && (
          <span
            className="shrink-0 text-[10px]"
            style={{ color: 'var(--text-secondary)' }}
          >
            ({entry.remark})
          </span>
        )}
        {reviewText && (
          <>
            <MessageSquareText
              className="h-3 w-3 shrink-0"
              style={{ color: 'var(--accent)' }}
              aria-label="含评价"
            />
            <span
              data-review-excerpt=""
              title={reviewText}
              className="max-w-44 truncate text-[10px]"
              style={{ color: 'var(--text-secondary)' }}
            >
              {reviewText}
            </span>
          </>
        )}
      </button>

      {isEditMode && tiers.length > 1 && (
        <select
          value={tierId}
          aria-label={`快速移档 ${name}`}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
          onChange={(event) => {
            const nextTierId = event.target.value;
            if (nextTierId && nextTierId !== tierId) {
              onQuickMove(nextTierId);
            }
          }}
          className="mr-1.5 cursor-pointer rounded-full border px-1.5 py-0.5 text-[10px] font-medium outline-none focus:border-[var(--accent)]"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
            color: 'var(--text-secondary)',
          }}
        >
          {tiers.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

function DroppableTierBody({
  tierId,
  canDrag,
  isEmpty,
  children,
}: {
  tierId: string;
  canDrag: boolean;
  isEmpty: boolean;
  children: ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `tier-drop:${tierId}`,
    disabled: !canDrag,
    data: { type: 'tier', tierId },
  });

  return (
    <div
      ref={canDrag ? setNodeRef : undefined}
      data-tier-dropzone={tierId}
      className={`border-t p-3.5 transition-colors ${
        isOver && canDrag ? 'ring-2 ring-inset ring-[var(--accent)]' : ''
      }`}
      style={{
        borderColor: 'var(--border-subtle)',
        backgroundColor:
          isOver && canDrag
            ? 'color-mix(in srgb, var(--accent) 8%, transparent)'
            : undefined,
      }}
    >
      {isEmpty && canDrag ? (
        <div
          className="flex min-h-16 items-center justify-center rounded-xl border border-dashed px-4 py-4 text-xs"
          style={{
            borderColor: isOver ? 'var(--accent)' : 'var(--border-subtle)',
            color: isOver ? 'var(--accent)' : 'var(--text-secondary)',
          }}
        >
          拖放番剧到此档位
        </div>
      ) : (
        children
      )}
    </div>
  );
}

export function AnimeTierWallCard({
  headerAction,
  onOpenFramework,
  onOpenBatchCover,
  onOpenBatchTag,
}: AnimeTierWallCardProps) {
  const { data, isEditMode, addAnimeToTierOrPlan, moveAnimeEntry } = useAppStore();
  const { animeTierWall, watchStatus, catalog } = data;

  const [viewOverride, setViewOverride] = useState<{
    base: 'poster' | 'compact';
    value: 'poster' | 'compact';
  } | null>(null);
  const viewMode: 'poster' | 'compact' =
    viewOverride && viewOverride.base === animeTierWall.defaultView
      ? viewOverride.value
      : animeTierWall.defaultView;

  const [tierFilter, setTierFilter] = useState<'ALL' | string>('ALL');
  const [tagFilter, setTagFilter] = useState<'ALL' | string>('ALL');
  const [formatFilter, setFormatFilter] = useState<'ALL' | AnimeMediaFormat>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [onlyWithReview, setOnlyWithReview] = useState(false);
  const [showYear, setShowYear] = useState(false);
  const [sortBy, setSortBy] = useState<TierSortBy>('default');
  const [collapsedTiers, setCollapsedTiers] = useState<Record<string, boolean>>({});
  const [selected, setSelected] = useState<SelectedAnimeState | null>(null);
  const [editingInModal, setEditingInModal] = useState(false);
  const [activeDragAnime, setActiveDragAnime] = useState<{
    animeId: string;
    tierId: string;
    entry: AnimeTierEntry;
  } | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 200, tolerance: 5 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  // Bangumi 续作发现瞬时状态（严禁在展示态自动联网调用）
  const [relations, setRelations] = useState<BangumiRelationItem[]>([]);
  const [relationsLoading, setRelationsLoading] = useState(false);
  const [relationsError, setRelationsError] = useState<string | null>(null);
  const [relationsFetched, setRelationsFetched] = useState(false);
  const [relationTargetTierId, setRelationTargetTierId] = useState<string>('');
  const [relationFeedback, setRelationFeedback] = useState<string | null>(null);
  const relationsAbortRef = useRef<AbortController | null>(null);
  const isMountedRef = useRef(true);

  const abortRelationsRequest = () => {
    if (relationsAbortRef.current) {
      relationsAbortRef.current.abort();
      relationsAbortRef.current = null;
    }
  };

  const resetRelationsState = () => {
    abortRelationsRequest();
    setRelations([]);
    setRelationsLoading(false);
    setRelationsError(null);
    setRelationsFetched(false);
    setRelationFeedback(null);
  };

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      abortRelationsRequest();
    };
  }, []);

  const openDetail = (tierId: string | undefined, entry: AnimeTierEntry) => {
    resetRelationsState();
    setEditingInModal(false);
    setSelected({ animeId: entry.animeId, tierId, entry });
  };

  const closeDetail = () => {
    resetRelationsState();
    setEditingInModal(false);
    setSelected(null);
  };

  // 纯派生：联动「正在追番」自动角标（绝不冗余落盘）
  const watchingIdSet = useMemo(
    () => new Set(watchStatus.watching.map((w) => w.animeId)),
    [watchStatus.watching],
  );
  const watchingBadgeText = (animeTierWall.watchingBadgeLabel ?? '在看').trim();

  const planIdSet = useMemo(
    () => new Set(watchStatus.planToWatch.map((p) => p.animeId)),
    [watchStatus.planToWatch],
  );

  // 汇总当前分级墙内已标注的所有题材标签及计数
  const tagStats = useMemo(() => {
    const counts = new Map<string, number>();
    for (const tier of animeTierWall.tiers) {
      for (const entry of tier.entries) {
        const tags = catalog.anime[entry.animeId]?.tags;
        if (!tags || tags.length === 0) continue;
        const seen = new Set<string>();
        for (const rawTag of tags) {
          const tag = rawTag.trim();
          if (!tag || seen.has(tag)) continue;
          seen.add(tag);
          counts.set(tag, (counts.get(tag) ?? 0) + 1);
        }
      }
    }
    return Array.from(counts.entries())
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count);
  }, [animeTierWall.tiers, catalog.anime]);

  const visibleTagStats = useMemo(() => {
    const frequent = tagStats.filter((item) => item.count >= MIN_TAG_FILTER_COUNT);
    return frequent.length > 0 ? frequent : tagStats;
  }, [tagStats]);

  // 汇总当前分级墙内已标注的所有作品形态及计数
  const formatStats = useMemo(() => {
    const counts = new Map<AnimeMediaFormat, number>();
    for (const tier of animeTierWall.tiers) {
      for (const entry of tier.entries) {
        const fmt = catalog.anime[entry.animeId]?.mediaFormat;
        if (!fmt) continue;
        counts.set(fmt, (counts.get(fmt) ?? 0) + 1);
      }
    }
    return MEDIA_FORMAT_ORDER.map((format) => ({
      format,
      count: counts.get(format) ?? 0,
    }));
  }, [animeTierWall.tiers, catalog.anime]);

  const visibleFormatOptions = useMemo(
    () => (isEditMode ? formatStats : formatStats.filter((item) => item.count > 0)),
    [formatStats, isEditMode],
  );

  const effectiveTagFilter =
    tagFilter !== 'ALL' && visibleTagStats.some((item) => item.tag === tagFilter)
      ? tagFilter
      : 'ALL';

  const effectiveFormatFilter =
    formatFilter !== 'ALL' &&
    visibleFormatOptions.some((item) => item.format === formatFilter)
      ? formatFilter
      : 'ALL';

  const trimmedQuery = normalizeQuery(searchQuery);

  const filteredByTierId = useMemo(() => {
    const result: Record<string, AnimeTierEntry[]> = {};

    for (const tier of animeTierWall.tiers) {
      const matched = tier.entries.filter((entry) => {
        const anime = catalog.anime[entry.animeId];
        if (onlyWithReview && !entry.review?.trim()) {
          return false;
        }
        if (effectiveFormatFilter !== 'ALL' && anime?.mediaFormat !== effectiveFormatFilter) {
          return false;
        }
        if (effectiveTagFilter !== 'ALL') {
          const animeTags = anime?.tags ?? [];
          if (!animeTags.some((t) => t.trim() === effectiveTagFilter)) {
            return false;
          }
        }
        if (trimmedQuery) {
          const fields = [
            anime?.name,
            anime?.originalName,
            ...(anime?.aliases ?? []),
            ...(anime?.tags ?? []),
            entry.review,
            entry.remark,
            entry.animeId,
          ];
          if (!fields.some((field) => field?.toLowerCase().includes(trimmedQuery))) {
            return false;
          }
        }
        return true;
      });

      if (sortBy === 'default') {
        result[tier.id] = matched;
      } else {
        result[tier.id] = [...matched].sort((a, b) => {
          const animeA = catalog.anime[a.animeId];
          const animeB = catalog.anime[b.animeId];
          if (sortBy === 'name-asc') {
            return (animeA?.name ?? a.animeId).localeCompare(
              animeB?.name ?? b.animeId,
              'zh-Hans-CN',
            );
          }
          const yearA = getValidYear(animeA);
          const yearB = getValidYear(animeB);
          if (yearA === undefined && yearB === undefined) return 0;
          if (yearA === undefined) return 1;
          if (yearB === undefined) return -1;
          return sortBy === 'year-desc' ? yearB - yearA : yearA - yearB;
        });
      }
    }

    return result;
  }, [
    animeTierWall.tiers,
    catalog.anime,
    effectiveFormatFilter,
    effectiveTagFilter,
    onlyWithReview,
    sortBy,
    trimmedQuery,
  ]);

  const totalCount = useMemo(
    () => animeTierWall.tiers.reduce((sum, tier) => sum + tier.entries.length, 0),
    [animeTierWall.tiers],
  );

  const missingAnimeCoverCount = useMemo(() => {
    const missingIds = new Set<string>();
    for (const tier of animeTierWall.tiers) {
      for (const entry of tier.entries) {
        const anime = catalog.anime[entry.animeId];
        if (!anime?.coverUrl?.trim()) {
          missingIds.add(entry.animeId);
        }
      }
    }
    return missingIds.size;
  }, [animeTierWall.tiers, catalog.anime]);

  const effectiveTierFilter =
    tierFilter !== 'ALL' && animeTierWall.tiers.some((t) => t.id === tierFilter)
      ? tierFilter
      : 'ALL';

  const visibleTiers =
    effectiveTierFilter === 'ALL'
      ? animeTierWall.tiers
      : animeTierWall.tiers.filter((tier) => tier.id === effectiveTierFilter);

  const matchedCount = useMemo(
    () => visibleTiers.reduce((sum, tier) => sum + (filteredByTierId[tier.id]?.length ?? 0), 0),
    [filteredByTierId, visibleTiers],
  );

  const hasActiveFilter =
    Boolean(trimmedQuery) ||
    effectiveTierFilter !== 'ALL' ||
    effectiveTagFilter !== 'ALL' ||
    effectiveFormatFilter !== 'ALL' ||
    onlyWithReview;

  const isSorted = sortBy !== 'default';
  const canDrag = isEditMode && !hasActiveFilter && !isSorted;

  const clearAllFilters = () => {
    setTierFilter('ALL');
    setTagFilter('ALL');
    setFormatFilter('ALL');
    setSearchQuery('');
    setOnlyWithReview(false);
  };

  const handleDragStart = (event: DragStartEvent) => {
    const dataPayload = event.active.data.current as
      | { type?: string; animeId?: string; tierId?: string }
      | undefined;
    if (dataPayload?.type !== 'anime' || !dataPayload.animeId || !dataPayload.tierId) return;
    const tier = animeTierWall.tiers.find((t) => t.id === dataPayload.tierId);
    const entry = tier?.entries.find((e) => e.animeId === dataPayload.animeId);
    if (!entry) return;
    setActiveDragAnime({ animeId: dataPayload.animeId, tierId: dataPayload.tierId, entry });
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveDragAnime(null);
    const { active, over } = event;
    if (!over) return;

    const activeData = active.data.current as
      | { type?: string; animeId?: string; tierId?: string }
      | undefined;
    const overData = over.data.current as
      | { type?: string; animeId?: string; tierId?: string }
      | undefined;

    if (activeData?.type !== 'anime' || !activeData.animeId || !activeData.tierId) return;
    if (!overData?.tierId) return;

    const fromTierId = activeData.tierId;
    const toTierId = overData.tierId;
    const animeId = activeData.animeId;

    if (overData.type === 'anime' && overData.animeId) {
      if (fromTierId === toTierId && overData.animeId === animeId) return;
      const toTier = animeTierWall.tiers.find((t) => t.id === toTierId);
      const targetIndex = toTier?.entries.findIndex((e) => e.animeId === overData.animeId);
      moveAnimeEntry(
        animeId,
        fromTierId,
        toTierId,
        targetIndex !== undefined && targetIndex >= 0 ? targetIndex : undefined,
      );
      return;
    }

    if (overData.type === 'tier') {
      if (fromTierId === toTierId) return;
      moveAnimeEntry(animeId, fromTierId, toTierId);
    }
  };

  const toggleCollapse = (tierId: string) => {
    setCollapsedTiers((prev) => ({
      ...prev,
      [tierId]: !prev[tierId],
    }));
  };

  // 详情弹窗当前解析后的实体与档位
  const selectedTier: AnimeTierGroup | undefined = selected?.tierId
    ? animeTierWall.tiers.find((t) => t.id === selected.tierId)
    : undefined;
  const selectedEntry: AnimeTierEntry | undefined = selected
    ? (selectedTier?.entries.find((e) => e.animeId === selected.animeId) ?? selected.entry)
    : undefined;
  const selectedAnime = selected ? catalog.anime[selected.animeId] : undefined;
  const selectedCornerBadge = selectedAnime?.customBadge?.trim() || selectedAnime?.mediaFormat;
  const selectedIsWatching = selected ? watchingIdSet.has(selected.animeId) : false;
  const showQuickEdit = Boolean(isEditMode && editingInModal && selectedTier && selectedEntry);

  const defaultRelationTierId =
    relationTargetTierId && animeTierWall.tiers.some((t) => t.id === relationTargetTierId)
      ? relationTargetTierId
      : (animeTierWall.tiers[0]?.id ?? '');

  // 同系列 IP 聚合
  const seriesSiblings = useMemo(() => {
    const key = selectedAnime?.seriesKey?.trim();
    if (!key || !selectedAnime) return [];

    const tierByAnimeId = new Map<string, { tier: AnimeTierGroup; entry: AnimeTierEntry }>();
    for (const tier of animeTierWall.tiers) {
      for (const entry of tier.entries) {
        if (!tierByAnimeId.has(entry.animeId)) {
          tierByAnimeId.set(entry.animeId, { tier, entry });
        }
      }
    }

    return Object.values(catalog.anime)
      .filter((anime) => anime.id !== selectedAnime.id && anime.seriesKey?.trim() === key)
      .map((anime) => {
        const placement = tierByAnimeId.get(anime.id);
        return {
          anime,
          tier: placement?.tier,
          entry: placement?.entry,
          isWatching: watchingIdSet.has(anime.id),
          isPlanned: planIdSet.has(anime.id),
        };
      });
  }, [animeTierWall.tiers, catalog.anime, planIdSet, selectedAnime, watchingIdSet]);

  const handleFetchRelations = () => {
    const bgmId = selectedAnime?.bangumiId;
    if (!bgmId) return;

    abortRelationsRequest();
    const controller = new AbortController();
    relationsAbortRef.current = controller;
    setRelationsLoading(true);
    setRelationsError(null);
    setRelationFeedback(null);

    void fetchSubjectRelations(bgmId, controller.signal)
      .then((items) => {
        if (controller.signal.aborted || !isMountedRef.current) return;
        relationsAbortRef.current = null;
        setRelations(items);
        setRelationsFetched(true);
        setRelationsLoading(false);
      })
      .catch((error: unknown) => {
        if (isAbortError(error) || controller.signal.aborted || !isMountedRef.current) return;
        relationsAbortRef.current = null;
        setRelations([]);
        setRelationsFetched(true);
        setRelationsLoading(false);
        setRelationsError(error instanceof Error ? error.message : '关联条目查询失败，请稍后重试');
      });
  };

  const handleAddRelationToPlan = (item: BangumiRelationItem) => {
    const alreadyInPlan = matchesAnimeIdList(planIdSet, catalog.anime, item);
    if (alreadyInPlan) {
      setRelationFeedback(`「${item.name}」已在待看清单中`);
      return;
    }
    const existing = findMatchingCatalogAnime(catalog.anime, item);
    addAnimeToTierOrPlan(
      {
        ...(existing ? { id: existing.id } : {}),
        name: item.name,
        originalName: item.originalName,
        coverUrl: item.coverUrl,
        bangumiId: item.bangumiId,
        ...(selectedAnime?.seriesKey ? { seriesKey: selectedAnime.seriesKey } : {}),
      },
      { kind: 'plan', priority: 'normal' },
    );
    setRelationFeedback(`已将「${item.name}」加入待看清单`);
  };

  const handleAddRelationToTier = (item: BangumiRelationItem, tierId: string) => {
    const targetTier = animeTierWall.tiers.find((t) => t.id === tierId);
    if (!targetTier) return;
    const alreadyInTier = matchesAnimeIdList(
      targetTier.entries.map((entry) => entry.animeId),
      catalog.anime,
      item,
    );
    if (alreadyInTier) {
      setRelationFeedback(`「${item.name}」已在「${targetTier.label}」档位中`);
      return;
    }
    const existing = findMatchingCatalogAnime(catalog.anime, item);
    addAnimeToTierOrPlan(
      {
        ...(existing ? { id: existing.id } : {}),
        name: item.name,
        originalName: item.originalName,
        coverUrl: item.coverUrl,
        bangumiId: item.bangumiId,
        ...(selectedAnime?.seriesKey ? { seriesKey: selectedAnime.seriesKey } : {}),
      },
      { kind: 'tier', tierId },
    );
    setRelationFeedback(`已将「${item.name}」加入「${targetTier.label}」档位`);
  };

  const overlayAnime = activeDragAnime ? catalog.anime[activeDragAnime.animeId] : undefined;

  const tiersListNode = (
    <div className="flex flex-col gap-3.5">
      {visibleTiers.map((tier) => {
        const entries = filteredByTierId[tier.id] ?? [];
        if (entries.length === 0 && !canDrag && (hasActiveFilter || effectiveTierFilter === 'ALL')) {
          return null;
        }

        const isCollapsed = Boolean(collapsedTiers[tier.id]);
        const badgeBg = tier.color;
        const badgeText = getReadableBadgeText(tier.color);
        const sortableIds = entries.map((entry) => `anime-item:${tier.id}:${entry.animeId}`);

        return (
          <div
            key={tier.id}
            data-tier={tier.id}
            className="overflow-hidden rounded-2xl border"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface-hover)',
            }}
          >
            <button
              type="button"
              onClick={() => toggleCollapse(tier.id)}
              aria-expanded={!isCollapsed}
              className="flex w-full cursor-pointer items-center justify-between gap-2 px-4 py-2.5 text-left transition-opacity hover:opacity-90"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className="inline-flex shrink-0 items-center rounded-lg px-2.5 py-0.5 text-xs font-extrabold tracking-wide shadow-2xs"
                  style={{
                    backgroundColor: badgeBg,
                    color: badgeText,
                  }}
                >
                  {tier.label}
                </span>
                {tier.subtitle && (
                  <span
                    className="truncate text-sm font-bold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {tier.subtitle}
                  </span>
                )}
                <span
                  className="rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums"
                  style={{
                    border: '1px solid var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {entries.length} 部
                </span>
              </div>

              {isCollapsed ? (
                <ChevronRight className="h-4 w-4 shrink-0 opacity-65" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0 opacity-65" />
              )}
            </button>

            {!isCollapsed && (
              <DroppableTierBody
                tierId={tier.id}
                canDrag={canDrag}
                isEmpty={entries.length === 0}
              >
                <SortableContext
                  id={`tier-sort:${tier.id}`}
                  items={sortableIds}
                  strategy={rectSortingStrategy}
                >
                  {viewMode === 'poster' ? (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                      {entries.map((entry, idx) => {
                        const anime = catalog.anime[entry.animeId];
                        const isWatching = watchingIdSet.has(entry.animeId);
                        const showWatchingBadge = isWatching && watchingBadgeText !== '';
                        const sortableId = `anime-item:${tier.id}:${entry.animeId}`;

                        return (
                          <SortableAnimePosterCard
                            key={`${tier.id}-${entry.animeId}-${idx}`}
                            sortableId={sortableId}
                            tierId={tier.id}
                            entry={entry}
                            anime={anime}
                            canDrag={canDrag}
                            isEditMode={isEditMode}
                            showYear={showYear}
                            showWatchingBadge={showWatchingBadge}
                            watchingBadgeText={watchingBadgeText}
                            tiers={animeTierWall.tiers}
                            onOpenDetail={() => openDetail(tier.id, entry)}
                            onQuickMove={(toTierId) =>
                              moveAnimeEntry(entry.animeId, tier.id, toTierId)
                            }
                          />
                        );
                      })}
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {entries.map((entry, idx) => {
                        const anime = catalog.anime[entry.animeId];
                        const isWatching = watchingIdSet.has(entry.animeId);
                        const showWatchingBadge = isWatching && watchingBadgeText !== '';
                        const sortableId = `anime-item:${tier.id}:${entry.animeId}`;

                        return (
                          <SortableAnimeCompactPill
                            key={`${tier.id}-${entry.animeId}-${idx}`}
                            sortableId={sortableId}
                            tierId={tier.id}
                            badgeBg={badgeBg}
                            entry={entry}
                            anime={anime}
                            canDrag={canDrag}
                            isEditMode={isEditMode}
                            showYear={showYear}
                            showWatchingBadge={showWatchingBadge}
                            watchingBadgeText={watchingBadgeText}
                            tiers={animeTierWall.tiers}
                            onOpenDetail={() => openDetail(tier.id, entry)}
                            onQuickMove={(toTierId) =>
                              moveAnimeEntry(entry.animeId, tier.id, toTierId)
                            }
                          />
                        );
                      })}
                    </div>
                  )}
                </SortableContext>
              </DroppableTierBody>
            )}
          </div>
        );
      })}
    </div>
  );

  return (
    <section
      className="bento-surface flex flex-col gap-4 p-5 sm:p-6"
      data-module="animeTierWall"
    >
      {/* 头部标题与视图切换 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white"
            style={{ backgroundColor: 'var(--accent)' }}
            aria-hidden="true"
          >
            <Layers className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-base font-bold tracking-tight sm:text-lg">番剧分级墙</h2>
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              共 {totalCount} 部{hasActiveFilter ? ` · 匹配 ${matchedCount} 部` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex rounded-full border p-0.5"
            style={{ borderColor: 'var(--border-subtle)' }}
            role="group"
            aria-label="分级墙视图模式"
          >
            <button
              type="button"
              onClick={() =>
                setViewOverride({ base: animeTierWall.defaultView, value: 'poster' })
              }
              aria-pressed={viewMode === 'poster'}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition-all"
              style={{
                backgroundColor: viewMode === 'poster' ? 'var(--accent)' : 'transparent',
                color: viewMode === 'poster' ? '#ffffff' : 'var(--text-secondary)',
              }}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>海报墙</span>
            </button>
            <button
              type="button"
              onClick={() =>
                setViewOverride({ base: animeTierWall.defaultView, value: 'compact' })
              }
              aria-pressed={viewMode === 'compact'}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition-all"
              style={{
                backgroundColor: viewMode === 'compact' ? 'var(--accent)' : 'transparent',
                color: viewMode === 'compact' ? '#ffffff' : 'var(--text-secondary)',
              }}
            >
              <List className="h-3.5 w-3.5" />
              <span>紧凑文字墙</span>
            </button>
          </div>

          {isEditMode && onOpenFramework && (
            <button
              type="button"
              onClick={() => onOpenFramework('anime')}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
              style={{
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <LayoutList className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
              <span>管理档位</span>
            </button>
          )}
          {headerAction}
        </div>
      </div>

      {isEditMode && missingAnimeCoverCount > 0 && onOpenBatchCover && (
        <div
          role="region"
          aria-label="番剧缺图提醒"
          className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border px-3.5 py-2.5 text-xs"
          style={{
            borderColor: 'color-mix(in srgb, var(--accent) 40%, transparent)',
            backgroundColor: 'color-mix(in srgb, var(--accent) 9%, transparent)',
          }}
        >
          <div className="flex items-center gap-2 font-medium" style={{ color: 'var(--text-primary)' }}>
            <ImagePlus className="h-4 w-4 shrink-0" style={{ color: 'var(--accent)' }} aria-hidden="true" />
            <span>
              还有 <strong className="tabular-nums">{missingAnimeCoverCount}</strong> 部番剧尚未配图
            </span>
          </div>
          <button
            type="button"
            onClick={() => onOpenBatchCover('anime')}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition-opacity hover:opacity-90"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>立即批量补全</span>
          </button>
        </div>
      )}

      {/* 搜索与档位筛选胶囊 */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="档位筛选">
          <button
            type="button"
            onClick={() => setTierFilter('ALL')}
            aria-pressed={effectiveTierFilter === 'ALL'}
            className="cursor-pointer rounded-full px-3 py-1 text-xs font-semibold transition-all"
            style={{
              backgroundColor: effectiveTierFilter === 'ALL' ? 'var(--accent)' : 'transparent',
              color: effectiveTierFilter === 'ALL' ? '#ffffff' : 'var(--text-secondary)',
              border: `1px solid ${effectiveTierFilter === 'ALL' ? 'var(--accent)' : 'var(--border-subtle)'}`,
            }}
          >
            全部 ({totalCount})
          </button>

          {animeTierWall.tiers.map((tier) => {
            const isActive = effectiveTierFilter === tier.id;
            const badgeBg = tier.color;
            const badgeText = getReadableBadgeText(tier.color);
            const count = filteredByTierId[tier.id]?.length ?? 0;
            const chipText = tier.subtitle ? `${tier.label} · ${tier.subtitle}` : tier.label;
            return (
              <button
                key={tier.id}
                type="button"
                onClick={() => setTierFilter(tier.id)}
                aria-pressed={isActive}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-all"
                style={{
                  backgroundColor: isActive ? badgeBg : 'transparent',
                  color: isActive ? badgeText : 'var(--text-secondary)',
                  border: `1px solid ${isActive ? badgeBg : 'var(--border-subtle)'}`,
                }}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: isActive ? badgeText : badgeBg }}
                  aria-hidden="true"
                />
                <span>{chipText}</span>
                <span className="opacity-80 tabular-nums">({count})</span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full lg:w-72">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 opacity-60"
            style={{ color: 'var(--text-secondary)' }}
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="搜索番剧名、别名、标签或评价..."
            aria-label="搜索番剧"
            className="w-full rounded-full border py-1.5 pr-8 pl-9 text-xs outline-none transition-colors focus:ring-2"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface-hover)',
              color: 'var(--text-primary)',
            }}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="清空搜索"
              className="absolute top-1/2 right-2.5 flex h-5 w-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full opacity-70 hover:opacity-100"
              style={{ color: 'var(--text-secondary)' }}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* 视图偏好与分级内排序（纯瞬时态） */}
      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        <button
          type="button"
          onClick={() => setOnlyWithReview((v) => !v)}
          aria-pressed={onlyWithReview}
          className="cursor-pointer rounded-full border px-2.5 py-1 font-semibold transition-all"
          style={{
            borderColor: onlyWithReview ? 'var(--accent)' : 'var(--border-subtle)',
            backgroundColor: onlyWithReview ? 'var(--accent)' : 'transparent',
            color: onlyWithReview ? '#ffffff' : 'var(--text-secondary)',
          }}
        >
          只看有短评
        </button>
        <button
          type="button"
          onClick={() => setShowYear((v) => !v)}
          aria-pressed={showYear}
          className="cursor-pointer rounded-full border px-2.5 py-1 font-semibold transition-all"
          style={{
            borderColor: showYear ? 'var(--accent)' : 'var(--border-subtle)',
            backgroundColor: showYear ? 'var(--accent)' : 'transparent',
            color: showYear ? '#ffffff' : 'var(--text-secondary)',
          }}
        >
          显示年份
        </button>
        <label className="inline-flex items-center gap-1.5" style={{ color: 'var(--text-secondary)' }}>
          <span className="font-semibold">排序：</span>
          <select
            value={sortBy}
            onChange={(event) => setSortBy(event.target.value as TierSortBy)}
            aria-label="分级内排序"
            className="cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-medium outline-none focus:border-[var(--accent)]"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface-hover)',
              color: 'var(--text-primary)',
            }}
          >
            <option value="default">默认手动</option>
            <option value="year-desc">年份新→旧</option>
            <option value="year-asc">年份旧→新</option>
            <option value="name-asc">名称 A-Z</option>
          </select>
        </label>
      </div>

      {/* 题材标签筛选胶囊条（编辑态零标签时显示冷启动引导条） */}
      {tagStats.length > 0 ? (
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="题材标签筛选"
        >
          <span className="mr-1 text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
            题材：
          </span>
          <button
            type="button"
            onClick={() => setTagFilter('ALL')}
            aria-pressed={effectiveTagFilter === 'ALL'}
            className="cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-all"
            style={{
              borderColor: effectiveTagFilter === 'ALL' ? 'var(--accent)' : 'var(--border-subtle)',
              backgroundColor: effectiveTagFilter === 'ALL' ? 'var(--accent)' : 'transparent',
              color: effectiveTagFilter === 'ALL' ? '#ffffff' : 'var(--text-secondary)',
            }}
          >
            全部
          </button>
          {visibleTagStats.map(({ tag, count }) => {
            const active = effectiveTagFilter === tag;
            return (
              <button
                key={tag}
                type="button"
                onClick={() => setTagFilter(active ? 'ALL' : tag)}
                aria-pressed={active}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-all"
                style={{
                  borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                  backgroundColor: active ? 'var(--accent)' : 'transparent',
                  color: active ? '#ffffff' : 'var(--text-secondary)',
                }}
              >
                <span>{tag}</span>
                <span className="opacity-75 tabular-nums">{count}</span>
              </button>
            );
          })}
        </div>
      ) : (
        isEditMode && (
          <div
            role="region"
            aria-label="题材标签冷启动引导"
            data-testid="tag-cold-start-guide"
            className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-dashed px-3.5 py-2.5 text-xs"
            style={{
              borderColor: 'color-mix(in srgb, var(--accent) 45%, transparent)',
              backgroundColor: 'color-mix(in srgb, var(--accent) 6%, transparent)',
            }}
          >
            <div className="flex items-center gap-2" style={{ color: 'var(--text-primary)' }}>
              <Tag className="h-4 w-4 shrink-0" style={{ color: 'var(--accent)' }} aria-hidden="true" />
              <span>尚未标注题材标签，使用批量打标后可按题材筛选与导入排行器</span>
            </div>
            {onOpenBatchTag && (
              <button
                type="button"
                onClick={onOpenBatchTag}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition-opacity hover:opacity-90"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                <span>批量打标</span>
              </button>
            )}
          </div>
        )
      )}

      {/* 作品形态筛选胶囊条 */}
      {visibleFormatOptions.length > 0 && (
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="作品形态筛选"
        >
          <span className="mr-1 text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
            形态：
          </span>
          <button
            type="button"
            onClick={() => setFormatFilter('ALL')}
            aria-pressed={effectiveFormatFilter === 'ALL'}
            className="cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-all"
            style={{
              borderColor:
                effectiveFormatFilter === 'ALL' ? 'var(--accent)' : 'var(--border-subtle)',
              backgroundColor:
                effectiveFormatFilter === 'ALL' ? 'var(--accent)' : 'transparent',
              color: effectiveFormatFilter === 'ALL' ? '#ffffff' : 'var(--text-secondary)',
            }}
          >
            全部
          </button>
          {visibleFormatOptions.map(({ format, count }) => {
            const active = effectiveFormatFilter === format;
            return (
              <button
                key={format}
                type="button"
                onClick={() => setFormatFilter(active ? 'ALL' : format)}
                aria-pressed={active}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-all"
                style={{
                  borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                  backgroundColor: active ? 'var(--accent)' : 'transparent',
                  color: active ? '#ffffff' : 'var(--text-secondary)',
                }}
              >
                <span>{format}</span>
                {count > 0 && <span className="opacity-75 tabular-nums">{count}</span>}
              </button>
            );
          })}
        </div>
      )}

      {/* 编辑态筛选或排序时提示恢复后可拖拽排序 */}
      {isEditMode && (hasActiveFilter || isSorted) && (
        <div
          role="status"
          data-testid="tier-dnd-filter-hint"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
            color: 'var(--text-secondary)',
          }}
        >
          <span>
            {isSorted && hasActiveFilter
              ? '切回默认排序并清空筛选后可拖拽排序'
              : isSorted
                ? '切回默认排序后可拖拽排序'
                : '清空筛选后可拖拽排序'}
          </span>
          <div className="flex items-center gap-3">
            {isSorted && (
              <button
                type="button"
                onClick={() => setSortBy('default')}
                className="cursor-pointer font-semibold hover:underline"
                style={{ color: 'var(--accent)' }}
              >
                恢复默认排序
              </button>
            )}
            {hasActiveFilter && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="cursor-pointer font-semibold hover:underline"
                style={{ color: 'var(--accent)' }}
              >
                清空筛选
              </button>
            )}
          </div>
        </div>
      )}

      {/* 分级墙内容 */}
      {matchedCount === 0 && !canDrag ? (
        <div
          className="rounded-2xl border border-dashed px-4 py-10 text-center text-xs"
          style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
        >
          没有找到匹配的番剧条目，换个关键词、题材标签、形态或档位试试吧。
        </div>
      ) : canDrag ? (
        <DndContext
          sensors={sensors}
          collisionDetection={tierCollisionDetection}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragCancel={() => setActiveDragAnime(null)}
        >
          {tiersListNode}
          <DragOverlay>
            {activeDragAnime ? (
              <div
                className="pointer-events-none flex w-28 flex-col gap-1.5 rounded-xl border p-2 shadow-2xl ring-2 ring-[var(--accent)]"
                style={{
                  borderColor: 'var(--accent)',
                  backgroundColor: 'var(--bg-canvas)',
                }}
              >
                <CoverImage
                  src={overlayAnime?.coverUrl}
                  alt={overlayAnime?.name ?? activeDragAnime.animeId}
                  title={overlayAnime?.name ?? activeDragAnime.animeId}
                  width={200}
                  coverFit={overlayAnime?.coverFit ?? 'cover-center'}
                  aspectRatio="3 / 4"
                  showTitleOnFallback={false}
                  className="w-full"
                />
                <div
                  className="line-clamp-1 text-[11px] font-bold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {overlayAnime?.name ?? activeDragAnime.animeId}
                </div>
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      ) : (
        tiersListNode
      )}

      {/* 番剧详情弹窗 */}
      <ModalShell
        open={selected !== null}
        onClose={closeDetail}
        title={selectedAnime?.name ?? selected?.animeId}
        subtitle={
          selected ? (
            <span className="inline-flex flex-wrap items-center gap-2">
              {selectedTier && (
                <span
                  className="rounded-md px-1.5 py-0.5 text-[10px] font-bold"
                  style={{
                    backgroundColor: selectedTier.color,
                    color: getReadableBadgeText(selectedTier.color),
                  }}
                >
                  {selectedTier.subtitle
                    ? `${selectedTier.label} · ${selectedTier.subtitle}`
                    : selectedTier.label}
                </span>
              )}
              {selectedIsWatching && watchingBadgeText !== '' && (
                <span
                  className="rounded-md px-1.5 py-0.5 text-[10px] font-bold text-white"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  {watchingBadgeText}
                </span>
              )}
              {selectedCornerBadge && (
                <span
                  className="rounded-md border px-1.5 py-0.5 text-[10px] font-semibold"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  {selectedCornerBadge}
                </span>
              )}
              {selectedAnime?.originalName && <span>{selectedAnime.originalName}</span>}
              {selectedAnime?.year && <span>· {selectedAnime.year}</span>}
            </span>
          ) : undefined
        }
        maxWidthClassName={showQuickEdit ? 'max-w-2xl' : 'max-w-xl'}
      >
        {selected && selectedEntry && (
          <div className="space-y-4">
            {/* 编辑态直通开关（展示态保持纯净只读！） */}
            {isEditMode && selectedTier && (
              <div
                className="inline-flex rounded-full border p-0.5"
                style={{ borderColor: 'var(--border-subtle)' }}
                role="group"
                aria-label="番剧详情模式"
              >
                <button
                  type="button"
                  onClick={() => setEditingInModal(false)}
                  aria-pressed={!showQuickEdit}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition-all"
                  style={{
                    backgroundColor: !showQuickEdit ? 'var(--accent)' : 'transparent',
                    color: !showQuickEdit ? '#ffffff' : 'var(--text-secondary)',
                  }}
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>详情预览</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditingInModal(true)}
                  aria-pressed={showQuickEdit}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition-all"
                  style={{
                    backgroundColor: showQuickEdit ? 'var(--accent)' : 'transparent',
                    color: showQuickEdit ? '#ffffff' : 'var(--text-secondary)',
                  }}
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>就地编辑</span>
                </button>
              </div>
            )}

            {showQuickEdit && selectedTier ? (
              <EntityQuickEditForm
                key={`anime-edit-${selected.animeId}-${selectedTier.id}`}
                mode="anime"
                animeId={selected.animeId}
                currentTierId={selectedTier.id}
                initialRemark={selectedEntry.remark}
                initialReview={selectedEntry.review}
                onSaved={({ targetTierId, remark, review }) => {
                  setSelected({
                    animeId: selected.animeId,
                    tierId: targetTierId,
                    entry: {
                      animeId: selected.animeId,
                      ...(remark ? { remark } : {}),
                      ...(review ? { review } : {}),
                    },
                  });
                }}
                onCancel={() => setEditingInModal(false)}
              />
            ) : (
              <>
                <div className="flex flex-col gap-4 sm:flex-row">
                  <CoverImage
                    src={selectedAnime?.coverUrl}
                    alt={selectedAnime?.name ?? selected.animeId}
                    title={selectedAnime?.name ?? selected.animeId}
                    subtitle={selectedEntry.remark}
                    width={800}
                    coverFit={selectedAnime?.coverFit ?? 'cover-center'}
                    aspectRatio="3 / 4"
                    className="mx-auto w-36 shrink-0 shadow-sm sm:mx-0"
                  />
                  <div className="min-w-0 flex-1 space-y-3">
                    {selectedEntry.remark && (
                      <div className="space-y-1">
                        <div
                          className="text-[11px] font-semibold"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          评价范围备注
                        </div>
                        <div
                          className="inline-flex rounded-lg px-2.5 py-1 text-xs font-semibold"
                          style={{
                            backgroundColor: 'color-mix(in srgb, var(--accent) 14%, transparent)',
                            color: 'var(--accent)',
                          }}
                        >
                          {selectedEntry.remark}
                        </div>
                      </div>
                    )}

                    {selectedAnime?.tags && selectedAnime.tags.length > 0 && (
                      <div className="space-y-1">
                        <div
                          className="text-[11px] font-semibold"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          题材标签
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {selectedAnime.tags.map((tag) => (
                            <span
                              key={tag}
                              className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                              style={{
                                backgroundColor: 'color-mix(in srgb, var(--accent) 12%, transparent)',
                                color: 'var(--accent)',
                              }}
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {selectedAnime?.aliases && selectedAnime.aliases.length > 0 && (
                      <div className="space-y-1">
                        <div
                          className="text-[11px] font-semibold"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          别名
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {selectedAnime.aliases.map((alias) => (
                            <span
                              key={alias}
                              className="rounded-full border px-2 py-0.5 text-[11px]"
                              style={{
                                borderColor: 'var(--border-subtle)',
                                color: 'var(--text-secondary)',
                              }}
                            >
                              {alias}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="space-y-1">
                      <div
                        className="text-[11px] font-semibold"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        评分理由
                      </div>
                      <p
                        className="rounded-xl border p-3 text-sm leading-relaxed"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'var(--bg-surface)',
                          color: selectedEntry.review
                            ? 'var(--text-primary)'
                            : 'var(--text-secondary)',
                        }}
                      >
                        {selectedEntry.review || '暂未填写评分理由。'}
                      </p>
                    </div>
                  </div>
                </div>

                {/* 同系列聚合 */}
                {seriesSiblings.length > 0 && (
                  <div
                    className="space-y-2 rounded-2xl border p-3"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-surface)',
                    }}
                    data-testid="series-siblings-section"
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      <Link2 className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                      <span>同系列作品（{selectedAnime?.seriesKey}）</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {seriesSiblings.map(({ anime, tier, entry, isWatching, isPlanned }) => (
                        <button
                          key={anime.id}
                          type="button"
                          onClick={() =>
                            openDetail(tier?.id, entry ?? { animeId: anime.id })
                          }
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors hover:border-[var(--accent)]"
                          style={{
                            borderColor: 'var(--border-subtle)',
                            backgroundColor: 'var(--bg-canvas)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          <span className="font-semibold">{anime.name}</span>
                          {tier && (
                            <span
                              className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                              style={{
                                backgroundColor: tier.color,
                                color: getReadableBadgeText(tier.color),
                              }}
                            >
                              {tier.label}
                            </span>
                          )}
                          {isWatching && watchingBadgeText !== '' && (
                            <span
                              className="rounded px-1.5 py-0.5 text-[10px] font-bold text-white"
                              style={{ backgroundColor: 'var(--accent)' }}
                            >
                              {watchingBadgeText}
                            </span>
                          )}
                          {!tier && !isWatching && isPlanned && (
                            <span
                              className="rounded border px-1.5 py-0.5 text-[10px]"
                              style={{
                                borderColor: 'var(--border-subtle)',
                                color: 'var(--text-secondary)',
                              }}
                            >
                              待看
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Bangumi 续作 / 剧场版关联发现 */}
                {selectedAnime?.bangumiId && (
                  <div
                    className="space-y-2.5 rounded-2xl border p-3"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-surface)',
                    }}
                    data-testid="bangumi-relations-section"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-bold">
                        <Sparkles className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                        <span>Bangumi 关联作品</span>
                      </div>
                      <button
                        type="button"
                        onClick={handleFetchRelations}
                        disabled={relationsLoading}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full border px-3 py-1 text-[11px] font-semibold transition-opacity hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-50"
                        style={{
                          borderColor: 'var(--accent)',
                          color: 'var(--accent)',
                        }}
                      >
                        {relationsLoading ? (
                          <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                        ) : (
                          <Search className="h-3 w-3" aria-hidden="true" />
                        )}
                        <span>{relationsLoading ? '查询中...' : '查续作 / 剧场版'}</span>
                      </button>
                    </div>

                    {relationFeedback && (
                      <div
                        role="status"
                        className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300"
                      >
                        {relationFeedback}
                      </div>
                    )}

                    {relationsError && (
                      <div
                        role="alert"
                        className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-600 dark:text-rose-300"
                      >
                        {relationsError}
                      </div>
                    )}

                    {!relationsLoading && relationsFetched && !relationsError && relations.length === 0 && (
                      <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                        暂未查到相关续作或衍生作品。
                      </p>
                    )}

                    {relations.length > 0 && (
                      <div className="space-y-2">
                        {isEditMode && animeTierWall.tiers.length > 0 && (
                          <div className="flex flex-wrap items-center gap-2 text-[11px]">
                            <span style={{ color: 'var(--text-secondary)' }}>快捷加入档位：</span>
                            <select
                              value={defaultRelationTierId}
                              onChange={(event) => setRelationTargetTierId(event.target.value)}
                              aria-label="续作加入目标档位"
                              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[11px] text-[var(--text-primary)] outline-none"
                            >
                              {animeTierWall.tiers.map((tier) => (
                                <option key={tier.id} value={tier.id}>
                                  {tier.subtitle ? `${tier.label} · ${tier.subtitle}` : tier.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}

                        <ul className="max-h-56 space-y-2 overflow-y-auto pr-1">
                          {relations.map((item) => {
                            const inPlan = matchesAnimeIdList(planIdSet, catalog.anime, item);
                            const targetTier = animeTierWall.tiers.find(
                              (t) => t.id === defaultRelationTierId,
                            );
                            const inTargetTier = targetTier
                              ? matchesAnimeIdList(
                                  targetTier.entries.map((entry) => entry.animeId),
                                  catalog.anime,
                                  item,
                                )
                              : false;

                            return (
                              <li
                                key={`${item.relation}-${item.bangumiId}`}
                                className="flex items-center gap-2.5 rounded-xl border p-2"
                                style={{
                                  borderColor: 'var(--border-subtle)',
                                  backgroundColor: 'var(--bg-canvas)',
                                }}
                              >
                                <CoverImage
                                  src={item.coverUrl}
                                  alt={item.name}
                                  title={item.name}
                                  width={200}
                                  aspectRatio="3 / 4"
                                  showTitleOnFallback={false}
                                  className="w-9 shrink-0 rounded-md"
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span
                                      className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                                      style={{
                                        backgroundColor:
                                          'color-mix(in srgb, var(--accent) 14%, transparent)',
                                        color: 'var(--accent)',
                                      }}
                                    >
                                      {item.relation}
                                    </span>
                                    <span className="truncate text-xs font-semibold">
                                      {item.name}
                                    </span>
                                  </div>
                                  {item.originalName && (
                                    <div
                                      className="truncate text-[10px]"
                                      style={{ color: 'var(--text-secondary)' }}
                                    >
                                      {item.originalName}
                                    </div>
                                  )}
                                </div>
                                {isEditMode && (
                                  <div className="flex shrink-0 flex-col gap-1 sm:flex-row">
                                    <button
                                      type="button"
                                      disabled={inPlan}
                                      onClick={() => handleAddRelationToPlan(item)}
                                      className="inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold transition-opacity hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-50"
                                      style={{
                                        borderColor: 'var(--border-subtle)',
                                        color: 'var(--text-primary)',
                                      }}
                                    >
                                      <BookmarkPlus className="h-3 w-3" aria-hidden="true" />
                                      <span>{inPlan ? '已在待看' : '加入待看'}</span>
                                    </button>
                                    {targetTier && (
                                      <button
                                        type="button"
                                        disabled={inTargetTier}
                                        onClick={() => handleAddRelationToTier(item, targetTier.id)}
                                        className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                                        style={{ backgroundColor: 'var(--accent)' }}
                                      >
                                        <Plus className="h-3 w-3" aria-hidden="true" />
                                        <span>
                                          {inTargetTier
                                            ? `已在 ${targetTier.label}`
                                            : `加入 ${targetTier.label}`}
                                        </span>
                                      </button>
                                    )}
                                  </div>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </ModalShell>
    </section>
  );
}