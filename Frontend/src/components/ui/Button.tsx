import React from 'react';
import { Loader2 } from 'lucide-react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';
export type ButtonSize = 'xs' | 'sm' | 'md' | 'lg';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  fullWidth?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'btn-primary text-white',
  secondary: 'btn-secondary',
  ghost:
    'bg-transparent hover:bg-[var(--surface-hover)] text-[var(--text-body-color)] hover:text-[var(--text-heading)] border border-transparent',
  danger:
    'bg-[var(--status-danger-soft)] hover:bg-[var(--status-danger)] text-[var(--status-danger-text)] hover:text-white border border-[var(--status-danger-border)]',
  success:
    'bg-[var(--status-success)] hover:bg-[var(--status-success-hover)] text-white border border-transparent shadow-sm'
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  xs: 'min-h-[34px] px-2.5 py-1.5 text-[13px] rounded-lg gap-1.5',
  sm: 'min-h-[38px] px-3.5 py-2 text-sm rounded-lg gap-1.5',
  md: 'min-h-[42px] px-4 py-2 text-sm rounded-xl gap-2',
  lg: 'min-h-[48px] px-5 py-3 text-base rounded-xl gap-2'
};

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'md',
  loading = false,
  fullWidth = false,
  disabled,
  className = '',
  children,
  type = 'button',
  ...rest
}) => {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`inline-flex items-center justify-center font-semibold tracking-[-0.01em] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
        VARIANT_CLASSES[variant]
      } ${SIZE_CLASSES[size]} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...rest}
    >
      {loading && <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />}
      {children}
    </button>
  );
};
