import React from 'react';

interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  action
}) => {
  return (
    <div className="px-6 py-10 text-center flex flex-col items-center justify-center gap-3">
      <div className="w-12 h-12 rounded-xl surface-subtle flex items-center justify-center text-[var(--accent-primary-text)]">
        {icon}
      </div>
      <div className="space-y-1 max-w-md">
        <h3 className="text-base font-bold leading-snug" style={{ color: 'var(--text-heading)' }}>
          {title}
        </h3>
        <p className="text-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>
          {description}
        </p>
      </div>
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
};
