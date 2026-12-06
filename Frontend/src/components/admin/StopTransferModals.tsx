import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  CalendarClock,
  Check,
  Route as RouteIcon,
  RotateCcw,
  Truck
} from 'lucide-react';
import {
  DeliveryAssignment,
  DeliveryRoute,
  Driver,
  RouteMoveConflict
} from '../../types';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';

interface AssignKindergartenRouteModalProps {
  assignment: DeliveryAssignment | null;
  routes: DeliveryRoute[];
  selectedDate: string;
  onClose: () => void;
  onAddKindergartenToRoute: (
    routeId: number,
    kindergartenId: number,
    options?: { confirmMove?: boolean; expectedCurrentRouteId?: number | null }
  ) => Promise<RouteMoveConflict | null>;
  onRemoveKindergartenFromRoute: (routeId: number, kindergartenId: number) => Promise<void>;
  onOpenRoutesTab: () => void;
}

export const AssignKindergartenRouteModal: React.FC<AssignKindergartenRouteModalProps> = ({
  assignment,
  routes,
  selectedDate,
  onClose,
  onAddKindergartenToRoute,
  onRemoveKindergartenFromRoute,
  onOpenRoutesTab
}) => {
  const [busyRouteId, setBusyRouteId] = useState<number | null>(null);
  const [removing, setRemoving] = useState(false);
  const [moveConflict, setMoveConflict] = useState<RouteMoveConflict | null>(null);
  const [confirmingMove, setConfirmingMove] = useState(false);

  useEffect(() => {
    setMoveConflict(null);
    setBusyRouteId(null);
    setRemoving(false);
    setConfirmingMove(false);
  }, [assignment?.id]);

  if (!assignment) return null;

  const kg = assignment.kindergarten;

  const handleSelectRoute = async (routeId: number) => {
    if (kg.routeId === routeId) {
      onClose();
      return;
    }
    setBusyRouteId(routeId);
    try {
      const conflict = await onAddKindergartenToRoute(routeId, kg.id);
      if (conflict) {
        setMoveConflict(conflict);
      } else {
        onClose();
      }
    } finally {
      setBusyRouteId(null);
    }
  };

  const handleConfirmMove = async () => {
    if (!moveConflict) return;
    setConfirmingMove(true);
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
        onClose();
      }
    } finally {
      setConfirmingMove(false);
    }
  };

  const handleRemoveFromRoute = async () => {
    if (!kg.routeId) return;
    setRemoving(true);
    try {
      await onRemoveKindergartenFromRoute(kg.routeId, kg.id);
      onClose();
    } finally {
      setRemoving(false);
    }
  };

  return (
    <Modal
      open={Boolean(assignment)}
      onClose={() => !busyRouteId && !confirmingMove && onClose()}
      title={moveConflict ? 'Confirm Route Move' : kg.routeId ? 'Change Kindergarten Route' : 'Assign Kindergarten to Route'}
      subtitle={`${kg.name} · ${kg.address || 'No address'}`}
      maxWidthClass="max-w-md"
    >
      {moveConflict ? (
        <div className="space-y-4">
          <div className="p-3.5 rounded-xl bg-[var(--status-warning-soft)] border border-[var(--status-warning)]/40 flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-[var(--status-warning)] shrink-0 mt-0.5" />
            <div className="space-y-1 text-sm">
              <p className="font-semibold" style={{ color: 'var(--text-heading)' }}>
                {moveConflict.message}
              </p>
              {moveConflict.concurrentChange && (
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Route membership changed concurrently. Confirm to apply against the latest state.
                </p>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
            <Button
              variant="secondary"
              onClick={() => setMoveConflict(null)}
              disabled={confirmingMove}
            >
              Cancel
            </Button>
            {moveConflict.requiresMoveConfirmation && (
              <Button variant="primary" onClick={handleConfirmMove} loading={confirmingMove}>
                Move
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold" style={{ color: 'var(--text-muted)' }}>
              Current route:
            </span>
            {kg.routeName ? (
              <Badge tone="info">
                <RouteIcon className="w-3 h-3" />
                {kg.routeName}
              </Badge>
            ) : (
              <Badge tone="danger">Not assigned to a route</Badge>
            )}
          </div>

          {routes.length === 0 ? (
            <div className="p-5 rounded-xl surface-elevated border border-[var(--border-subtle)] text-center space-y-2.5">
              <p className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                No reusable routes exist yet. Create a route first.
              </p>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  onClose();
                  onOpenRoutesTab();
                }}
              >
                Open Routes Tab
              </Button>
            </div>
          ) : (
            <div className="space-y-2 max-h-[320px] overflow-y-auto pr-0.5">
              {routes.map((route) => {
                const isCurrent = kg.routeId === route.id;
                return (
                  <button
                    key={route.id}
                    type="button"
                    disabled={busyRouteId !== null}
                    onClick={() => handleSelectRoute(route.id)}
                    className={`w-full text-left p-3 rounded-xl border transition flex items-center justify-between gap-3 cursor-pointer ${
                      isCurrent
                        ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary)]/50'
                        : 'surface-elevated border-[var(--border-subtle)] hover:border-[var(--accent-primary)]/60'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold" style={{ color: 'var(--text-heading)' }}>
                          {route.name}
                        </span>
                        {isCurrent && (
                          <Badge tone="success">
                            <Check className="w-3 h-3" />
                            Current
                          </Badge>
                        )}
                      </div>
                      <p className="text-[11px] mt-0.5 tabular-nums" style={{ color: 'var(--text-muted)' }}>
                        {route.kindergartenCount} kindergartens ·{' '}
                        {route.assignedDriverName
                          ? `Driver (${selectedDate}): ${route.assignedDriverName}`
                          : `No driver assigned for ${selectedDate}`}
                      </p>
                    </div>
                    <span className="text-xs font-semibold text-[var(--accent-primary-vivid)] shrink-0">
                      {busyRouteId === route.id
                        ? 'Saving...'
                        : isCurrent
                        ? 'Assigned'
                        : kg.routeId
                        ? 'Move here'
                        : 'Assign'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-3 border-t border-[var(--border-subtle)]">
            {kg.routeId ? (
              <Button
                variant="danger"
                size="xs"
                loading={removing}
                disabled={busyRouteId !== null}
                onClick={handleRemoveFromRoute}
              >
                Remove from Route
              </Button>
            ) : (
              <span />
            )}
            <Button variant="secondary" size="sm" onClick={onClose}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
};

interface SendToDriverModalProps {
  assignment: DeliveryAssignment | null;
  initialDriverId?: string | null;
  routes: DeliveryRoute[];
  drivers: Driver[];
  selectedDate: string;
  onClose: () => void;
  onTransfer: (
    assignmentId: number,
    params: {
      targetDriverId: string | null;
      mode: 'DriverOnly' | 'MoveToRoute';
      targetRouteId?: number | null;
    }
  ) => Promise<void>;
}

export const SendToDriverModal: React.FC<SendToDriverModalProps> = ({
  assignment,
  initialDriverId,
  routes,
  drivers,
  selectedDate,
  onClose,
  onTransfer
}) => {
  const [targetDriverId, setTargetDriverId] = useState<string>('');
  const [explicitTargetRouteId, setExplicitTargetRouteId] = useState<string>('');
  const [submittingMode, setSubmittingMode] = useState<'DriverOnly' | 'MoveToRoute' | 'Revert' | null>(null);

  useEffect(() => {
    if (!assignment) return;
    const defaultDrv =
      initialDriverId && initialDriverId !== assignment.driverId
        ? initialDriverId
        : drivers.find((d) => d.id !== assignment.driverId)?.id || drivers[0]?.id || '';
    setTargetDriverId(defaultDrv);
    setExplicitTargetRouteId('');
    setSubmittingMode(null);
  }, [assignment?.id, initialDriverId, drivers]);

  const targetDriver = useMemo(
    () => drivers.find((d) => d.id === targetDriverId) || null,
    [drivers, targetDriverId]
  );

  const targetDriverRoute = useMemo(
    () => (targetDriverId ? routes.find((r) => r.assignedDriverId === targetDriverId) || null : null),
    [routes, targetDriverId]
  );

  const chosenMoveRoute = useMemo(() => {
    if (explicitTargetRouteId) {
      return routes.find((r) => String(r.id) === explicitTargetRouteId) || null;
    }
    return targetDriverRoute;
  }, [explicitTargetRouteId, routes, targetDriverRoute]);

  if (!assignment) return null;

  const kg = assignment.kindergarten;

  const handleSendDriverOnly = async () => {
    if (!targetDriverId) return;
    setSubmittingMode('DriverOnly');
    try {
      await onTransfer(assignment.id, {
        targetDriverId,
        mode: 'DriverOnly'
      });
      onClose();
    } finally {
      setSubmittingMode(null);
    }
  };

  const handleMoveToRoute = async () => {
    if (!chosenMoveRoute) return;
    setSubmittingMode('MoveToRoute');
    try {
      await onTransfer(assignment.id, {
        targetDriverId: targetDriverId || null,
        mode: 'MoveToRoute',
        targetRouteId: chosenMoveRoute.id
      });
      onClose();
    } finally {
      setSubmittingMode(null);
    }
  };

  const handleRevertToRouteDriver = async () => {
    setSubmittingMode('Revert');
    try {
      await onTransfer(assignment.id, {
        targetDriverId: null,
        mode: 'DriverOnly'
      });
      onClose();
    } finally {
      setSubmittingMode(null);
    }
  };

  return (
    <Modal
      open={Boolean(assignment)}
      onClose={() => !submittingMode && onClose()}
      title="Send Kindergarten to Another Driver"
      subtitle={`${kg.name} · ${selectedDate}`}
      maxWidthClass="max-w-lg"
    >
      <div className="space-y-4">
        {/* Current state summary */}
        <div className="p-3 rounded-xl surface-elevated border border-[var(--border-subtle)] space-y-1.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold" style={{ color: 'var(--text-muted)' }}>
              Current Route:
            </span>
            {assignment.routeName ? (
              <Badge tone="info">
                <RouteIcon className="w-3 h-3" />
                {assignment.routeName}
              </Badge>
            ) : (
              <Badge tone="danger">Not assigned to a route</Badge>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold" style={{ color: 'var(--text-muted)' }}>
              Current Driver ({selectedDate}):
            </span>
            {assignment.driverName ? (
              <Badge tone={assignment.isDriverOverride ? 'warning' : 'success'}>
                <Truck className="w-3 h-3" />
                {assignment.driverName}
                {assignment.isDriverOverride ? ' (Today only)' : ''}
              </Badge>
            ) : (
              <Badge tone="neutral">No driver assigned</Badge>
            )}
          </div>
          {assignment.isDriverOverride && (
            <div className="pt-1.5">
              <Button
                variant="secondary"
                size="xs"
                loading={submittingMode === 'Revert'}
                disabled={submittingMode !== null}
                onClick={handleRevertToRouteDriver}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Revert to route&apos;s driver
                {assignment.routeDriverName ? ` (${assignment.routeDriverName})` : ''}
              </Button>
            </div>
          )}
        </div>

        {/* Step 1: Select Target Driver */}
        <div className="space-y-1.5">
          <label
            className="block text-xs font-semibold"
            style={{ color: 'var(--text-body-color)' }}
          >
            Choose Target Driver
          </label>
          <select
            aria-label="Target driver"
            value={targetDriverId}
            onChange={(e) => {
              setTargetDriverId(e.target.value);
              setExplicitTargetRouteId('');
            }}
            className="input-field w-full px-3 py-2.5 rounded-xl text-sm font-semibold cursor-pointer"
          >
            <option value="">Select driver...</option>
            {drivers.map((d) => {
              const drvRoute = routes.find((r) => r.assignedDriverId === d.id);
              return (
                <option key={d.id} value={d.id}>
                  {d.name}
                  {drvRoute ? ` — Route: ${drvRoute.name}` : ' — No route today'}
                  {d.id === assignment.driverId ? ' (Current)' : ''}
                </option>
              );
            })}
          </select>
        </div>

        {/* Step 2: Explicit Choice — Driver Only (today) vs Move Permanently to Another Route */}
        <div className="space-y-2.5">
          <p className="text-xs font-bold" style={{ color: 'var(--text-heading)' }}>
            How would you like to transfer &ldquo;{kg.name}&rdquo;?
          </p>

          {/* Option 1: Today-only Driver Transfer (keeps permanent route) */}
          <div className="p-3.5 rounded-2xl surface-elevated border border-[var(--border-strong)] space-y-2.5">
            <div className="flex items-start gap-2.5">
              <CalendarClock className="w-4 h-4 text-[var(--accent-primary-vivid)] shrink-0 mt-0.5" />
              <div className="text-xs space-y-1">
                <p className="font-bold" style={{ color: 'var(--text-heading)' }}>
                  Send to {targetDriver?.name || 'selected driver'} for {selectedDate} only
                </p>
                <p style={{ color: 'var(--text-muted)' }}>
                  Keeps permanent route{' '}
                  <strong>{assignment.routeName ? `'${assignment.routeName}'` : '(Unassigned)'}</strong>.
                  Removed from {assignment.driverName || 'its current driver'} today so only one driver has this kindergarten. Automatically refreshes back to its route next day.
                </p>
              </div>
            </div>
            <Button
              variant="primary"
              size="sm"
              fullWidth
              disabled={!targetDriverId || targetDriverId === assignment.driverId || submittingMode !== null}
              loading={submittingMode === 'DriverOnly'}
              onClick={handleSendDriverOnly}
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              Send to {targetDriver?.name?.split(' ')[0] || 'Driver'} Only ({selectedDate})
            </Button>
          </div>

          {/* Option 2: Move Permanently to Another Route */}
          <div className="p-3.5 rounded-2xl surface-elevated border border-[var(--border-subtle)] space-y-2.5">
            <div className="flex items-start gap-2.5">
              <RouteIcon className="w-4 h-4 text-[var(--status-warning)] shrink-0 mt-0.5" />
              <div className="text-xs space-y-1">
                <p className="font-bold" style={{ color: 'var(--text-heading)' }}>
                  Move kindergarten permanently to another route
                </p>
                <p style={{ color: 'var(--text-muted)' }}>
                  Updates permanent route membership across today and all future dates.
                </p>
              </div>
            </div>

            {routes.length > 0 && (
              <select
                aria-label="Destination route"
                value={explicitTargetRouteId || (targetDriverRoute ? String(targetDriverRoute.id) : '')}
                onChange={(e) => setExplicitTargetRouteId(e.target.value)}
                className="input-field w-full px-2.5 py-2 rounded-xl text-xs font-semibold cursor-pointer"
              >
                <option value="">
                  {targetDriverRoute
                    ? `${targetDriverRoute.name} (${targetDriver?.name}'s route)`
                    : 'Choose destination route...'}
                </option>
                {routes.map((r) => (
                  <option key={r.id} value={String(r.id)}>
                    {r.name}
                    {r.assignedDriverName ? ` — Driver: ${r.assignedDriverName}` : ' — No driver'}
                  </option>
                ))}
              </select>
            )}

            <Button
              variant="secondary"
              size="sm"
              fullWidth
              disabled={!chosenMoveRoute || chosenMoveRoute.id === assignment.routeId || submittingMode !== null}
              loading={submittingMode === 'MoveToRoute'}
              onClick={handleMoveToRoute}
            >
              <RouteIcon className="w-3.5 h-3.5" />
              {chosenMoveRoute
                ? `Move Permanently to Route "${chosenMoveRoute.name}"`
                : 'Select a destination route'}
            </Button>
          </div>
        </div>

        <div className="flex justify-end pt-2 border-t border-[var(--border-subtle)]">
          <Button variant="secondary" size="sm" onClick={onClose} disabled={submittingMode !== null}>
            Cancel
          </Button>
        </div>
      </div>
    </Modal>
  );
};
