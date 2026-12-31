import { describe, expect, it } from 'vitest';
import { createFallbackData } from '../src/data/defaults';
import {
  applyBatchCoverToData,
  collectMissingCoverItems,
  restoreEntitySnapshotInData,
} from '../src/components/editor/batchCoverHelpers';
import type { AnimeBentoData } from '../src/types/schema';

function createCatalogFixture(): AnimeBentoData {
  const base = createFallbackData();
  return {
    ...base,
    catalog: {
      anime: {
        'a-1': { id: 'a-1', kind: 'anime', name: '芙莉莲', originalName: '葬送のフリーレン', year: 2023 },
        'a-2': { id: 'a-2', kind: 'anime', name: '已有封面', coverUrl: 'https://example.com/a2.jpg' },
      },
      characters: {
        'c-1': { id: 'c-1', kind: 'character', name: '菲伦', coverUrl: '   ' },
      },
      voiceActors: {
        'v-1': { id: 'v-1', kind: 'voiceActor', name: '种崎敦美' },
      },
    },
  };
}

describe('batchCoverHelpers', () => {
  it('collects missing or whitespace-only covers across anime, characters, and voiceActors', () => {
    const items = collectMissingCoverItems(createCatalogFixture());
    expect(items).toEqual([
      { kind: 'anime', id: 'a-1', name: '芙莉莲', originalName: '葬送のフリーレン' },
      { kind: 'character', id: 'c-1', name: '菲伦', originalName: undefined },
      { kind: 'voiceActor', id: 'v-1', name: '种崎敦美', originalName: undefined },
    ]);
  });

  it('applies cover updates while preserving existing originalName/year and ignoring unknown IDs', () => {
    const fixture = createCatalogFixture();

    const updatedAnime = applyBatchCoverToData(fixture, {
      kind: 'anime',
      id: 'a-1',
      coverUrl: '  https://lain.bgm.tv/r/400/pic/cover/l/frieren.jpg  ',
      bangumiId: 400602,
      originalName: '应该被忽略的旧值',
      year: 1999,
    });
    expect(updatedAnime.catalog.anime['a-1']).toMatchObject({
      coverUrl: 'https://lain.bgm.tv/r/400/pic/cover/l/frieren.jpg',
      bangumiId: 400602,
      originalName: '葬送のフリーレン',
      year: 2023,
    });

    const updatedChar = applyBatchCoverToData(updatedAnime, {
      kind: 'character',
      id: 'c-1',
      coverUrl: 'covers/fern.webp',
      bangumiId: 12345,
      originalName: 'フェルン',
    });
    expect(updatedChar.catalog.characters['c-1']).toMatchObject({
      coverUrl: 'covers/fern.webp',
      bangumiId: 12345,
      originalName: 'フェルン',
    });

    const updatedVa = applyBatchCoverToData(updatedChar, {
      kind: 'voiceActor',
      id: 'v-1',
      coverUrl: 'covers/atsumi.webp',
      bangumiId: 54321,
      originalName: '種﨑敦美',
    });
    expect(updatedVa.catalog.voiceActors['v-1']).toMatchObject({
      coverUrl: 'covers/atsumi.webp',
      bangumiId: 54321,
      originalName: '種﨑敦美',
    });

    expect(
      applyBatchCoverToData(fixture, { kind: 'anime', id: 'missing', coverUrl: 'covers/x.webp' }),
    ).toBe(fixture);
  });

  it('restores entity snapshot fields cleanly including removing newly added optional fields', () => {
    const fixture = createCatalogFixture();
    const updated = applyBatchCoverToData(fixture, {
      kind: 'voiceActor',
      id: 'v-1',
      coverUrl: 'covers/new.webp',
      bangumiId: 777,
      originalName: '種﨑敦美',
    });

    const restored = restoreEntitySnapshotInData(
      updated,
      { kind: 'voiceActor', id: 'v-1', name: '种崎敦美' },
      {},
    );
    expect(restored.catalog.voiceActors['v-1'].coverUrl).toBeUndefined();
    expect(restored.catalog.voiceActors['v-1'].bangumiId).toBeUndefined();
    expect(restored.catalog.voiceActors['v-1'].originalName).toBeUndefined();

    const restoredMissing = restoreEntitySnapshotInData(
      restored,
      { kind: 'character', id: 'no-such-id', name: 'X' },
      { coverUrl: 'x' },
    );
    expect(restoredMissing).toBe(restored);
  });
});
