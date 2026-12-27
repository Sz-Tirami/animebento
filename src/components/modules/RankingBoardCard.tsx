import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Loader2,
  MessageSquareQuote,
  Settings2,
  Sparkles,
  Trophy,
} from 'lucide-react';
import type { RankingItem } from '../../types/schema';
import { useAppStore } from '../../store/useAppStore';
import { exportRankingBoardAsPng } from '../../utils/rankingCanvasExport';
import { CoverImage } from '../common/CoverImage';
import { ModalShell } from '../common/ModalShell';

const LazyRankingStudioModal = lazy(() =>
  import('../ranking/RankingStudioModal').then((m) => ({ default: m.RankingStudioModal })),
);

export interface RankingBoardCardProps {
  className?: string;
}

export function RankingBoardCard({ className = '' }: RankingBoardCardProps) {
  const { data, isEditMode } = useAppStore();
  const { rankings } = data;
  const boards = rankings.boards;

  const [selectedBoardId, setSelectedBoardId] = useState<string>(rankings.activeBoardId);
  const [studioMode, setStudioMode] = useState<'owner' | 'visitor' | null>(null);
  const [roastDetail, setRoastDetail] = useState<{
    item: RankingItem;
    tierLabel: string;
    tierColor: string;
    tierTextColor?: string;
  } | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) {
        clearTimeout(noticeTimerRef.current);
        noticeTimerRef.current = null;
      }
    };
  }, []);

  const activeBoard = useMemo(() => {
    if (boards.length === 0) return null;
    return (
      boards.find((b) => b.id === selectedBoardId) ??
      boards.find((b) => b.id === rankings.activeBoardId) ??
      boards[0]
    );
  }, [boards, rankings.activeBoardId, selectedBoardId]);

  const showNotice = (type: 'success' | 'error', text: string) => {
    setExportNotice({ type, text });
    if (noticeTimerRef.current !== null) {
      clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = setTimeout(() => {
      noticeTimerRef.current = null;
      setExportNotice(null);
    }, 3500);
  };

  const handleExport = async () => {
    if (!activeBoard || isExporting) return;
    setIsExporting(true);
    try {
      await exportRankingBoardAsPng(activeBoard, {
        imageProxyPrefix: data.meta.imageProxyPrefix,
        themeMode: data.theme.mode,
      });
      showNotice('success', `已导出「${activeBoard.title}」PNG 长图`);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : '长图导出失败，请稍后重试');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <section
      aria-label="从夯到拉排行器"
      className={`bento-surface p-5 sm:p-6 ${className}`}
    >
      {/* 头部标题与操作按钮 */}
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Trophy className="h-5 w-5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
            <h2 className="text-lg font-bold tracking-tight">
              {activeBoard ? activeBoard.title : '从夯到拉排行器'}
            </h2>
          </div>
          {activeBoard?.subtitle && (
            <p className="mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>
              {activeBoard.subtitle}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeBoard && (
            <button
              type="button"
              onClick={() => {
                void handleExport();
              }}
              disabled={isExporting}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-55"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              {isExporting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {isExporting ? '导出中...' : '导出长图'}
            </button>
          )}

          {rankings.allowVisitorSandbox && (
            <button
              type="button"
              onClick={() => setStudioMode('visitor')}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:opacity-90"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              我也要排一份
            </button>
          )}

          {isEditMode && (
            <button
              type="button"
              onClick={() => setStudioMode('owner')}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--accent)] bg-[var(--accent)]/10 px-3 py-1.5 text-xs font-semibold text-[var(--accent)] transition hover:bg-[var(--accent)]/20"
            >
              <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
              管理 / 编辑榜单
            </button>
          )}
        </div>
      </div>

      {/* 导出反馈条 */}
      {exportNotice && (
        <div
          role="status"
          className={`mb-3 rounded-xl px-3 py-2 text-xs font-medium ${
            exportNotice.type === 'success'
              ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-500/12 text-rose-700 dark:text-rose-300'
          }`}
        >
          {exportNotice.text}
        </div>
      )}

      {/* 多榜单 Tab 切换栏 */}
      {boards.length > 1 && (
        <div
          role="tablist"
          aria-label="排行榜单切换"
          className="mb-4 flex flex-wrap gap-1.5"
        >
          {boards.map((board) => {
            const isActive = board.id === activeBoard?.id;
            return (
              <button
                key={board.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setSelectedBoardId(board.id)}
                className={`cursor-pointer rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  isActive
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-white shadow-xs'
                    : 'hover:bg-black/5 dark:hover:bg-white/10'
                }`}
                style={
                  isActive
                    ? undefined
                    : {
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-secondary)',
                      }
                }
              >
                {board.title}
              </button>
            );
          })}
        </div>
      )}

      {/* 榜单主体 */}
      {!activeBoard ? (
        <div
          className="rounded-2xl border border-dashed py-10 text-center text-sm"
          style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
        >
          暂无可展示的排行榜单
        </div>
      ) : (
        <div className="space-y-2.5">
          {activeBoard.tiers.map((tier) => {
            const items = tier.itemIds
              .map((id) => activeBoard.items[id])
              .filter((item): item is RankingItem => Boolean(item));

            return (
              <div
                key={tier.id}
                data-tier-row={tier.id}
                className="flex min-h-[84px] overflow-hidden rounded-2xl border"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-canvas)',
                }}
              >
                <div
                  className="flex w-20 shrink-0 flex-col items-center justify-center px-2 py-2 text-center sm:w-28"
                  style={{
                    backgroundColor: tier.color,
                    color: tier.textColor ?? '#1F2937',
                  }}
                >
                  <span className="line-clamp-2 text-sm font-extrabold break-words sm:text-base">
                    {tier.label}
                  </span>
                </div>

                <div className="flex flex-1 flex-wrap content-center items-center gap-2 p-2.5">
                  {items.length === 0 ? (
                    <span
                      className="px-2 text-xs"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      暂无条目
                    </span>
                  ) : (
                    items.map((item) => {
                      const hasRoast = Boolean(item.roast?.trim());
                      const titleAttr = hasRoast
                        ? `${item.label}：${item.roast}`
                        : item.label;

                      if (item.coverUrl) {
                        return (
                          <button
                            key={item.id}
                            type="button"
                            title={titleAttr}
                            onClick={() =>
                              setRoastDetail({
                                item,
                                tierLabel: tier.label,
                                tierColor: tier.color,
                                tierTextColor: tier.textColor,
                              })
                            }
                            className="group relative flex w-[76px] cursor-pointer flex-col overflow-hidden rounded-xl border text-left transition hover:-translate-y-0.5 hover:border-[var(--accent)] hover:shadow-sm sm:w-[88px]"
                            style={{
                              borderColor: 'var(--border-subtle)',
                              backgroundColor: 'var(--bg-surface)',
                            }}
                          >
                            <CoverImage
                              src={item.coverUrl}
                              alt={item.label}
                              title={item.label}
                              width={400}
                              shape="rect"
                              className="h-[88px] w-full sm:h-[100px]"
                            />
                            {hasRoast && (
                              <span
                                aria-label="包含锐评"
                                className="absolute top-1 right-1 flex h-5 w-5 items-center justify-center rounded-full bg-amber-500 text-white shadow-xs"
                              >
                                <MessageSquareQuote className="h-3 w-3" aria-hidden="true" />
                              </span>
                            )}
                            <span className="truncate px-1.5 py-1 text-[11px] font-semibold">
                              {item.label}
                            </span>
                          </button>
                        );
                      }

                      return (
                        <button
                          key={item.id}
                          type="button"
                          title={titleAttr}
                          onClick={() =>
                            setRoastDetail({
                              item,
                              tierLabel: tier.label,
                              tierColor: tier.color,
                              tierTextColor: tier.textColor,
                            })
                          }
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition hover:border-[var(--accent)] hover:shadow-xs"
                          style={{
                            borderColor: 'var(--border-subtle)',
                            backgroundColor: 'var(--bg-surface)',
                          }}
                        >
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: tier.color }}
                          />
                          <span>{item.label}</span>
                          {hasRoast && (
                            <MessageSquareQuote
                              className="h-3.5 w-3.5 shrink-0 text-amber-500"
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}

          {activeBoard.poolItemIds.length > 0 && (
            <div
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed px-3.5 py-2 text-xs"
              style={{
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <span>待排池中还有 {activeBoard.poolItemIds.length} 项待分配</span>
              {rankings.allowVisitorSandbox && (
                <button
                  type="button"
                  onClick={() => setStudioMode('visitor')}
                  className="cursor-pointer font-semibold text-[var(--accent)] hover:underline"
                >
                  去沙盒试排 →
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* 条目锐评详情弹窗 */}
      <ModalShell
        open={Boolean(roastDetail)}
        onClose={() => setRoastDetail(null)}
        maxWidthClassName="max-w-sm"
        title={roastDetail?.item.label}
        subtitle={
          roastDetail ? (
            <span
              className="inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-bold"
              style={{
                backgroundColor: roastDetail.tierColor,
                color: roastDetail.tierTextColor ?? '#1F2937',
              }}
            >
              档位：{roastDetail.tierLabel}
            </span>
          ) : undefined
        }
      >
        {roastDetail && (
          <div className="space-y-3">
            {roastDetail.item.coverUrl && (
              <CoverImage
                src={roastDetail.item.coverUrl}
                alt={roastDetail.item.label}
                title={roastDetail.item.label}
                width={400}
                className="mx-auto aspect-[3/4] w-40"
              />
            )}
            <div
              className="rounded-xl border p-3 text-sm leading-relaxed"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface)',
              }}
            >
              {roastDetail.item.roast?.trim() ? (
                <p>{roastDetail.item.roast}</p>
              ) : (
                <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  暂无锐评，站长可在编辑模式中补充单条锐评。
                </p>
              )}
            </div>
          </div>
        )}
      </ModalShell>

      {/* 站长编辑 / 访客沙盒统一工作室弹窗（按需懒加载） */}
      {studioMode !== null && (
        <Suspense fallback={null}>
          <LazyRankingStudioModal
            open
            mode={studioMode}
            initialBoardId={activeBoard?.id}
            onClose={() => setStudioMode(null)}
          />
        </Suspense>
      )}
    </section>
  );
}
