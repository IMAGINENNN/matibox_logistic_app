import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  MapPin,
  Phone,
  Route as RouteIcon,
  Trash2
} from 'lucide-react';
import { DeliveryAssignment, DeliveryRoute, Kindergarten } from '../../types';
import { buildMapsHref, formatDisplayDate } from '../../utils/date';
import { GlassPanel } from '../GlassPanel';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { EmptyState } from '../ui/EmptyState';

interface KindergartensViewProps {
  kindergartens: Kindergarten[];
  totalDirectoryCount: number;
  hasSearchQuery: boolean;
  onClearSearch: () => void;
  routes: DeliveryRoute[];
  dailyDeliveries: DeliveryAssignment[];
  selectedDate: string;
  onEdit: (kg: Kindergarten) => void;
  onDelete: (kg: Kindergarten) => void;
  onCreate: () => void;
  onOpenRoutes: () => void;
}

export const KindergartensView: React.FC<KindergartensViewProps> = ({
  kindergartens,
  totalDirectoryCount,
  hasSearchQuery,
  onClearSearch,
  routes,
  dailyDeliveries,
  selectedDate,
  onEdit,
  onDelete,
  onCreate,
  onOpenRoutes
}) => {
  const [routeFilter, setRouteFilter] = useState<string>('ALL');
  const displayDate = formatDisplayDate(selectedDate);

  const deliveryByKgId = useMemo(() => {
    const map = new Map<number, DeliveryAssignment>();
    for (const d of dailyDeliveries) {
      map.set(d.kindergartenId, d);
    }
    return map;
  }, [dailyDeliveries]);

  const unassignedCount = useMemo(
    () => kindergartens.filter((k) => k.routeId === null).length,
    [kindergartens]
  );

  const visibleKindergartens = useMemo(() => {
    return kindergartens
      .filter((k) => {
        if (routeFilter === 'ALL') return true;
        if (routeFilter === 'UNASSIGNED') return k.routeId === null;
        return String(k.routeId) === routeFilter;
      })
      .sort((a, b) => {
        if ((a.routeId === null) !== (b.routeId === null)) {
          return a.routeId === null ? -1 : 1;
        }
        return a.name.localeCompare(b.name);
      });
  }, [kindergartens, routeFilter]);

  const hasActiveFilter = routeFilter !== 'ALL' || hasSearchQuery;

  return (
    <div className="space-y-4 animate-enter">
      {unassignedCount > 0 && (
        <div
          role="status"
          className="p-4 rounded-xl bg-[var(--status-warning-soft)] border border-[var(--status-warning-border)] flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 text-sm font-medium" style={{ color: 'var(--text-heading)' }}>
            <AlertTriangle
              className="w-5 h-5 text-[var(--status-warning-text)] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>
              <strong>{unassignedCount}</strong>{' '}
              {unassignedCount === 1 ? 'kindergarten' : 'kindergartens'} in the permanent directory{' '}
              {unassignedCount === 1 ? 'has' : 'have'} <strong>no route assigned</strong>.
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant={routeFilter === 'UNASSIGNED' ? 'primary' : 'secondary'}
              size="sm"
              onClick={() =>
                setRouteFilter((cur) => (cur === 'UNASSIGNED' ? 'ALL' : 'UNASSIGNED'))
              }
            >
              {routeFilter === 'UNASSIGNED'
                ? 'Show all'
                : `Filter unassigned (${unassignedCount})`}
            </Button>
            <Button variant="primary" size="sm" onClick={onOpenRoutes}>
              <RouteIcon className="w-4 h-4" aria-hidden="true" />
              Manage routes
            </Button>
          </div>
        </div>
      )}

      <GlassPanel
        title={`Permanent Kindergarten Directory (${visibleKindergartens.length} of ${totalDirectoryCount})`}
        subtitle={`Master directory across all dates · Status column shows deliveries for ${displayDate} · PDF imports never delete directory records`}
        headerRight={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-pressed={routeFilter === 'ALL'}
              onClick={() => setRouteFilter('ALL')}
              className={`px-3 py-1.5 min-h-[36px] rounded-lg text-sm font-semibold transition cursor-pointer tabular-nums ${
                routeFilter === 'ALL'
                  ? 'btn-primary'
                  : 'surface-elevated border border-[var(--border-strong)] hover:bg-[var(--surface-hover)]'
              }`}
              style={routeFilter !== 'ALL' ? { color: 'var(--text-heading)' } : undefined}
            >
              All ({kindergartens.length})
            </button>
            <button
              type="button"
              aria-pressed={routeFilter === 'UNASSIGNED'}
              onClick={() => setRouteFilter('UNASSIGNED')}
              className={`px-3 py-1.5 min-h-[36px] rounded-lg text-sm font-semibold transition cursor-pointer tabular-nums ${
                routeFilter === 'UNASSIGNED'
                  ? 'btn-primary'
                  : 'bg-[var(--status-warning-soft)] border border-[var(--status-warning-border)] text-[var(--status-warning-text)]'
              }`}
            >
              No route ({unassignedCount})
            </button>
            {routes.length > 0 && (
              <select
                aria-label="Filter directory by route"
                value={routeFilter === 'ALL' || routeFilter === 'UNASSIGNED' ? '' : routeFilter}
                onChange={(e) => setRouteFilter(e.target.value || 'ALL')}
                className="input-field px-3 py-1.5 min-h-[36px] rounded-lg text-sm font-medium cursor-pointer"
              >
                <option value="">Filter by route...</option>
                {routes.map((r) => (
                  <option key={r.id} value={String(r.id)}>
                    {r.name} ({r.kindergartenCount})
                  </option>
                ))}
              </select>
            )}
          </div>
        }
        bodyClassName="p-0"
      >
        {visibleKindergartens.length === 0 ? (
          <EmptyState
            icon={<Building2 className="w-5 h-5" />}
            title={
              hasActiveFilter
                ? 'No kindergartens match your filters'
                : 'No kindergartens in directory'
            }
            description={
              hasActiveFilter
                ? 'Clear your search query or route filter to view all kindergartens.'
                : 'Register a kindergarten to include it in routes and daily imports.'
            }
            action={
              hasActiveFilter ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setRouteFilter('ALL');
                    onClearSearch();
                  }}
                >
                  Clear filters
                </Button>
              ) : (
                <Button variant="primary" size="sm" onClick={onCreate}>
                  Add kindergarten
                </Button>
              )
            }
          />
        ) : (
          <>
            {/* Desktop Table View (lg+) */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr
                    className="border-b border-[var(--border-subtle)] text-[13px] font-semibold surface-elevated"
                    style={{ color: 'var(--text-body-color)' }}
                  >
                    <th className="py-3 px-4">Kindergarten &amp; Phone</th>
                    <th className="py-3 px-4">Address</th>
                    <th className="py-3 px-4 whitespace-nowrap">Default time</th>
                    <th className="py-3 px-4">Permanent route</th>
                    <th className="py-3 px-4">Delivery ({displayDate})</th>
                    <th className="py-3 px-4 whitespace-nowrap">Coordinates</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] text-sm">
                  {visibleKindergartens.map((kg) => {
                    const daily = deliveryByKgId.get(kg.id);
                    const isUnassigned = kg.routeId === null;
                    const mapsHref = buildMapsHref(kg);

                    return (
                      <tr
                        key={kg.id}
                        className={`transition-colors ${
                          isUnassigned
                            ? 'bg-[var(--status-warning-soft)]/70 hover:bg-[var(--status-warning-soft)]'
                            : 'hover:bg-[var(--surface-hover)]/40'
                        }`}
                      >
                        <td className="py-3.5 px-4 align-top">
                          <div
                            className="font-semibold flex items-center gap-2 flex-wrap leading-snug"
                            style={{ color: 'var(--text-heading)' }}
                          >
                            <span className="break-words">{kg.name}</span>
                            {kg.isIncomplete && <Badge tone="danger">Incomplete</Badge>}
                          </div>
                          {kg.contact ? (
                            <a
                              href={`tel:${kg.contact}`}
                              className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--accent-primary-text)] hover:underline mt-1 tabular-nums"
                            >
                              <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                              {kg.contact}
                            </a>
                          ) : (
                            <span
                              className="text-xs mt-1 inline-block"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              No phone listed
                            </span>
                          )}
                        </td>
                        <td
                          className="py-3.5 px-4 align-top text-sm leading-snug max-w-[260px] break-words"
                          style={{ color: 'var(--text-body-color)' }}
                        >
                          {kg.address || (
                            <span className="text-[var(--status-danger-text)] font-semibold">
                              Missing address
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 align-top whitespace-nowrap tabular-nums">
                          {kg.time ? (
                            <span
                              className="inline-flex items-center gap-1.5 font-semibold"
                              style={{ color: 'var(--text-heading)' }}
                            >
                              <Clock
                                className="w-3.5 h-3.5 text-[var(--status-warning-text)]"
                                aria-hidden="true"
                              />
                              {kg.time}
                            </span>
                          ) : (
                            <Badge tone="danger">Missing time</Badge>
                          )}
                        </td>
                        <td className="py-3.5 px-4 align-top">
                          {isUnassigned ? (
                            <Badge tone="danger" className="whitespace-nowrap">
                              <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                              No route
                            </Badge>
                          ) : (
                            <Badge tone="info" className="whitespace-normal">
                              <RouteIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                              <span>{kg.routeName}</span>
                            </Badge>
                          )}
                        </td>
                        <td className="py-3.5 px-4 align-top">
                          {!daily ? (
                            <Badge tone="neutral">Not scheduled</Badge>
                          ) : daily.isDelivered ? (
                            <Badge tone="success">
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                              Delivered ({daily.total})
                            </Badge>
                          ) : daily.assignmentStatus === 'NoRoute' ? (
                            <Badge tone="danger">No route ({daily.total} units)</Badge>
                          ) : daily.assignmentStatus === 'RouteWithoutDriver' ? (
                            <Badge tone="warning">Route has no driver</Badge>
                          ) : (
                            <Badge tone="info">Driver: {daily.driverName}</Badge>
                          )}
                        </td>
                        <td className="py-3.5 px-4 align-top whitespace-nowrap tabular-nums">
                          {kg.hasCoordinates && kg.latitude != null && kg.longitude != null ? (
                            <a
                              href={mapsHref || '#'}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[13px] font-semibold text-[var(--accent-primary-text)] hover:underline"
                            >
                              {kg.latitude.toFixed(4)}, {kg.longitude.toFixed(4)}
                              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                            </a>
                          ) : (
                            <Badge tone="neutral">No coordinates</Badge>
                          )}
                        </td>
                        <td className="py-3.5 px-4 align-top text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <Button variant="secondary" size="xs" onClick={() => onEdit(kg)}>
                              <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                              Edit
                            </Button>
                            <Button variant="danger" size="xs" onClick={() => onDelete(kg)}>
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              Delete
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile & Tablet Card Presentation (< lg) */}
            <div className="lg:hidden divide-y divide-[var(--border-subtle)]">
              {visibleKindergartens.map((kg) => {
                const daily = deliveryByKgId.get(kg.id);
                const isUnassigned = kg.routeId === null;
                const mapsHref = buildMapsHref(kg);

                return (
                  <div
                    key={kg.id}
                    className={`p-4 space-y-2.5 ${
                      isUnassigned ? 'bg-[var(--status-warning-soft)]/70' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3
                          className="text-base font-bold leading-snug break-words"
                          style={{ color: 'var(--text-heading)' }}
                        >
                          {kg.name}
                        </h3>
                        {kg.contact && (
                          <a
                            href={`tel:${kg.contact}`}
                            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--accent-primary-text)] hover:underline mt-0.5 tabular-nums"
                          >
                            <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                            {kg.contact}
                          </a>
                        )}
                      </div>
                      {kg.time && (
                        <Badge tone="neutral" className="shrink-0">
                          <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                          {kg.time}
                        </Badge>
                      )}
                    </div>

                    <p
                      className="text-sm flex items-start gap-1.5 break-words"
                      style={{ color: 'var(--text-body-color)' }}
                    >
                      <MapPin
                        className="w-4 h-4 shrink-0 mt-0.5 text-[var(--text-muted)]"
                        aria-hidden="true"
                      />
                      <span>{kg.address || 'Missing address'}</span>
                    </p>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {isUnassigned ? (
                        <Badge tone="danger">
                          <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                          No route assigned
                        </Badge>
                      ) : (
                        <Badge tone="info">
                          <RouteIcon className="w-3.5 h-3.5" aria-hidden="true" />
                          {kg.routeName}
                        </Badge>
                      )}
                      {daily ? (
                        daily.isDelivered ? (
                          <Badge tone="success">Delivered ({displayDate})</Badge>
                        ) : daily.assignmentStatus === 'RouteWithoutDriver' ? (
                          <Badge tone="warning">Route has no driver</Badge>
                        ) : daily.assignmentStatus === 'Assigned' ? (
                          <Badge tone="info">Driver: {daily.driverName}</Badge>
                        ) : (
                          <Badge tone="danger">Scheduled ({displayDate})</Badge>
                        )
                      ) : (
                        <Badge tone="neutral">Not scheduled ({displayDate})</Badge>
                      )}
                      {!kg.hasCoordinates && <Badge tone="neutral">No coordinates</Badge>}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
                      {mapsHref ? (
                        <a
                          href={mapsHref}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--accent-primary-text)] hover:underline"
                        >
                          Open maps <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        </a>
                      ) : (
                        <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                          No map link
                        </span>
                      )}

                      <div className="flex items-center gap-2">
                        <Button variant="secondary" size="xs" onClick={() => onEdit(kg)}>
                          <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                          Edit
                        </Button>
                        <Button
                          variant="danger"
                          size="xs"
                          aria-label={`Delete ${kg.name}`}
                          onClick={() => onDelete(kg)}
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          Delete
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </GlassPanel>
    </div>
  );
};
