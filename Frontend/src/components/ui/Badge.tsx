import React from 'react';

export type BadgeTone = 'neutral' | 'accent' | 'info' | 'success' | 'warning' | 'danger';

interface BadgeProps {
  tone?: BadgeTone;
  children: React.ReactNode;
  className?: string;
  dot?: boolean;
  pulse?: boolean;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral:
    'bg-[var(--surface-subtle)] text-[var(--text-body-color)] border-[var(--border-subtle)]',
  accent:
    'bg-[var(--accent-primary-soft)] text-[var(--accent-primary-text)] border-[var(--accent-primary-border)]',
  info:
    'bg-[var(--accent-primary-soft)] text-[var(--accent-primary-text)] border-[var(--accent-primary-border)]',
  success:
    'bg-[var(--status-success-soft)] text-[var(--status-success-text)] border-[var(--status-success-border)]',
  warning:
    'bg-[var(--status-warning-soft)] text-[var(--status-warning-text)] border-[var(--status-warning-border)]',
  danger:
    'bg-[var(--status-danger-soft)] text-[var(--status-danger-text)] border-[var(--status-danger-border)]'
};

export const Badge: React.FC<BadgeProps> = ({
  tone = 'neutral',
  children,
  className = '',
  dot = false,
  pulse = false
}) => {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[13px] leading-snug font-semibold border tabular-nums ${TONE_CLASSES[tone]} ${className}`}
    >
      {dot && (
        <span
          aria-hidden="true"
          className={`w-2 h-2 rounded-full bg-current shrink-0 ${pulse ? 'animate-pulse' : ''}`}
        />
      )}
      {children}
    </span>
  );
};
