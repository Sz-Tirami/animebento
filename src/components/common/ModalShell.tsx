import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

export interface ModalShellProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  subtitle?: ReactNode;
  maxWidthClassName?: string;
  className?: string;
  footer?: ReactNode;
  children: ReactNode;
  closeAriaLabel?: string;
  testId?: string;
}

// 引用计数锁，避免嵌套弹窗关闭时提前解除 body 滚动锁定
let activeModalCount = 0;
let savedBodyOverflow: string | null = null;

export function acquireBodyScrollLock(): void {
  if (typeof document === 'undefined') return;
  if (activeModalCount === 0) {
    savedBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  activeModalCount += 1;
}

export function releaseBodyScrollLock(): void {
  if (typeof document === 'undefined') return;
  activeModalCount = Math.max(0, activeModalCount - 1);
  if (activeModalCount === 0) {
    document.body.style.overflow = savedBodyOverflow ?? '';
    savedBodyOverflow = null;
  }
}

// 模块级 Escape 弹窗栈，确保同一时刻仅栈顶弹窗响应 Escape
const escapeStack: Array<{ id: string; handler?: () => void }> = [];

export function pushEscapeHandler(id: string, handler?: () => void): void {
  const existingIdx = escapeStack.findIndex((entry) => entry.id === id);
  if (existingIdx !== -1) {
    escapeStack.splice(existingIdx, 1);
  }
  escapeStack.push({ id, handler });
}

export function popEscapeHandler(id: string): void {
  const existingIdx = escapeStack.findIndex((entry) => entry.id === id);
  if (existingIdx !== -1) {
    escapeStack.splice(existingIdx, 1);
  }
}

export function isTopEscapeHandler(id: string): boolean {
  return escapeStack.length > 0 && escapeStack[escapeStack.length - 1].id === id;
}

export function ModalShell({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClassName = 'max-w-xl',
  className = '',
  footer,
  children,
  closeAriaLabel = '关闭弹窗',
  testId,
}: ModalShellProps) {
  const titleId = useId();
  const escapeId = useId();
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;

    acquireBodyScrollLock();

    return () => {
      releaseBodyScrollLock();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const triggerClose = () => onCloseRef.current();
    pushEscapeHandler(escapeId, triggerClose);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && isTopEscapeHandler(escapeId)) {
        event.preventDefault();
        triggerClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      popEscapeHandler(escapeId);
    };
  }, [open, escapeId]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby={title ? titleId : undefined}
      data-testid={testId}
    >
      <div
        className="absolute inset-0 bg-slate-950/55 backdrop-blur-xs transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className={`relative z-10 flex max-h-[90vh] w-full flex-col overflow-hidden border shadow-2xl ${maxWidthClassName} ${className}`}
        style={{
          backgroundColor: 'var(--bg-canvas)',
          borderColor: 'var(--border-subtle)',
          borderRadius: 'var(--card-radius)',
          color: 'var(--text-primary)',
        }}
        onClick={(event) => event.stopPropagation()}
      >
        {(title !== undefined || subtitle !== undefined) && (
          <div
            className="flex shrink-0 items-start justify-between gap-4 border-b px-5 py-4"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="min-w-0">
              {title !== undefined && (
                <h2 id={titleId} className="text-lg font-bold tracking-tight">
                  {title}
                </h2>
              )}
              {subtitle !== undefined && (
                <div className="mt-0.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
                  {subtitle}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={closeAriaLabel}
              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border transition-colors hover:opacity-80"
              style={{
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>

        {footer !== undefined && (
          <div
            className="flex shrink-0 items-center justify-end gap-2 border-t px-5 py-3"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
