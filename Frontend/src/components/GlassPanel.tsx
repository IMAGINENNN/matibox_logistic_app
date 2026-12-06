import React, { useEffect, useState } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';

interface GlassPanelProps {
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  allowExpand?: boolean;
  variant?: 'surface' | 'glass';
}

export const GlassPanel: React.FC<GlassPanelProps> = ({
  title,
  subtitle,
  headerRight,
  children,
  className = '',
  bodyClassName = '',
  allowExpand = false
}) => {
  const [expanded, setExpanded] = useState(false);
  const hasHeader = Boolean(title || subtitle || headerRight || allowExpand);

  useEffect(() => {
    if (!expanded) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpanded(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [expanded]);

  return (
    <section
      className={`${expanded ? 'surface-modal' : 'surface-card'} rounded-2xl overflow-hidden ${
        expanded ? 'fixed inset-3 sm:inset-5 z-[1100] flex flex-col animate-modal' : ''
      } ${className}`}
    >
      {hasHeader && (
        <div className="px-4 sm:px-5 py-3.5 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            {title && (
              <h2
                className="font-bold tracking-[-0.01em] flex flex-wrap items-center gap-2 min-w-0 leading-snug"
                style={{ fontSize: 'var(--font-size-title)', color: 'var(--text-heading)' }}
              >
                {title}
              </h2>
            )}
            {subtitle && (
              <p
                className="text-sm mt-0.5 leading-snug break-words"
                style={{ color: 'var(--text-muted)' }}
              >
                {subtitle}
              </p>
            )}
          </div>

          {(headerRight || allowExpand) && (
            <div className="flex items-center gap-2 shrink-0">
              {headerRight}
              {allowExpand && (
                <button
                  type="button"
                  onClick={() => setExpanded((prev) => !prev)}
                  aria-label={expanded ? 'Exit fullscreen' : 'Expand panel'}
                  title={expanded ? 'Exit fullscreen (Esc)' : 'Expand panel'}
                  className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border border-[var(--border-subtle)] hover:bg-[var(--surface-hover)] transition cursor-pointer"
                  style={{ color: 'var(--text-body-color)' }}
                >
                  {expanded ? (
                    <Minimize2 className="w-4 h-4" />
                  ) : (
                    <Maximize2 className="w-4 h-4" />
                  )}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      <div className={`${expanded ? 'flex-1 overflow-auto' : ''} ${bodyClassName}`}>
        {children}
      </div>
    </section>
  );
};
