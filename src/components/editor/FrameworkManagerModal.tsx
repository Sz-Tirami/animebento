import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  Heart,
  Layers,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { AnimeTierGroup, CharacterSectionGroup } from '../../types/schema';
import {
  ANIME_TIER_FRAMEWORK_PRESETS,
  type AnimeTierFrameworkPreset,
} from '../../data/defaults';
import { useAppStore } from '../../store/useAppStore';
import { ModalShell } from '../common/ModalShell';

export interface FrameworkManagerModalProps {
  open: boolean;
  initialTab?: 'anime' | 'character';
  onClose: () => void;
}

const DEFAULT_COLORS = [
  '#e11d48',
  '#f59e0b',
  '#6366f1',
  '#10b981',
  '#0ea5e9',
  '#8b5cf6',
  '#f97316',
  '#64748b',
];

function makeUniqueGroupId(existingIds: Iterable<string>, prefix: string): string {
  const used = new Set(existingIds);
  let counter = used.size + 1;
  while (used.has(`${prefix}-${counter}`)) {
    counter += 1;
  }
  return `${prefix}-${counter}`;
}

function normalizeHexColor(value: string, fallback: string): string {
  const trimmed = value.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed : fallback;
}

function hasOwnKey(record: Record<string, string>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function removeDraftKey(record: Record<string, string>, key: string): Record<string, string> {
  if (!hasOwnKey(record, key)) return record;
  const next = { ...record };
  delete next[key];
  return next;
}

function dedupeById<T>(items: readonly T[], getId: (item: T) => string): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const item of items) {
    const id = getId(item);
    if (seen.has(id)) continue;
    seen.add(id);
    result.push(item);
  }
  return result;
}

function mergeUniqueById<T>(
  existing: readonly T[],
  incoming: readonly T[],
  getId: (item: T) => string,
): T[] {
  return dedupeById([...existing, ...incoming], getId);
}

function FrameworkManagerSession({
  initialTab,
  onClose,
}: {
  initialTab: 'anime' | 'character';
  onClose: () => void;
}) {
  const { data, updateData, setAnimeTierWallConfig, setCharacterWallConfig } = useAppStore();
  const [activeTab, setActiveTab] = useState<'anime' | 'character'>(initialTab);
  const [pendingDeleteTierId, setPendingDeleteTierId] = useState<string | null>(null);
  const [tierTransferTargetId, setTierTransferTargetId] = useState<string>('');
  const [pendingDeleteSectionId, setPendingDeleteSectionId] = useState<string | null>(null);
  const [sectionTransferTargetId, setSectionTransferTargetId] = useState<string>('');
  const [watchingBadgeDraft, setWatchingBadgeDraft] = useState<string | null>(null);
  const [tierLabelDrafts, setTierLabelDrafts] = useState<Record<string, string>>({});
  const [tierSubtitleDrafts, setTierSubtitleDrafts] = useState<Record<string, string>>({});
  const [sectionLabelDrafts, setSectionLabelDrafts] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<string | null>(null);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showFeedback = (message: string) => {
    setFeedback(message);
    if (feedbackTimerRef.current !== null) {
      clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = setTimeout(() => {
      feedbackTimerRef.current = null;
      setFeedback(null);
    }, 3200);
  };

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) {
        clearTimeout(feedbackTimerRef.current);
        feedbackTimerRef.current = null;
      }
    };
  }, []);

  const tiers = data.animeTierWall.tiers;
  const sections = data.characterWall.sections;
  const watchingBadgeLabel = data.animeTierWall.watchingBadgeLabel ?? '在看';
  const displayWatchingBadge = watchingBadgeDraft ?? watchingBadgeLabel;

  /* ---------- 本地草稿提交辅助（防清空回弹与吞尾随空格） ---------- */

  const commitWatchingBadge = () => {
    if (watchingBadgeDraft === null) return;
    const trimmed = watchingBadgeDraft.trim();
    setWatchingBadgeDraft(null);
    if (trimmed !== watchingBadgeLabel) {
      setAnimeTierWallConfig((prev) => ({
        ...prev,
        watchingBadgeLabel: trimmed,
      }));
    }
  };

  const commitTierLabel = (tierId: string) => {
    if (!hasOwnKey(tierLabelDrafts, tierId)) return;
    const trimmed = tierLabelDrafts[tierId].trim();
    setTierLabelDrafts((prev) => removeDraftKey(prev, tierId));
    if (!trimmed) return;
    setAnimeTierWallConfig((prev) => ({
      ...prev,
      tiers: prev.tiers.map((tier) =>
        tier.id === tierId && tier.label !== trimmed ? { ...tier, label: trimmed } : tier,
      ),
    }));
  };

  const commitTierSubtitle = (tierId: string) => {
    if (!hasOwnKey(tierSubtitleDrafts, tierId)) return;
    const trimmed = tierSubtitleDrafts[tierId].trim();
    const nextSubtitle = trimmed || undefined;
    setTierSubtitleDrafts((prev) => removeDraftKey(prev, tierId));
    setAnimeTierWallConfig((prev) => ({
      ...prev,
      tiers: prev.tiers.map((tier) =>
        tier.id === tierId && tier.subtitle !== nextSubtitle
          ? { ...tier, subtitle: nextSubtitle }
          : tier,
      ),
    }));
  };

  const commitSectionLabel = (sectionId: string) => {
    if (!hasOwnKey(sectionLabelDrafts, sectionId)) return;
    const trimmed = sectionLabelDrafts[sectionId].trim();
    setSectionLabelDrafts((prev) => removeDraftKey(prev, sectionId));
    if (!trimmed) return;
    setCharacterWallConfig((prev) => ({
      ...prev,
      sections: prev.sections.map((section) =>
        section.id === sectionId && section.label !== trimmed
          ? { ...section, label: trimmed }
          : section,
      ),
    }));
  };

  const flushAllDrafts = () => {
    const hasBadgeDraft = watchingBadgeDraft !== null;
    const badgeTrimmed = hasBadgeDraft ? watchingBadgeDraft.trim() : undefined;
    const labelDraftEntries = Object.entries(tierLabelDrafts);
    const subtitleDraftEntries = Object.entries(tierSubtitleDrafts);
    const sectionDraftEntries = Object.entries(sectionLabelDrafts);

    if (hasBadgeDraft || labelDraftEntries.length > 0 || subtitleDraftEntries.length > 0) {
      setAnimeTierWallConfig((prev) => {
        let changed = false;
        let nextBadge = prev.watchingBadgeLabel;
        if (hasBadgeDraft && badgeTrimmed !== undefined && nextBadge !== badgeTrimmed) {
          nextBadge = badgeTrimmed;
          changed = true;
        }
        const nextTiers = prev.tiers.map((tier) => {
          let updated = tier;
          if (hasOwnKey(tierLabelDrafts, tier.id)) {
            const trimmedLabel = tierLabelDrafts[tier.id].trim();
            if (trimmedLabel && updated.label !== trimmedLabel) {
              updated = { ...updated, label: trimmedLabel };
              changed = true;
            }
          }
          if (hasOwnKey(tierSubtitleDrafts, tier.id)) {
            const nextSubtitle = tierSubtitleDrafts[tier.id].trim() || undefined;
            if (updated.subtitle !== nextSubtitle) {
              updated = { ...updated, subtitle: nextSubtitle };
              changed = true;
            }
          }
          return updated;
        });
        return changed ? { ...prev, watchingBadgeLabel: nextBadge, tiers: nextTiers } : prev;
      });
    }

    if (sectionDraftEntries.length > 0) {
      setCharacterWallConfig((prev) => {
        let changed = false;
        const nextSections = prev.sections.map((section) => {
          if (!hasOwnKey(sectionLabelDrafts, section.id)) return section;
          const trimmedLabel = sectionLabelDrafts[section.id].trim();
          if (trimmedLabel && section.label !== trimmedLabel) {
            changed = true;
            return { ...section, label: trimmedLabel };
          }
          return section;
        });
        return changed ? { ...prev, sections: nextSections } : prev;
      });
    }

    if (hasBadgeDraft) setWatchingBadgeDraft(null);
    if (labelDraftEntries.length > 0) setTierLabelDrafts({});
    if (subtitleDraftEntries.length > 0) setTierSubtitleDrafts({});
    if (sectionDraftEntries.length > 0) setSectionLabelDrafts({});
  };

  const handleClose = () => {
    flushAllDrafts();
    onClose();
  };

  const handleSwitchTab = (tab: 'anime' | 'character') => {
    if (tab === activeTab) return;
    flushAllDrafts();
    setActiveTab(tab);
  };

  const handleWatchingBadgeChange = (nextValue: string) => {
    setWatchingBadgeDraft(nextValue);
    if (nextValue === nextValue.trim()) {
      setAnimeTierWallConfig((prev) => ({
        ...prev,
        watchingBadgeLabel: nextValue,
      }));
    }
  };

  const handleTierLabelChange = (tierId: string, nextValue: string) => {
    setTierLabelDrafts((prev) => ({ ...prev, [tierId]: nextValue }));
    if (nextValue.trim() !== '' && nextValue === nextValue.trim()) {
      handlePatchTier(tierId, { label: nextValue });
    }
  };

  const handleTierSubtitleChange = (tierId: string, nextValue: string) => {
    setTierSubtitleDrafts((prev) => ({ ...prev, [tierId]: nextValue }));
    if (nextValue === nextValue.trim()) {
      handlePatchTier(tierId, { subtitle: nextValue || undefined });
    }
  };

  const handleSectionLabelChange = (sectionId: string, nextValue: string) => {
    setSectionLabelDrafts((prev) => ({ ...prev, [sectionId]: nextValue }));
    if (nextValue.trim() !== '' && nextValue === nextValue.trim()) {
      handlePatchSection(sectionId, { label: nextValue });
    }
  };

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      event.currentTarget.blur();
    }
  };

  /* ---------- 番剧档位操作 ---------- */

  const handleAddTier = () => {
    const newId = makeUniqueGroupId(
      tiers.map((t) => t.id),
      'tier-custom',
    );
    const color = DEFAULT_COLORS[tiers.length % DEFAULT_COLORS.length];
    const nextTier: AnimeTierGroup = {
      id: newId,
      label: `新档位 ${tiers.length + 1}`,
      color,
      entries: [],
    };
    setAnimeTierWallConfig((prev) => ({
      ...prev,
      tiers: [...prev.tiers, nextTier],
    }));
    showFeedback(`已新增档位「${nextTier.label}」`);
  };

  const handleMoveTier = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= tiers.length) return;
    setAnimeTierWallConfig((prev) => {
      const next = [...prev.tiers];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return { ...prev, tiers: next };
    });
  };

  const handlePatchTier = (
    tierId: string,
    patch: Partial<Omit<AnimeTierGroup, 'id' | 'entries'>>,
  ) => {
    setAnimeTierWallConfig((prev) => ({
      ...prev,
      tiers: prev.tiers.map((tier) => (tier.id === tierId ? { ...tier, ...patch } : tier)),
    }));
  };

  const handleRequestDeleteTier = (tier: AnimeTierGroup) => {
    if (tiers.length <= 1) return;
    const hasLinkedLogs = (data.annualWatchLogs ?? []).some((log) => log.tierId === tier.id);
    if (tier.entries.length === 0 && !hasLinkedLogs) {
      setTierLabelDrafts((prev) => removeDraftKey(prev, tier.id));
      setTierSubtitleDrafts((prev) => removeDraftKey(prev, tier.id));
      setAnimeTierWallConfig((prev) => ({
        ...prev,
        tiers: prev.tiers.filter((t) => t.id !== tier.id),
      }));
      if (pendingDeleteTierId === tier.id) {
        setPendingDeleteTierId(null);
      }
      showFeedback(`已删除空档位「${tier.label}」`);
      return;
    }
    const firstOther = tiers.find((t) => t.id !== tier.id);
    setPendingDeleteTierId(tier.id);
    setTierTransferTargetId(firstOther?.id ?? '');
  };

  const handleConfirmDeleteTier = (tier: AnimeTierGroup) => {
    if (tiers.length <= 1) return;
    const liveOtherTiers = tiers.filter((t) => t.id !== tier.id);
    const validTarget =
      liveOtherTiers.find((t) => t.id === tierTransferTargetId) ?? liveOtherTiers[0];
    if (!validTarget) return;

    updateData((prev) => {
      const source = prev.animeTierWall.tiers.find((t) => t.id === tier.id);
      if (!source || prev.animeTierWall.tiers.length <= 1) return prev;
      const otherTiers = prev.animeTierWall.tiers.filter((t) => t.id !== tier.id);
      const target = otherTiers.find((t) => t.id === validTarget.id) ?? otherTiers[0];
      if (!target) return prev;

      const nextTiers = otherTiers.map((t) =>
        t.id === target.id
          ? {
              ...t,
              entries: mergeUniqueById(t.entries, source.entries, (entry) => entry.animeId),
            }
          : t,
      );
      const nextLogs = prev.annualWatchLogs?.map((log) =>
        log.tierId === tier.id ? { ...log, tierId: target.id } : log,
      );

      return {
        ...prev,
        animeTierWall: {
          ...prev.animeTierWall,
          tiers: nextTiers,
        },
        ...(nextLogs !== undefined ? { annualWatchLogs: nextLogs } : {}),
      };
    });
    setTierLabelDrafts((prev) => removeDraftKey(prev, tier.id));
    setTierSubtitleDrafts((prev) => removeDraftKey(prev, tier.id));
    setPendingDeleteTierId(null);
    setTierTransferTargetId('');
    showFeedback(
      `已删除「${tier.label}」，并将 ${tier.entries.length} 部番剧转移至「${validTarget.label}」`,
    );
  };

  const handleApplyPreset = (preset: AnimeTierFrameworkPreset) => {
    const totalBefore = tiers.reduce((sum, t) => sum + t.entries.length, 0);
    updateData((prev) => {
      const oldTiers = prev.animeTierWall.tiers;
      const targetCount = preset.tiers.length;
      const mappedTiers: AnimeTierGroup[] = preset.tiers.map((tpl, idx) => {
        if (idx < targetCount - 1) {
          return {
            ...tpl,
            entries: dedupeById(
              oldTiers[idx] ? oldTiers[idx].entries : [],
              (entry) => entry.animeId,
            ),
          };
        }
        // 末档：合并所有下标 >= idx 的已有条目并按 animeId 去重，严禁丢弃任何番剧
        const overflowEntries = dedupeById(
          oldTiers.slice(idx).flatMap((t) => t.entries),
          (entry) => entry.animeId,
        );
        return {
          ...tpl,
          entries: overflowEntries,
        };
      });

      const oldToNewTierId = new Map<string, string>();
      oldTiers.forEach((oldTier, oldIndex) => {
        const mappedIndex = Math.min(oldIndex, mappedTiers.length - 1);
        oldToNewTierId.set(oldTier.id, mappedTiers[mappedIndex].id);
      });

      const nextLogs = prev.annualWatchLogs?.map((log) => {
        const nextTierId = oldToNewTierId.get(log.tierId);
        return nextTierId && nextTierId !== log.tierId
          ? { ...log, tierId: nextTierId }
          : log;
      });

      return {
        ...prev,
        animeTierWall: {
          ...prev.animeTierWall,
          tiers: mappedTiers,
        },
        ...(nextLogs !== undefined ? { annualWatchLogs: nextLogs } : {}),
      };
    });
    setTierLabelDrafts({});
    setTierSubtitleDrafts({});
    setPendingDeleteTierId(null);
    setTierTransferTargetId('');
    showFeedback(`已套用预设「${preset.name}」，完整保留 ${totalBefore} 部番剧`);
  };

  /* ---------- 本命角色分区操作 ---------- */

  const handleAddSection = () => {
    const newId = makeUniqueGroupId(
      sections.map((s) => s.id),
      'sec-custom',
    );
    const color = DEFAULT_COLORS[sections.length % DEFAULT_COLORS.length];
    const nextSection: CharacterSectionGroup = {
      id: newId,
      label: `新分区 ${sections.length + 1}`,
      color,
      warmStyle: false,
      entries: [],
    };
    setCharacterWallConfig((prev) => ({
      ...prev,
      sections: [...prev.sections, nextSection],
    }));
    showFeedback(`已新增分区「${nextSection.label}」`);
  };

  const handleMoveSection = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= sections.length) return;
    setCharacterWallConfig((prev) => {
      const next = [...prev.sections];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return { ...prev, sections: next };
    });
  };

  const handlePatchSection = (
    sectionId: string,
    patch: Partial<Omit<CharacterSectionGroup, 'id' | 'entries'>>,
  ) => {
    setCharacterWallConfig((prev) => ({
      ...prev,
      sections: prev.sections.map((section) =>
        section.id === sectionId ? { ...section, ...patch } : section,
      ),
    }));
  };

  const handleRequestDeleteSection = (section: CharacterSectionGroup) => {
    if (sections.length <= 1) return;
    if (section.entries.length === 0) {
      setSectionLabelDrafts((prev) => removeDraftKey(prev, section.id));
      setCharacterWallConfig((prev) => ({
        ...prev,
        sections: prev.sections.filter((s) => s.id !== section.id),
      }));
      if (pendingDeleteSectionId === section.id) {
        setPendingDeleteSectionId(null);
      }
      showFeedback(`已删除空分区「${section.label}」`);
      return;
    }
    const firstOther = sections.find((s) => s.id !== section.id);
    setPendingDeleteSectionId(section.id);
    setSectionTransferTargetId(firstOther?.id ?? '');
  };

  const handleConfirmDeleteSection = (section: CharacterSectionGroup) => {
    if (sections.length <= 1) return;
    const liveOtherSections = sections.filter((s) => s.id !== section.id);
    const validTarget =
      liveOtherSections.find((s) => s.id === sectionTransferTargetId) ?? liveOtherSections[0];
    if (!validTarget) return;

    setCharacterWallConfig((prev) => {
      const source = prev.sections.find((s) => s.id === section.id);
      if (!source || prev.sections.length <= 1) return prev;
      const otherSections = prev.sections.filter((s) => s.id !== section.id);
      const target = otherSections.find((s) => s.id === validTarget.id) ?? otherSections[0];
      if (!target) return prev;
      return {
        ...prev,
        sections: otherSections.map((s) =>
          s.id === target.id
            ? {
                ...s,
                entries: mergeUniqueById(
                  s.entries,
                  source.entries,
                  (entry) => entry.characterId,
                ),
              }
            : s,
        ),
      };
    });
    setSectionLabelDrafts((prev) => removeDraftKey(prev, section.id));
    setPendingDeleteSectionId(null);
    setSectionTransferTargetId('');
    showFeedback(
      `已删除「${section.label}」，并将 ${section.entries.length} 位角色转移至「${validTarget.label}」`,
    );
  };

  const tabClass = (tab: 'anime' | 'character') =>
    `inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-all ${
      activeTab === tab
        ? 'bg-[var(--accent)] text-white shadow-xs'
        : 'text-[var(--text-secondary)] hover:bg-black/5 hover:text-[var(--text-primary)] dark:hover:bg-white/10'
    }`;

  return (
    <ModalShell
      open
      onClose={handleClose}
      title="管理档位与分区框架"
      subtitle="所有修改即时同步并自动保存为本地草稿；删除非空分组时会先转移条目"
      maxWidthClassName="max-w-3xl"
      testId="framework-manager-modal"
      footer={
        <>
          {feedback && (
            <span
              role="status"
              className="mr-auto inline-flex items-center gap-1.5 rounded-full bg-emerald-500/12 px-3 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300"
            >
              <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{feedback}</span>
            </span>
          )}
          <button
            type="button"
            onClick={handleClose}
            className="cursor-pointer rounded-full px-5 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            完成
          </button>
        </>
      }
    >
      <div className="space-y-4 text-xs">
        {/* 双 Tab 切换 */}
        <div
          role="tablist"
          aria-label="框架管理分类"
          className="inline-flex flex-wrap gap-1 rounded-full border p-1"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'anime'}
            onClick={() => handleSwitchTab('anime')}
            className={tabClass('anime')}
          >
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            <span>番剧档位框架</span>
            <span className="opacity-80 tabular-nums">({tiers.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'character'}
            onClick={() => handleSwitchTab('character')}
            className={tabClass('character')}
          >
            <Heart className="h-3.5 w-3.5" aria-hidden="true" />
            <span>本命角色分区</span>
            <span className="opacity-80 tabular-nums">({sections.length})</span>
          </button>
        </div>

        {/* Tab 1: 番剧档位框架 */}
        {activeTab === 'anime' && (
          <div role="tabpanel" aria-label="番剧档位框架" className="space-y-4">
            {/* 顶栏配置：「在看」联动角标文案 + 一键预设 */}
            <div className="grid gap-3 md:grid-cols-2">
              <div
                className="space-y-1.5 rounded-2xl border p-3.5"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                <label htmlFor="watching-badge-label" className="block font-semibold">
                  「在看」联动角标文案
                </label>
                <input
                  id="watching-badge-label"
                  type="text"
                  maxLength={12}
                  value={displayWatchingBadge}
                  onChange={(event) => handleWatchingBadgeChange(event.target.value)}
                  onBlur={commitWatchingBadge}
                  onKeyDown={handleInputKeyDown}
                  placeholder="例如：在看 / 追番中"
                  className="w-full rounded-xl border bg-transparent px-3 py-1.5 text-xs focus:border-[var(--accent)] focus:outline-none"
                  style={{ borderColor: 'var(--border-subtle)' }}
                />
                <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  {displayWatchingBadge.trim() === ''
                    ? '当前已留空：将隐藏分级墙上的自动「在看」角标'
                    : '留空将隐藏分级墙上的自动「在看」角标'}
                </p>
              </div>

              <div
                className="space-y-2 rounded-2xl border p-3.5"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                <div className="flex items-center gap-1.5 font-semibold">
                  <Sparkles className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
                  <span>一键套用预设（不丢番剧）</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {ANIME_TIER_FRAMEWORK_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleApplyPreset(preset)}
                      className="cursor-pointer rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: 'var(--bg-canvas)',
                      }}
                    >
                      {preset.name}
                    </button>
                  ))}
                </div>
                <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  按下标映射现有条目；若原档位多于目标预设，多余条目自动并入末档。
                </p>
              </div>
            </div>

            {/* 档位列表 */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold">
                  当前档位列表（共{' '}
                  {tiers.reduce((sum, tier) => sum + tier.entries.length, 0)} 部番剧）
                </span>
                <button
                  type="button"
                  onClick={handleAddTier}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-semibold text-white transition-opacity hover:opacity-90"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>新增档位</span>
                </button>
              </div>

              <div className="space-y-2.5">
                {tiers.map((tier, index) => {
                  const isDeleting = pendingDeleteTierId === tier.id;
                  const canDelete = tiers.length > 1;
                  const otherTiers = tiers.filter((t) => t.id !== tier.id);
                  const safeHex = normalizeHexColor(tier.color, '#6366f1');

                  return (
                    <div
                      key={tier.id}
                      data-framework-tier={tier.id}
                      className="space-y-2.5 rounded-2xl border p-3"
                      style={{
                        borderColor: isDeleting ? '#f59e0b' : 'var(--border-subtle)',
                        backgroundColor: 'var(--bg-surface)',
                      }}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        {/* 排序按钮 */}
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            disabled={index === 0}
                            onClick={() => handleMoveTier(index, -1)}
                            aria-label={`上移档位 ${tier.label}`}
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border transition-opacity hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-35"
                            style={{ borderColor: 'var(--border-subtle)' }}
                          >
                            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={index === tiers.length - 1}
                            onClick={() => handleMoveTier(index, 1)}
                            aria-label={`下移档位 ${tier.label}`}
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border transition-opacity hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-35"
                            style={{ borderColor: 'var(--border-subtle)' }}
                          >
                            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>

                        {/* 名称 */}
                        <label className="min-w-[92px] flex-1 space-y-0.5 sm:max-w-[130px]">
                          <span className="sr-only">档位名称 {tier.label}</span>
                          <input
                            type="text"
                            value={
                              hasOwnKey(tierLabelDrafts, tier.id)
                                ? tierLabelDrafts[tier.id]
                                : tier.label
                            }
                            aria-label={`档位名称 ${index + 1}`}
                            onChange={(event) =>
                              handleTierLabelChange(tier.id, event.target.value)
                            }
                            onBlur={() => commitTierLabel(tier.id)}
                            onKeyDown={handleInputKeyDown}
                            placeholder="档位名"
                            className="w-full rounded-xl border bg-transparent px-2.5 py-1.5 text-xs font-bold focus:border-[var(--accent)] focus:outline-none"
                            style={{ borderColor: 'var(--border-subtle)' }}
                          />
                        </label>

                        {/* 副标题 / 梗名 */}
                        <label className="min-w-[130px] flex-[1.5] space-y-0.5">
                          <span className="sr-only">副标题 {tier.label}</span>
                          <input
                            type="text"
                            value={
                              hasOwnKey(tierSubtitleDrafts, tier.id)
                                ? tierSubtitleDrafts[tier.id]
                                : (tier.subtitle ?? '')
                            }
                            aria-label={`档位副标题 ${index + 1}`}
                            onChange={(event) =>
                              handleTierSubtitleChange(tier.id, event.target.value)
                            }
                            onBlur={() => commitTierSubtitle(tier.id)}
                            onKeyDown={handleInputKeyDown}
                            placeholder="可选副标题 / 梗名"
                            className="w-full rounded-xl border bg-transparent px-2.5 py-1.5 text-xs focus:border-[var(--accent)] focus:outline-none"
                            style={{ borderColor: 'var(--border-subtle)' }}
                          />
                        </label>

                        {/* 颜色选择器 + Hex 展示 */}
                        <div className="flex shrink-0 items-center gap-1.5">
                          <input
                            type="color"
                            value={safeHex}
                            aria-label={`档位颜色 ${tier.label}`}
                            onChange={(event) =>
                              handlePatchTier(tier.id, { color: event.target.value })
                            }
                            className="h-7 w-7 cursor-pointer rounded-md border bg-transparent p-0.5"
                            style={{ borderColor: 'var(--border-subtle)' }}
                          />
                          <span
                            className="w-[62px] font-mono text-[11px] uppercase"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            {tier.color}
                          </span>
                        </div>

                        {/* 条目数 + 删除 */}
                        <div className="ml-auto flex shrink-0 items-center gap-2">
                          <span
                            className="rounded-full border px-2 py-0.5 text-[11px] font-medium tabular-nums"
                            style={{
                              borderColor: 'var(--border-subtle)',
                              color: 'var(--text-secondary)',
                            }}
                          >
                            {tier.entries.length} 部
                          </span>
                          <button
                            type="button"
                            disabled={!canDelete}
                            onClick={() => handleRequestDeleteTier(tier)}
                            aria-label={`删除档位 ${tier.label}`}
                            title={
                              canDelete
                                ? tier.entries.length > 0
                                  ? '删除前需先将档位内番剧转移至其他档位'
                                  : '删除空档位'
                                : '至少保留 1 个档位'
                            }
                            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border px-2 text-[11px] font-medium text-rose-600 transition-colors hover:bg-rose-500/10 disabled:cursor-not-allowed disabled:opacity-35 dark:text-rose-400"
                            style={{ borderColor: 'var(--border-subtle)' }}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span className="hidden sm:inline">删除</span>
                          </button>
                        </div>
                      </div>

                      {/* 删除非空档位转移确认 */}
                      {isDeleting && otherTiers.length > 0 && (
                        <div
                          role="region"
                          aria-label={`转移并删除档位 ${tier.label}`}
                          className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-400/50 bg-amber-500/10 p-2.5 text-[11px]"
                        >
                          <AlertTriangle
                            className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
                            aria-hidden="true"
                          />
                          <span className="font-medium text-amber-900 dark:text-amber-100">
                            该档位关联了 <strong>{tier.entries.length}</strong> 部番剧及{' '}
                            <strong>
                              {(data.annualWatchLogs ?? []).filter((log) => log.tierId === tier.id)
                                .length}
                            </strong>{' '}
                            条年度追番记录，请选择转移目标档位：
                          </span>
                          <select
                            value={
                              otherTiers.some((t) => t.id === tierTransferTargetId)
                                ? tierTransferTargetId
                                : (otherTiers[0]?.id ?? '')
                            }
                            aria-label={`选择 ${tier.label} 的转移目标档位`}
                            onChange={(event) => setTierTransferTargetId(event.target.value)}
                            className="rounded-lg border px-2 py-1 text-xs font-semibold focus:border-[var(--accent)] focus:outline-none"
                            style={{
                              borderColor: 'var(--border-subtle)',
                              backgroundColor: 'var(--bg-canvas)',
                              color: 'var(--text-primary)',
                            }}
                          >
                            {otherTiers.map((target) => (
                              <option key={target.id} value={target.id}>
                                {target.label}
                                {target.subtitle ? ` · ${target.subtitle}` : ''}
                              </option>
                            ))}
                          </select>
                          <div className="ml-auto flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setPendingDeleteTierId(null);
                                setTierTransferTargetId('');
                              }}
                              className="cursor-pointer rounded-lg border px-2.5 py-1 font-medium"
                              style={{ borderColor: 'var(--border-subtle)' }}
                            >
                              取消
                            </button>
                            <button
                              type="button"
                              onClick={() => handleConfirmDeleteTier(tier)}
                              className="cursor-pointer rounded-lg bg-rose-600 px-2.5 py-1 font-semibold text-white hover:bg-rose-700"
                            >
                              确认删除转移
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: 本命角色分区 */}
        {activeTab === 'character' && (
          <div role="tabpanel" aria-label="本命角色分区" className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="font-semibold">
                当前角色分区（共{' '}
                {sections.reduce((sum, sec) => sum + sec.entries.length, 0)} 位角色）
              </span>
              <button
                type="button"
                onClick={handleAddSection}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-semibold text-white transition-opacity hover:opacity-90"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>新增分区</span>
              </button>
            </div>

            <div className="space-y-2.5">
              {sections.map((section, index) => {
                const isDeleting = pendingDeleteSectionId === section.id;
                const canDelete = sections.length > 1;
                const otherSections = sections.filter((s) => s.id !== section.id);
                const safeHex = normalizeHexColor(section.color ?? '#6366f1', '#6366f1');

                return (
                  <div
                    key={section.id}
                    data-framework-section={section.id}
                    className="space-y-2.5 rounded-2xl border p-3"
                    style={{
                      borderColor: isDeleting ? '#f59e0b' : 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-surface)',
                    }}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      {/* 排序按钮 */}
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          disabled={index === 0}
                          onClick={() => handleMoveSection(index, -1)}
                          aria-label={`上移分区 ${section.label}`}
                          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border transition-opacity hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-35"
                          style={{ borderColor: 'var(--border-subtle)' }}
                        >
                          <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={index === sections.length - 1}
                          onClick={() => handleMoveSection(index, 1)}
                          aria-label={`下移分区 ${section.label}`}
                          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border transition-opacity hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-35"
                          style={{ borderColor: 'var(--border-subtle)' }}
                        >
                          <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>

                      {/* 名称 */}
                      <label className="min-w-[110px] flex-1 sm:max-w-[180px]">
                        <span className="sr-only">分区名称 {section.label}</span>
                        <input
                          type="text"
                          value={
                            hasOwnKey(sectionLabelDrafts, section.id)
                              ? sectionLabelDrafts[section.id]
                              : section.label
                          }
                          aria-label={`分区名称 ${index + 1}`}
                          onChange={(event) =>
                            handleSectionLabelChange(section.id, event.target.value)
                          }
                          onBlur={() => commitSectionLabel(section.id)}
                          onKeyDown={handleInputKeyDown}
                          placeholder="分区名"
                          className="w-full rounded-xl border bg-transparent px-2.5 py-1.5 text-xs font-bold focus:border-[var(--accent)] focus:outline-none"
                          style={{ borderColor: 'var(--border-subtle)' }}
                        />
                      </label>

                      {/* 颜色 */}
                      <div className="flex shrink-0 items-center gap-1.5">
                        <input
                          type="color"
                          value={safeHex}
                          aria-label={`分区颜色 ${section.label}`}
                          onChange={(event) =>
                            handlePatchSection(section.id, { color: event.target.value })
                          }
                          className="h-7 w-7 cursor-pointer rounded-md border bg-transparent p-0.5"
                          style={{ borderColor: 'var(--border-subtle)' }}
                        />
                        <span
                          className="w-[62px] font-mono text-[11px] uppercase"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          {safeHex}
                        </span>
                      </div>

                      {/* 暖色调开关 */}
                      <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium select-none"
                        style={{
                          borderColor: section.warmStyle
                            ? 'var(--daughter-warm-border, #fdba74)'
                            : 'var(--border-subtle)',
                          backgroundColor: section.warmStyle
                            ? 'var(--daughter-warm-bg, rgba(249,115,22,0.12))'
                            : 'transparent',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(section.warmStyle)}
                          aria-label={`分区暖色调 ${section.label}`}
                          onChange={(event) =>
                            handlePatchSection(section.id, {
                              warmStyle: event.target.checked,
                            })
                          }
                          className="h-3.5 w-3.5 accent-orange-500"
                        />
                        <span>暖色调</span>
                      </label>

                      {/* 人数 + 删除 */}
                      <div className="ml-auto flex shrink-0 items-center gap-2">
                        <span
                          className="rounded-full border px-2 py-0.5 text-[11px] font-medium tabular-nums"
                          style={{
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          {section.entries.length} 位
                        </span>
                        <button
                          type="button"
                          disabled={!canDelete}
                          onClick={() => handleRequestDeleteSection(section)}
                          aria-label={`删除分区 ${section.label}`}
                          title={
                            canDelete
                              ? section.entries.length > 0
                                ? '删除前需先将分区内角色转移至其他分区'
                                : '删除空分区'
                              : '至少保留 1 个分区'
                          }
                          className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border px-2 text-[11px] font-medium text-rose-600 transition-colors hover:bg-rose-500/10 disabled:cursor-not-allowed disabled:opacity-35 dark:text-rose-400"
                          style={{ borderColor: 'var(--border-subtle)' }}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span className="hidden sm:inline">删除</span>
                        </button>
                      </div>
                    </div>

                    {/* 删除非空分区转移确认 */}
                    {isDeleting && otherSections.length > 0 && (
                      <div
                        role="region"
                        aria-label={`转移并删除分区 ${section.label}`}
                        className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-400/50 bg-amber-500/10 p-2.5 text-[11px]"
                      >
                        <AlertTriangle
                          className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
                          aria-hidden="true"
                        />
                        <span className="font-medium text-amber-900 dark:text-amber-100">
                          该分区内有 <strong>{section.entries.length}</strong> 位角色，请选择转移目标分区：
                        </span>
                        <select
                          value={
                            otherSections.some((s) => s.id === sectionTransferTargetId)
                              ? sectionTransferTargetId
                              : (otherSections[0]?.id ?? '')
                          }
                          aria-label={`选择 ${section.label} 的转移目标分区`}
                          onChange={(event) => setSectionTransferTargetId(event.target.value)}
                          className="rounded-lg border px-2 py-1 text-xs font-semibold focus:border-[var(--accent)] focus:outline-none"
                          style={{
                            borderColor: 'var(--border-subtle)',
                            backgroundColor: 'var(--bg-canvas)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          {otherSections.map((target) => (
                            <option key={target.id} value={target.id}>
                              {target.label}
                            </option>
                          ))}
                        </select>
                        <div className="ml-auto flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setPendingDeleteSectionId(null);
                              setSectionTransferTargetId('');
                            }}
                            className="cursor-pointer rounded-lg border px-2.5 py-1 font-medium"
                            style={{ borderColor: 'var(--border-subtle)' }}
                          >
                            取消
                          </button>
                          <button
                            type="button"
                            onClick={() => handleConfirmDeleteSection(section)}
                            className="cursor-pointer rounded-lg bg-rose-600 px-2.5 py-1 font-semibold text-white hover:bg-rose-700"
                          >
                            确认删除转移
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </ModalShell>
  );
}

export function FrameworkManagerModal({
  open,
  initialTab = 'anime',
  onClose,
}: FrameworkManagerModalProps) {
  if (!open) return null;
  return <FrameworkManagerSession key={initialTab} initialTab={initialTab} onClose={onClose} />;
}
