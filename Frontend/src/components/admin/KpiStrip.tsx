import React from 'react';
import { AlertTriangle, Building2, CheckCircle2, Package, Route as RouteIcon } from 'lucide-react';
import { formatDisplayDate } from '../../utils/date';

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
  const displayDate = formatDisplayDate(selectedDate);

  const cards = [
    {
      id: 'total',
      label: 'Scheduled stops',
      value: totalStops,
      sub: displayDate,
      icon: Building2,
      valueColor: 'var(--text-heading)',
      iconColor: 'var(--accent-primary-text)',
      onClick: () => onFilterChange('ALL'),
      active: activeFilter === 'ALL'
    },
    {
      id: 'no-route',
      label: 'No route assigned',
      value: noRouteCount,
      sub: noRouteCount > 0 ? 'Action needed · click to filter' : 'All stops belong to a route',
      icon: AlertTriangle,
      valueColor: noRouteCount > 0 ? 'var(--status-danger-text)' : 'var(--status-success-text)',
      iconColor: noRouteCount > 0 ? 'var(--status-danger-text)' : 'var(--status-success-text)',
      alertTone: noRouteCount > 0 ? ('danger' as const) : undefined,
      onClick: () => onFilterChange('NO_ROUTE'),
      active: activeFilter === 'NO_ROUTE'
    },
    {
      id: 'no-driver',
      label: 'Route has no driver',
      value: routeWithoutDriverCount,
      sub:
        routeWithoutDriverCount > 0
          ? 'Assign driver for date · click to filter'
          : 'All scheduled routes have drivers',
      icon: RouteIcon,
      valueColor:
        routeWithoutDriverCount > 0 ? 'var(--status-warning-text)' : 'var(--text-heading)',
      iconColor:
        routeWithoutDriverCount > 0 ? 'var(--status-warning-text)' : 'var(--text-muted)',
      alertTone: routeWithoutDriverCount > 0 ? ('warning' as const) : undefined,
      onClick: () => onFilterChange('ROUTE_NO_DRIVER'),
      active: activeFilter === 'ROUTE_NO_DRIVER'
    },
    {
      id: 'delivered',
      label: 'Delivery progress',
      value: (
        <span>
          {deliveredCount}
          <span className="text-base font-medium" style={{ color: 'var(--text-muted)' }}>
            {' '}
            / {totalStops}
          </span>
        </span>
      ),
      sub: `${completionPct}% completed`,
      icon: CheckCircle2,
      valueColor: 'var(--status-success-text)',
      iconColor: 'var(--status-success-text)',
      progressPct: completionPct
    },
    {
      id: 'units',
      label: 'Total meal units',
      value: totalCrates,
      sub: `${driversCount} registered driver${driversCount === 1 ? '' : 's'}`,
      icon: Package,
      valueColor: 'var(--text-heading)',
      iconColor: 'var(--text-muted)',
      spanMobile: true
    }
  ];

  return (
    <section aria-label="Daily operations summary" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
      {cards.map((card) => {
        const Icon = card.icon;
        const isInteractive = Boolean(card.onClick);

        const toneClasses = card.active
          ? 'ring-2 ring-[var(--accent-primary)] border-[var(--accent-primary)]'
          : card.alertTone === 'danger'
          ? 'bg-[var(--status-danger-soft)] border-[var(--status-danger-border)]'
          : card.alertTone === 'warning'
          ? 'bg-[var(--status-warning-soft)] border-[var(--status-warning-border)]'
          : '';

        const content = (
          <>
            <div className="flex items-center justify-between gap-2 w-full">
              <span
                className="text-xs sm:text-[13px] font-semibold leading-snug"
                style={{ color: 'var(--text-muted)' }}
              >
                {card.label}
              </span>
              <Icon className="w-4 h-4 shrink-0" style={{ color: card.iconColor }} aria-hidden="true" />
            </div>
            <div
              className="text-2xl font-bold mt-1.5 tracking-tight tabular-nums leading-none"
              style={{ color: card.valueColor }}
            >
              {card.value}
            </div>
            {typeof card.progressPct === 'number' && (
              <div className="w-full h-1.5 bg-[var(--surface-subtle)] rounded-full overflow-hidden mt-2">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${card.progressPct}%`,
                    backgroundColor: 'var(--status-success)'
                  }}
                />
              </div>
            )}
            <div
              className="text-xs font-medium mt-1.5 tabular-nums leading-snug"
              style={{ color: 'var(--text-muted)' }}
            >
              {card.sub}
            </div>
          </>
        );

        const baseClasses = `surface-card rounded-xl px-4 py-3.5 text-left transition-colors flex flex-col justify-between ${
          card.spanMobile ? 'col-span-2 sm:col-span-1' : ''
        } ${toneClasses}`;

        if (isInteractive) {
          return (
            <button
              key={card.id}
              type="button"
              onClick={card.onClick}
              aria-pressed={card.active}
              className={`${baseClasses} cursor-pointer hover:border-[var(--accent-primary)]`}
            >
              {content}
            </button>
          );
        }

        return (
          <div key={card.id} className={baseClasses}>
            {content}
          </div>
        );
      })}
    </section>
  );
};
