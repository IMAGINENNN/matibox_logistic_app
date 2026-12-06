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
        // Put unassigned kindergartens first for fast assignment
        if ((a.routeId === null) !== (b.routeId === null)) {
          return a.routeId === null ? -1 : 1;
        }
        return a.name.localeCompare(b.name);
      });
  }, [kindergartens, directorySearch, onlyUnassignedDirectory]);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newRouteName.trim();
    if (!trimmed) return;
    setCreating(true);
    try {
      await onCreateRoute(trimmed);
      setNewRouteName('');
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
        // Another dispatcher changed membership concurrently — show refreshed conflict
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
          className="p-4 rounded-2xl bg-[var(--status-danger-soft)] border border-[var(--status-danger)]/40 text-[var(--status-danger)] space-y-1.5"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs sm:text-sm">
                <p className="font-bold">Assignment Conflict on {selectedDate}</p>
                <p className="font-medium">{assignmentConflict.message}</p>
                <div className="flex flex-wrap gap-2 pt-1 text-xs">
                  {assignmentConflict.routeExistingDriverName && (
                    <span className="px-2 py-0.5 rounded-lg bg-black/10 font-semibold">
                      Route currently assigned to: {assignmentConflict.routeExistingDriverName}
                    </span>
                  )}
                  {assignmentConflict.driverExistingRouteName && (
                    <span className="px-2 py-0.5 rounded-lg bg-black/10 font-semibold">
                      Driver currently assigned to: {assignmentConflict.driverExistingRouteName}
                    </span>
                  )}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setAssignmentConflict(null)}
              aria-label="Dismiss conflict message"
              className="p-1 rounded-lg hover:bg-black/10 cursor-pointer"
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
            <RouteIcon className="w-4 h-4 text-[var(--accent-primary-vivid)]" />
            <span>Reusable Delivery Routes ({routes.length})</span>
          </span>
        }
        subtitle={`Routes persist across dates · Assign drivers per date (${selectedDate}) · ${unassignedDirectoryCount} kindergartens not assigned to any route`}
        bodyClassName="p-4"
      >
        <form onSubmit={handleCreateSubmit} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={newRouteName}
            onChange={(e) => setNewRouteName(e.target.value)}
            placeholder="New route name (e.g. Oslo Nord, Bærum / Asker, Sentrum)..."
            aria-label="New route name"
            className="input-field flex-1 px-3.5 py-2 rounded-xl text-sm font-medium min-h-[42px]"
          />
          <Button type="submit" variant="primary" size="md" loading={creating} disabled={!newRouteName.trim()}>
            <Plus className="w-4 h-4" />
            Create Route
          </Button>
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
                  onClick={() => setSelectedRouteId(route.id)}
                  className={`surface-card rounded-2xl p-4 space-y-3 transition cursor-pointer ${
                    isSelected
                      ? 'ring-2 ring-[var(--accent-primary)] border-transparent'
                      : 'hover:border-[var(--accent-primary)]/45'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      {isRenamingThis ? (
                        <form
                          onSubmit={handleRenameSubmit}
                          onClick={(e) => e.stopPropagation()}
                          className="flex items-center gap-1.5"
                        >
                          <input
                            type="text"
                            value={renameValue}
                            onChange={(e) => setRenameValue(e.target.value)}
                            autoFocus
                            className="input-field px-2.5 py-1 rounded-lg text-sm font-semibold flex-1 min-w-0"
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
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-sm font-bold" style={{ color: 'var(--text-heading)' }}>
                            {route.name}
                          </h3>
                          <Badge tone="neutral">{route.kindergartenCount} in route</Badge>
                          <Badge tone={route.scheduledCount > 0 ? 'info' : 'neutral'}>
                            {route.scheduledCount} scheduled on {selectedDate}
                          </Badge>
                        </div>
                      )}
                    </div>

                    {!isRenamingThis && (
                      <div
                        className="flex items-center gap-1 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Button
                          variant="secondary"
                          size="xs"
                          aria-label={`Rename ${route.name}`}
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
                          onClick={() => onDeleteRoute(route)}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    )}
                  </div>

                  {/* Driver assignment for selected date */}
                  <div
                    className="pt-2.5 border-t border-[var(--border-subtle)] space-y-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
                        <Truck className="w-3.5 h-3.5 text-[var(--accent-primary-vivid)]" />
                        Driver for {selectedDate}
                      </span>
                      {route.assignedDriverId ? (
                        <Badge tone="success">
                          <span
                            className="w-2 h-2 rounded-full inline-block"
                            style={{ backgroundColor: route.assignedDriverColor || '#276EF1' }}
                          />
                          {route.assignedDriverName}
                        </Badge>
                      ) : (
                        <Badge tone="warning">No driver for {selectedDate}</Badge>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <select
                        aria-label={`Assign driver for route ${route.name} on ${selectedDate}`}
                        value={route.assignedDriverId || ''}
                        disabled={busyAssignRouteId === route.id}
                        onChange={(e) => handleDriverChange(route.id, e.target.value || null)}
                        className="input-field flex-1 text-xs font-semibold rounded-xl px-2.5 py-2 cursor-pointer"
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
                          size="xs"
                          disabled={busyAssignRouteId === route.id}
                          onClick={() => handleDriverChange(route.id, null)}
                          title="Unassign driver from this route for selected date"
                        >
                          <UserMinus className="w-3.5 h-3.5" />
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
                    <Building2 className="w-4 h-4 text-[var(--accent-primary-vivid)]" />
                    <span>{activeRoute.name} — Assigned Kindergartens ({activeRoute.kindergartenCount})</span>
                  </span>
                }
                subtitle={`Showing all permanent members of this route (${activeRoute.scheduledCount} scheduled for ${selectedDate})`}
                bodyClassName="divide-y divide-[var(--border-subtle)] max-h-[340px] overflow-y-auto"
              >
                {activeRoute.kindergartens.length === 0 ? (
                  <EmptyState
                    icon={<Building2 className="w-5 h-5" />}
                    title="No kindergartens in this route yet"
                    description="Add kindergartens from the complete directory below."
                  />
                ) : (
                  activeRoute.kindergartens.map((kg) => (
                    <div
                      key={kg.id}
                      className="p-3.5 flex flex-wrap sm:flex-nowrap items-start justify-between gap-3 hover:bg-[var(--surface-hover)]/40 transition"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold" style={{ color: 'var(--text-heading)' }}>
                            {kg.name}
                          </span>
                          {kg.isScheduledForDate ? (
                            kg.isDelivered ? (
                              <Badge tone="success">
                                <CheckCircle2 className="w-3 h-3" />
                                Delivered ({selectedDate})
                              </Badge>
                            ) : (
                              <Badge tone="info">Scheduled ({selectedDate})</Badge>
                            )
                          ) : (
                            <Badge tone="neutral">Not scheduled on {selectedDate}</Badge>
                          )}
                          {!kg.hasCoordinates && (
                            <Badge tone="warning">No coordinates</Badge>
                          )}
                        </div>
                        <p className="text-xs flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
                          <MapPin className="w-3 h-3 shrink-0" />
                          <span>{kg.address || 'Missing address'}</span>
                        </p>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                          {(kg.scheduledTime || kg.time) && (
                            <span className="inline-flex items-center gap-1" style={{ color: 'var(--text-body-color)' }}>
                              <Clock className="w-3 h-3" />
                              {kg.scheduledTime || kg.time}
                            </span>
                          )}
                          {kg.isScheduledForDate && kg.scheduledTotal != null && (
                            <span className="inline-flex items-center gap-1" style={{ color: 'var(--text-body-color)' }}>
                              <Package className="w-3 h-3" />
                              Tot: {kg.scheduledTotal}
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
                subtitle="Select from the complete permanent kindergarten directory (including kindergartens not scheduled today)"
                headerRight={
                  <button
                    type="button"
                    onClick={() => setOnlyUnassignedDirectory((v) => !v)}
                    className={`px-2.5 py-1 rounded-xl text-xs font-semibold transition cursor-pointer ${
                      onlyUnassignedDirectory
                        ? 'btn-primary'
                        : 'surface-elevated border border-[var(--border-subtle)]'
                    }`}
                    style={!onlyUnassignedDirectory ? { color: 'var(--text-heading)' } : undefined}
                  >
                    Unassigned Only ({unassignedDirectoryCount})
                  </button>
                }
                bodyClassName="p-3.5 space-y-3"
              >
                <div className="relative">
                  <Search
                    className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    style={{ color: 'var(--text-muted)' }}
                  />
                  <input
                    type="search"
                    value={directorySearch}
                    onChange={(e) => setDirectorySearch(e.target.value)}
                    placeholder="Search all kindergartens by name, address, or current route..."
                    className="input-field w-full pl-9 pr-3 py-2 rounded-xl text-xs font-medium min-h-[38px]"
                  />
                </div>

                <div className="divide-y divide-[var(--border-subtle)] max-h-[360px] overflow-y-auto rounded-xl border border-[var(--border-subtle)]">
                  {filteredDirectory.map((kg) => {
                    const alreadyInThisRoute = kg.routeId === activeRoute.id;
                    const inAnotherRoute = kg.routeId !== null && kg.routeId !== activeRoute.id;
                    const isUnassigned = kg.routeId === null;

                    return (
                      <div
                        key={kg.id}
                        className={`p-3 flex items-center justify-between gap-3 ${
                          isUnassigned
                            ? 'bg-[var(--status-warning-soft)]/35'
                            : 'hover:bg-[var(--surface-hover)]/40'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs sm:text-sm font-bold" style={{ color: 'var(--text-heading)' }}>
                              {kg.name}
                            </span>
                            {isUnassigned && (
                              <Badge tone="warning">Not assigned to a route</Badge>
                            )}
                            {inAnotherRoute && (
                              <Badge tone="info">Route: {kg.routeName}</Badge>
                            )}
                            {alreadyInThisRoute && (
                              <Badge tone="success">In this route</Badge>
                            )}
                          </div>
                          <p className="text-[11px] truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                            {kg.address || 'No address'} {kg.time ? `· ${kg.time}` : ''}
                          </p>
                        </div>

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
                            {inAnotherRoute ? 'Move here' : 'Add'}
                          </Button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </GlassPanel>
            </div>
          )}
        </div>
      )}

      {/* Exact Move Confirmation Modal */}
      <Modal
        open={Boolean(moveConflict)}
        onClose={() => !movingKg && setMoveConflict(null)}
        title={moveConflict?.concurrentChange ? 'Route Membership Changed' : 'Move Kindergarten to Route'}
        maxWidthClass="max-w-md"
      >
        {moveConflict && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-xl bg-[var(--status-warning-soft)] border border-[var(--status-warning)]/35 flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-[var(--status-warning)] shrink-0 mt-0.5" />
              <div className="space-y-1 text-sm">
                <p className="font-semibold" style={{ color: 'var(--text-heading)' }}>
                  {moveConflict.message}
                </p>
                {moveConflict.concurrentChange && (
                  <p className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                    Another dispatcher updated this kindergarten&apos;s route while you were reviewing. Confirm below to proceed with the latest state.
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
                  Move
                </Button>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
