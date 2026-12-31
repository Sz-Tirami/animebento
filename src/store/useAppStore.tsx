import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  type ReactNode,
} from 'react';
import {
  type AiringDay,
  type AnimeBentoData,
  type AnimeEntity,
  type AnimeMediaFormat,
  type AnimeTierEntry,
  type AnimeTierWallConfig,
  type AnnualWatchLogEntry,
  type BgmConfig,
  type CharacterEntity,
  type CharacterWallConfig,
  type CoverFitMode,
  type GuestbookConfig,
  type WatchingEntry,
} from '../types/schema';
import { DEFAULT_BGM, DEFAULT_GUESTBOOK, createFallbackData } from '../data/defaults';
import {
  deterministicEntityId,
  isLegacyFlatInitialData,
  migrateLegacyInitialData,
  normalizeAnimeBentoData,
  serializeAnimeBentoData,
} from '../data/migrate';
import { clearDraft, readDraft, writeDraft } from './storage';

export type HydrationSource = 'draft' | 'remote' | 'fallback';

export interface AppState {
  data: AnimeBentoData;
  publishedData: AnimeBentoData;
  hydrationSource: HydrationSource;
  isHydrating: boolean;
  hasDraft: boolean;
  hasRemotePublished: boolean;
  fallbackReason: string | null;
  isEditMode: boolean;
  draftSaveError: string | null;
}

export type ActionResult = { ok: true } | { ok: false; error: string };

export interface MarkPublishedResult {
  keptNewDraft: boolean;
}

export interface ArchiveWatchingOptions {
  review?: string;
  remark?: string;
}

export interface AddAnimeInput {
  id?: string;
  name: string;
  originalName?: string;
  aliases?: string[];
  coverUrl?: string;
  coverFit?: CoverFitMode;
  bangumiId?: number;
  year?: number;
  note?: string;
  tags?: string[];
  mediaFormat?: AnimeMediaFormat;
  customBadge?: string;
  seriesKey?: string;
}

export type AddAnimeTarget =
  | { kind: 'tier'; tierId: string; remark?: string; review?: string }
  | { kind: 'plan'; priority?: 'high' | 'normal'; note?: string }
  | { kind: 'watching'; progress?: string; note?: string; airingDay?: AiringDay; airingTime?: string };

function makeUniqueAnimeId(existing: Record<string, AnimeEntity>, name: string): string {
  const base = deterministicEntityId('anime', name.trim() || 'anime');
  if (!Object.prototype.hasOwnProperty.call(existing, base)) return base;
  let counter = 2;
  while (Object.prototype.hasOwnProperty.call(existing, `${base}-${counter}`)) {
    counter += 1;
  }
  return `${base}-${counter}`;
}

export interface AppStoreContextValue extends AppState {
  setEditMode: (enabled: boolean) => void;
  toggleEditMode: () => void;
  updateData: (updater: AnimeBentoData | ((prev: AnimeBentoData) => AnimeBentoData)) => void;
  discardDraft: () => Promise<ActionResult>;
  importData: (raw: unknown) => ActionResult;
  loadDemoData: () => Promise<ActionResult>;
  markPublished: (
    published?: AnimeBentoData,
    expectedCurrent?: AnimeBentoData,
  ) => MarkPublishedResult;
  archiveWatchingToTier: (
    animeId: string,
    targetTierId: string,
    options?: ArchiveWatchingOptions,
  ) => void;
  updateAnimeEntity: (
    animeId: string,
    patch: Partial<Omit<AnimeEntity, 'id' | 'kind'>>,
  ) => void;
  updateCharacterEntity: (
    characterId: string,
    patch: Partial<Omit<CharacterEntity, 'id' | 'kind'>>,
  ) => void;
  updateWatchingEntry: (
    animeId: string,
    patch: Partial<Omit<WatchingEntry, 'animeId'>>,
  ) => void;
  addAnimeToTierOrPlan: (anime: AddAnimeInput, target: AddAnimeTarget) => string;
  setAnimeTierWallConfig: (
    updater: AnimeTierWallConfig | ((prev: AnimeTierWallConfig) => AnimeTierWallConfig),
  ) => void;
  setCharacterWallConfig: (
    updater: CharacterWallConfig | ((prev: CharacterWallConfig) => CharacterWallConfig),
  ) => void;
  moveAnimeEntry: (
    animeId: string,
    fromTierId: string,
    toTierId: string,
    toIndex?: number,
  ) => void;
  moveCharacterEntry: (
    characterId: string,
    fromSectionId: string,
    toSectionId: string,
    toIndex?: number,
  ) => void;
  updateGuestbookConfig: (
    updater: Partial<GuestbookConfig> | ((prev: GuestbookConfig) => GuestbookConfig),
  ) => void;
  updateBgmConfig: (updater: Partial<BgmConfig> | ((prev: BgmConfig) => BgmConfig)) => void;
  updateProfileQuotes: (quotes: string[]) => void;
  updateAnnualWatchLogs: (logs: AnnualWatchLogEntry[]) => void;
}

type AppAction =
  | {
      type: 'HYDRATE_REMOTE_SUCCESS';
      data: AnimeBentoData;
    }
  | {
      type: 'SYNC_PUBLISHED_ONLY';
      publishedData: AnimeBentoData;
    }
  | {
      type: 'HYDRATE_FALLBACK';
      data: AnimeBentoData;
      reason: string;
    }
  | {
      type: 'SET_EDIT_MODE';
      enabled: boolean;
    }
  | {
      type: 'TOGGLE_EDIT_MODE';
    }
  | {
      type: 'APPLY_DRAFT_UPDATE';
      data: AnimeBentoData;
    }
  | {
      type: 'DISCARD_DRAFT';
      publishedData?: AnimeBentoData;
      hasRemote?: boolean;
    }
  | {
      type: 'MARK_PUBLISHED';
      publishedData?: AnimeBentoData;
    }
  | {
      type: 'SET_DRAFT_SAVE_ERROR';
      error: string | null;
    };

function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'HYDRATE_REMOTE_SUCCESS':
      if (state.hasDraft) {
        return {
          ...state,
          publishedData: action.data,
          hasRemotePublished: true,
        };
      }
      return {
        ...state,
        data: action.data,
        publishedData: action.data,
        hydrationSource: 'remote',
        isHydrating: false,
        hasDraft: false,
        hasRemotePublished: true,
        fallbackReason: null,
      };
    case 'SYNC_PUBLISHED_ONLY':
      return {
        ...state,
        publishedData: action.publishedData,
        hasRemotePublished: true,
      };
    case 'HYDRATE_FALLBACK':
      if (state.hasDraft) {
        return {
          ...state,
          fallbackReason: action.reason,
        };
      }
      return {
        ...state,
        data: action.data,
        publishedData: action.data,
        hydrationSource: 'fallback',
        isHydrating: false,
        hasDraft: false,
        fallbackReason: action.reason,
      };
    case 'SET_EDIT_MODE':
      return {
        ...state,
        isEditMode: action.enabled,
      };
    case 'TOGGLE_EDIT_MODE':
      return {
        ...state,
        isEditMode: !state.isEditMode,
      };
    case 'APPLY_DRAFT_UPDATE':
      return {
        ...state,
        data: action.data,
        hasDraft: true,
        hydrationSource: 'draft',
        isHydrating: false,
        fallbackReason: null,
      };
    case 'DISCARD_DRAFT': {
      const nextPublished = action.publishedData ?? state.publishedData;
      const hasRemote = action.hasRemote ?? state.hasRemotePublished;
      return {
        ...state,
        data: nextPublished,
        publishedData: nextPublished,
        hasDraft: false,
        hasRemotePublished: hasRemote,
        hydrationSource: hasRemote ? 'remote' : state.fallbackReason ? 'fallback' : 'remote',
        fallbackReason: hasRemote ? null : state.fallbackReason,
        draftSaveError: null,
      };
    }
    case 'MARK_PUBLISHED': {
      const nextPublished = action.publishedData ?? state.data;
      return {
        ...state,
        data: nextPublished,
        publishedData: nextPublished,
        hasDraft: false,
        hasRemotePublished: true,
        hydrationSource: 'remote',
        fallbackReason: null,
        draftSaveError: null,
      };
    }
    case 'SET_DRAFT_SAVE_ERROR':
      return {
        ...state,
        draftSaveError: action.error,
      };
    default:
      return state;
  }
}

function getInitialEditMode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return new URLSearchParams(window.location.search).get('edit') === '1';
  } catch {
    return false;
  }
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  return target.isContentEditable;
}

function buildDataUrl(filename: string): string {
  const rawBase = import.meta.env.BASE_URL || './';
  const trimmedBase = rawBase.replace(/\/+$/, '');
  const cleanFile = filename.replace(/^\/+/, '');
  const prefix = trimmedBase ? `${trimmedBase}/` : '/';
  return `${prefix}${cleanFile}?v=${__BUILD_TIME__}`;
}

function createInitialState(): AppState {
  const draft = readDraft();
  const fallback = createFallbackData();
  const isEditMode = getInitialEditMode();

  if (draft) {
    return {
      data: draft,
      publishedData: fallback,
      hydrationSource: 'draft',
      isHydrating: false,
      hasDraft: true,
      hasRemotePublished: false,
      fallbackReason: null,
      isEditMode,
      draftSaveError: null,
    };
  }

  return {
    data: fallback,
    publishedData: fallback,
    hydrationSource: 'fallback',
    isHydrating: true,
    hasDraft: false,
    hasRemotePublished: false,
    fallbackReason: null,
    isEditMode,
    draftSaveError: null,
  };
}

const AppStoreContext = createContext<AppStoreContextValue | null>(null);

export interface AppProviderProps {
  children: ReactNode;
  /** 草稿写入防抖间隔（毫秒），默认 300ms */
  draftDebounceMs?: number;
}

export function AppProvider({ children, draftDebounceMs = 300 }: AppProviderProps) {
  const [state, dispatch] = useReducer(appReducer, undefined, createInitialState);
  const dataRef = useRef<AnimeBentoData>(state.data);
  const publishedDataRef = useRef<AnimeBentoData>(state.publishedData);
  const hasDraftRef = useRef<boolean>(state.hasDraft);
  const hasRemotePublishedRef = useRef<boolean>(state.hasRemotePublished);
  const draftTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingDraftRef = useRef<AnimeBentoData | null>(null);
  const isMountedRef = useRef<boolean>(true);

  useEffect(() => {
    dataRef.current = state.data;
    publishedDataRef.current = state.publishedData;
    hasDraftRef.current = state.hasDraft;
    hasRemotePublishedRef.current = state.hasRemotePublished;
  }, [state.data, state.publishedData, state.hasDraft, state.hasRemotePublished]);

  const cancelPendingDraftWrite = useCallback(() => {
    if (draftTimerRef.current !== null) {
      clearTimeout(draftTimerRef.current);
      draftTimerRef.current = null;
    }
    pendingDraftRef.current = null;
  }, []);

  const flushPendingDraftWrite = useCallback(() => {
    if (draftTimerRef.current !== null) {
      clearTimeout(draftTimerRef.current);
      draftTimerRef.current = null;
    }
    const pending = pendingDraftRef.current;
    if (!pending) return;
    pendingDraftRef.current = null;
    const ok = writeDraft(pending);
    if (isMountedRef.current) {
      dispatch({
        type: 'SET_DRAFT_SAVE_ERROR',
        error: ok ? null : '本地草稿保存失败（可能已超出浏览器存储配额）',
      });
    }
  }, []);

  const scheduleDraftWrite = useCallback(
    (nextData: AnimeBentoData) => {
      cancelPendingDraftWrite();
      pendingDraftRef.current = nextData;
      draftTimerRef.current = setTimeout(() => {
        flushPendingDraftWrite();
      }, draftDebounceMs);
    },
    [cancelPendingDraftWrite, draftDebounceMs, flushPendingDraftWrite],
  );

  // 页面隐藏/离开或组件卸载时立即刷盘，避免草稿在防抖窗口内丢失
  useEffect(() => {
    isMountedRef.current = true;
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushPendingDraftWrite();
      }
    };
    window.addEventListener('pagehide', flushPendingDraftWrite);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      isMountedRef.current = false;
      window.removeEventListener('pagehide', flushPendingDraftWrite);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      flushPendingDraftWrite();
    };
  }, [flushPendingDraftWrite]);

  // 水合：有效草稿 -> fetch data.json -> createFallbackData()
  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    async function hydrateRemote() {
      try {
        const res = await fetch(buildDataUrl('data.json'), {
          cache: 'no-cache',
          signal: controller.signal,
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const json: unknown = await res.json();
        const normalized = normalizeAnimeBentoData(json);
        if (cancelled) return;

        publishedDataRef.current = normalized;
        hasRemotePublishedRef.current = true;
        if (hasDraftRef.current) {
          // 实时检查草稿状态，避免慢网晚归覆盖用户已发生的导入或编辑
          dispatch({ type: 'SYNC_PUBLISHED_ONLY', publishedData: normalized });
        } else {
          cancelPendingDraftWrite();
          dataRef.current = normalized;
          dispatch({ type: 'HYDRATE_REMOTE_SUCCESS', data: normalized });
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        const reason =
          err instanceof Error ? `无法加载线上 data.json：${err.message}` : '无法加载线上 data.json';
        if (hasDraftRef.current) {
          dispatch({ type: 'HYDRATE_FALLBACK', data: publishedDataRef.current, reason });
          return;
        }
        cancelPendingDraftWrite();
        const fallback = createFallbackData();
        dataRef.current = fallback;
        publishedDataRef.current = fallback;
        dispatch({ type: 'HYDRATE_FALLBACK', data: fallback, reason });
      }
    }

    void hydrateRemote();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [cancelPendingDraftWrite]);

  // 全局快捷键 Ctrl+Shift+E / Cmd+Shift+E 切换 DIY 编辑态（忽略表单元素焦点）
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (isEditableElement(event.target)) return;
      if (
        (event.ctrlKey || event.metaKey) &&
        event.shiftKey &&
        event.key.toLowerCase() === 'e'
      ) {
        event.preventDefault();
        dispatch({ type: 'TOGGLE_EDIT_MODE' });
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const setEditMode = useCallback((enabled: boolean) => {
    dispatch({ type: 'SET_EDIT_MODE', enabled });
  }, []);

  const toggleEditMode = useCallback(() => {
    dispatch({ type: 'TOGGLE_EDIT_MODE' });
  }, []);

  const updateData = useCallback(
    (updater: AnimeBentoData | ((prev: AnimeBentoData) => AnimeBentoData)) => {
      const candidate = typeof updater === 'function' ? updater(dataRef.current) : updater;
      const normalized = normalizeAnimeBentoData(candidate);
      dataRef.current = normalized;
      hasDraftRef.current = true;
      dispatch({ type: 'APPLY_DRAFT_UPDATE', data: normalized });
      scheduleDraftWrite(normalized);
    },
    [scheduleDraftWrite],
  );

  const discardDraft = useCallback(async (): Promise<ActionResult> => {
    if (hasRemotePublishedRef.current) {
      const nextPublished = publishedDataRef.current;
      cancelPendingDraftWrite();
      clearDraft();
      dataRef.current = nextPublished;
      hasDraftRef.current = false;
      dispatch({ type: 'DISCARD_DRAFT', publishedData: nextPublished, hasRemote: true });
      return { ok: true };
    }

    try {
      const res = await fetch(buildDataUrl('data.json'), { cache: 'no-cache' });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const json: unknown = await res.json();
      const normalized = normalizeAnimeBentoData(json);
      if (!isMountedRef.current) {
        return { ok: false, error: '组件已卸载' };
      }
      cancelPendingDraftWrite();
      clearDraft();
      publishedDataRef.current = normalized;
      hasRemotePublishedRef.current = true;
      dataRef.current = normalized;
      hasDraftRef.current = false;
      dispatch({ type: 'DISCARD_DRAFT', publishedData: normalized, hasRemote: true });
      return { ok: true };
    } catch (err) {
      const message =
        err instanceof Error
          ? `无法加载线上 data.json，已保留本地草稿：${err.message}`
          : '无法加载线上 data.json，已保留本地草稿';
      return { ok: false, error: message };
    }
  }, [cancelPendingDraftWrite]);

  const importData = useCallback(
    (raw: unknown): ActionResult => {
      try {
        const normalized = isLegacyFlatInitialData(raw)
          ? migrateLegacyInitialData(raw)
          : normalizeAnimeBentoData(raw);
        cancelPendingDraftWrite();
        dataRef.current = normalized;
        hasDraftRef.current = true;
        const ok = writeDraft(normalized);
        dispatch({ type: 'APPLY_DRAFT_UPDATE', data: normalized });
        dispatch({
          type: 'SET_DRAFT_SAVE_ERROR',
          error: ok ? null : '本地草稿保存失败（可能已超出浏览器存储配额）',
        });
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : '导入数据格式无效',
        };
      }
    },
    [cancelPendingDraftWrite],
  );

  const loadDemoData = useCallback(async (): Promise<ActionResult> => {
    try {
      const res = await fetch(buildDataUrl('demo-data.json'), { cache: 'no-cache' });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const json: unknown = await res.json();
      return importData(json);
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? `加载示范数据失败：${err.message}` : '加载示范数据失败',
      };
    }
  }, [importData]);

  const markPublished = useCallback(
    (published?: AnimeBentoData, expectedCurrent?: AnimeBentoData): MarkPublishedResult => {
      const nextPublished = published
        ? normalizeAnimeBentoData(published)
        : dataRef.current;

      const compareTargetRaw = expectedCurrent ?? published;
      if (compareTargetRaw) {
        const currentData = dataRef.current;
        const sameRef = currentData === compareTargetRaw;
        const isUnchanged =
          sameRef ||
          serializeAnimeBentoData(currentData) ===
            serializeAnimeBentoData(normalizeAnimeBentoData(compareTargetRaw));

        if (!isUnchanged) {
          publishedDataRef.current = nextPublished;
          hasRemotePublishedRef.current = true;
          dispatch({ type: 'SYNC_PUBLISHED_ONLY', publishedData: nextPublished });
          return { keptNewDraft: true };
        }
      }

      cancelPendingDraftWrite();
      clearDraft();
      dataRef.current = nextPublished;
      publishedDataRef.current = nextPublished;
      hasDraftRef.current = false;
      hasRemotePublishedRef.current = true;
      dispatch({ type: 'MARK_PUBLISHED', publishedData: nextPublished });
      return { keptNewDraft: false };
    },
    [cancelPendingDraftWrite],
  );

  const archiveWatchingToTier = useCallback(
    (animeId: string, targetTierId: string, options?: ArchiveWatchingOptions) => {
      updateData((prev) => {
        if (!Object.prototype.hasOwnProperty.call(prev.catalog.anime, animeId)) {
          return prev;
        }
        const hasTargetTier = prev.animeTierWall.tiers.some((group) => group.id === targetTierId);
        if (!hasTargetTier) {
          return prev;
        }

        const nextWatching = prev.watchStatus.watching.filter((entry) => entry.animeId !== animeId);
        let preservedEntry: AnimeTierEntry | undefined;

        const cleanedTiers = prev.animeTierWall.tiers.map((group) => ({
          ...group,
          entries: group.entries.filter((entry) => {
            if (entry.animeId === animeId) {
              if (!preservedEntry) preservedEntry = entry;
              return false;
            }
            return true;
          }),
        }));

        const archivedEntry: AnimeTierEntry = {
          animeId,
          ...(preservedEntry?.review !== undefined ? { review: preservedEntry.review } : {}),
          ...(preservedEntry?.remark !== undefined ? { remark: preservedEntry.remark } : {}),
          ...(options?.review !== undefined ? { review: options.review } : {}),
          ...(options?.remark !== undefined ? { remark: options.remark } : {}),
        };

        const nextTiers = cleanedTiers.map((group) =>
          group.id === targetTierId
            ? { ...group, entries: [...group.entries, archivedEntry] }
            : group,
        );

        return {
          ...prev,
          watchStatus: {
            ...prev.watchStatus,
            watching: nextWatching,
          },
          animeTierWall: {
            ...prev.animeTierWall,
            tiers: nextTiers,
          },
        };
      });
      flushPendingDraftWrite();
    },
    [flushPendingDraftWrite, updateData],
  );

  const updateAnimeEntity = useCallback(
    (animeId: string, patch: Partial<Omit<AnimeEntity, 'id' | 'kind'>>) => {
      updateData((prev) => {
        const existing = prev.catalog.anime[animeId];
        if (!existing) return prev;
        const nextEntity: AnimeEntity = {
          ...existing,
          ...patch,
          id: existing.id,
          kind: 'anime',
          name: patch.name !== undefined ? patch.name : existing.name,
        };
        return {
          ...prev,
          catalog: {
            ...prev.catalog,
            anime: {
              ...prev.catalog.anime,
              [animeId]: nextEntity,
            },
          },
        };
      });
    },
    [updateData],
  );

  const updateCharacterEntity = useCallback(
    (characterId: string, patch: Partial<Omit<CharacterEntity, 'id' | 'kind'>>) => {
      updateData((prev) => {
        const existing = prev.catalog.characters[characterId];
        if (!existing) return prev;
        const nextEntity: CharacterEntity = {
          ...existing,
          ...patch,
          id: existing.id,
          kind: 'character',
          name: patch.name !== undefined ? patch.name : existing.name,
        };
        return {
          ...prev,
          catalog: {
            ...prev.catalog,
            characters: {
              ...prev.catalog.characters,
              [characterId]: nextEntity,
            },
          },
        };
      });
    },
    [updateData],
  );

  const updateWatchingEntry = useCallback(
    (animeId: string, patch: Partial<Omit<WatchingEntry, 'animeId'>>) => {
      updateData((prev) => {
        if (!prev.watchStatus.watching.some((entry) => entry.animeId === animeId)) {
          return prev;
        }
        return {
          ...prev,
          watchStatus: {
            ...prev.watchStatus,
            watching: prev.watchStatus.watching.map((entry) =>
              entry.animeId === animeId ? { ...entry, ...patch, animeId } : entry,
            ),
          },
        };
      });
    },
    [updateData],
  );

  const addAnimeToTierOrPlan = useCallback(
    (anime: AddAnimeInput, target: AddAnimeTarget): string => {
      const trimmedName = anime.name.trim();
      if (!trimmedName) return '';

      const hasOwn = (obj: object, key: string) =>
        Object.prototype.hasOwnProperty.call(obj, key);
      const hasNonEmptyText = (value?: string): boolean =>
        typeof value === 'string' && value.trim().length > 0;
      const mergeUniqueStrings = (
        existing?: string[],
        incoming?: string[],
      ): string[] | undefined => {
        if (!incoming || incoming.length === 0) return existing;
        const merged = existing ? [...existing] : [];
        let changed = false;
        for (const item of incoming) {
          const trimmed = item.trim();
          if (!trimmed || merged.includes(trimmed)) continue;
          merged.push(trimmed);
          changed = true;
        }
        return changed ? merged : existing;
      };

      const currentCatalog = dataRef.current.catalog.anime;
      const existingById =
        anime.id && hasOwn(currentCatalog, anime.id) ? currentCatalog[anime.id] : undefined;
      const existingByName = Object.values(currentCatalog).find(
        (item) => item.name.toLowerCase() === trimmedName.toLowerCase(),
      );
      const existing = existingById ?? existingByName;
      const resolvedId = existing?.id ?? anime.id ?? makeUniqueAnimeId(currentCatalog, trimmedName);

      updateData((prev) => {
        const prevExisting = hasOwn(prev.catalog.anime, resolvedId)
          ? prev.catalog.anime[resolvedId]
          : undefined;
        const nextEntity: AnimeEntity = prevExisting
          ? {
              ...prevExisting,
              ...(!hasNonEmptyText(prevExisting.originalName) &&
              hasNonEmptyText(anime.originalName)
                ? { originalName: anime.originalName }
                : {}),
              ...(mergeUniqueStrings(prevExisting.aliases, anime.aliases) !== undefined
                ? { aliases: mergeUniqueStrings(prevExisting.aliases, anime.aliases) }
                : {}),
              ...(!hasNonEmptyText(prevExisting.coverUrl) && hasNonEmptyText(anime.coverUrl)
                ? { coverUrl: anime.coverUrl }
                : {}),
              ...(prevExisting.coverFit === undefined && anime.coverFit !== undefined
                ? { coverFit: anime.coverFit }
                : {}),
              ...(prevExisting.bangumiId === undefined && anime.bangumiId !== undefined
                ? { bangumiId: anime.bangumiId }
                : {}),
              ...(prevExisting.year === undefined && anime.year !== undefined
                ? { year: anime.year }
                : {}),
              ...(!hasNonEmptyText(prevExisting.note) && hasNonEmptyText(anime.note)
                ? { note: anime.note }
                : {}),
              ...(mergeUniqueStrings(prevExisting.tags, anime.tags) !== undefined
                ? { tags: mergeUniqueStrings(prevExisting.tags, anime.tags) }
                : {}),
              ...(prevExisting.mediaFormat === undefined && anime.mediaFormat !== undefined
                ? { mediaFormat: anime.mediaFormat }
                : {}),
              ...(!hasNonEmptyText(prevExisting.customBadge) && hasNonEmptyText(anime.customBadge)
                ? { customBadge: anime.customBadge }
                : {}),
              ...(!hasNonEmptyText(prevExisting.seriesKey) && hasNonEmptyText(anime.seriesKey)
                ? { seriesKey: anime.seriesKey }
                : {}),
            }
          : {
              id: resolvedId,
              kind: 'anime',
              name: trimmedName,
              ...(anime.originalName !== undefined ? { originalName: anime.originalName } : {}),
              ...(anime.aliases !== undefined ? { aliases: anime.aliases } : {}),
              ...(anime.coverUrl !== undefined ? { coverUrl: anime.coverUrl } : {}),
              ...(anime.coverFit !== undefined ? { coverFit: anime.coverFit } : {}),
              ...(anime.bangumiId !== undefined ? { bangumiId: anime.bangumiId } : {}),
              ...(anime.year !== undefined ? { year: anime.year } : {}),
              ...(anime.note !== undefined ? { note: anime.note } : {}),
              ...(anime.tags !== undefined ? { tags: anime.tags } : {}),
              ...(anime.mediaFormat !== undefined ? { mediaFormat: anime.mediaFormat } : {}),
              ...(anime.customBadge !== undefined ? { customBadge: anime.customBadge } : {}),
              ...(anime.seriesKey !== undefined ? { seriesKey: anime.seriesKey } : {}),
            };

        const nextCatalog = {
          ...prev.catalog,
          anime: {
            ...prev.catalog.anime,
            [resolvedId]: nextEntity,
          },
        };

        if (target.kind === 'tier') {
          const hasTier = prev.animeTierWall.tiers.some((group) => group.id === target.tierId);
          if (!hasTier) {
            return { ...prev, catalog: nextCatalog };
          }
          const nextTiers = prev.animeTierWall.tiers.map((group) => {
            if (group.id !== target.tierId) return group;
            if (group.entries.some((entry) => entry.animeId === resolvedId)) return group;
            return {
              ...group,
              entries: [
                ...group.entries,
                {
                  animeId: resolvedId,
                  ...(target.remark !== undefined ? { remark: target.remark } : {}),
                  ...(target.review !== undefined ? { review: target.review } : {}),
                },
              ],
            };
          });
          return {
            ...prev,
            catalog: nextCatalog,
            animeTierWall: {
              ...prev.animeTierWall,
              tiers: nextTiers,
            },
          };
        }

        if (target.kind === 'plan') {
          const already = prev.watchStatus.planToWatch.some((e) => e.animeId === resolvedId);
          return {
            ...prev,
            catalog: nextCatalog,
            watchStatus: {
              ...prev.watchStatus,
              planToWatch: already
                ? prev.watchStatus.planToWatch
                : [
                    ...prev.watchStatus.planToWatch,
                    {
                      animeId: resolvedId,
                      ...(target.priority !== undefined ? { priority: target.priority } : {}),
                      ...(target.note !== undefined ? { note: target.note } : {}),
                    },
                  ],
            },
          };
        }

        const alreadyWatching = prev.watchStatus.watching.some((e) => e.animeId === resolvedId);
        return {
          ...prev,
          catalog: nextCatalog,
          watchStatus: {
            ...prev.watchStatus,
            watching: alreadyWatching
              ? prev.watchStatus.watching
              : [
                  ...prev.watchStatus.watching,
                  {
                    animeId: resolvedId,
                    ...(target.progress !== undefined ? { progress: target.progress } : {}),
                    ...(target.note !== undefined ? { note: target.note } : {}),
                    ...(target.airingDay !== undefined ? { airingDay: target.airingDay } : {}),
                    ...(target.airingTime !== undefined ? { airingTime: target.airingTime } : {}),
                  },
                ],
          },
        };
      });

      return resolvedId;
    },
    [updateData],
  );

  const setAnimeTierWallConfig = useCallback(
    (updater: AnimeTierWallConfig | ((prev: AnimeTierWallConfig) => AnimeTierWallConfig)) => {
      updateData((prev) => ({
        ...prev,
        animeTierWall: typeof updater === 'function' ? updater(prev.animeTierWall) : updater,
      }));
    },
    [updateData],
  );

  const setCharacterWallConfig = useCallback(
    (updater: CharacterWallConfig | ((prev: CharacterWallConfig) => CharacterWallConfig)) => {
      updateData((prev) => ({
        ...prev,
        characterWall: typeof updater === 'function' ? updater(prev.characterWall) : updater,
      }));
    },
    [updateData],
  );

  const moveAnimeEntry = useCallback(
    (animeId: string, fromTierId: string, toTierId: string, toIndex?: number) => {
      updateData((prev) => {
        const fromTier = prev.animeTierWall.tiers.find((tier) => tier.id === fromTierId);
        const toTier = prev.animeTierWall.tiers.find((tier) => tier.id === toTierId);
        if (!fromTier || !toTier) return prev;

        const sourceIndex = fromTier.entries.findIndex((entry) => entry.animeId === animeId);
        if (sourceIndex === -1) return prev;

        const movedEntry: AnimeTierEntry = { ...fromTier.entries[sourceIndex] };
        const nextFromEntries = [...fromTier.entries];
        nextFromEntries.splice(sourceIndex, 1);

        if (fromTierId === toTierId) {
          const insertAt =
            toIndex === undefined
              ? nextFromEntries.length
              : Math.max(0, Math.min(nextFromEntries.length, Math.trunc(toIndex)));
          nextFromEntries.splice(insertAt, 0, movedEntry);

          return {
            ...prev,
            animeTierWall: {
              ...prev.animeTierWall,
              tiers: prev.animeTierWall.tiers.map((tier) =>
                tier.id === fromTierId ? { ...tier, entries: nextFromEntries } : tier,
              ),
            },
          };
        }

        const cleanToEntries = toTier.entries.filter((entry) => entry.animeId !== animeId);
        const insertAt =
          toIndex === undefined
            ? cleanToEntries.length
            : Math.max(0, Math.min(cleanToEntries.length, Math.trunc(toIndex)));
        const nextToEntries = [...cleanToEntries];
        nextToEntries.splice(insertAt, 0, movedEntry);

        return {
          ...prev,
          animeTierWall: {
            ...prev.animeTierWall,
            tiers: prev.animeTierWall.tiers.map((tier) => {
              if (tier.id === fromTierId) return { ...tier, entries: nextFromEntries };
              if (tier.id === toTierId) return { ...tier, entries: nextToEntries };
              return tier;
            }),
          },
        };
      });
    },
    [updateData],
  );

  const moveCharacterEntry = useCallback(
    (characterId: string, fromSectionId: string, toSectionId: string, toIndex?: number) => {
      updateData((prev) => {
        const fromSection = prev.characterWall.sections.find(
          (section) => section.id === fromSectionId,
        );
        const toSection = prev.characterWall.sections.find(
          (section) => section.id === toSectionId,
        );
        if (!fromSection || !toSection) return prev;

        const sourceIndex = fromSection.entries.findIndex(
          (entry) => entry.characterId === characterId,
        );
        if (sourceIndex === -1) return prev;

        const movedEntry = { ...fromSection.entries[sourceIndex] };
        const nextFromEntries = [...fromSection.entries];
        nextFromEntries.splice(sourceIndex, 1);

        if (fromSectionId === toSectionId) {
          const insertAt =
            toIndex === undefined
              ? nextFromEntries.length
              : Math.max(0, Math.min(nextFromEntries.length, Math.trunc(toIndex)));
          nextFromEntries.splice(insertAt, 0, movedEntry);

          return {
            ...prev,
            characterWall: {
              ...prev.characterWall,
              sections: prev.characterWall.sections.map((section) =>
                section.id === fromSectionId ? { ...section, entries: nextFromEntries } : section,
              ),
            },
          };
        }

        const cleanToEntries = toSection.entries.filter(
          (entry) => entry.characterId !== characterId,
        );
        const insertAt =
          toIndex === undefined
            ? cleanToEntries.length
            : Math.max(0, Math.min(cleanToEntries.length, Math.trunc(toIndex)));
        const nextToEntries = [...cleanToEntries];
        nextToEntries.splice(insertAt, 0, movedEntry);

        return {
          ...prev,
          characterWall: {
            ...prev.characterWall,
            sections: prev.characterWall.sections.map((section) => {
              if (section.id === fromSectionId) return { ...section, entries: nextFromEntries };
              if (section.id === toSectionId) return { ...section, entries: nextToEntries };
              return section;
            }),
          },
        };
      });
    },
    [updateData],
  );

  const updateGuestbookConfig = useCallback(
    (updater: Partial<GuestbookConfig> | ((prev: GuestbookConfig) => GuestbookConfig)) => {
      updateData((prev) => {
        const base: GuestbookConfig = prev.guestbook ?? { ...DEFAULT_GUESTBOOK };
        const next: GuestbookConfig =
          typeof updater === 'function' ? updater(base) : { ...base, ...updater };
        return {
          ...prev,
          guestbook: next,
        };
      });
    },
    [updateData],
  );

  const updateBgmConfig = useCallback(
    (updater: Partial<BgmConfig> | ((prev: BgmConfig) => BgmConfig)) => {
      updateData((prev) => {
        const base: BgmConfig = prev.bgm ?? { ...DEFAULT_BGM, tracks: [] };
        const next: BgmConfig =
          typeof updater === 'function' ? updater(base) : { ...base, ...updater };
        return {
          ...prev,
          bgm: next,
        };
      });
    },
    [updateData],
  );

  const updateProfileQuotes = useCallback(
    (quotes: string[]) => {
      updateData((prev) => ({
        ...prev,
        profile: {
          ...prev.profile,
          avatarQuotes: quotes,
        },
      }));
    },
    [updateData],
  );

  const updateAnnualWatchLogs = useCallback(
    (logs: AnnualWatchLogEntry[]) => {
      updateData((prev) => ({
        ...prev,
        annualWatchLogs: logs,
      }));
    },
    [updateData],
  );

  const value = useMemo<AppStoreContextValue>(
    () => ({
      ...state,
      setEditMode,
      toggleEditMode,
      updateData,
      discardDraft,
      importData,
      loadDemoData,
      markPublished,
      archiveWatchingToTier,
      updateAnimeEntity,
      updateCharacterEntity,
      updateWatchingEntry,
      addAnimeToTierOrPlan,
      setAnimeTierWallConfig,
      setCharacterWallConfig,
      moveAnimeEntry,
      moveCharacterEntry,
      updateGuestbookConfig,
      updateBgmConfig,
      updateProfileQuotes,
      updateAnnualWatchLogs,
    }),
    [
      state,
      setEditMode,
      toggleEditMode,
      updateData,
      discardDraft,
      importData,
      loadDemoData,
      markPublished,
      archiveWatchingToTier,
      updateAnimeEntity,
      updateCharacterEntity,
      updateWatchingEntry,
      addAnimeToTierOrPlan,
      setAnimeTierWallConfig,
      setCharacterWallConfig,
      moveAnimeEntry,
      moveCharacterEntry,
      updateGuestbookConfig,
      updateBgmConfig,
      updateProfileQuotes,
      updateAnnualWatchLogs,
    ],
  );

  return <AppStoreContext.Provider value={value}>{children}</AppStoreContext.Provider>;
}

export function useOptionalImageProxyPrefix(): string | undefined {
  return useContext(AppStoreContext)?.data.meta.imageProxyPrefix;
}

export function useAppStore(): AppStoreContextValue {
  const ctx = useContext(AppStoreContext);
  if (!ctx) {
    throw new Error('useAppStore 必须在 <AppProvider> 内部调用');
  }
  return ctx;
}
