import { useState } from 'react';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  ImagePlus,
  Music,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  MODULE_META,
  type AnimeEntity,
  type BentoModuleId,
  type BgmTrack,
  type CharacterEntity,
  type MediaKind,
  type VoiceActorEntity,
} from '../../types/schema';
import { deterministicEntityId } from '../../data/migrate';
import { useAppStore } from '../../store/useAppStore';
import { isSafeMediaUrl } from '../../utils/imageCompress';
import { CoverImage } from '../common/CoverImage';
import { ModalShell } from '../common/ModalShell';
import {
  BangumiSearchPicker,
  type BangumiSelectPayload,
} from './BangumiSearchPicker';
import { applyBatchCoverToData, collectMissingCoverItems } from './batchCoverHelpers';

export { applyBatchCoverToData, collectMissingCoverItems };

function makeUniqueEntityId(
  existing: Record<string, unknown>,
  kind: MediaKind,
  name: string,
): string {
  const base = deterministicEntityId(kind, name.trim() || 'item');
  if (!Object.prototype.hasOwnProperty.call(existing, base)) return base;
  let counter = 2;
  while (Object.prototype.hasOwnProperty.call(existing, `${base}-${counter}`)) {
    counter += 1;
  }
  return `${base}-${counter}`;
}

/* =====================================================================
 * 1. 追番一键归档弹窗
 * ===================================================================== */

export interface ArchiveWatchingModalProps {
  animeId: string | null;
  onClose: () => void;
}

function ArchiveWatchingSession({
  animeId,
  onClose,
}: {
  animeId: string;
  onClose: () => void;
}) {
  const { data, archiveWatchingToTier } = useAppStore();
  const anime = data.catalog.anime[animeId];
  const tiers = data.animeTierWall.tiers;
  const defaultTierId =
    tiers.find((t) => t.id === 'tier-s' || t.label === 'S')?.id ?? tiers[0]?.id ?? '';
  const [tierId, setTierId] = useState<string>(defaultTierId);
  const [remark, setRemark] = useState('');
  const [review, setReview] = useState('');

  const activeTier = tiers.find((t) => t.id === tierId) ?? tiers[0];
  const activeTierId = activeTier?.id ?? '';

  const handleConfirm = () => {
    if (!activeTierId) return;
    archiveWatchingToTier(animeId, activeTierId, {
      ...(remark.trim() ? { remark: remark.trim() } : {}),
      ...(review.trim() ? { review: review.trim() } : {}),
    });
    onClose();
  };

  return (
    <ModalShell
      open
      onClose={onClose}
      title="归档到番剧分级墙"
      subtitle="保留同一个番剧 ID 引用，自动从「正在追番」移入目标档位"
      testId="archive-watching-modal"
      maxWidthClassName="max-w-md"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-full border px-4 py-1.5 text-xs font-medium"
            style={{
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            取消
          </button>
          <button
            type="button"
            disabled={!activeTierId}
            onClick={handleConfirm}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            <Archive className="h-3.5 w-3.5" aria-hidden="true" />
            <span>确认归档到 {activeTier?.label ?? activeTierId}</span>
          </button>
        </>
      }
    >
      <div className="space-y-4 text-xs">
        <div
          className="flex items-center gap-3 rounded-2xl border p-3"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
          }}
        >
          <CoverImage
            src={anime?.coverUrl}
            alt={anime?.name ?? animeId}
            title={anime?.name ?? animeId}
            width={200}
            aspectRatio="3 / 4"
            showTitleOnFallback={false}
            className="w-12 shrink-0 rounded-lg"
          />
          <div className="min-w-0">
            <div className="truncate text-sm font-bold">{anime?.name ?? animeId}</div>
            {anime?.originalName && (
              <div className="truncate text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                {anime.originalName}
              </div>
            )}
            <div className="mt-0.5 font-mono text-[10px]" style={{ color: 'var(--text-secondary)' }}>
              ID: {animeId}
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="font-semibold">选择目标档位</div>
          <div className="flex flex-wrap gap-1.5">
            {tiers.map((tierGroup) => {
              const active = activeTierId === tierGroup.id;
              return (
                <button
                  key={tierGroup.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTierId(tierGroup.id)}
                  className="min-w-[48px] flex-1 cursor-pointer rounded-xl border py-2 text-xs font-bold transition-all"
                  style={{
                    borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                    backgroundColor: active ? 'var(--accent)' : 'var(--bg-surface)',
                    color: active ? '#ffffff' : 'var(--text-primary)',
                  }}
                >
                  {tierGroup.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="archive-remark" className="block font-semibold">
            范围备注（可选）
          </label>
          <input
            id="archive-remark"
            type="text"
            value={remark}
            onChange={(event) => setRemark(event.target.value)}
            placeholder="例如：动画第一季 / 前两季"
            className="w-full rounded-xl border bg-transparent px-3 py-2 text-xs focus:border-[var(--accent)] focus:outline-none"
            style={{ borderColor: 'var(--border-subtle)' }}
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="archive-review" className="block font-semibold">
            归档短评（可选）
          </label>
          <textarea
            id="archive-review"
            rows={3}
            value={review}
            onChange={(event) => setReview(event.target.value)}
            placeholder="写下看完后的感想或安利理由..."
            className="w-full resize-none rounded-xl border bg-transparent px-3 py-2 text-xs focus:border-[var(--accent)] focus:outline-none"
            style={{ borderColor: 'var(--border-subtle)' }}
          />
        </div>
      </div>
    </ModalShell>
  );
}

export function ArchiveWatchingModal({ animeId, onClose }: ArchiveWatchingModalProps) {
  if (!animeId) return null;
  return <ArchiveWatchingSession key={animeId} animeId={animeId} onClose={onClose} />;
}

/* =====================================================================
 * 2. 各模块内容编辑器弹窗
 * ===================================================================== */

export interface ModuleContentEditorModalProps {
  activeModule: BentoModuleId | null;
  onClose: () => void;
  onArchiveWatching?: (animeId: string) => void;
  onOpenBatchCover?: () => void;
}

const MAX_AVATAR_QUOTES = 30;
const MAX_AVATAR_QUOTE_LEN = 120;

function parseAvatarQuotesDraft(raw: string): string[] {
  const result: string[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    result.push(Array.from(trimmed).slice(0, MAX_AVATAR_QUOTE_LEN).join(''));
    if (result.length >= MAX_AVATAR_QUOTES) break;
  }
  return result;
}

function HeroEditor() {
  const { data, updateData, updateProfileQuotes, updateBgmConfig } = useAppStore();
  const { profile, meta, catalog } = data;
  const bgm = data.bgm ?? { enabled: false, tracks: [] };
  const [newTag, setNewTag] = useState('');
  const [newVaName, setNewVaName] = useState('');
  const [pickerTarget, setPickerTarget] = useState<'avatar' | 'va' | null>(null);
  const [quotesDraft, setQuotesDraft] = useState(() => (profile.avatarQuotes ?? []).join('\n'));
  const [quotesSavedHint, setQuotesSavedHint] = useState(false);
  const [bgmTitle, setBgmTitle] = useState('');
  const [bgmArtist, setBgmArtist] = useState('');
  const [bgmUrl, setBgmUrl] = useState('');
  const [bgmError, setBgmError] = useState<string | null>(null);

  const parsedQuotesCount = parseAvatarQuotesDraft(quotesDraft).length;

  const commitAvatarQuotes = (showHint = false) => {
    const parsed = parseAvatarQuotesDraft(quotesDraft);
    updateProfileQuotes(parsed);
    if (showHint) {
      setQuotesDraft(parsed.join('\n'));
      setQuotesSavedHint(true);
    }
  };

  const handleAddBgmTrack = () => {
    const title = bgmTitle.trim();
    const url = bgmUrl.trim();
    const artist = bgmArtist.trim();
    if (!title) {
      setBgmError('请填写曲目标题');
      return;
    }
    if (!url || !isSafeMediaUrl(url)) {
      setBgmError(
        '音频地址不安全或格式无效：仅允许相对路径（如 ./audio/theme.mp3）或 https:// / http:// 直链，禁止 javascript: / data: / blob:',
      );
      return;
    }
    const existingIds = new Set(bgm.tracks.map((track) => track.id));
    let id = `track-${Date.now().toString(36)}`;
    let counter = 2;
    while (existingIds.has(id)) {
      id = `track-${Date.now().toString(36)}-${counter}`;
      counter += 1;
    }
    const nextTrack: BgmTrack = {
      id,
      title,
      ...(artist ? { artist } : {}),
      url,
    };
    updateBgmConfig((prev) => ({
      ...prev,
      tracks: [...prev.tracks, nextTrack],
    }));
    setBgmTitle('');
    setBgmArtist('');
    setBgmUrl('');
    setBgmError(null);
  };

  const handleRemoveBgmTrack = (trackId: string) => {
    updateBgmConfig((prev) => ({
      ...prev,
      tracks: prev.tracks.filter((track) => track.id !== trackId),
    }));
  };

  const handleAddTag = () => {
    const trimmed = newTag.trim();
    if (!trimmed) return;
    const currentTags = profile.tags ?? [];
    if (currentTags.includes(trimmed)) {
      setNewTag('');
      return;
    }
    updateData((prev) => ({
      ...prev,
      profile: {
        ...prev.profile,
        tags: [...(prev.profile.tags ?? []), trimmed],
      },
    }));
    setNewTag('');
  };

  const handleRemoveTag = (tag: string) => {
    updateData((prev) => ({
      ...prev,
      profile: {
        ...prev.profile,
        tags: (prev.profile.tags ?? []).filter((item) => item !== tag),
      },
    }));
  };

  const handleAddVoiceActor = (name: string, extra?: Partial<VoiceActorEntity>) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const sanitizedExtra: Partial<VoiceActorEntity> = {};
    if (extra) {
      for (const [key, value] of Object.entries(extra)) {
        if (key === 'id' || key === 'kind' || key === 'name') continue;
        if (value === undefined) continue;
        if (typeof value === 'string' && value.trim() === '') continue;
        (sanitizedExtra as Record<string, unknown>)[key] =
          typeof value === 'string' ? value.trim() : value;
      }
    }
    updateData((prev) => {
      const existingMatch = Object.values(prev.catalog.voiceActors).find(
        (va) => va.name.toLowerCase() === trimmed.toLowerCase(),
      );
      if (existingMatch) {
        const nextIds = prev.profile.favoriteVoiceActorIds.includes(existingMatch.id)
          ? prev.profile.favoriteVoiceActorIds
          : [...prev.profile.favoriteVoiceActorIds, existingMatch.id];
        return {
          ...prev,
          catalog: {
            ...prev.catalog,
            voiceActors: {
              ...prev.catalog.voiceActors,
              [existingMatch.id]: {
                ...existingMatch,
                ...sanitizedExtra,
              },
            },
          },
          profile: {
            ...prev.profile,
            favoriteVoiceActorIds: nextIds,
          },
        };
      }

      const id = makeUniqueEntityId(prev.catalog.voiceActors, 'voiceActor', trimmed);
      const entity: VoiceActorEntity = {
        id,
        kind: 'voiceActor',
        name: trimmed,
        ...sanitizedExtra,
      };
      return {
        ...prev,
        catalog: {
          ...prev.catalog,
          voiceActors: {
            ...prev.catalog.voiceActors,
            [id]: entity,
          },
        },
        profile: {
          ...prev.profile,
          favoriteVoiceActorIds: [...prev.profile.favoriteVoiceActorIds, id],
        },
      };
    });
    setNewVaName('');
    setPickerTarget(null);
  };

  const handleRemoveVoiceActor = (id: string) => {
    updateData((prev) => ({
      ...prev,
      profile: {
        ...prev.profile,
        favoriteVoiceActorIds: prev.profile.favoriteVoiceActorIds.filter((vaId) => vaId !== id),
      },
    }));
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1">
          <span className="font-semibold">站点标题</span>
          <input
            type="text"
            value={meta.title}
            onChange={(event) =>
              updateData((prev) => ({
                ...prev,
                meta: { ...prev.meta, title: event.target.value },
              }))
            }
            className="w-full rounded-xl border bg-transparent px-3 py-2 focus:border-[var(--accent)] focus:outline-none"
            style={{ borderColor: 'var(--border-subtle)' }}
          />
        </label>

        <label className="space-y-1">
          <span className="font-semibold">昵称</span>
          <input
            type="text"
            value={profile.nickname}
            onChange={(event) =>
              updateData((prev) => ({
                ...prev,
                profile: { ...prev.profile, nickname: event.target.value },
              }))
            }
            className="w-full rounded-xl border bg-transparent px-3 py-2 focus:border-[var(--accent)] focus:outline-none"
            style={{ borderColor: 'var(--border-subtle)' }}
          />
        </label>

        <label className="space-y-1">
          <span className="font-semibold">入宅年份</span>
          <input
            type="number"
            min={1970}
            max={new Date().getFullYear()}
            value={profile.otakuSinceYear}
            onChange={(event) =>
              updateData((prev) => ({
                ...prev,
                profile: {
                  ...prev.profile,
                  otakuSinceYear: Number(event.target.value) || prev.profile.otakuSinceYear,
                },
              }))
            }
            className="w-full rounded-xl border bg-transparent px-3 py-2 focus:border-[var(--accent)] focus:outline-none"
            style={{ borderColor: 'var(--border-subtle)' }}
          />
        </label>

        <div className="flex items-center gap-3">
          <CoverImage
            src={profile.avatarUrl}
            alt={profile.nickname}
            title={profile.nickname}
            width={200}
            shape="circle"
            aspectRatio="1 / 1"
            showTitleOnFallback={false}
            className="h-14 w-14 shrink-0"
          />
          <div className="flex flex-col gap-1.5">
            <button
              type="button"
              onClick={() => setPickerTarget(pickerTarget === 'avatar' ? null : 'avatar')}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full border px-3 py-1 text-[11px] font-semibold"
              style={{
                borderColor: 'var(--accent)',
                color: 'var(--accent)',
              }}
            >
              <Search className="h-3 w-3" aria-hidden="true" />
              <span>{pickerTarget === 'avatar' ? '收起选择器' : '更换头像（Bangumi / 上传）'}</span>
            </button>
            {profile.avatarUrl && (
              <button
                type="button"
                onClick={() =>
                  updateData((prev) => ({
                    ...prev,
                    profile: { ...prev.profile, avatarUrl: undefined },
                  }))
                }
                className="w-fit cursor-pointer text-[11px] underline"
                style={{ color: 'var(--text-secondary)' }}
              >
                清除头像
              </button>
            )}
          </div>
        </div>
      </div>

      {pickerTarget === 'avatar' && (
        <BangumiSearchPicker
          kind="character"
          title="选择头像图片"
          currentCoverUrl={profile.avatarUrl ?? ''}
          onSelect={(payload: BangumiSelectPayload) => {
            const nextAvatar = payload.coverUrl.trim();
            if (nextAvatar) {
              updateData((prev) => ({
                ...prev,
                profile: {
                  ...prev.profile,
                  avatarUrl: nextAvatar,
                },
              }));
            }
            setPickerTarget(null);
          }}
        />
      )}

      <label className="block space-y-1">
        <span className="font-semibold">个性签名</span>
        <textarea
          rows={2}
          value={profile.bio}
          onChange={(event) =>
            updateData((prev) => ({
              ...prev,
              profile: { ...prev.profile, bio: event.target.value },
            }))
          }
          className="w-full resize-none rounded-xl border bg-transparent px-3 py-2 focus:border-[var(--accent)] focus:outline-none"
          style={{ borderColor: 'var(--border-subtle)' }}
        />
      </label>

      {/* 个人标签 */}
      <div className="space-y-2">
        <span className="font-semibold">属性标签</span>
        <div className="flex flex-wrap gap-1.5">
          {(profile.tags ?? []).map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px]"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
              }}
            >
              <span>{tag}</span>
              <button
                type="button"
                aria-label={`移除标签 ${tag}`}
                onClick={() => handleRemoveTag(tag)}
                className="cursor-pointer opacity-70 hover:opacity-100"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
        <div className="flex gap-2">
          <input
            type="text"
            value={newTag}
            onChange={(event) => setNewTag(event.target.value)}
            placeholder="新增标签，如：剧情党"
            className="min-w-0 flex-1 rounded-xl border bg-transparent px-3 py-1.5 focus:border-[var(--accent)] focus:outline-none"
            style={{ borderColor: 'var(--border-subtle)' }}
          />
          <button
            type="button"
            onClick={handleAddTag}
            className="inline-flex cursor-pointer items-center gap-1 rounded-xl px-3 py-1.5 font-semibold text-white"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>添加</span>
          </button>
        </div>
      </div>

      {/* 喜欢的声优 */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="font-semibold">声优控标签</span>
          <button
            type="button"
            onClick={() => setPickerTarget(pickerTarget === 'va' ? null : 'va')}
            className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold"
            style={{ color: 'var(--accent)' }}
          >
            <Search className="h-3 w-3" aria-hidden="true" />
            <span>{pickerTarget === 'va' ? '收起搜索' : '从 Bangumi 添加声优'}</span>
          </button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {profile.favoriteVoiceActorIds.map((vaId) => {
            const va = catalog.voiceActors[vaId];
            const label = va?.name ?? vaId;
            return (
              <span
                key={vaId}
                className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px]"
                style={{
                  borderColor: 'var(--accent)',
                  backgroundColor: 'color-mix(in srgb, var(--accent) 12%, transparent)',
                }}
              >
                <span>{label}</span>
                <button
                  type="button"
                  aria-label={`移除声优 ${label}`}
                  onClick={() => handleRemoveVoiceActor(vaId)}
                  className="cursor-pointer opacity-70 hover:opacity-100"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </span>
            );
          })}
        </div>
        <div className="flex gap-2">
          <input
            type="text"
            value={newVaName}
            onChange={(event) => setNewVaName(event.target.value)}
            placeholder="手动输入声优名，如：花泽香菜"
            className="min-w-0 flex-1 rounded-xl border bg-transparent px-3 py-1.5 focus:border-[var(--accent)] focus:outline-none"
            style={{ borderColor: 'var(--border-subtle)' }}
          />
          <button
            type="button"
            onClick={() => handleAddVoiceActor(newVaName)}
            className="inline-flex cursor-pointer items-center gap-1 rounded-xl px-3 py-1.5 font-semibold text-white"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>添加</span>
          </button>
        </div>
        {pickerTarget === 'va' && (
          <BangumiSearchPicker
            kind="voiceActor"
            initialKeyword={newVaName}
            title="检索并添加声优"
            onSelect={(payload) =>
              handleAddVoiceActor(payload.name || newVaName || '未知声优', {
                coverUrl: payload.coverUrl || undefined,
                bangumiId: payload.bangumiId,
                originalName: payload.originalName,
              })
            }
          />
        )}
      </div>

      {/* 头像名台词 */}
      <div
        className="space-y-2 rounded-2xl border p-3.5"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <label htmlFor="hero-avatar-quotes" className="font-semibold">
              头像名台词（每行一句，最多 30 句）
            </label>
            <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              访客点击头像时会随机弹出气泡，每句最多 120 字；留空则不弹出气泡。
            </p>
          </div>
          <span
            className="rounded-full border px-2 py-0.5 text-[10px] font-medium tabular-nums"
            style={{
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            {parsedQuotesCount} / {MAX_AVATAR_QUOTES} 句
          </span>
        </div>
        <textarea
          id="hero-avatar-quotes"
          rows={4}
          value={quotesDraft}
          onChange={(event) => {
            setQuotesDraft(event.target.value);
            if (quotesSavedHint) setQuotesSavedHint(false);
          }}
          onBlur={() => commitAvatarQuotes(false)}
          placeholder={'例如：\n那一定是相当不错的冒险吧。\n星海那么大，先去看看再说！'}
          className="w-full resize-y rounded-xl border bg-transparent px-3 py-2 leading-relaxed focus:border-[var(--accent)] focus:outline-none"
          style={{ borderColor: 'var(--border-subtle)' }}
        />
        <div className="flex items-center justify-end gap-2">
          {quotesSavedHint && (
            <span className="text-[11px] font-medium" style={{ color: 'var(--accent)' }}>
              已保存台词
            </span>
          )}
          <button
            type="button"
            onClick={() => commitAvatarQuotes(true)}
            className="cursor-pointer rounded-xl px-3 py-1.5 font-semibold text-white"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            保存台词
          </button>
        </div>
      </div>

      {/* BGM 播放器配置 */}
      <div
        className="space-y-3 rounded-2xl border p-3.5"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-start gap-2">
            <Music
              className="mt-0.5 h-4 w-4 shrink-0"
              style={{ color: 'var(--accent)' }}
              aria-hidden="true"
            />
            <div>
              <div className="font-semibold">BGM 播放器配置</div>
              <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                默认关闭且严禁自动播放；关闭或曲目为空时彻底隐藏且不请求任何音频。
              </p>
            </div>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 font-semibold">
            <input
              type="checkbox"
              checked={bgm.enabled}
              onChange={(event) => updateBgmConfig({ enabled: event.target.checked })}
              className="h-4 w-4 cursor-pointer accent-[var(--accent)]"
            />
            <span>启用 BGM</span>
          </label>
        </div>

        {bgm.tracks.length > 0 ? (
          <ul className="space-y-1.5">
            {bgm.tracks.map((track) => (
              <li
                key={track.id}
                className="flex items-center justify-between gap-2 rounded-xl border px-3 py-2"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                }}
              >
                <div className="min-w-0">
                  <div className="truncate font-semibold">
                    {track.title}
                    {track.artist && (
                      <span
                        className="ml-1.5 font-normal"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        · {track.artist}
                      </span>
                    )}
                  </div>
                  <div
                    className="truncate font-mono text-[10px]"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {track.url}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleRemoveBgmTrack(track.id)}
                  aria-label={`删除曲目 ${track.title}`}
                  className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border text-rose-500 hover:opacity-85"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p
            className="rounded-xl border border-dashed px-3 py-2.5 text-center text-[11px]"
            style={{
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            暂无曲目，请填入相对路径（如 ./audio/bgm.mp3）或 https:// 音频直链添加。
          </p>
        )}

        <div className="grid gap-2 sm:grid-cols-[1fr_0.8fr_1.4fr_auto]">
          <input
            type="text"
            value={bgmTitle}
            aria-label="BGM 曲目标题"
            onChange={(event) => {
              setBgmTitle(event.target.value);
              if (bgmError) setBgmError(null);
            }}
            placeholder="曲目标题 *"
            className="min-w-0 rounded-xl border bg-transparent px-2.5 py-1.5 focus:border-[var(--accent)] focus:outline-none"
            style={{ borderColor: 'var(--border-subtle)' }}
          />
          <input
            type="text"
            value={bgmArtist}
            aria-label="BGM 歌手"
            onChange={(event) => setBgmArtist(event.target.value)}
            placeholder="歌手（可选）"
            className="min-w-0 rounded-xl border bg-transparent px-2.5 py-1.5 focus:border-[var(--accent)] focus:outline-none"
            style={{ borderColor: 'var(--border-subtle)' }}
          />
          <input
            type="text"
            value={bgmUrl}
            aria-label="BGM 音频地址"
            onChange={(event) => {
              setBgmUrl(event.target.value);
              if (bgmError) setBgmError(null);
            }}
            placeholder="./audio/xxx.mp3 或 https://..."
            className="min-w-0 rounded-xl border bg-transparent px-2.5 py-1.5 focus:border-[var(--accent)] focus:outline-none"
            style={{ borderColor: bgmError ? '#e11d48' : 'var(--border-subtle)' }}
          />
          <button
            type="button"
            onClick={handleAddBgmTrack}
            className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl px-3 py-1.5 font-semibold text-white"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>添加曲目</span>
          </button>
        </div>

        <p className="text-[10px]" style={{ color: 'var(--text-secondary)' }}>
          安全校验提示：仅支持相对路径（<code>./audio/...</code>、<code>audio/...</code>）或{' '}
          <code>https://</code> / <code>http://</code> 音频直链，自动拦截{' '}
          <code>javascript:</code> / <code>data:</code> / <code>blob:</code>。
        </p>

        {bgmError && (
          <p role="alert" className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
            {bgmError}
          </p>
        )}
      </div>
    </div>
  );
}

function AnnualTimelineEditor() {
  const { data, updateData } = useAppStore();
  const [newYear, setNewYear] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newComment, setNewComment] = useState('');
  const [showPicker, setShowPicker] = useState(false);
  const [pendingAnnualMeta, setPendingAnnualMeta] = useState<Partial<AnimeEntity> | null>(null);

  const animeOptions = Object.values(data.catalog.anime);

  const addAnnualEntry = (title: string, extra?: Partial<AnimeEntity>) => {
    const year = newYear.trim();
    const trimmedTitle = title.trim();
    if (!year || !trimmedTitle) return;
    const mergedExtra = extra ?? pendingAnnualMeta ?? undefined;

    updateData((prev) => {
      const existing = Object.values(prev.catalog.anime).find(
        (item) => item.name.toLowerCase() === trimmedTitle.toLowerCase(),
      );
      const animeId =
        existing?.id ?? makeUniqueEntityId(prev.catalog.anime, 'anime', trimmedTitle);
      const nextAnimeMap = existing
        ? prev.catalog.anime
        : {
            ...prev.catalog.anime,
            [animeId]: {
              id: animeId,
              kind: 'anime' as const,
              name: trimmedTitle,
              ...mergedExtra,
            },
          };

      return {
        ...prev,
        catalog: { ...prev.catalog, anime: nextAnimeMap },
        annualAnime: [
          ...prev.annualAnime,
          {
            year,
            animeId,
            ...(newComment.trim() ? { comment: newComment.trim() } : {}),
          },
        ],
      };
    });

    setNewYear('');
    setNewTitle('');
    setNewComment('');
    setPendingAnnualMeta(null);
    setShowPicker(false);
  };

  const moveEntry = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= data.annualAnime.length) return;
    updateData((prev) => {
      const next = [...prev.annualAnime];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return { ...prev, annualAnime: next };
    });
  };

  return (
    <div className="space-y-4 text-xs">
      <div
        className="space-y-2 rounded-2xl border p-3"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface)',
        }}
      >
        <div className="flex items-center justify-between">
          <span className="font-semibold">新增年度代表作</span>
          <button
            type="button"
            onClick={() => setShowPicker((v) => !v)}
            className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold"
            style={{ color: 'var(--accent)' }}
          >
            <Search className="h-3 w-3" aria-hidden="true" />
            <span>{showPicker ? '收起 Bangumi 搜索' : '从 Bangumi 搜索填入'}</span>
          </button>
        </div>
        <div className="grid gap-2 sm:grid-cols-[90px_1fr_1fr_auto]">
          <input
            type="text"
            value={newYear}
            onChange={(event) => setNewYear(event.target.value)}
            placeholder="年份(如 25)"
            className="rounded-xl border bg-transparent px-2.5 py-1.5 focus:border-[var(--accent)] focus:outline-none"
            style={{ borderColor: 'var(--border-subtle)' }}
          />
          <input
            type="text"
            value={newTitle}
            onChange={(event) => setNewTitle(event.target.value)}
            placeholder="番剧名"
            className="rounded-xl border bg-transparent px-2.5 py-1.5 focus:border-[var(--accent)] focus:outline-none"
            style={{ borderColor: 'var(--border-subtle)' }}
          />
          <input
            type="text"
            value={newComment}
            onChange={(event) => setNewComment(event.target.value)}
            placeholder="一句话短评（可选）"
            className="rounded-xl border bg-transparent px-2.5 py-1.5 focus:border-[var(--accent)] focus:outline-none"
            style={{ borderColor: 'var(--border-subtle)' }}
          />
          <button
            type="button"
            onClick={() => addAnnualEntry(newTitle)}
            className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl px-3 py-1.5 font-semibold text-white"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>新增</span>
          </button>
        </div>
        {showPicker && (
          <BangumiSearchPicker
            kind="anime"
            initialKeyword={newTitle}
            onSelect={(payload) => {
              const title = payload.name || newTitle;
              const selectedMeta: Partial<AnimeEntity> = {
                ...(payload.coverUrl.trim() ? { coverUrl: payload.coverUrl.trim() } : {}),
                ...(payload.bangumiId !== undefined ? { bangumiId: payload.bangumiId } : {}),
                ...(payload.originalName?.trim()
                  ? { originalName: payload.originalName.trim() }
                  : {}),
                ...(payload.year !== undefined ? { year: payload.year } : {}),
              };
              if (!newYear.trim()) {
                setNewYear(payload.year ? String(payload.year).slice(-2) : '25');
                setNewTitle(title);
                setPendingAnnualMeta(selectedMeta);
              } else {
                setNewTitle(title);
                addAnnualEntry(title, selectedMeta);
              }
            }}
          />
        )}
      </div>

      <div className="space-y-2">
        {data.annualAnime.map((entry, idx) => (
          <div
            key={`${entry.year}-${entry.animeId}-${idx}`}
            className="grid items-center gap-2 rounded-xl border p-2.5 sm:grid-cols-[80px_1fr_1fr_auto]"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
            }}
          >
            <input
              type="text"
              value={entry.year}
              aria-label={`年份 ${idx + 1}`}
              onChange={(event) =>
                updateData((prev) => ({
                  ...prev,
                  annualAnime: prev.annualAnime.map((item, i) =>
                    i === idx ? { ...item, year: event.target.value } : item,
                  ),
                }))
              }
              className="rounded-lg border bg-transparent px-2 py-1 focus:border-[var(--accent)] focus:outline-none"
              style={{ borderColor: 'var(--border-subtle)' }}
            />

            <select
              value={entry.animeId}
              aria-label={`代表作 ${idx + 1}`}
              onChange={(event) =>
                updateData((prev) => ({
                  ...prev,
                  annualAnime: prev.annualAnime.map((item, i) =>
                    i === idx ? { ...item, animeId: event.target.value } : item,
                  ),
                }))
              }
              className="rounded-lg border bg-transparent px-2 py-1 focus:border-[var(--accent)] focus:outline-none"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-canvas)',
                color: 'var(--text-primary)',
              }}
            >
              {animeOptions.map((anime) => (
                <option key={anime.id} value={anime.id}>
                  {anime.name}
                </option>
              ))}
            </select>

            <input
              type="text"
              value={entry.comment ?? ''}
              placeholder="短评..."
              onChange={(event) =>
                updateData((prev) => ({
                  ...prev,
                  annualAnime: prev.annualAnime.map((item, i) =>
                    i === idx ? { ...item, comment: event.target.value } : item,
                  ),
                }))
              }
              className="rounded-lg border bg-transparent px-2 py-1 focus:border-[var(--accent)] focus:outline-none"
              style={{ borderColor: 'var(--border-subtle)' }}
            />

            <div className="flex items-center justify-end gap-1">
              <button
                type="button"
                disabled={idx === 0}
                onClick={() => moveEntry(idx, -1)}
                aria-label="上移年度条目"
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border disabled:opacity-35"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={idx === data.annualAnime.length - 1}
                onClick={() => moveEntry(idx, 1)}
                aria-label="下移年度条目"
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border disabled:opacity-35"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() =>
                  updateData((prev) => ({
                    ...prev,
                    annualAnime: prev.annualAnime.filter((_, i) => i !== idx),
                  }))
                }
                aria-label="删除年度条目"
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border text-rose-500"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function AnimeTierWallEditor() {
  const { data, updateData } = useAppStore();
  const { animeTierWall, catalog } = data;
  const tiers = animeTierWall.tiers;
  const [selectedTierId, setSelectedTierId] = useState<string>(tiers[0]?.id ?? '');
  const [newName, setNewName] = useState('');
  const [newRemark, setNewRemark] = useState('');
  const [newReview, setNewReview] = useState('');
  const [showAddPicker, setShowAddPicker] = useState(false);
  const [coverEditId, setCoverEditId] = useState<string | null>(null);

  const activeTier = tiers.find((group) => group.id === selectedTierId) ?? tiers[0];
  const activeTierId = activeTier?.id ?? '';
  const activeTierLabel = activeTier?.label ?? activeTierId;

  const handleAddAnime = (name: string, extra?: Partial<AnimeEntity>) => {
    const trimmed = name.trim();
    if (!trimmed || !activeTierId) return;
    updateData((prev) => {
      const existing = Object.values(prev.catalog.anime).find(
        (item) => item.name.toLowerCase() === trimmed.toLowerCase(),
      );
      const animeId =
        existing?.id ?? makeUniqueEntityId(prev.catalog.anime, 'anime', trimmed);
      const nextAnime: AnimeEntity = existing
        ? {
            ...existing,
            ...(extra?.coverUrl ? { coverUrl: extra.coverUrl } : {}),
            ...(extra?.bangumiId !== undefined ? { bangumiId: extra.bangumiId } : {}),
            ...(extra?.originalName ? { originalName: extra.originalName } : {}),
            ...(extra?.year !== undefined ? { year: extra.year } : {}),
          }
        : {
            id: animeId,
            kind: 'anime',
            name: trimmed,
            ...extra,
          };

      return {
        ...prev,
        catalog: {
          ...prev.catalog,
          anime: {
            ...prev.catalog.anime,
            [animeId]: nextAnime,
          },
        },
        animeTierWall: {
          ...prev.animeTierWall,
          tiers: prev.animeTierWall.tiers.map((group) => {
            if (group.id !== activeTierId) return group;
            if (group.entries.some((entry) => entry.animeId === animeId)) return group;
            return {
              ...group,
              entries: [
                ...group.entries,
                {
                  animeId,
                  ...(newRemark.trim() ? { remark: newRemark.trim() } : {}),
                  ...(newReview.trim() ? { review: newReview.trim() } : {}),
                },
              ],
            };
          }),
        },
      };
    });
    setNewName('');
    setNewRemark('');
    setNewReview('');
    setShowAddPicker(false);
  };

  const handleMoveTier = (fromTierId: string, animeId: string, toTierId: string) => {
    if (fromTierId === toTierId) return;
    updateData((prev) => {
      const sourceGroup = prev.animeTierWall.tiers.find((g) => g.id === fromTierId);
      const targetEntry = sourceGroup?.entries.find((e) => e.animeId === animeId);
      if (!targetEntry) return prev;
      return {
        ...prev,
        animeTierWall: {
          ...prev.animeTierWall,
          tiers: prev.animeTierWall.tiers.map((group) => {
            if (group.id === fromTierId) {
              return {
                ...group,
                entries: group.entries.filter((e) => e.animeId !== animeId),
              };
            }
            if (group.id === toTierId) {
              return {
                ...group,
                entries: [...group.entries.filter((e) => e.animeId !== animeId), targetEntry],
              };
            }
            return group;
          }),
        },
      };
    });
  };

  const entries = activeTier?.entries ?? [];
  const [subtitleDrafts, setSubtitleDrafts] = useState<Record<string, string>>({});

  const commitSubtitleDraft = (tierId: string) => {
    if (!tierId || !Object.prototype.hasOwnProperty.call(subtitleDrafts, tierId)) return;
    const nextSubtitle = subtitleDrafts[tierId].trim() || undefined;
    setSubtitleDrafts((prev) => {
      if (!Object.prototype.hasOwnProperty.call(prev, tierId)) return prev;
      const next = { ...prev };
      delete next[tierId];
      return next;
    });
    updateData((prev) => ({
      ...prev,
      animeTierWall: {
        ...prev.animeTierWall,
        tiers: prev.animeTierWall.tiers.map((group) =>
          group.id === tierId && group.subtitle !== nextSubtitle
            ? { ...group, subtitle: nextSubtitle }
            : group,
        ),
      },
    }));
  };

  const handleSubtitleChange = (tierId: string, nextValue: string) => {
    if (!tierId) return;
    setSubtitleDrafts((prev) => ({ ...prev, [tierId]: nextValue }));
    if (nextValue === nextValue.trim()) {
      const nextSubtitle = nextValue || undefined;
      updateData((prev) => ({
        ...prev,
        animeTierWall: {
          ...prev.animeTierWall,
          tiers: prev.animeTierWall.tiers.map((group) =>
            group.id === tierId ? { ...group, subtitle: nextSubtitle } : group,
          ),
        },
      }));
    }
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1">
          <span className="font-semibold">当前档位副标题（如 创伤纪念碑）</span>
          <input
            type="text"
            value={
              activeTierId && Object.prototype.hasOwnProperty.call(subtitleDrafts, activeTierId)
                ? subtitleDrafts[activeTierId]
                : (activeTier?.subtitle ?? '')
            }
            onChange={(event) => handleSubtitleChange(activeTierId, event.target.value)}
            onBlur={() => commitSubtitleDraft(activeTierId)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                event.currentTarget.blur();
              }
            }}
            className="w-full rounded-xl border bg-transparent px-3 py-1.5 focus:border-[var(--accent)] focus:outline-none"
            style={{ borderColor: 'var(--border-subtle)' }}
          />
        </label>

        <div className="space-y-1">
          <span className="block font-semibold">默认展示视图</span>
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                { id: 'poster', label: '海报墙' },
                { id: 'compact', label: '紧凑文字墙' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={animeTierWall.defaultView === opt.id}
                onClick={() =>
                  updateData((prev) => ({
                    ...prev,
                    animeTierWall: {
                      ...prev.animeTierWall,
                      defaultView: opt.id,
                    },
                  }))
                }
                className="cursor-pointer rounded-xl border py-1.5 font-semibold"
                style={{
                  borderColor:
                    animeTierWall.defaultView === opt.id ? 'var(--accent)' : 'var(--border-subtle)',
                  backgroundColor:
                    animeTierWall.defaultView === opt.id ? 'var(--accent)' : 'var(--bg-surface)',
                  color: animeTierWall.defaultView === opt.id ? '#ffffff' : 'var(--text-primary)',
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 档位切换 Tab */}
      <div className="flex flex-wrap gap-1.5">
        {tiers.map((tierGroup) => {
          const active = activeTierId === tierGroup.id;
          const count = tierGroup.entries.length;
          return (
            <button
              key={tierGroup.id}
              type="button"
              onClick={() => {
                commitSubtitleDraft(activeTierId);
                setSelectedTierId(tierGroup.id);
                setCoverEditId(null);
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full border px-3 py-1 font-bold"
              style={{
                borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                backgroundColor: active ? 'var(--accent)' : 'var(--bg-surface)',
                color: active ? '#ffffff' : 'var(--text-primary)',
              }}
            >
              <span>{tierGroup.label}</span>
              <span className="text-[10px] opacity-80">{count}</span>
            </button>
          );
        })}
      </div>

      {/* 新增番剧 */}
      <div
        className="space-y-2 rounded-2xl border p-3"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface)',
        }}
      >
        <div className="flex items-center justify-between">
          <span className="font-semibold">新增番剧至 {activeTierLabel} 档</span>
          <button
            type="button"
            onClick={() => setShowAddPicker((v) => !v)}
            className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold"
            style={{ color: 'var(--accent)' }}
          >
            <Search className="h-3 w-3" aria-hidden="true" />
            <span>{showAddPicker ? '收起 Bangumi 搜索' : '从 Bangumi 搜索添加'}</span>
          </button>
        </div>
        <div className="grid gap-2 sm:grid-cols-[1fr_140px_1fr_auto]">
          <input
            type="text"
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
            placeholder="番剧名称"
            className="rounded-xl border bg-transparent px-2.5 py-1.5 focus:border-[var(--accent)] focus:outline-none"
            style={{ borderColor: 'var(--border-subtle)' }}
          />
          <input
            type="text"
            value={newRemark}
            onChange={(event) => setNewRemark(event.target.value)}
            placeholder="备注(如第一季)"
            className="rounded-xl border bg-transparent px-2.5 py-1.5 focus:border-[var(--accent)] focus:outline-none"
            style={{ borderColor: 'var(--border-subtle)' }}
          />
          <input
            type="text"
            value={newReview}
            onChange={(event) => setNewReview(event.target.value)}
            placeholder="简评（可选）"
            className="rounded-xl border bg-transparent px-2.5 py-1.5 focus:border-[var(--accent)] focus:outline-none"
            style={{ borderColor: 'var(--border-subtle)' }}
          />
          <button
            type="button"
            onClick={() => handleAddAnime(newName)}
            className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl px-3 py-1.5 font-semibold text-white"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>添加</span>
          </button>
        </div>
        {showAddPicker && (
          <BangumiSearchPicker
            kind="anime"
            initialKeyword={newName}
            onSelect={(payload) =>
              handleAddAnime(payload.name || newName, {
                coverUrl: payload.coverUrl || undefined,
                bangumiId: payload.bangumiId,
                originalName: payload.originalName,
                year: payload.year,
              })
            }
          />
        )}
      </div>

      {/* 当前档位条目列表 */}
      <div className="space-y-2">
        {entries.length === 0 ? (
          <div
            className="rounded-xl border border-dashed py-6 text-center"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
          >
            {activeTierLabel} 档暂无条目
          </div>
        ) : (
          entries.map((entry) => {
            const anime = catalog.anime[entry.animeId];
            const isEditingCover = coverEditId === entry.animeId;
            return (
              <div
                key={entry.animeId}
                className="space-y-2 rounded-xl border p-2.5"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                <div className="flex flex-wrap items-center gap-2.5">
                  <CoverImage
                    src={anime?.coverUrl}
                    alt={anime?.name ?? entry.animeId}
                    title={anime?.name ?? entry.animeId}
                    width={200}
                    aspectRatio="3 / 4"
                    showTitleOnFallback={false}
                    className="w-10 shrink-0 rounded-lg"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-bold">{anime?.name ?? entry.animeId}</div>
                    <div className="mt-1 grid gap-1.5 sm:grid-cols-2">
                      <input
                        type="text"
                        value={entry.remark ?? ''}
                        placeholder="范围备注(如 前两季)"
                        onChange={(event) =>
                          updateData((prev) => ({
                            ...prev,
                            animeTierWall: {
                              ...prev.animeTierWall,
                              tiers: prev.animeTierWall.tiers.map((group) =>
                                group.id === activeTierId
                                  ? {
                                      ...group,
                                      entries: group.entries.map((item) =>
                                        item.animeId === entry.animeId
                                          ? { ...item, remark: event.target.value }
                                          : item,
                                      ),
                                    }
                                  : group,
                              ),
                            },
                          }))
                        }
                        className="rounded-lg border bg-transparent px-2 py-1 text-[11px] focus:border-[var(--accent)] focus:outline-none"
                        style={{ borderColor: 'var(--border-subtle)' }}
                      />
                      <input
                        type="text"
                        value={entry.review ?? ''}
                        placeholder="简评..."
                        onChange={(event) =>
                          updateData((prev) => ({
                            ...prev,
                            animeTierWall: {
                              ...prev.animeTierWall,
                              tiers: prev.animeTierWall.tiers.map((group) =>
                                group.id === activeTierId
                                  ? {
                                      ...group,
                                      entries: group.entries.map((item) =>
                                        item.animeId === entry.animeId
                                          ? { ...item, review: event.target.value }
                                          : item,
                                      ),
                                    }
                                  : group,
                              ),
                            },
                          }))
                        }
                        className="rounded-lg border bg-transparent px-2 py-1 text-[11px] focus:border-[var(--accent)] focus:outline-none"
                        style={{ borderColor: 'var(--border-subtle)' }}
                      />
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <select
                      aria-label={`移动 ${anime?.name ?? entry.animeId} 档位`}
                      value={activeTierId}
                      onChange={(event) =>
                        handleMoveTier(activeTierId, entry.animeId, event.target.value)
                      }
                      className="rounded-lg border px-2 py-1 text-[11px]"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: 'var(--bg-canvas)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {tiers.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setCoverEditId(isEditingCover ? null : entry.animeId)}
                      aria-label={`更换 ${anime?.name ?? entry.animeId} 封面`}
                      className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateData((prev) => ({
                          ...prev,
                          animeTierWall: {
                            ...prev.animeTierWall,
                            tiers: prev.animeTierWall.tiers.map((group) =>
                              group.id === activeTierId
                                ? {
                                    ...group,
                                    entries: group.entries.filter(
                                      (item) => item.animeId !== entry.animeId,
                                    ),
                                  }
                                : group,
                            ),
                          },
                        }))
                      }
                      aria-label={`从 ${activeTierLabel} 删除 ${anime?.name ?? entry.animeId}`}
                      className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border text-rose-500"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
                {isEditingCover && (
                  <BangumiSearchPicker
                    kind="anime"
                    initialKeyword={anime?.name ?? ''}
                    currentCoverUrl={anime?.coverUrl ?? ''}
                    onSelect={(payload) => {
                      updateData((prev) =>
                        applyBatchCoverToData(prev, {
                          kind: 'anime',
                          id: entry.animeId,
                          coverUrl: payload.coverUrl,
                          bangumiId: payload.bangumiId,
                          originalName: payload.originalName,
                          year: payload.year,
                        }),
                      );
                      setCoverEditId(null);
                    }}
                  />
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

function CharacterWallEditor() {
  const { data, updateData } = useAppStore();
  const { characterWall, catalog } = data;
  const sections = characterWall.sections;
  const [selectedSectionId, setSelectedSectionId] = useState<string>(sections[0]?.id ?? '');
  const [newName, setNewName] = useState('');
  const [newSource, setNewSource] = useState('');
  const [newComment, setNewComment] = useState('');
  const [showAddPicker, setShowAddPicker] = useState(false);
  const [coverEditId, setCoverEditId] = useState<string | null>(null);

  const activeSection = sections.find((g) => g.id === selectedSectionId) ?? sections[0];
  const activeSectionId = activeSection?.id ?? '';
  const activeSectionLabel = activeSection?.label ?? activeSectionId;

  const handleAddCharacter = (name: string, extra?: Partial<CharacterEntity>) => {
    const trimmed = name.trim();
    if (!trimmed || !activeSectionId) return;
    updateData((prev) => {
      const existing = Object.values(prev.catalog.characters).find(
        (item) => item.name.toLowerCase() === trimmed.toLowerCase(),
      );
      const characterId =
        existing?.id ?? makeUniqueEntityId(prev.catalog.characters, 'character', trimmed);
      const entity: CharacterEntity = existing
        ? {
            ...existing,
            ...(newSource.trim() ? { sourceWork: newSource.trim() } : {}),
            ...(extra?.coverUrl ? { coverUrl: extra.coverUrl } : {}),
            ...(extra?.bangumiId !== undefined ? { bangumiId: extra.bangumiId } : {}),
            ...(extra?.originalName ? { originalName: extra.originalName } : {}),
          }
        : {
            id: characterId,
            kind: 'character',
            name: trimmed,
            ...(newSource.trim() ? { sourceWork: newSource.trim() } : {}),
            ...extra,
          };

      return {
        ...prev,
        catalog: {
          ...prev.catalog,
          characters: {
            ...prev.catalog.characters,
            [characterId]: entity,
          },
        },
        characterWall: {
          ...prev.characterWall,
          sections: prev.characterWall.sections.map((group) => {
            if (group.id !== activeSectionId) return group;
            if (group.entries.some((e) => e.characterId === characterId)) return group;
            return {
              ...group,
              entries: [
                ...group.entries,
                {
                  characterId,
                  ...(newComment.trim() ? { comment: newComment.trim() } : {}),
                },
              ],
            };
          }),
        },
      };
    });
    setNewName('');
    setNewSource('');
    setNewComment('');
    setShowAddPicker(false);
  };

  const handleMoveSection = (fromId: string, characterId: string, toId: string) => {
    if (fromId === toId) return;
    updateData((prev) => {
      const sourceGroup = prev.characterWall.sections.find((g) => g.id === fromId);
      const target = sourceGroup?.entries.find((e) => e.characterId === characterId);
      if (!target) return prev;
      return {
        ...prev,
        characterWall: {
          ...prev.characterWall,
          sections: prev.characterWall.sections.map((group) => {
            if (group.id === fromId) {
              return {
                ...group,
                entries: group.entries.filter((e) => e.characterId !== characterId),
              };
            }
            if (group.id === toId) {
              return {
                ...group,
                entries: [...group.entries.filter((e) => e.characterId !== characterId), target],
              };
            }
            return group;
          }),
        },
      };
    });
  };

  const entries = activeSection?.entries ?? [];

  return (
    <div className="space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold">默认展示样式</span>
        <div className="flex gap-1.5">
          {(
            [
              { id: 'card', label: '卡片模式' },
              { id: 'badge', label: '圆形吧唧' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              aria-pressed={characterWall.displayStyle === opt.id}
              onClick={() =>
                updateData((prev) => ({
                  ...prev,
                  characterWall: {
                    ...prev.characterWall,
                    displayStyle: opt.id,
                  },
                }))
              }
              className="cursor-pointer rounded-full border px-3 py-1 font-semibold"
              style={{
                borderColor:
                  characterWall.displayStyle === opt.id ? 'var(--accent)' : 'var(--border-subtle)',
                backgroundColor:
                  characterWall.displayStyle === opt.id ? 'var(--accent)' : 'var(--bg-surface)',
                color: characterWall.displayStyle === opt.id ? '#ffffff' : 'var(--text-primary)',
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {sections.map((sectionGroup) => {
          const active = activeSectionId === sectionGroup.id;
          const count = sectionGroup.entries.length;
          return (
            <button
              key={sectionGroup.id}
              type="button"
              onClick={() => {
                setSelectedSectionId(sectionGroup.id);
                setCoverEditId(null);
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full border px-3 py-1 font-bold"
              style={{
                borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                backgroundColor: active ? 'var(--accent)' : 'var(--bg-surface)',
                color: active ? '#ffffff' : 'var(--text-primary)',
              }}
            >
              <span>{sectionGroup.label}</span>
              <span className="text-[10px] opacity-80">{count}</span>
            </button>
          );
        })}
      </div>

      <div
        className="space-y-2 rounded-2xl border p-3"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface)',
        }}
      >
        <div className="flex items-center justify-between">
          <span className="font-semibold">新增角色至「{activeSectionLabel}」</span>
          <button
            type="button"
            onClick={() => setShowAddPicker((v) => !v)}
            className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold"
            style={{ color: 'var(--accent)' }}
          >
            <Search className="h-3 w-3" aria-hidden="true" />
            <span>{showAddPicker ? '收起 Bangumi 搜索' : '从 Bangumi 搜索添加'}</span>
          </button>
        </div>
        <div className="grid gap-2 sm:grid-cols-[1fr_130px_1fr_auto]">
          <input
            type="text"
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
            placeholder="角色名"
            className="rounded-xl border bg-transparent px-2.5 py-1.5 focus:border-[var(--accent)] focus:outline-none"
            style={{ borderColor: 'var(--border-subtle)' }}
          />
          <input
            type="text"
            value={newSource}
            onChange={(event) => setNewSource(event.target.value)}
            placeholder="出处作品"
            className="rounded-xl border bg-transparent px-2.5 py-1.5 focus:border-[var(--accent)] focus:outline-none"
            style={{ borderColor: 'var(--border-subtle)' }}
          />
          <input
            type="text"
            value={newComment}
            onChange={(event) => setNewComment(event.target.value)}
            placeholder="厨力短评"
            className="rounded-xl border bg-transparent px-2.5 py-1.5 focus:border-[var(--accent)] focus:outline-none"
            style={{ borderColor: 'var(--border-subtle)' }}
          />
          <button
            type="button"
            onClick={() => handleAddCharacter(newName)}
            className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl px-3 py-1.5 font-semibold text-white"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>添加</span>
          </button>
        </div>
        {showAddPicker && (
          <BangumiSearchPicker
            kind="character"
            initialKeyword={newName}
            onSelect={(payload) =>
              handleAddCharacter(payload.name || newName, {
                coverUrl: payload.coverUrl || undefined,
                bangumiId: payload.bangumiId,
                originalName: payload.originalName,
              })
            }
          />
        )}
      </div>

      <div className="space-y-2">
        {entries.length === 0 ? (
          <div
            className="rounded-xl border border-dashed py-6 text-center"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
          >
            「{activeSectionLabel}」分区暂无角色
          </div>
        ) : (
          entries.map((entry) => {
            const character = catalog.characters[entry.characterId];
            const isEditingCover = coverEditId === entry.characterId;
            return (
              <div
                key={entry.characterId}
                className="space-y-2 rounded-xl border p-2.5"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                <div className="flex flex-wrap items-center gap-2.5">
                  <CoverImage
                    src={character?.coverUrl}
                    alt={character?.name ?? entry.characterId}
                    title={character?.name ?? entry.characterId}
                    width={200}
                    shape={characterWall.displayStyle === 'badge' ? 'circle' : 'rounded'}
                    aspectRatio="1 / 1"
                    showTitleOnFallback={false}
                    className="h-10 w-10 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-bold">{character?.name ?? entry.characterId}</div>
                    <div className="mt-1 grid gap-1.5 sm:grid-cols-2">
                      <input
                        type="text"
                        value={character?.sourceWork ?? ''}
                        placeholder="出处作品"
                        onChange={(event) => {
                          if (!character) return;
                          updateData((prev) => ({
                            ...prev,
                            catalog: {
                              ...prev.catalog,
                              characters: {
                                ...prev.catalog.characters,
                                [entry.characterId]: {
                                  ...prev.catalog.characters[entry.characterId],
                                  sourceWork: event.target.value,
                                },
                              },
                            },
                          }));
                        }}
                        className="rounded-lg border bg-transparent px-2 py-1 text-[11px] focus:border-[var(--accent)] focus:outline-none"
                        style={{ borderColor: 'var(--border-subtle)' }}
                      />
                      <input
                        type="text"
                        value={entry.comment ?? ''}
                        placeholder="厨力短评..."
                        onChange={(event) =>
                          updateData((prev) => ({
                            ...prev,
                            characterWall: {
                              ...prev.characterWall,
                              sections: prev.characterWall.sections.map((group) =>
                                group.id === activeSectionId
                                  ? {
                                      ...group,
                                      entries: group.entries.map((item) =>
                                        item.characterId === entry.characterId
                                          ? { ...item, comment: event.target.value }
                                          : item,
                                      ),
                                    }
                                  : group,
                              ),
                            },
                          }))
                        }
                        className="rounded-lg border bg-transparent px-2 py-1 text-[11px] focus:border-[var(--accent)] focus:outline-none"
                        style={{ borderColor: 'var(--border-subtle)' }}
                      />
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <select
                      aria-label={`移动 ${character?.name ?? entry.characterId} 分区`}
                      value={activeSectionId}
                      onChange={(event) =>
                        handleMoveSection(activeSectionId, entry.characterId, event.target.value)
                      }
                      className="rounded-lg border px-2 py-1 text-[11px]"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: 'var(--bg-canvas)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {sections.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setCoverEditId(isEditingCover ? null : entry.characterId)}
                      aria-label={`更换 ${character?.name ?? entry.characterId} 封面`}
                      className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateData((prev) => ({
                          ...prev,
                          characterWall: {
                            ...prev.characterWall,
                            sections: prev.characterWall.sections.map((group) =>
                              group.id === activeSectionId
                                ? {
                                    ...group,
                                    entries: group.entries.filter(
                                      (item) => item.characterId !== entry.characterId,
                                    ),
                                  }
                                : group,
                            ),
                          },
                        }))
                      }
                      aria-label={`删除 ${character?.name ?? entry.characterId}`}
                      className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border text-rose-500"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
                {isEditingCover && (
                  <BangumiSearchPicker
                    kind="character"
                    initialKeyword={character?.name ?? ''}
                    currentCoverUrl={character?.coverUrl ?? ''}
                    onSelect={(payload) => {
                      updateData((prev) =>
                        applyBatchCoverToData(prev, {
                          kind: 'character',
                          id: entry.characterId,
                          coverUrl: payload.coverUrl,
                          bangumiId: payload.bangumiId,
                          originalName: payload.originalName,
                        }),
                      );
                      setCoverEditId(null);
                    }}
                  />
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

function WatchStatusEditor({
  onArchiveWatching,
}: {
  onArchiveWatching?: (animeId: string) => void;
}) {
  const { data, updateData } = useAppStore();
  const { watchStatus, catalog } = data;
  const [newWatchName, setNewWatchName] = useState('');
  const [newWatchProgress, setNewWatchProgress] = useState('');
  const [newPlanName, setNewPlanName] = useState('');
  const [newPlanPriority, setNewPlanPriority] = useState<'high' | 'normal'>('normal');
  const [pickerTarget, setPickerTarget] = useState<'watching' | 'plan' | null>(null);

  const upsertAnimeAndAddWatching = (name: string, extra?: Partial<AnimeEntity>) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    updateData((prev) => {
      const existing = Object.values(prev.catalog.anime).find(
        (item) => item.name.toLowerCase() === trimmed.toLowerCase(),
      );
      const animeId =
        existing?.id ?? makeUniqueEntityId(prev.catalog.anime, 'anime', trimmed);
      const nextAnimeMap = existing
        ? prev.catalog.anime
        : {
            ...prev.catalog.anime,
            [animeId]: {
              id: animeId,
              kind: 'anime' as const,
              name: trimmed,
              ...extra,
            },
          };
      const already = prev.watchStatus.watching.some((e) => e.animeId === animeId);
      return {
        ...prev,
        catalog: { ...prev.catalog, anime: nextAnimeMap },
        watchStatus: {
          ...prev.watchStatus,
          watching: already
            ? prev.watchStatus.watching
            : [
                ...prev.watchStatus.watching,
                {
                  animeId,
                  ...(newWatchProgress.trim() ? { progress: newWatchProgress.trim() } : {}),
                },
              ],
        },
      };
    });
    setNewWatchName('');
    setNewWatchProgress('');
    setPickerTarget(null);
  };

  const upsertAnimeAndAddPlan = (name: string, extra?: Partial<AnimeEntity>) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    updateData((prev) => {
      const existing = Object.values(prev.catalog.anime).find(
        (item) => item.name.toLowerCase() === trimmed.toLowerCase(),
      );
      const animeId =
        existing?.id ?? makeUniqueEntityId(prev.catalog.anime, 'anime', trimmed);
      const nextAnimeMap = existing
        ? prev.catalog.anime
        : {
            ...prev.catalog.anime,
            [animeId]: {
              id: animeId,
              kind: 'anime' as const,
              name: trimmed,
              ...extra,
            },
          };
      const already = prev.watchStatus.planToWatch.some((e) => e.animeId === animeId);
      return {
        ...prev,
        catalog: { ...prev.catalog, anime: nextAnimeMap },
        watchStatus: {
          ...prev.watchStatus,
          planToWatch: already
            ? prev.watchStatus.planToWatch
            : [
                ...prev.watchStatus.planToWatch,
                { animeId, priority: newPlanPriority },
              ],
        },
      };
    });
    setNewPlanName('');
    setPickerTarget(null);
  };

  return (
    <div className="space-y-5 text-xs">
      {/* 正在追番 */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="font-semibold">正在追番（{watchStatus.watching.length}）</span>
          <button
            type="button"
            onClick={() => setPickerTarget(pickerTarget === 'watching' ? null : 'watching')}
            className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold"
            style={{ color: 'var(--accent)' }}
          >
            <Search className="h-3 w-3" aria-hidden="true" />
            <span>{pickerTarget === 'watching' ? '收起搜索' : '从 Bangumi 添加'}</span>
          </button>
        </div>

        <div className="grid gap-2 sm:grid-cols-[1fr_120px_auto]">
          <input
            type="text"
            value={newWatchName}
            onChange={(event) => setNewWatchName(event.target.value)}
            placeholder="新增在看番剧"
            className="rounded-xl border bg-transparent px-2.5 py-1.5 focus:border-[var(--accent)] focus:outline-none"
            style={{ borderColor: 'var(--border-subtle)' }}
          />
          <input
            type="text"
            value={newWatchProgress}
            onChange={(event) => setNewWatchProgress(event.target.value)}
            placeholder="进度(如 第5话)"
            className="rounded-xl border bg-transparent px-2.5 py-1.5 focus:border-[var(--accent)] focus:outline-none"
            style={{ borderColor: 'var(--border-subtle)' }}
          />
          <button
            type="button"
            onClick={() => upsertAnimeAndAddWatching(newWatchName)}
            className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl px-3 py-1.5 font-semibold text-white"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>添加</span>
          </button>
        </div>

        {pickerTarget === 'watching' && (
          <BangumiSearchPicker
            kind="anime"
            initialKeyword={newWatchName}
            onSelect={(payload) =>
              upsertAnimeAndAddWatching(payload.name || newWatchName, {
                coverUrl: payload.coverUrl || undefined,
                bangumiId: payload.bangumiId,
                originalName: payload.originalName,
                year: payload.year,
              })
            }
          />
        )}

        <div className="space-y-1.5">
          {watchStatus.watching.map((entry) => {
            const name = catalog.anime[entry.animeId]?.name ?? entry.animeId;
            return (
              <div
                key={entry.animeId}
                className="flex flex-wrap items-center gap-2 rounded-xl border p-2"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                <span className="min-w-[80px] flex-1 truncate font-semibold">{name}</span>
                <input
                  type="text"
                  value={entry.progress ?? ''}
                  placeholder="进度"
                  onChange={(event) =>
                    updateData((prev) => ({
                      ...prev,
                      watchStatus: {
                        ...prev.watchStatus,
                        watching: prev.watchStatus.watching.map((item) =>
                          item.animeId === entry.animeId
                            ? { ...item, progress: event.target.value }
                            : item,
                        ),
                      },
                    }))
                  }
                  className="w-24 rounded-lg border bg-transparent px-2 py-1 text-[11px]"
                  style={{ borderColor: 'var(--border-subtle)' }}
                />
                {onArchiveWatching && (
                  <button
                    type="button"
                    onClick={() => onArchiveWatching(entry.animeId)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold"
                    style={{
                      borderColor: 'var(--accent)',
                      color: 'var(--accent)',
                    }}
                  >
                    <Archive className="h-3 w-3" aria-hidden="true" />
                    <span>归档</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    updateData((prev) => ({
                      ...prev,
                      watchStatus: {
                        ...prev.watchStatus,
                        watching: prev.watchStatus.watching.filter(
                          (item) => item.animeId !== entry.animeId,
                        ),
                      },
                    }))
                  }
                  aria-label={`移除在看 ${name}`}
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border text-rose-500"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* 待看清单 */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="font-semibold">待看清单（{watchStatus.planToWatch.length}）</span>
          <button
            type="button"
            onClick={() => setPickerTarget(pickerTarget === 'plan' ? null : 'plan')}
            className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold"
            style={{ color: 'var(--accent)' }}
          >
            <Search className="h-3 w-3" aria-hidden="true" />
            <span>{pickerTarget === 'plan' ? '收起搜索' : '从 Bangumi 添加'}</span>
          </button>
        </div>

        <div className="grid gap-2 sm:grid-cols-[1fr_100px_auto]">
          <input
            type="text"
            value={newPlanName}
            onChange={(event) => setNewPlanName(event.target.value)}
            placeholder="新增待看番剧"
            className="rounded-xl border bg-transparent px-2.5 py-1.5 focus:border-[var(--accent)] focus:outline-none"
            style={{ borderColor: 'var(--border-subtle)' }}
          />
          <select
            value={newPlanPriority}
            onChange={(event) => setNewPlanPriority(event.target.value as 'high' | 'normal')}
            className="rounded-xl border px-2 py-1.5"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-canvas)',
              color: 'var(--text-primary)',
            }}
          >
            <option value="normal">普通</option>
            <option value="high">高优</option>
          </select>
          <button
            type="button"
            onClick={() => upsertAnimeAndAddPlan(newPlanName)}
            className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl px-3 py-1.5 font-semibold text-white"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>添加</span>
          </button>
        </div>

        {pickerTarget === 'plan' && (
          <BangumiSearchPicker
            kind="anime"
            initialKeyword={newPlanName}
            onSelect={(payload) =>
              upsertAnimeAndAddPlan(payload.name || newPlanName, {
                coverUrl: payload.coverUrl || undefined,
                bangumiId: payload.bangumiId,
                originalName: payload.originalName,
                year: payload.year,
              })
            }
          />
        )}

        <div className="space-y-1.5">
          {watchStatus.planToWatch.map((entry) => {
            const name = catalog.anime[entry.animeId]?.name ?? entry.animeId;
            return (
              <div
                key={entry.animeId}
                className="flex flex-wrap items-center gap-2 rounded-xl border p-2"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                <span className="min-w-[80px] flex-1 truncate font-semibold">{name}</span>
                <button
                  type="button"
                  onClick={() =>
                    updateData((prev) => ({
                      ...prev,
                      watchStatus: {
                        ...prev.watchStatus,
                        planToWatch: prev.watchStatus.planToWatch.map((item) =>
                          item.animeId === entry.animeId
                            ? {
                                ...item,
                                priority: item.priority === 'high' ? 'normal' : 'high',
                              }
                            : item,
                        ),
                      },
                    }))
                  }
                  className="cursor-pointer rounded-full border px-2 py-0.5 text-[11px]"
                  style={{
                    borderColor:
                      entry.priority === 'high' ? 'var(--accent)' : 'var(--border-subtle)',
                    color: entry.priority === 'high' ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {entry.priority === 'high' ? '高优' : '普通'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateData((prev) => ({
                      ...prev,
                      watchStatus: {
                        watching: prev.watchStatus.watching.some((w) => w.animeId === entry.animeId)
                          ? prev.watchStatus.watching
                          : [...prev.watchStatus.watching, { animeId: entry.animeId }],
                        planToWatch: prev.watchStatus.planToWatch.filter(
                          (item) => item.animeId !== entry.animeId,
                        ),
                      },
                    }))
                  }
                  className="cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px] font-medium"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  移至在看
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateData((prev) => ({
                      ...prev,
                      watchStatus: {
                        ...prev.watchStatus,
                        planToWatch: prev.watchStatus.planToWatch.filter(
                          (item) => item.animeId !== entry.animeId,
                        ),
                      },
                    }))
                  }
                  aria-label={`移除待看 ${name}`}
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border text-rose-500"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function ModuleContentEditorModal({
  activeModule,
  onClose,
  onArchiveWatching,
  onOpenBatchCover,
}: ModuleContentEditorModalProps) {
  if (!activeModule) return null;
  const meta = MODULE_META[activeModule];

  return (
    <ModalShell
      open
      onClose={onClose}
      title={`编辑「${meta.label}」`}
      subtitle={meta.description}
      maxWidthClassName="max-w-3xl"
      testId={`module-editor-${activeModule}`}
      footer={
        <>
          {onOpenBatchCover && (
            <button
              type="button"
              onClick={onOpenBatchCover}
              className="mr-auto inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold"
              style={{
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <ImagePlus className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
              <span>批量补全缺失封面</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-full px-5 py-1.5 text-xs font-semibold text-white"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            完成
          </button>
        </>
      }
    >
      {activeModule === 'hero' && <HeroEditor />}
      {activeModule === 'annualTimeline' && <AnnualTimelineEditor />}
      {activeModule === 'animeTierWall' && <AnimeTierWallEditor />}
      {activeModule === 'characterWall' && <CharacterWallEditor />}
      {activeModule === 'watchStatus' && (
        <WatchStatusEditor onArchiveWatching={onArchiveWatching} />
      )}
      {activeModule === 'h2lRanking' && (
        <div
          className="rounded-2xl border border-dashed p-6 text-center text-xs"
          style={{
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-secondary)',
          }}
        >
          「从夯到拉排行器」的多榜单增删、拖拽排位与长图导出操作已集成在模块卡片内。
        </div>
      )}
    </ModalShell>
  );
}
