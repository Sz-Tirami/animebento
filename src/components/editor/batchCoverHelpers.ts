import type { AnimeBentoData } from '../../types/schema';
import type {
  BatchCoverApplyPayload,
  BatchCoverEntitySnapshot,
  BatchCoverQueueItem,
} from './BatchCoverWizardModal';

/**
 * 收集 catalog 中所有缺失 coverUrl 的番剧 / 角色 / 声优实体，供批量补全向导使用。
 */
export function collectMissingCoverItems(data: AnimeBentoData): BatchCoverQueueItem[] {
  const items: BatchCoverQueueItem[] = [];

  for (const entity of Object.values(data.catalog.anime)) {
    if (!entity.coverUrl?.trim()) {
      items.push({
        kind: 'anime',
        id: entity.id,
        name: entity.name,
        originalName: entity.originalName,
      });
    }
  }
  for (const entity of Object.values(data.catalog.characters)) {
    if (!entity.coverUrl?.trim()) {
      items.push({
        kind: 'character',
        id: entity.id,
        name: entity.name,
        originalName: entity.originalName,
      });
    }
  }
  for (const entity of Object.values(data.catalog.voiceActors)) {
    if (!entity.coverUrl?.trim()) {
      items.push({
        kind: 'voiceActor',
        id: entity.id,
        name: entity.name,
        originalName: entity.originalName,
      });
    }
  }

  return items;
}

/**
 * 将批量补全向导选中的封面写回 catalog 对应实体。
 */
export function applyBatchCoverToData(
  prev: AnimeBentoData,
  payload: BatchCoverApplyPayload,
): AnimeBentoData {
  const nextCoverUrl = payload.coverUrl?.trim();

  if (payload.kind === 'anime') {
    const existing = prev.catalog.anime[payload.id];
    if (!existing) return prev;
    return {
      ...prev,
      catalog: {
        ...prev.catalog,
        anime: {
          ...prev.catalog.anime,
          [payload.id]: {
            ...existing,
            ...(nextCoverUrl ? { coverUrl: nextCoverUrl } : {}),
            ...(payload.bangumiId !== undefined ? { bangumiId: payload.bangumiId } : {}),
            ...(payload.originalName && !existing.originalName
              ? { originalName: payload.originalName }
              : {}),
            ...(payload.year !== undefined && existing.year === undefined
              ? { year: payload.year }
              : {}),
          },
        },
      },
    };
  }

  if (payload.kind === 'character') {
    const existing = prev.catalog.characters[payload.id];
    if (!existing) return prev;
    return {
      ...prev,
      catalog: {
        ...prev.catalog,
        characters: {
          ...prev.catalog.characters,
          [payload.id]: {
            ...existing,
            ...(nextCoverUrl ? { coverUrl: nextCoverUrl } : {}),
            ...(payload.bangumiId !== undefined ? { bangumiId: payload.bangumiId } : {}),
            ...(payload.originalName && !existing.originalName
              ? { originalName: payload.originalName }
              : {}),
          },
        },
      },
    };
  }

  const existing = prev.catalog.voiceActors[payload.id];
  if (!existing) return prev;
  return {
    ...prev,
    catalog: {
      ...prev.catalog,
      voiceActors: {
        ...prev.catalog.voiceActors,
        [payload.id]: {
          ...existing,
          ...(nextCoverUrl ? { coverUrl: nextCoverUrl } : {}),
          ...(payload.bangumiId !== undefined ? { bangumiId: payload.bangumiId } : {}),
          ...(payload.originalName && !existing.originalName
            ? { originalName: payload.originalName }
            : {}),
        },
      },
    },
  };
}

function restoreEntitySnapshotFields<
  T extends { coverUrl?: string; bangumiId?: number; originalName?: string; year?: number },
>(existing: T, snapshot: BatchCoverEntitySnapshot): T {
  const next = { ...existing };
  if (snapshot.coverUrl !== undefined) next.coverUrl = snapshot.coverUrl;
  else delete next.coverUrl;
  if (snapshot.bangumiId !== undefined) next.bangumiId = snapshot.bangumiId;
  else delete next.bangumiId;
  if (snapshot.originalName !== undefined) next.originalName = snapshot.originalName;
  else delete next.originalName;
  if (snapshot.year !== undefined) next.year = snapshot.year;
  else delete next.year;
  return next;
}

export function restoreEntitySnapshotInData(
  prev: AnimeBentoData,
  item: BatchCoverQueueItem,
  snapshot: BatchCoverEntitySnapshot,
): AnimeBentoData {
  if (item.kind === 'anime') {
    const existing = prev.catalog.anime[item.id];
    if (!existing) return prev;
    return {
      ...prev,
      catalog: {
        ...prev.catalog,
        anime: {
          ...prev.catalog.anime,
          [item.id]: restoreEntitySnapshotFields(existing, snapshot),
        },
      },
    };
  }

  if (item.kind === 'character') {
    const existing = prev.catalog.characters[item.id];
    if (!existing) return prev;
    return {
      ...prev,
      catalog: {
        ...prev.catalog,
        characters: {
          ...prev.catalog.characters,
          [item.id]: restoreEntitySnapshotFields(existing, snapshot),
        },
      },
    };
  }

  const existing = prev.catalog.voiceActors[item.id];
  if (!existing) return prev;
  return {
    ...prev,
    catalog: {
      ...prev.catalog,
      voiceActors: {
        ...prev.catalog.voiceActors,
        [item.id]: restoreEntitySnapshotFields(existing, snapshot),
      },
    },
  };
}
