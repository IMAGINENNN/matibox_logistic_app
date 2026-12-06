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
import { formatDisplayDate } from '../../utils/date';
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

  const displayDate = formatDisplayDate(selectedDate);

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
      title={
        moveConflict
          ? 'Confirm Route Move'
          : kg.routeId
          ? 'Change Kindergarten Route'
          : 'Assign Kindergarten to Route'
      }
      subtitle={`${kg.name} · ${kg.address || 'No address'}`}
      maxWidthClass="max-w-md"
    >
      {moveConflict ? (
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
                <p className="text-sm" style={{ color: 'var(--text-body-color)' }}>
                  Route membership changed concurrently. Confirm to apply against the latest state.
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
            <Button
              variant="secondary"
              onClick={() => setMoveConflict(null)}
              disabled={confirmingMove}
            >
              Cancel
            </Button>
            {moveConflict.requiresMoveConfirmation && (
              <Button variant="primary" onClick={handleConfirmMove} loading={confirmingMove}>
                Move kindergarten
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="font-semibold" style={{ color: 'var(--text-muted)' }}>
              Current route:
            </span>
            {kg.routeName ? (
              <Badge tone="info">
                <RouteIcon className="w-3.5 h-3.5" aria-hidden="true" />
                {kg.routeName}
              </Badge>
            ) : (
              <Badge tone="danger">No route assigned</Badge>
            )}
          </div>

          {routes.length === 0 ? (
            <div className="p-5 rounded-xl surface-elevated border border-[var(--border-subtle)] text-center space-y-3">
              <p className="text-sm font-medium" style={{ color: 'var(--text-muted)' }}>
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
                Open Routes tab
              </Button>
            </div>
          ) : (
            <div className="space-y-2 max-h-[340px] overflow-y-auto pr-0.5">
              {routes.map((route) => {
                const isCurrent = kg.routeId === route.id;
                return (
                  <button
                    key={route.id}
                    type="button"
                    disabled={busyRouteId !== null}
                    onClick={() => handleSelectRoute(route.id)}
                    className={`w-full text-left p-3.5 rounded-xl border transition flex items-center justify-between gap-3 cursor-pointer ${
                      isCurrent
                        ? 'bg-[var(--accent-primary-soft)] border-[var(--accent-primary-border)]'
                        : 'surface-elevated border-[var(--border-subtle)] hover:border-[var(--accent-primary)]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className="text-sm font-bold break-words"
                          style={{ color: 'var(--text-heading)' }}
                        >
                          {route.name}
                        </span>
                        {isCurrent && (
                          <Badge tone="success">
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            Current
                          </Badge>
                        )}
                      </div>
                      <p
                        className="text-xs mt-1 tabular-nums"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {route.kindergartenCount} kindergartens ·{' '}
                        {route.assignedDriverName
                          ? `Driver (${displayDate}): ${route.assignedDriverName}`
                          : `No driver assigned for ${displayDate}`}
                      </p>
                    </div>
                    <span className="text-sm font-semibold text-[var(--accent-primary-text)] shrink-0">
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
                size="sm"
                loading={removing}
                disabled={busyRouteId !== null}
                onClick={handleRemoveFromRoute}
              >
                Remove from route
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
  const [submittingMode, setSubmittingMode] = useState<'DriverOnly' | 'MoveToRoute' | 'Revert' | null>(
    null
  );
  const [transferError, setTransferError] = useState<string | null>(null);

  const displayDate = formatDisplayDate(selectedDate);

  useEffect(() => {
    if (!assignment) return;
    const defaultDrv =
      initialDriverId && initialDriverId !== assignment.driverId
        ? initialDriverId
        : drivers.find((d) => d.id !== assignment.driverId)?.id || drivers[0]?.id || '';
    setTargetDriverId(defaultDrv);
    setExplicitTargetRouteId('');
    setSubmittingMode(null);
    setTransferError(null);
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
    setTransferError(null);
    try {
      await onTransfer(assignment.id, {
        targetDriverId,
        mode: 'DriverOnly'
      });
      onClose();
    } catch (err: any) {
      setTransferError(err?.message || 'Could not transfer stop.');
    } finally {
      setSubmittingMode(null);
    }
  };

  const handleMoveToRoute = async () => {
    if (!chosenMoveRoute) return;
    setSubmittingMode('MoveToRoute');
    setTransferError(null);
    try {
      await onTransfer(assignment.id, {
        targetDriverId: targetDriverId || null,
        mode: 'MoveToRoute',
        targetRouteId: chosenMoveRoute.id
      });
      onClose();
    } catch (err: any) {
      setTransferError(err?.message || 'Could not move kindergarten to route.');
    } finally {
      setSubmittingMode(null);
    }
  };

  const handleRevertToRouteDriver = async () => {
    setSubmittingMode('Revert');
    setTransferError(null);
    try {
      await onTransfer(assignment.id, {
        targetDriverId: null,
        mode: 'DriverOnly'
      });
      onClose();
    } catch (err: any) {
      setTransferError(err?.message || 'Could not revert assignment.');
    } finally {
      setSubmittingMode(null);
    }
  };

  return (
    <Modal
      open={Boolean(assignment)}
      onClose={() => !submittingMode && onClose()}
      title="Transfer Delivery Stop"
      subtitle={`${kg.name} · ${displayDate}`}
      maxWidthClass="max-w-lg"
    >
      <div className="space-y-4">
        {transferError && (
          <div
            role="alert"
            className="p-3 rounded-xl bg-[var(--status-danger-soft)] border border-[var(--status-danger-border)] text-[var(--status-danger-text)] text-sm font-medium"
          >
            {transferError}
          </div>
        )}

        {/* Current state summary */}
        <div className="p-3.5 rounded-xl surface-elevated border border-[var(--border-subtle)] space-y-2 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold" style={{ color: 'var(--text-muted)' }}>
              Current route:
            </span>
            {assignment.routeName ? (
              <Badge tone="info">
                <RouteIcon className="w-3.5 h-3.5" aria-hidden="true" />
                {assignment.routeName}
              </Badge>
            ) : (
              <Badge tone="danger">No route assigned</Badge>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold" style={{ color: 'var(--text-muted)' }}>
              Current driver ({displayDate}):
            </span>
            {assignment.driverName ? (
              <Badge tone={assignment.isDriverOverride ? 'warning' : 'success'}>
                <Truck className="w-3.5 h-3.5" aria-hidden="true" />
                {assignment.driverName}
                {assignment.isDriverOverride ? ' (Today only)' : ''}
              </Badge>
            ) : (
              <Badge tone="neutral">No driver assigned</Badge>
            )}
          </div>
          {assignment.isDriverOverride && (
            <div className="pt-1">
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
            htmlFor="transfer-target-driver"
            className="block text-sm font-semibold"
            style={{ color: 'var(--text-heading)' }}
          >
            Target driver
          </label>
          <select
            id="transfer-target-driver"
            value={targetDriverId}
            onChange={(e) => {
              setTargetDriverId(e.target.value);
              setExplicitTargetRouteId('');
            }}
            className="input-field w-full px-3 py-2.5 rounded-xl text-sm font-medium min-h-[42px] cursor-pointer"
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

        {/* Step 2: Explicit Choice — Single-day Override vs Permanent Move */}
        <div className="space-y-3">
          <p className="text-sm font-bold" style={{ color: 'var(--text-heading)' }}>
            Choose transfer scope
          </p>

          {/* Option 1: Today-only Driver Transfer */}
          <div className="p-4 rounded-xl surface-elevated border border-[var(--border-strong)] space-y-3">
            <div className="flex items-start gap-2.5">
              <CalendarClock
                className="w-5 h-5 text-[var(--accent-primary-text)] shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div className="text-sm space-y-1">
                <p className="font-bold leading-snug" style={{ color: 'var(--text-heading)' }}>
                  Send to {targetDriver?.name || 'selected driver'} for {displayDate} only
                </p>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  Keeps permanent route{' '}
                  <strong>{assignment.routeName ? `"${assignment.routeName}"` : '(Unassigned)'}</strong>.
                  Removed from {assignment.driverName || 'current driver'} today and automatically
                  reverts back to its route next day.
                </p>
              </div>
            </div>
            <Button
              variant="primary"
              size="sm"
              fullWidth
              disabled={
                !targetDriverId || targetDriverId === assignment.driverId || submittingMode !== null
              }
              loading={submittingMode === 'DriverOnly'}
              onClick={handleSendDriverOnly}
            >
              <ArrowRightLeft className="w-4 h-4" />
              Send to {targetDriver?.name?.split(' ')[0] || 'driver'} for {displayDate} only
            </Button>
          </div>

          {/* Option 2: Move Permanently to Another Route */}
          <div className="p-4 rounded-xl surface-elevated border border-[var(--border-subtle)] space-y-3">
            <div className="flex items-start gap-2.5">
              <RouteIcon
                className="w-5 h-5 text-[var(--status-warning-text)] shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div className="text-sm space-y-1">
                <p className="font-bold leading-snug" style={{ color: 'var(--text-heading)' }}>
                  Move kindergarten permanently to another route
                </p>
                <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  Updates permanent route membership across today and all future dates.
                </p>
              </div>
            </div>

            {routes.length > 0 && (
              <div>
                <label
                  htmlFor="transfer-destination-route"
                  className="block text-xs font-semibold mb-1"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Destination route
                </label>
                <select
                  id="transfer-destination-route"
                  value={explicitTargetRouteId || (targetDriverRoute ? String(targetDriverRoute.id) : '')}
                  onChange={(e) => setExplicitTargetRouteId(e.target.value)}
                  className="input-field w-full px-3 py-2 rounded-lg text-sm font-medium min-h-[40px] cursor-pointer"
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
              </div>
            )}

            <Button
              variant="secondary"
              size="sm"
              fullWidth
              disabled={
                !chosenMoveRoute ||
                chosenMoveRoute.id === assignment.routeId ||
                submittingMode !== null
              }
              loading={submittingMode === 'MoveToRoute'}
              onClick={handleMoveToRoute}
            >
              <RouteIcon className="w-4 h-4" />
              {chosenMoveRoute
                ? `Move permanently to "${chosenMoveRoute.name}"`
                : 'Select a destination route'}
            </Button>
          </div>
        </div>

        <div className="flex justify-end pt-2 border-t border-[var(--border-subtle)]">
          <Button
            variant="secondary"
            size="sm"
            onClick={onClose}
            disabled={submittingMode !== null}
          >
            Cancel
          </Button>
        </div>
      </div>
    </Modal>
  );
};
