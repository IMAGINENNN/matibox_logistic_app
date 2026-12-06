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
import { buildMapsHref } from '../../utils/date';
import { GlassPanel } from '../GlassPanel';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { EmptyState } from '../ui/EmptyState';

interface KindergartensViewProps {
  kindergartens: Kindergarten[];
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
  routes,
  dailyDeliveries,
  selectedDate,
  onEdit,
  onDelete,
  onCreate,
  onOpenRoutes
}) => {
  const [routeFilter, setRouteFilter] = useState<string>('ALL');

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
        // Highlight unassigned kindergartens at the top when viewing All
        if ((a.routeId === null) !== (b.routeId === null)) {
          return a.routeId === null ? -1 : 1;
        }
        return a.name.localeCompare(b.name);
      });
  }, [kindergartens, routeFilter]);

  return (
    <div className="space-y-4 animate-enter">
      {unassignedCount > 0 && (
        <div className="p-3.5 rounded-2xl bg-[var(--status-warning-soft)] border border-[var(--status-warning)]/45 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs sm:text-sm font-semibold" style={{ color: 'var(--text-heading)' }}>
            <AlertTriangle className="w-4 h-4 text-[var(--status-warning)] shrink-0" />
            <span>
              <strong>{unassignedCount}</strong> kindergarten{unassignedCount === 1 ? '' : 's'} in the permanent directory{' '}
              {unassignedCount === 1 ? 'is' : 'are'} <strong>Not assigned to a route</strong>.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant={routeFilter === 'UNASSIGNED' ? 'primary' : 'secondary'}
              size="xs"
              onClick={() => setRouteFilter((cur) => (cur === 'UNASSIGNED' ? 'ALL' : 'UNASSIGNED'))}
            >
              {routeFilter === 'UNASSIGNED' ? 'Show All' : `Filter Unassigned (${unassignedCount})`}
            </Button>
            <Button variant="primary" size="xs" onClick={onOpenRoutes}>
              <RouteIcon className="w-3.5 h-3.5" />
              Manage Routes
            </Button>
          </div>
        </div>
      )}

      <GlassPanel
        title={`All Kindergartens — Permanent Directory (${visibleKindergartens.length} of ${kindergartens.length})`}
        subtitle="Permanent database directory · Separate from daily imported delivery lists · Importing a PDF never deletes directory records"
        headerRight={
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setRouteFilter('ALL')}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer tabular-nums ${
                routeFilter === 'ALL'
                  ? 'btn-primary'
                  : 'surface-elevated border border-[var(--border-subtle)]'
              }`}
              style={routeFilter !== 'ALL' ? { color: 'var(--text-heading)' } : undefined}
            >
              All ({kindergartens.length})
            </button>
            <button
              type="button"
              onClick={() => setRouteFilter('UNASSIGNED')}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer tabular-nums ${
                routeFilter === 'UNASSIGNED'
                  ? 'btn-primary'
                  : 'bg-[var(--status-warning-soft)] border border-[var(--status-warning)]/40 text-[var(--status-warning)]'
              }`}
            >
              Unassigned ({unassignedCount})
            </button>
            {routes.length > 0 && (
              <select
                aria-label="Filter directory by route"
                value={routeFilter === 'ALL' || routeFilter === 'UNASSIGNED' ? '' : routeFilter}
                onChange={(e) => setRouteFilter(e.target.value || 'ALL')}
                className="input-field px-2.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer"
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
            title="No kindergartens match your filters"
            description="Try clearing the search query or route filter, or register a new kindergarten."
            action={
              <Button variant="primary" size="sm" onClick={onCreate}>
                Add Kindergarten
              </Button>
            }
          />
        ) : (
          <>
            {/* Desktop Table View (md+) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr
                    className="border-b border-[var(--border-subtle)] text-[11px] font-semibold uppercase tracking-wider surface-elevated"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <th className="py-3 px-4">Kindergarten & Phone</th>
                    <th className="py-3 px-4">Address</th>
                    <th className="py-3 px-4">Default Time</th>
                    <th className="py-3 px-4">Route</th>
                    <th className="py-3 px-4">Status ({selectedDate})</th>
                    <th className="py-3 px-4">Coordinates</th>
                    <th className="py-3 px-4 text-right">Actions</th>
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
                            ? 'bg-[var(--status-warning-soft)]/40 hover:bg-[var(--status-warning-soft)]/60'
                            : 'hover:bg-[var(--surface-hover)]/45'
                        }`}
                      >
                        <td className="py-3.5 px-4">
                          <div className="font-semibold flex items-center gap-1.5 flex-wrap" style={{ color: 'var(--text-heading)' }}>
                            <span>{kg.name}</span>
                            {kg.isIncomplete && <Badge tone="danger">Incomplete</Badge>}
                          </div>
                          {kg.contact ? (
                            <a
                              href={`tel:${kg.contact}`}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-primary-vivid)] hover:underline mt-0.5 tabular-nums"
                            >
                              <Phone className="w-3 h-3" />
                              {kg.contact}
                            </a>
                          ) : (
                            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                              No phone listed
                            </span>
                          )}
                        </td>
                        <td
                          className="py-3.5 px-4 text-xs font-medium max-w-[240px]"
                          style={{ color: 'var(--text-body-color)' }}
                        >
                          {kg.address || <span className="text-[var(--status-danger)] font-semibold">Missing address</span>}
                        </td>
                        <td className="py-3.5 px-4">
                          {kg.time ? (
                            <Badge tone="warning">
                              <Clock className="w-3 h-3" />
                              {kg.time}
                            </Badge>
                          ) : (
                            <Badge tone="danger">Missing time</Badge>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          {isUnassigned ? (
                            <Badge tone="danger">
                              <AlertTriangle className="w-3 h-3" />
                              Not assigned to a route
                            </Badge>
                          ) : (
                            <Badge tone="info">
                              <RouteIcon className="w-3 h-3" />
                              {kg.routeName}
                            </Badge>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-xs">
                          {!daily ? (
                            <Badge tone="neutral">Not scheduled</Badge>
                          ) : daily.isDelivered ? (
                            <Badge tone="success">
                              <CheckCircle2 className="w-3 h-3" />
                              Delivered (Tot: {daily.total})
                            </Badge>
                          ) : daily.assignmentStatus === 'NoRoute' ? (
                            <Badge tone="danger">Scheduled · No route (Tot: {daily.total})</Badge>
                          ) : daily.assignmentStatus === 'RouteWithoutDriver' ? (
                            <Badge tone="warning">Scheduled · Route has no driver</Badge>
                          ) : (
                            <Badge tone="info">Scheduled · {daily.driverName}</Badge>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-xs tabular-nums">
                          {kg.hasCoordinates && kg.latitude != null && kg.longitude != null ? (
                            <a
                              href={mapsHref || '#'}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 font-semibold text-[var(--accent-primary-vivid)] hover:underline"
                            >
                              {kg.latitude.toFixed(4)}, {kg.longitude.toFixed(4)}
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          ) : (
                            <Badge tone="neutral">No coordinates</Badge>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap space-x-2">
                          <Button variant="secondary" size="xs" onClick={() => onEdit(kg)}>
                            <Edit3 className="w-3.5 h-3.5" />
                            Edit
                          </Button>
                          <Button variant="danger" size="xs" onClick={() => onDelete(kg)}>
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card Presentation (< md) */}
            <div className="md:hidden divide-y divide-[var(--border-subtle)]">
              {visibleKindergartens.map((kg) => {
                const daily = deliveryByKgId.get(kg.id);
                const isUnassigned = kg.routeId === null;
                const mapsHref = buildMapsHref(kg);

                return (
                  <div
                    key={kg.id}
                    className={`p-4 space-y-2.5 ${
                      isUnassigned ? 'bg-[var(--status-warning-soft)]/35' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold leading-snug" style={{ color: 'var(--text-heading)' }}>
                          {kg.name}
                        </h3>
                        {kg.contact && (
                          <a
                            href={`tel:${kg.contact}`}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-primary-vivid)] hover:underline mt-0.5 tabular-nums"
                          >
                            <Phone className="w-3 h-3" />
                            {kg.contact}
                          </a>
                        )}
                      </div>
                      {kg.time && (
                        <Badge tone="warning" className="shrink-0">
                          <Clock className="w-3 h-3" />
                          {kg.time}
                        </Badge>
                      )}
                    </div>

                    <p className="text-xs flex items-start gap-1.5" style={{ color: 'var(--text-body-color)' }}>
                      <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[var(--text-muted)]" />
                      <span>{kg.address || 'Missing address'}</span>
                    </p>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {isUnassigned ? (
                        <Badge tone="danger">
                          <AlertTriangle className="w-3 h-3" />
                          Not assigned to a route
                        </Badge>
                      ) : (
                        <Badge tone="info">
                          <RouteIcon className="w-3 h-3" />
                          {kg.routeName}
                        </Badge>
                      )}
                      {daily ? (
                        daily.isDelivered ? (
                          <Badge tone="success">Delivered ({selectedDate})</Badge>
                        ) : daily.assignmentStatus === 'RouteWithoutDriver' ? (
                          <Badge tone="warning">Route has no driver ({selectedDate})</Badge>
                        ) : daily.assignmentStatus === 'Assigned' ? (
                          <Badge tone="info">Driver: {daily.driverName}</Badge>
                        ) : (
                          <Badge tone="danger">Scheduled ({selectedDate})</Badge>
                        )
                      ) : (
                        <Badge tone="neutral">Not scheduled ({selectedDate})</Badge>
                      )}
                      {!kg.hasCoordinates && <Badge tone="neutral">No coordinates</Badge>}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      {mapsHref ? (
                        <a
                          href={mapsHref}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-primary-vivid)] hover:underline"
                        >
                          Maps <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : (
                        <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                          No map link
                        </span>
                      )}

                      <div className="flex items-center gap-1.5">
                        <Button variant="secondary" size="xs" onClick={() => onEdit(kg)}>
                          <Edit3 className="w-3.5 h-3.5" />
                          Edit
                        </Button>
                        <Button
                          variant="danger"
                          size="xs"
                          aria-label={`Delete ${kg.name}`}
                          onClick={() => onDelete(kg)}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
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
