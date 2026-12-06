import React from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

export type ToastTone = 'success' | 'error' | 'info';

interface ToastProps {
  message: string | null;
  tone?: ToastTone;
  onDismiss?: () => void;
}

export const Toast: React.FC<ToastProps> = ({ message, tone = 'success', onDismiss }) => {
  if (!message) return null;

  const isError = tone === 'error';
  const Icon = isError ? AlertCircle : tone === 'info' ? Info : CheckCircle2;
  const iconColor = isError
    ? 'text-[var(--status-danger-text)]'
    : tone === 'info'
    ? 'text-[var(--accent-primary-text)]'
    : 'text-[var(--status-success-text)]';
  const borderColor = isError
    ? 'border-[var(--status-danger-border)]'
    : tone === 'info'
    ? 'border-[var(--accent-primary-border)]'
    : 'border-[var(--status-success-border)]';

  return (
    <div
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
      className={`fixed bottom-4 right-4 left-4 sm:left-auto sm:max-w-md z-[1300] surface-floating border ${borderColor} px-4 py-3 rounded-xl flex items-start justify-between gap-3 animate-toast`}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <Icon className={`w-5 h-5 shrink-0 mt-0.5 ${iconColor}`} aria-hidden="true" />
        <span
          className="text-sm font-medium leading-snug break-words"
          style={{ color: 'var(--text-heading)' }}
        >
          {message}
        </span>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="p-1 -mr-1 rounded-lg hover:bg-[var(--surface-hover)] cursor-pointer shrink-0"
          style={{ color: 'var(--text-muted)' }}
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
};
