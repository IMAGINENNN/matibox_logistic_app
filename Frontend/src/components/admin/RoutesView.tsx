import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  Edit3,
  MapPin,
  Package,
  Plus,
  Route as RouteIcon,
  Search,
  Trash2,
  Truck,
  UserMinus,
  X
} from 'lucide-react';
import {
  DeliveryRoute,
  Driver,
  Kindergarten,
  RouteAssignmentConflict,
  RouteMoveConflict
} from '../../types';
import { formatDisplayDate } from '../../utils/date';
import { GlassPanel } from '../GlassPanel';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
import { Modal } from '../ui/Modal';

interface RoutesViewProps {
  routes: DeliveryRoute[];
  kindergartens: Kindergarten[];
  drivers: Driver[];
  selectedDate: string;
  onCreateRoute: (name: string) => Promise<void>;
  onRenameRoute: (routeId: number, name: string) => Promise<void>;
  onDeleteRoute: (route: DeliveryRoute) => void;
  onAddKindergartenToRoute: (
    routeId: number,
    kindergartenId: number,
    options?: { confirmMove?: boolean; expectedCurrentRouteId?: number | null }
  ) => Promise<RouteMoveConflict | null>;
  onRemoveKindergartenFromRoute: (routeId: number, kindergartenId: number) => Promise<void>;
  onAssignDriverToRoute: (
    routeId: number,
    driverId: string | null
  ) => Promise<RouteAssignmentConflict | null>;
}

export const RoutesView: React.FC<RoutesViewProps> = ({
  routes,
  kindergartens,
  drivers,
  selectedDate,
  onCreateRoute,
  onRenameRoute,
  onDeleteRoute,
  onAddKindergartenToRoute,
  onRemoveKindergartenFromRoute,
  onAssignDriverToRoute
}) => {
  const [selectedRouteId, setSelectedRouteId] = useState<number | null>(routes[0]?.id ?? null);
  const [newRouteName, setNewRouteName] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const [renamingRouteId, setRenamingRouteId] = useState<number | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renaming, setRenaming] = useState(false);

  const [directorySearch, setDirectorySearch] = useState('');
  const [onlyUnassignedDirectory, setOnlyUnassignedDirectory] = useState(false);

  const [moveConflict, setMoveConflict] = useState<RouteMoveConflict | null>(null);
  const [movingKg, setMovingKg] = useState(false);

  const [assignmentConflict, setAssignmentConflict] = useState<RouteAssignmentConflict | null>(null);
  const [busyKgId, setBusyKgId] = useState<number | null>(null);
  const [busyAssignRouteId, setBusyAssignRouteId] = useState<number | null>(null);

  const displayDate = formatDisplayDate(selectedDate);

  const activeRoute = useMemo(() => {
    if (routes.length === 0) return null;
    return routes.find((r) => r.id === selectedRouteId) ?? routes[0];
  }, [routes, selectedRouteId]);

  const unassignedDirectoryCount = useMemo(
    () => kindergartens.filter((k) => k.routeId === null).length,
    [kindergartens]
  );

  const filteredDirectory = useMemo(() => {
    const q = directorySearch.trim().toLowerCase();
    return kindergartens
      .filter((k) => {
        if (onlyUnassignedDirectory && k.routeId !== null) return false;
        if (!q) return true;
        return (
          k.name.toLowerCase().includes(q) ||
          k.address.toLowerCase().includes(q) ||
          (k.routeName && k.routeName.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        if ((a.routeId === null) !== (b.routeId === null)) {
          return a.routeId === null ? -1 : 1;
        }
        return a.name.localeCompare(b.name);
      });
  }, [kindergartens, directorySearch, onlyUnassignedDirectory]);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newRouteName.trim();
    if (!trimmed) {
      setCreateError('Enter a name for the new route.');
      return;
    }
    setCreateError(null);
    setCreating(true);
    try {
      await onCreateRoute(trimmed);
      setNewRouteName('');
    } catch (err: any) {
      setCreateError(err?.message || 'Could not create route.');
    } finally {
      setCreating(false);
    }
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingRouteId || !renameValue.trim()) return;
    setRenaming(true);
    try {
      await onRenameRoute(renamingRouteId, renameValue.trim());
      setRenamingRouteId(null);
    } finally {
      setRenaming(false);
    }
  };

  const handleTryAddKindergarten = async (routeId: number, kg: Kindergarten) => {
    setBusyKgId(kg.id);
    try {
      const conflict = await onAddKindergartenToRoute(routeId, kg.id);
      if (conflict) {
        setMoveConflict(conflict);
      }
    } finally {
      setBusyKgId(null);
    }
  };

  const handleConfirmMove = async () => {
    if (!moveConflict) return;
    setMovingKg(true);
    try {
      const nextConflict = await onAddKindergartenToRoute(
        moveConflict.targetRouteId,
        moveConflict.kindergartenId,
        {
          confirmMove: true,
          expectedCurrentRouteId: moveConflict.currentRouteId
        }
      );
      if (nextConflict) {
        setMoveConflict(nextConflict);
      } else {
        setMoveConflict(null);
      }
    } finally {
      setMovingKg(false);
    }
  };

  const handleDriverChange = async (routeId: number, driverId: string | null) => {
    setAssignmentConflict(null);
    setBusyAssignRouteId(routeId);
    try {
      const conflict = await onAssignDriverToRoute(routeId, driverId);
      if (conflict) {
        setAssignmentConflict(conflict);
      }
    } finally {
      setBusyAssignRouteId(null);
    }
  };

  return (
    <div className="space-y-4 animate-enter">
      {/* Driver-Route Assignment Conflict Banner */}
      {assignmentConflict && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-[var(--status-danger-soft)] border border-[var(--status-danger-border)] text-[var(--status-danger-text)] space-y-1.5"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1 text-sm">
                <p className="font-bold">Driver assignment conflict on {displayDate}</p>
                <p className="font-medium">{assignmentConflict.message}</p>
                <div className="flex flex-wrap gap-2 pt-1 text-xs">
                  {assignmentConflict.routeExistingDriverName && (
                    <span className="px-2.5 py-1 rounded-md bg-black/10 font-semibold">
                      Route assigned to: {assignmentConflict.routeExistingDriverName}
                    </span>
                  )}
                  {assignmentConflict.driverExistingRouteName && (
                    <span className="px-2.5 py-1 rounded-md bg-black/10 font-semibold">
                      Driver assigned to: {assignmentConflict.driverExistingRouteName}
                    </span>
                  )}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setAssignmentConflict(null)}
              aria-label="Dismiss conflict message"
              className="p-1.5 rounded-lg hover:bg-black/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Create Route Bar */}
      <GlassPanel
        title={
          <span className="inline-flex items-center gap-2">
            <RouteIcon className="w-5 h-5 text-[var(--accent-primary-text)]" aria-hidden="true" />
            <span>Reusable Delivery Routes ({routes.length})</span>
          </span>
        }
        subtitle={`Permanent routes persist across dates · Driver assignments apply to ${displayDate} · ${unassignedDirectoryCount} directory kindergartens have no route`}
        bodyClassName="p-4"
      >
        <form onSubmit={handleCreateSubmit} noValidate className="space-y-1.5">
          <label
            htmlFor="new-route-name"
            className="block text-sm font-semibold"
            style={{ color: 'var(--text-heading)' }}
          >
            Create a new route
          </label>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              id="new-route-name"
              type="text"
              value={newRouteName}
              onChange={(e) => {
                setNewRouteName(e.target.value);
                if (createError) setCreateError(null);
              }}
              aria-invalid={Boolean(createError)}
              aria-describedby={createError ? 'new-route-error' : undefined}
              placeholder="e.g. Oslo Nord, Bærum / Asker, Sentrum..."
              className="input-field flex-1 px-3.5 py-2.5 rounded-xl text-sm min-h-[42px]"
            />
            <Button
              type="submit"
              variant="primary"
              size="md"
              loading={creating}
              disabled={!newRouteName.trim()}
            >
              <Plus className="w-4 h-4" />
              Create route
            </Button>
          </div>
          {createError && (
            <p id="new-route-error" role="alert" className="text-xs font-medium text-[var(--status-danger-text)]">
              {createError}
            </p>
          )}
        </form>
      </GlassPanel>

      {routes.length === 0 ? (
        <GlassPanel bodyClassName="p-0">
          <EmptyState
            icon={<RouteIcon className="w-5 h-5" />}
            title="No routes created yet"
            description="Create named reusable routes above, add kindergartens from the permanent directory, and assign each route to a driver for the selected date."
          />
        </GlassPanel>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Column: Routes List + Daily Driver Selector */}
          <div className="lg:col-span-5 space-y-3">
            {routes.map((route) => {
              const isSelected = activeRoute?.id === route.id;
              const isRenamingThis = renamingRouteId === route.id;

              return (
                <div
                  key={route.id}
                  className={`surface-card rounded-xl p-4 space-y-3 transition-colors ${
                    isSelected
                      ? 'ring-2 ring-[var(--accent-primary)] border-[var(--accent-primary)]'
                      : 'hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      {isRenamingThis ? (
                        <form onSubmit={handleRenameSubmit} className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            aria-label="Route name"
                            value={renameValue}
                            onChange={(e) => setRenameValue(e.target.value)}
                            autoFocus
                            className="input-field px-3 py-1.5 rounded-lg text-sm font-semibold flex-1 min-w-[160px]"
                          />
                          <Button type="submit" variant="primary" size="xs" loading={renaming}>
                            Save
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            size="xs"
                            onClick={() => setRenamingRouteId(null)}
                          >
                            Cancel
                          </Button>
                        </form>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setSelectedRouteId(route.id)}
                          aria-pressed={isSelected}
                          className="text-left w-full space-y-1.5 cursor-pointer group"
                        >
                          <h3
                            className="text-base font-bold leading-snug group-hover:text-[var(--accent-primary-text)] transition-colors break-words"
                            style={{ color: 'var(--text-heading)' }}
                          >
                            {route.name}
                          </h3>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <Badge tone="neutral">{route.kindergartenCount} permanent</Badge>
                            <Badge tone={route.scheduledCount > 0 ? 'info' : 'neutral'}>
                              {route.scheduledCount} scheduled ({displayDate})
                            </Badge>
                          </div>
                        </button>
                      )}
                    </div>

                    {!isRenamingThis && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Button
                          variant="secondary"
                          size="xs"
                          aria-label={`Rename ${route.name}`}
                          title={`Rename ${route.name}`}
                          onClick={() => {
                            setRenamingRouteId(route.id);
                            setRenameValue(route.name);
                          }}
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          variant="danger"
                          size="xs"
                          aria-label={`Delete ${route.name}`}
                          title={`Delete ${route.name}`}
                          onClick={() => onDeleteRoute(route)}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    )}
                  </div>

                  {/* Driver assignment for selected date */}
                  <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span
                        className="font-semibold flex items-center gap-1.5"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <Truck className="w-3.5 h-3.5 text-[var(--accent-primary-text)]" aria-hidden="true" />
                        Driver for {displayDate}
                      </span>
                      {route.assignedDriverId ? (
                        <Badge tone="success">
                          <span
                            className="w-2 h-2 rounded-full inline-block"
                            style={{ backgroundColor: route.assignedDriverColor || '#2563EB' }}
                            aria-hidden="true"
                          />
                          {route.assignedDriverName}
                        </Badge>
                      ) : (
                        <Badge tone={route.scheduledCount > 0 ? 'warning' : 'neutral'}>
                          No driver assigned
                        </Badge>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <select
                        aria-label={`Assign driver for route ${route.name} on ${selectedDate}`}
                        value={route.assignedDriverId || ''}
                        disabled={busyAssignRouteId === route.id}
                        onChange={(e) => handleDriverChange(route.id, e.target.value || null)}
                        className="input-field flex-1 min-h-[38px] text-sm font-medium rounded-lg px-3 py-1.5 cursor-pointer"
                      >
                        <option value="">No driver assigned</option>
                        {drivers.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name} {d.car ? `(${d.car})` : ''}
                          </option>
                        ))}
                      </select>

                      {route.assignedDriverId && (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={busyAssignRouteId === route.id}
                          onClick={() => handleDriverChange(route.id, null)}
                          title="Unassign driver from this route for selected date"
                        >
                          <UserMinus className="w-4 h-4" />
                          Unassign
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right Column: Selected Route Members + Complete Directory Picker */}
          {activeRoute && (
            <div className="lg:col-span-7 space-y-4">
              {/* Current Route Members */}
              <GlassPanel
                title={
                  <span className="inline-flex items-center gap-2">
                    <Building2 className="w-5 h-5 text-[var(--accent-primary-text)]" aria-hidden="true" />
                    <span>
                      {activeRoute.name} — Members ({activeRoute.kindergartenCount})
                    </span>
                  </span>
                }
                subtitle={`Permanent members of this route (${activeRoute.scheduledCount} scheduled on ${displayDate})`}
                bodyClassName="divide-y divide-[var(--border-subtle)] max-h-[380px] overflow-y-auto"
              >
                {activeRoute.kindergartens.length === 0 ? (
                  <EmptyState
                    icon={<Building2 className="w-5 h-5" />}
                    title="No kindergartens in this route yet"
                    description="Add kindergartens from the permanent directory list below."
                  />
                ) : (
                  activeRoute.kindergartens.map((kg) => (
                    <div
                      key={kg.id}
                      className="p-4 flex flex-wrap sm:flex-nowrap items-start justify-between gap-3 hover:bg-[var(--surface-hover)]/40 transition-colors"
                    >
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className="text-base font-bold leading-snug break-words"
                            style={{ color: 'var(--text-heading)' }}
                          >
                            {kg.name}
                          </span>
                          {kg.isScheduledForDate ? (
                            kg.isDelivered ? (
                              <Badge tone="success">
                                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                Delivered
                              </Badge>
                            ) : (
                              <Badge tone="info">Scheduled ({displayDate})</Badge>
                            )
                          ) : (
                            <Badge tone="neutral">Not scheduled today</Badge>
                          )}
                          {!kg.hasCoordinates && <Badge tone="warning">No coordinates</Badge>}
                        </div>
                        <p
                          className="text-sm flex items-start gap-1.5 leading-snug break-words"
                          style={{ color: 'var(--text-body-color)' }}
                        >
                          <MapPin className="w-4 h-4 shrink-0 mt-0.5 text-[var(--text-muted)]" aria-hidden="true" />
                          <span>{kg.address || 'Missing address'}</span>
                        </p>
                        <div className="flex flex-wrap items-center gap-3 text-xs font-semibold tabular-nums">
                          {(kg.scheduledTime || kg.time) && (
                            <span
                              className="inline-flex items-center gap-1"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                              By {kg.scheduledTime || kg.time}
                            </span>
                          )}
                          {kg.isScheduledForDate && kg.scheduledTotal != null && (
                            <span
                              className="inline-flex items-center gap-1"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              <Package className="w-3.5 h-3.5" aria-hidden="true" />
                              {kg.scheduledTotal} units
                            </span>
                          )}
                        </div>
                      </div>

                      <Button
                        variant="danger"
                        size="xs"
                        onClick={() => onRemoveKindergartenFromRoute(activeRoute.id, kg.id)}
                      >
                        Remove
                      </Button>
                    </div>
                  ))
                )}
              </GlassPanel>

              {/* Complete Directory Picker */}
              <GlassPanel
                title={`Add Kindergartens to "${activeRoute.name}"`}
                subtitle="Search the permanent kindergarten directory (includes kindergartens not scheduled today)"
                headerRight={
                  <button
                    type="button"
                    aria-pressed={onlyUnassignedDirectory}
                    onClick={() => setOnlyUnassignedDirectory((v) => !v)}
                    className={`px-3 py-1.5 min-h-[34px] rounded-lg text-[13px] font-semibold transition cursor-pointer tabular-nums ${
                      onlyUnassignedDirectory
                        ? 'btn-primary'
                        : 'surface-elevated border border-[var(--border-strong)] hover:bg-[var(--surface-hover)]'
                    }`}
                    style={!onlyUnassignedDirectory ? { color: 'var(--text-heading)' } : undefined}
                  >
                    Unassigned only ({unassignedDirectoryCount})
                  </button>
                }
                bodyClassName="p-4 space-y-3"
              >
                <div className="relative">
                  <Search
                    className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    style={{ color: 'var(--text-muted)' }}
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={directorySearch}
                    onChange={(e) => setDirectorySearch(e.target.value)}
                    placeholder="Search all kindergartens by name, address, or current route..."
                    aria-label="Search permanent kindergarten directory"
                    className="input-field w-full pl-9 pr-3 py-2 rounded-xl text-sm min-h-[40px]"
                  />
                </div>

                <div className="divide-y divide-[var(--border-subtle)] max-h-[380px] overflow-y-auto rounded-xl border border-[var(--border-subtle)]">
                  {filteredDirectory.length === 0 ? (
                    <div className="p-6 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
                      No kindergartens match your search.
                    </div>
                  ) : (
                    filteredDirectory.map((kg) => {
                      const alreadyInThisRoute = kg.routeId === activeRoute.id;
                      const inAnotherRoute = kg.routeId !== null && kg.routeId !== activeRoute.id;
                      const isUnassigned = kg.routeId === null;

                      return (
                        <div
                          key={kg.id}
                          className={`p-3.5 flex flex-wrap sm:flex-nowrap items-start justify-between gap-3 ${
                            isUnassigned
                              ? 'bg-[var(--status-warning-soft)]'
                              : 'hover:bg-[var(--surface-hover)]/40'
                          }`}
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className="text-sm font-bold leading-snug break-words"
                                style={{ color: 'var(--text-heading)' }}
                              >
                                {kg.name}
                              </span>
                              {isUnassigned && <Badge tone="danger">No route</Badge>}
                              {inAnotherRoute && <Badge tone="info">{kg.routeName}</Badge>}
                              {alreadyInThisRoute && <Badge tone="success">In this route</Badge>}
                            </div>
                            <p
                              className="text-xs leading-snug break-words tabular-nums"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {kg.address || 'No address'} {kg.time ? `· By ${kg.time}` : ''}
                            </p>
                          </div>

                          <div className="shrink-0">
                            {alreadyInThisRoute ? (
                              <Button
                                variant="secondary"
                                size="xs"
                                onClick={() => onRemoveKindergartenFromRoute(activeRoute.id, kg.id)}
                              >
                                Remove
                              </Button>
                            ) : (
                              <Button
                                variant={inAnotherRoute ? 'secondary' : 'primary'}
                                size="xs"
                                loading={busyKgId === kg.id}
                                onClick={() => handleTryAddKindergarten(activeRoute.id, kg)}
                              >
                                {inAnotherRoute ? 'Move here' : 'Add to route'}
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </GlassPanel>
            </div>
          )}
        </div>
      )}

      {/* Move Confirmation Modal */}
      <Modal
        open={Boolean(moveConflict)}
        onClose={() => !movingKg && setMoveConflict(null)}
        title={
          moveConflict?.concurrentChange ? 'Route Membership Changed' : 'Move Kindergarten to Route'
        }
        maxWidthClass="max-w-md"
      >
        {moveConflict && (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-[var(--status-warning-soft)] border border-[var(--status-warning-border)] flex items-start gap-3">
              <AlertTriangle
                className="w-5 h-5 text-[var(--status-warning-text)] shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div className="space-y-1.5 text-sm">
                <p className="font-semibold leading-snug" style={{ color: 'var(--text-heading)' }}>
                  {moveConflict.message}
                </p>
                {moveConflict.concurrentChange && (
                  <p className="text-sm leading-relaxed" style={{ color: 'var(--text-body-color)' }}>
                    Another dispatcher updated this kindergarten&apos;s route while you were
                    reviewing. Confirm below to proceed with the latest state.
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
              <Button variant="secondary" onClick={() => setMoveConflict(null)} disabled={movingKg}>
                Cancel
              </Button>
              {moveConflict.requiresMoveConfirmation && (
                <Button variant="primary" onClick={handleConfirmMove} loading={movingKg}>
                  Move kindergarten
                </Button>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
