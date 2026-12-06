import React from 'react';

interface MatiboxLogoProps {
  size?: 'sm' | 'md' | 'lg';
  subtitle?: string;
  badge?: string;
  darkText?: boolean;
}

export const MatiboxLogo: React.FC<MatiboxLogoProps> = ({
  size = 'md',
  subtitle,
  badge
}) => {
  const dimensions = {
    sm: { circle: 34, wordmark: 'text-base sm:text-lg', sub: 'text-xs' },
    md: { circle: 38, wordmark: 'text-lg sm:text-xl', sub: 'text-xs' },
    lg: { circle: 44, wordmark: 'text-xl sm:text-2xl', sub: 'text-sm' }
  }[size];

  return (
    <div className="inline-flex items-center gap-2.5 select-none min-w-0">
      {/* MATiBOX Circular Brand Emblem */}
      <div
        className="relative shrink-0 rounded-full flex items-center justify-center"
        style={{
          width: dimensions.circle,
          height: dimensions.circle,
          backgroundColor: 'var(--brand-orange)',
          boxShadow: 'inset 0 0 0 2px rgba(255, 255, 255, 0.85), 0 1px 3px rgba(15, 23, 42, 0.2)'
        }}
      >
        <svg
          viewBox="0 0 48 48"
          className="w-full h-full p-[6px]"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <text
            x="7"
            y="29"
            fill="#FFFFFF"
            style={{
              fontFamily: 'var(--font-brand)',
              fontWeight: 800,
              fontSize: '19px',
              letterSpacing: '-1px'
            }}
          >
            M
          </text>
          <text
            x="25"
            y="34"
            fill="#FFFFFF"
            style={{
              fontFamily: 'var(--font-brand)',
              fontWeight: 800,
              fontSize: '18px'
            }}
          >
            B
          </text>
        </svg>
      </div>

      {/* MATiBOX Wordmark & Subtitle */}
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span
            className={`font-extrabold tracking-tight leading-none whitespace-nowrap ${dimensions.wordmark}`}
            style={{
              fontFamily: 'var(--font-brand)',
              color: 'var(--text-heading)'
            }}
          >
            MAT<span style={{ color: 'var(--brand-orange)' }} className="lowercase">i</span>BOX
          </span>
          {badge && (
            <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-[var(--surface-subtle)] text-[var(--text-body-color)] border border-[var(--border-subtle)] shrink-0">
              {badge}
            </span>
          )}
        </div>
        {subtitle && (
          <p
            className={`${dimensions.sub} font-medium mt-0.5 leading-snug truncate`}
            style={{ color: 'var(--text-muted)' }}
          >
            {subtitle}
          </p>
        )}
      </div>
    </div>
  );
};
