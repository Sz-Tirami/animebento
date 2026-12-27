import { Suspense, lazy, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Check, ChevronDown, ChevronUp, ImageOff, Loader2, Plus, Save, Sparkles, X } from 'lucide-react';
import type { AnimeMediaFormat, CoverFitMode } from '../../types/schema';
import { COMMON_ANIME_TAGS } from '../../data/defaults';
import {
  fetchCharacterSubjects,
  matchCatalogAnimeBySubject,
  searchBangumi,
  type BangumiCharacterSubject,
} from '../../services/bangumi';
import { useAppStore } from '../../store/useAppStore';
import { CoverImage } from '../common/CoverImage';
import type { BangumiSelectPayload } from './BangumiSearchPicker';

const LazyBangumiSearchPicker = lazy(() =>
  import('./BangumiSearchPicker').then((m) => ({ default: m.BangumiSearchPicker })),
);

const MAX_TAGS = 20;
const FEEDBACK_TIMEOUT_MS = 3000;

const COVER_FIT_OPTIONS: readonly { value: CoverFitMode; label: string; hint: string }[] = [
  { value: 'cover-top', label: '保头裁切', hint: '适合人物立绘' },
  { value: 'cover-center', label: '居中裁切', hint: '适合海报封面' },
  { value: 'contain', label: '完整留白', hint: '保留整张原图' },
] as const;

const MEDIA_FORMAT_OPTIONS: readonly { value: '' | AnimeMediaFormat; label: string }[] = [
  { value: '', label: '未指定' },
  { value: 'TV', label: 'TV' },
  { value: '剧场版', label: '剧场版' },
  { value: 'OVA', label: 'OVA' },
  { value: '漫画', label: '漫画' },
  { value: '系列', label: '系列' },
] as const;

export interface AnimeQuickEditSavedInfo {
  targetTierId: string;
  remark?: string;
  review?: string;
}

export interface CharacterQuickEditSavedInfo {
  targetSectionId: string;
  comment?: string;
}

export type EntityQuickEditFormProps =
  | {
      mode: 'anime';
      animeId: string;
      currentTierId: string;
      initialRemark?: string;
      initialReview?: string;
      onSaved?: (info: AnimeQuickEditSavedInfo) => void;
      onCancel?: () => void;
    }
  | {
      mode: 'character';
      characterId: string;
      currentSectionId: string;
      initialComment?: string;
      onSaved?: (info: CharacterQuickEditSavedInfo) => void;
      onCancel?: () => void;
    };

function parseCommaList(raw: string, maxItems?: number): string[] {
  const parts = raw
    .split(/[,，]+/)
    .map((part) => part.trim())
    .filter(Boolean);
  const deduped: string[] = [];
  for (const item of parts) {
    if (!deduped.includes(item)) {
      deduped.push(item);
      if (maxItems !== undefined && deduped.length >= maxItems) break;
    }
  }
  return deduped;
}

function parseOptionalYear(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const parsed = Number.parseInt(trimmed, 10);
  if (Number.isNaN(parsed) || parsed < 1900 || parsed > 2100) return undefined;
  return parsed;
}

export function EntityQuickEditForm(props: EntityQuickEditFormProps) {
  const {
    data,
    updateAnimeEntity,
    updateCharacterEntity,
    setAnimeTierWallConfig,
    setCharacterWallConfig,
  } = useAppStore();

  const entityId = props.mode === 'anime' ? props.animeId : props.characterId;
  const animeEntity = props.mode === 'anime' ? data.catalog.anime[props.animeId] : undefined;
  const characterEntity =
    props.mode === 'character' ? data.catalog.characters[props.characterId] : undefined;

  const initialName = props.mode === 'anime' ? (animeEntity?.name ?? '') : (characterEntity?.name ?? '');
  const initialOriginalName =
    props.mode === 'anime'
      ? (animeEntity?.originalName ?? '')
      : (characterEntity?.originalName ?? '');
  const initialYear =
    props.mode === 'anime'
      ? animeEntity?.year !== undefined
        ? String(animeEntity.year)
        : ''
      : characterEntity?.year !== undefined
        ? String(characterEntity.year)
        : '';
  const initialCoverUrl =
    props.mode === 'anime' ? (animeEntity?.coverUrl ?? '') : (characterEntity?.coverUrl ?? '');
  const initialBangumiId =
    props.mode === 'anime' ? animeEntity?.bangumiId : characterEntity?.bangumiId;
  const initialCoverFit: CoverFitMode =
    props.mode === 'anime'
      ? (animeEntity?.coverFit ?? 'cover-center')
      : (characterEntity?.coverFit ?? 'cover-top');

  const [name, setName] = useState(initialName);
  const [originalName, setOriginalName] = useState(initialOriginalName);
  const [year, setYear] = useState(initialYear);
  const [coverUrl, setCoverUrl] = useState(initialCoverUrl);
  const [bangumiId, setBangumiId] = useState<number | undefined>(initialBangumiId);
  const [coverFit, setCoverFit] = useState<CoverFitMode>(initialCoverFit);
  const [showCoverPicker, setShowCoverPicker] = useState(false);

  // 番剧专属字段
  const [aliasesInput, setAliasesInput] = useState(
    props.mode === 'anime' ? (animeEntity?.aliases?.join(', ') ?? '') : '',
  );
  const [targetTierId, setTargetTierId] = useState(
    props.mode === 'anime' ? props.currentTierId : '',
  );
  const [remark, setRemark] = useState(props.mode === 'anime' ? (props.initialRemark ?? '') : '');
  const [review, setReview] = useState(props.mode === 'anime' ? (props.initialReview ?? '') : '');
  const [tags, setTags] = useState<string[]>(
    props.mode === 'anime' ? [...(animeEntity?.tags ?? [])] : [],
  );
  const [tagDraft, setTagDraft] = useState('');
  const [mediaFormat, setMediaFormat] = useState<'' | AnimeMediaFormat>(
    props.mode === 'anime' ? (animeEntity?.mediaFormat ?? '') : '',
  );
  const [customBadge, setCustomBadge] = useState(
    props.mode === 'anime' ? (animeEntity?.customBadge ?? '') : '',
  );
  const [seriesKey, setSeriesKey] = useState(
    props.mode === 'anime' ? (animeEntity?.seriesKey ?? '') : '',
  );

  // 角色专属字段
  const [sourceWork, setSourceWork] = useState(
    props.mode === 'character' ? (characterEntity?.sourceWork ?? '') : '',
  );
  const [sourceAnimeId, setSourceAnimeId] = useState<string | undefined>(
    props.mode === 'character' ? characterEntity?.sourceAnimeId : undefined,
  );
  const [targetSectionId, setTargetSectionId] = useState(
    props.mode === 'character' ? props.currentSectionId : '',
  );
  const [comment, setComment] = useState(
    props.mode === 'character' ? (props.initialComment ?? '') : '',
  );
  const [subjectCandidates, setSubjectCandidates] = useState<BangumiCharacterSubject[]>([]);
  const [detectingSource, setDetectingSource] = useState(false);
  const [detectError, setDetectError] = useState<string | null>(null);
  const [detectFetched, setDetectFetched] = useState(false);
  const [prevEntityId, setPrevEntityId] = useState(entityId);

  if (entityId !== prevEntityId) {
    setPrevEntityId(entityId);
    setSubjectCandidates([]);
    setDetectingSource(false);
    setDetectError(null);
    setDetectFetched(false);
  }

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [savedFeedback, setSavedFeedback] = useState<string | null>(null);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sourceAbortRef = useRef<AbortController | null>(null);
  const isMountedRef = useRef(true);

  const abortSourceDetect = () => {
    if (sourceAbortRef.current) {
      sourceAbortRef.current.abort();
      sourceAbortRef.current = null;
    }
  };

  // 切换条目或卸载时清理定时器与在途出处检测请求
  useEffect(() => {
    isMountedRef.current = true;
    abortSourceDetect();
    return () => {
      isMountedRef.current = false;
      abortSourceDetect();
      if (feedbackTimerRef.current !== null) {
        clearTimeout(feedbackTimerRef.current);
        feedbackTimerRef.current = null;
      }
    };
  }, [entityId]);

  const showSavedFeedback = (message: string) => {
    if (feedbackTimerRef.current !== null) {
      clearTimeout(feedbackTimerRef.current);
    }
    setSavedFeedback(message);
    feedbackTimerRef.current = setTimeout(() => {
      setSavedFeedback(null);
      feedbackTimerRef.current = null;
    }, FEEDBACK_TIMEOUT_MS);
  };

  const quickTagOptions = useMemo(() => {
    const merged = [...COMMON_ANIME_TAGS];
    for (const tag of tags) {
      if (!merged.includes(tag)) merged.push(tag);
    }
    return merged;
  }, [tags]);

  const handleToggleTag = (tag: string) => {
    setTags((prev) => {
      if (prev.includes(tag)) {
        return prev.filter((item) => item !== tag);
      }
      if (prev.length >= MAX_TAGS) return prev;
      return [...prev, tag];
    });
  };

  const handleAddDraftTags = () => {
    const parsed = parseCommaList(tagDraft);
    if (parsed.length === 0) return;
    setTags((prev) => {
      const next = [...prev];
      for (const item of parsed) {
        if (!next.includes(item) && next.length < MAX_TAGS) {
          next.push(item);
        }
      }
      return next;
    });
    setTagDraft('');
  };

  const handleTagDraftKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      handleAddDraftTags();
    }
  };

  const handleCoverSelect = (payload: BangumiSelectPayload) => {
    setCoverUrl(payload.coverUrl);
    if (payload.bangumiId !== undefined) {
      setBangumiId(payload.bangumiId);
      if (props.mode === 'character') {
        abortSourceDetect();
        setSubjectCandidates([]);
        setDetectError(null);
        setDetectFetched(false);
        setDetectingSource(false);
      }
    }
    if (!originalName.trim() && payload.originalName) {
      setOriginalName(payload.originalName);
    }
    if (!year.trim() && payload.year !== undefined) {
      setYear(String(payload.year));
    }
    if (!name.trim() && payload.name) {
      setName(payload.name);
    }
    setShowCoverPicker(false);
  };

  const handleDetectSource = () => {
    if (props.mode !== 'character') return;
    const trimmedName = name.trim();
    if ((!bangumiId || bangumiId <= 0) && !trimmedName) return;
    abortSourceDetect();
    const controller = new AbortController();
    sourceAbortRef.current = controller;
    setDetectingSource(true);
    setDetectError(null);

    void (async () => {
      try {
        let resolvedId = bangumiId && bangumiId > 0 ? bangumiId : undefined;
        if (!resolvedId) {
          const hits = await searchBangumi('character', trimmedName, controller.signal);
          if (controller.signal.aborted || !isMountedRef.current) return;
          resolvedId = hits[0]?.bangumiId;
          if (resolvedId && resolvedId > 0) setBangumiId(resolvedId);
        }
        if (!resolvedId) {
          if (sourceAbortRef.current === controller) sourceAbortRef.current = null;
          setSubjectCandidates([]);
          setDetectFetched(true);
          setDetectingSource(false);
          return;
        }
        const subjects = await fetchCharacterSubjects(resolvedId, controller.signal);
        if (controller.signal.aborted || !isMountedRef.current) return;
        if (sourceAbortRef.current === controller) sourceAbortRef.current = null;
        setSubjectCandidates(subjects.slice(0, 6));
        setDetectFetched(true);
        setDetectingSource(false);
      } catch (err) {
        if (
          controller.signal.aborted ||
          !isMountedRef.current ||
          (err instanceof Error && err.name === 'AbortError')
        ) {
          return;
        }
        if (sourceAbortRef.current === controller) sourceAbortRef.current = null;
        setSubjectCandidates([]);
        setDetectFetched(true);
        setDetectingSource(false);
        setDetectError(err instanceof Error ? err.message : '检测出处失败');
      }
    })();
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setErrorMessage('名称不能为空');
      return;
    }

    const parsedYear = parseOptionalYear(year);
    if (year.trim() && parsedYear === undefined) {
      setErrorMessage('年份请输入 1900–2100 之间的整数');
      return;
    }

    setErrorMessage(null);
    const trimmedOriginalName = originalName.trim();
    const trimmedCoverUrl = coverUrl.trim();

    if (props.mode === 'anime') {
      const parsedAliases = parseCommaList(aliasesInput);
      const pendingTags = parseCommaList(tagDraft);
      const finalTags = [...tags];
      for (const item of pendingTags) {
        if (!finalTags.includes(item) && finalTags.length < MAX_TAGS) {
          finalTags.push(item);
        }
      }
      if (pendingTags.length > 0) {
        setTags(finalTags);
        setTagDraft('');
      }

      const trimmedCustomBadge = Array.from(customBadge.trim()).slice(0, 16).join('');
      const trimmedSeriesKey = seriesKey.trim();
      const trimmedRemark = remark.trim();
      const trimmedReview = review.trim();

      updateAnimeEntity(props.animeId, {
        name: trimmedName,
        originalName: trimmedOriginalName || undefined,
        aliases: parsedAliases.length > 0 ? parsedAliases : undefined,
        year: parsedYear,
        coverUrl: trimmedCoverUrl || undefined,
        bangumiId,
        coverFit,
        tags: finalTags.length > 0 ? finalTags : undefined,
        mediaFormat: mediaFormat || undefined,
        customBadge: trimmedCustomBadge || undefined,
        seriesKey: trimmedSeriesKey || undefined,
      });

      const resolvedTierId = targetTierId || props.currentTierId;
      setAnimeTierWallConfig((prev) => {
        const hasTarget = prev.tiers.some((tier) => tier.id === resolvedTierId);
        if (!hasTarget) return prev;

        const nextEntry = {
          animeId: props.animeId,
          ...(trimmedRemark ? { remark: trimmedRemark } : {}),
          ...(trimmedReview ? { review: trimmedReview } : {}),
        };

        if (resolvedTierId === props.currentTierId) {
          return {
            ...prev,
            tiers: prev.tiers.map((tier) => {
              if (tier.id !== resolvedTierId) return tier;
              const exists = tier.entries.some((entry) => entry.animeId === props.animeId);
              if (!exists) {
                return { ...tier, entries: [...tier.entries, nextEntry] };
              }
              return {
                ...tier,
                entries: tier.entries.map((entry) =>
                  entry.animeId === props.animeId ? nextEntry : entry,
                ),
              };
            }),
          };
        }

        return {
          ...prev,
          tiers: prev.tiers.map((tier) => {
            const withoutCurrent = tier.entries.filter((entry) => entry.animeId !== props.animeId);
            if (tier.id === resolvedTierId) {
              return {
                ...tier,
                entries: [...withoutCurrent, nextEntry],
              };
            }
            return {
              ...tier,
              entries: withoutCurrent,
            };
          }),
        };
      });

      showSavedFeedback('已保存番剧修改');
      props.onSaved?.({
        targetTierId: resolvedTierId,
        remark: trimmedRemark || undefined,
        review: trimmedReview || undefined,
      });
      return;
    }

    // 角色模式保存
    const trimmedSourceWork = sourceWork.trim();
    const trimmedComment = comment.trim();
    updateCharacterEntity(props.characterId, {
      name: trimmedName,
      originalName: trimmedOriginalName || undefined,
      sourceWork: trimmedSourceWork || undefined,
      sourceAnimeId: trimmedSourceWork ? sourceAnimeId : undefined,
      year: parsedYear,
      coverUrl: trimmedCoverUrl || undefined,
      bangumiId,
      coverFit,
    });

    const resolvedSectionId = targetSectionId || props.currentSectionId;
    setCharacterWallConfig((prev) => {
      const hasTarget = prev.sections.some((section) => section.id === resolvedSectionId);
      if (!hasTarget) return prev;

      const nextEntry = {
        characterId: props.characterId,
        ...(trimmedComment ? { comment: trimmedComment } : {}),
      };

      if (resolvedSectionId === props.currentSectionId) {
        return {
          ...prev,
          sections: prev.sections.map((section) => {
            if (section.id !== resolvedSectionId) return section;
            const exists = section.entries.some(
              (entry) => entry.characterId === props.characterId,
            );
            if (!exists) {
              return { ...section, entries: [...section.entries, nextEntry] };
            }
            return {
              ...section,
              entries: section.entries.map((entry) =>
                entry.characterId === props.characterId ? nextEntry : entry,
              ),
            };
          }),
        };
      }

      return {
        ...prev,
        sections: prev.sections.map((section) => {
          const withoutCurrent = section.entries.filter(
            (entry) => entry.characterId !== props.characterId,
          );
          if (section.id === resolvedSectionId) {
            return {
              ...section,
              entries: [...withoutCurrent, nextEntry],
            };
          }
          return {
            ...section,
            entries: withoutCurrent,
          };
        }),
      };
    });

    showSavedFeedback('已保存角色修改');
    props.onSaved?.({
      targetSectionId: resolvedSectionId,
      comment: trimmedComment || undefined,
    });
  };

  const inputClassName =
    'w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-hover)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none transition-colors focus:border-[var(--accent)]';

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-4"
      data-testid={`entity-quick-edit-${props.mode}`}
      data-entity-id={entityId}
    >
      {/* 封面预览与更换入口 */}
      <div
        className="flex flex-wrap items-center gap-3 rounded-2xl border p-3"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface)',
        }}
      >
        <CoverImage
          src={coverUrl || undefined}
          alt={name || '封面预览'}
          title={name || '封面预览'}
          width={200}
          coverFit={coverFit}
          aspectRatio="3 / 4"
          showTitleOnFallback={false}
          className="w-16 shrink-0 shadow-xs"
        />
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowCoverPicker((prev) => !prev)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full border px-3 py-1 text-xs font-semibold transition-colors hover:opacity-90"
              style={{
                borderColor: 'var(--accent)',
                color: 'var(--accent)',
              }}
            >
              {showCoverPicker ? (
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{showCoverPicker ? '收起封面选择器' : '更换封面（Bangumi / 外链 / 上传）'}</span>
            </button>
            {coverUrl && (
              <button
                type="button"
                onClick={() => setCoverUrl('')}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors hover:opacity-85"
                style={{
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                <ImageOff className="h-3 w-3" aria-hidden="true" />
                <span>移除封面</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="封面裁切方式">
            <span className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
              裁切：
            </span>
            {COVER_FIT_OPTIONS.map((option) => {
              const active = coverFit === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setCoverFit(option.value)}
                  aria-pressed={active}
                  title={option.hint}
                  className="cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-all"
                  style={{
                    borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                    backgroundColor: active ? 'var(--accent)' : 'transparent',
                    color: active ? '#ffffff' : 'var(--text-secondary)',
                  }}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {showCoverPicker && (
        <Suspense
          fallback={
            <div className="py-4 text-center text-xs" style={{ color: 'var(--text-secondary)' }}>
              加载封面选择器...
            </div>
          }
        >
          <LazyBangumiSearchPicker
            kind={props.mode === 'anime' ? 'anime' : 'character'}
            initialKeyword={name}
            currentCoverUrl={coverUrl}
            onSelect={handleCoverSelect}
          />
        </Suspense>
      )}

      {/* 基础字段 */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="space-y-1">
          <span className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
            名称 *
          </span>
          <input
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            aria-label="名称"
            className={inputClassName}
            required
          />
        </label>

        <label className="space-y-1">
          <span className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
            原名
          </span>
          <input
            type="text"
            value={originalName}
            onChange={(event) => setOriginalName(event.target.value)}
            aria-label="原名"
            placeholder="日文 / 英文原名"
            className={inputClassName}
          />
        </label>

        {props.mode === 'anime' ? (
          <>
            <label className="space-y-1">
              <span className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                别名（逗号分隔）
              </span>
              <input
                type="text"
                value={aliasesInput}
                onChange={(event) => setAliasesInput(event.target.value)}
                aria-label="别名"
                placeholder="如：芙莉莲, frieren"
                className={inputClassName}
              />
            </label>

            <label className="space-y-1">
              <span className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                年份
              </span>
              <input
                type="number"
                min={1900}
                max={2100}
                value={year}
                onChange={(event) => setYear(event.target.value)}
                aria-label="年份"
                placeholder="如：2023"
                className={inputClassName}
              />
            </label>

            <label className="space-y-1">
              <span className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                所在档位
              </span>
              <select
                value={targetTierId}
                onChange={(event) => setTargetTierId(event.target.value)}
                aria-label="所在档位"
                className={inputClassName}
              >
                {data.animeTierWall.tiers.map((tier) => (
                  <option key={tier.id} value={tier.id}>
                    {tier.subtitle ? `${tier.label} · ${tier.subtitle}` : tier.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                作品形态
              </span>
              <select
                value={mediaFormat}
                onChange={(event) =>
                  setMediaFormat(event.target.value as '' | AnimeMediaFormat)
                }
                aria-label="作品形态"
                className={inputClassName}
              >
                {MEDIA_FORMAT_OPTIONS.map((option) => (
                  <option key={option.value || 'none'} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                自定义角标（优先于形态）
              </span>
              <input
                type="text"
                maxLength={16}
                value={customBadge}
                onChange={(event) => setCustomBadge(event.target.value)}
                aria-label="自定义角标"
                placeholder="如：镇站神作 / 必看"
                className={inputClassName}
              />
            </label>

            <label className="space-y-1">
              <span className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                同系列标识（seriesKey）
              </span>
              <input
                type="text"
                value={seriesKey}
                onChange={(event) => setSeriesKey(event.target.value)}
                aria-label="同系列标识"
                placeholder="如：物语系列 / 赛马娘"
                className={inputClassName}
              />
            </label>
          </>
        ) : (
          <>
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                  出处作品
                </span>
                <button
                  type="button"
                  onClick={handleDetectSource}
                  disabled={detectingSource || ((!bangumiId || bangumiId <= 0) && !name.trim())}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold transition-opacity hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-45"
                  style={{ borderColor: 'var(--accent)', color: 'var(--accent)' }}
                >
                  {detectingSource ? (
                    <Loader2 className="h-2.5 w-2.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                  )}
                  <span>{detectingSource ? '检测中...' : '检测出处作品'}</span>
                </button>
              </div>
              <input
                type="text"
                value={sourceWork}
                onChange={(event) => {
                  setSourceWork(event.target.value);
                  setSourceAnimeId(undefined);
                }}
                aria-label="出处作品"
                placeholder="如：葬送的芙莉莲"
                className={inputClassName}
              />
            </div>

            <label className="space-y-1">
              <span className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                年份
              </span>
              <input
                type="number"
                min={1900}
                max={2100}
                value={year}
                onChange={(event) => setYear(event.target.value)}
                aria-label="年份"
                placeholder="如：2023"
                className={inputClassName}
              />
            </label>

            {(detectError || detectFetched) && (
              <div className="space-y-1.5 sm:col-span-2">
                {detectError ? (
                  <p className="text-[11px] text-rose-500">{detectError}</p>
                ) : subjectCandidates.length === 0 ? (
                  <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                    未检测到关联出处作品
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="出处作品候选">
                    {subjectCandidates.map((sub) => {
                      const matchedId = matchCatalogAnimeBySubject(data.catalog.anime, sub);
                      const typeLabel =
                        sub.type === 2
                          ? '动画'
                          : sub.type === 4
                            ? '游戏'
                            : sub.type === 1
                              ? '书籍'
                              : '其他';
                      const active = sourceWork.trim() === sub.name;
                      return (
                        <button
                          key={sub.bangumiId}
                          type="button"
                          onClick={() => {
                            setSourceWork(sub.name);
                            setSourceAnimeId(matchedId);
                          }}
                          title={matchedId ? '命中站内番剧库，保存时将自动关联' : undefined}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-all"
                          style={{
                            borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                            backgroundColor: active ? 'var(--accent)' : 'transparent',
                            color: active ? '#ffffff' : 'var(--text-primary)',
                          }}
                        >
                          <span className="opacity-70">
                            {sub.staff ? `${typeLabel}·${sub.staff}` : typeLabel}
                          </span>
                          <span>{sub.name}</span>
                          {matchedId && <span className="opacity-80">✓</span>}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <label className="space-y-1 sm:col-span-2">
              <span className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                所在分区
              </span>
              <select
                value={targetSectionId}
                onChange={(event) => setTargetSectionId(event.target.value)}
                aria-label="所在分区"
                className={inputClassName}
              >
                {data.characterWall.sections.map((section) => (
                  <option key={section.id} value={section.id}>
                    {section.label}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
      </div>

      {/* 番剧标签、备注与评价 */}
      {props.mode === 'anime' ? (
        <>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                题材标签（{tags.length}/{MAX_TAGS}）
              </span>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={tagDraft}
                onChange={(event) => setTagDraft(event.target.value)}
                onKeyDown={handleTagDraftKeyDown}
                aria-label="添加题材标签"
                placeholder="输入标签后回车或点击添加（支持逗号分隔）"
                className={inputClassName}
              />
              <button
                type="button"
                onClick={handleAddDraftTags}
                disabled={!tagDraft.trim() || tags.length >= MAX_TAGS}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-opacity hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-45"
                style={{
                  borderColor: 'var(--accent)',
                  color: 'var(--accent)',
                }}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>添加</span>
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="快捷标签点选">
              {quickTagOptions.map((tag) => {
                const selected = tags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => handleToggleTag(tag)}
                    aria-pressed={selected}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-all"
                    style={{
                      borderColor: selected ? 'var(--accent)' : 'var(--border-subtle)',
                      backgroundColor: selected ? 'var(--accent)' : 'transparent',
                      color: selected ? '#ffffff' : 'var(--text-secondary)',
                    }}
                  >
                    <span>{tag}</span>
                    {selected && <X className="h-2.5 w-2.5" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="block space-y-1">
            <span className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
              评价范围备注
            </span>
            <input
              type="text"
              value={remark}
              onChange={(event) => setRemark(event.target.value)}
              aria-label="评价范围备注"
              placeholder="如：动画第一季 / 前两季"
              className={inputClassName}
            />
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
              评分理由
            </span>
            <textarea
              rows={3}
              value={review}
              onChange={(event) => setReview(event.target.value)}
              aria-label="评分理由"
              placeholder="写下这部番打动你的地方..."
              className={inputClassName}
            />
          </label>
        </>
      ) : (
        <label className="block space-y-1">
          <span className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
            厨力短评
          </span>
          <textarea
            rows={3}
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            aria-label="厨力短评"
            placeholder="写下你喜欢这个角色的理由..."
            className={inputClassName}
          />
        </label>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-300"
        >
          {errorMessage}
        </div>
      )}

      {savedFeedback && (
        <div
          role="status"
          className="flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300"
        >
          <Check className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{savedFeedback}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
        {props.onCancel && (
          <button
            type="button"
            onClick={props.onCancel}
            className="cursor-pointer rounded-full border px-4 py-1.5 text-xs font-semibold transition-opacity hover:opacity-80"
            style={{
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            返回预览
          </button>
        )}
        <button
          type="submit"
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90"
          style={{ backgroundColor: 'var(--accent)' }}
        >
          <Save className="h-3.5 w-3.5" aria-hidden="true" />
          <span>保存修改</span>
        </button>
      </div>
    </form>
  );
}