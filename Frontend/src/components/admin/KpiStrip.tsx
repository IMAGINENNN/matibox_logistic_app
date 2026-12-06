import React from 'react';
import { AlertTriangle, Building2, CheckCircle2, Package, Route as RouteIcon } from 'lucide-react';

interface KpiStripProps {
  totalStops: number;
  noRouteCount: number;
  routeWithoutDriverCount: number;
  deliveredCount: number;
  totalCrates: number;
  driversCount: number;
  selectedDate: string;
  activeFilter: string;
  onFilterChange: (filter: string) => void;
}

export const KpiStrip: React.FC<KpiStripProps> = ({
  totalStops,
  noRouteCount,
  routeWithoutDriverCount,
  deliveredCount,
  totalCrates,
  driversCount,
  selectedDate,
  activeFilter,
  onFilterChange
}) => {
  const completionPct = totalStops > 0 ? Math.round((deliveredCount / totalStops) * 100) : 0;

  const cards = [
    {
      id: 'total',
      label: 'Scheduled Stops',
      value: totalStops,
      sub: selectedDate,
      icon: Building2,
      toneClass: 'text-[var(--text-heading)]',
      iconColor: 'var(--accent-primary-vivid)',
      onClick: () => onFilterChange('ALL'),
      active: activeFilter === 'ALL'
    },
    {
      id: 'no-route',
      label: 'Not Assigned to Route',
      value: noRouteCount,
      sub: noRouteCount > 0 ? 'Needs route assignment' : 'All stops on routes',
      icon: AlertTriangle,
      toneClass: noRouteCount > 0 ? 'text-[var(--status-danger)]' : 'text-[var(--status-success)]',
      iconColor: noRouteCount > 0 ? 'var(--status-danger)' : 'var(--status-success)',
      highlight: noRouteCount > 0,
      onClick: () => onFilterChange('NO_ROUTE'),
      active: activeFilter === 'NO_ROUTE'
    },
    {
      id: 'no-driver',
      label: 'Route Without Driver',
      value: routeWithoutDriverCount,
      sub: 'On route · No driver for date',
      icon: RouteIcon,
      toneClass: routeWithoutDriverCount > 0 ? 'text-[var(--status-warning)]' : 'text-[var(--text-heading)]',
      iconColor: routeWithoutDriverCount > 0 ? 'var(--status-warning)' : 'var(--text-muted)',
      onClick: () => onFilterChange('ROUTE_NO_DRIVER'),
      active: activeFilter === 'ROUTE_NO_DRIVER'
    },
    {
      id: 'delivered',
      label: 'Delivered',
      value: (
        <span>
          {deliveredCount}
          <span className="text-sm font-medium opacity-50"> / {totalStops}</span>
        </span>
      ),
      sub: `${completionPct}% completed`,
      icon: CheckCircle2,
      toneClass: 'text-[var(--status-success)]',
      iconColor: 'var(--status-success)'
    },
    {
      id: 'units',
      label: 'Total Units (Tot)',
      value: totalCrates,
      sub: `${driversCount} drivers`,
      icon: Package,
      toneClass: 'text-[var(--text-heading)]',
      iconColor: 'var(--text-muted)',
      spanMobile: true
    }
  ];

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
      {cards.map((card) => {
        const Icon = card.icon;
        const isInteractive = Boolean(card.onClick);
        return (
          <div
            key={card.id}
            onClick={card.onClick}
            role={isInteractive ? 'button' : undefined}
            tabIndex={isInteractive ? 0 : undefined}
            onKeyDown={
              isInteractive
                ? (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      card.onClick?.();
                    }
                  }
                : undefined
            }
            className={`surface-card rounded-2xl px-3 sm:px-4 py-3 sm:py-3.5 transition-all ${
              card.spanMobile ? 'col-span-2 sm:col-span-1' : ''
            } ${isInteractive ? 'cursor-pointer hover:border-[var(--accent-primary)]/50' : ''} ${
              card.active ? 'ring-2 ring-[var(--accent-primary)] border-transparent' : ''
            } ${
              card.highlight && !card.active
                ? 'border-[var(--status-danger)]/50 bg-[var(--status-danger-soft)]/35'
                : ''
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className="text-xs font-semibold truncate"
                style={{ color: 'var(--text-muted)' }}
              >
                {card.label}
              </span>
              <Icon className="w-4 h-4 shrink-0" style={{ color: card.iconColor }} />
            </div>
            <div
              className={`text-2xl font-bold mt-1.5 tracking-tight tabular-nums ${card.toneClass}`}
            >
              {card.value}
            </div>
            <div
              className="text-[11px] font-medium mt-0.5 tabular-nums truncate"
              style={{ color: 'var(--text-muted)' }}
            >
              {card.sub}
            </div>
          </div>
        );
      })}
    </div>
  );
};
