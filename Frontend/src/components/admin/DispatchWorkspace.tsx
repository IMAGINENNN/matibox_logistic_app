import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeftRight,
  ArrowRightLeft,
  ArrowUp,
  CheckCircle2,
  Clock,
  Compass,
  ExternalLink,
  FileUp,
  GripVertical,
  MapPin,
  Package,
  Palette,
  Phone,
  Route as RouteIcon,
  Truck,
  UserMinus,
  X
} from 'lucide-react';
import {
  DeliveryAssignment,
  DeliveryRoute,
  Driver,
  RouteAssignmentConflict,
  RouteMoveConflict
} from '../../types';
import { buildMapsHref, formatDisplayDate } from '../../utils/date';
import { GlassPanel } from '../GlassPanel';
import { LogisticsMap } from '../LogisticsMap';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
import { AssignKindergartenRouteModal, SendToDriverModal } from './StopTransferModals';

interface DispatchWorkspaceProps {
  swapSplitPanels: boolean;
  onToggleSwapPanels: () => void;
  loading: boolean;
  selectedDate: string;
  isTodaySelected: boolean;
  assignments: DeliveryAssignment[];
  filteredAssignments: DeliveryAssignment[];
  routes: DeliveryRoute[];
  drivers: Driver[];
  activeFilter: string;
  onFilterChange: (filter: string) => void;
  noRouteCount: number;
  routeWithoutDriverCount: number;
  onAssignDriverToRoute: (
    routeId: number,
    driverId: string | null
  ) => Promise<RouteAssignmentConflict | null>;
  onAddKindergartenToRoute: (
    routeId: number,
    kindergartenId: number,
    options?: { confirmMove?: boolean; expectedCurrentRouteId?: number | null }
  ) => Promise<RouteMoveConflict | null>;
  onRemoveKindergartenFromRoute: (routeId: number, kindergartenId: number) => Promise<void>;
  onTransferDeliveryDriver: (
    assignmentId: number,
    params: {
      targetDriverId: string | null;
      mode: 'DriverOnly' | 'MoveToRoute';
      targetRouteId?: number | null;
    }
  ) => Promise<void>;
  onToggleDelivered: (assignment: DeliveryAssignment) => Promise<void>;
  onOptimizeDriver: (driverId: string) => Promise<void>;
  onMoveStop: (driverId: string, index: number, direction: -1 | 1) => Promise<void>;
  onChangeDriverColor: (driverId: string, color: string) => Promise<void>;
  onReorderRoute: (driverId: string, orderedAssignmentIds: number[]) => Promise<void>;
  onOpenPdfImport: () => void;
  onOpenRoutesTab: () => void;
}

export const DispatchWorkspace: React.FC<DispatchWorkspaceProps> = ({
  swapSplitPanels,
  onToggleSwapPanels,
  loading,
  selectedDate,
  isTodaySelected,
  assignments,
  filteredAssignments,
  routes,
  drivers,
  activeFilter,
  onFilterChange,
  noRouteCount,
  routeWithoutDriverCount,
  onAssignDriverToRoute,
  onAddKindergartenToRoute,
  onRemoveKindergartenFromRoute,
  onTransferDeliveryDriver,
  onToggleDelivered,
  onOptimizeDriver,
  onMoveStop,
  onChangeDriverColor,
  onReorderRoute,
  onOpenPdfImport,
  onOpenRoutesTab
}) => {
  const [draggedStopId, setDraggedStopId] = useState<number | null>(null);
  const [dragOverStopId, setDragOverStopId] = useState<number | null>(null);
  const [dragOverDriverId, setDragOverDriverId] = useState<string | null>(null);
  const [assignmentConflict, setAssignmentConflict] = useState<RouteAssignmentConflict | null>(null);
  const [busyRouteId, setBusyRouteId] = useState<number | null>(null);

  const [assignRouteTarget, setAssignRouteTarget] = useState<DeliveryAssignment | null>(null);
  const [transferTarget, setTransferTarget] = useState<{
    assignment: DeliveryAssignment;
    initialDriverId?: string | null;
  } | null>(null);

  const displayDate = formatDisplayDate(selectedDate);

  const handleRouteDriverChange = async (routeId: number, driverId: string | null) => {
    setAssignmentConflict(null);
    setBusyRouteId(routeId);
    try {
      const conflict = await onAssignDriverToRoute(routeId, driverId);
      if (conflict) {
        setAssignmentConflict(conflict);
      }
    } finally {
      setBusyRouteId(null);
    }
  };

  const handleDropReorderWithinDriver = async (targetStop: DeliveryAssignment) => {
    if (draggedStopId === null || draggedStopId === targetStop.id || !targetStop.driverId) {
      setDragOverStopId(null);
      return;
    }

    const draggedStop = assignments.find((a) => a.id === draggedStopId);
    if (!draggedStop || draggedStop.driverId !== targetStop.driverId) {
      setDraggedStopId(null);
      setDragOverStopId(null);
      return;
    }

    const driverStops = assignments
      .filter((a) => a.driverId === targetStop.driverId)
      .sort((a, b) => (a.sequenceOrder || 9999) - (b.sequenceOrder || 9999));

    const fromIdx = driverStops.findIndex((s) => s.id === draggedStopId);
    const toIdx = driverStops.findIndex((s) => s.id === targetStop.id);
    if (fromIdx === -1 || toIdx === -1) return;

    const reordered = [...driverStops];
    const [moved] = reordered.splice(fromIdx, 1);
    reordered.splice(toIdx, 0, moved);

    setDraggedStopId(null);
    setDragOverStopId(null);

    await onReorderRoute(
      targetStop.driverId,
      reordered.map((x) => x.id)
    );
  };

  const renderStatusBadges = (a: DeliveryAssignment) => {
    if (a.assignmentStatus === 'NoRoute') {
      return (
        <Badge tone="danger">
          <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
          No route assigned
        </Badge>
      );
    }

    if (a.assignmentStatus === 'RouteWithoutDriver') {
      return (
        <>
          <Badge tone="info">
            <RouteIcon className="w-3.5 h-3.5" aria-hidden="true" />
            {a.routeName}
          </Badge>
          <Badge tone="warning">Route has no driver</Badge>
        </>
      );
    }

    return (
      <>
        {a.routeName ? (
          <Badge tone="info">
            <RouteIcon className="w-3.5 h-3.5" aria-hidden="true" />
            {a.routeName}
          </Badge>
        ) : (
          <Badge tone="danger">
            <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
            No route assigned
          </Badge>
        )}
        <Badge tone={a.isDriverOverride ? 'warning' : 'success'}>
          <Truck className="w-3.5 h-3.5" aria-hidden="true" />
          {a.driverName}
          {a.isDriverOverride ? ' · Today only' : ''}
        </Badge>
      </>
    );
  };

  // Daily Route-to-Driver Assignment Strip
  const dailyRouteAssignmentPanel = (
    <GlassPanel
      title={
        <span className="inline-flex items-center gap-2">
          <RouteIcon className="w-5 h-5 text-[var(--accent-primary-text)]" aria-hidden="true" />
          <span>Daily Route Assignments · {displayDate}</span>
        </span>
      }
      subtitle="Assign reusable routes to drivers for this date (max 1 route per driver and 1 driver per route)"
      headerRight={
        <Button variant="secondary" size="xs" onClick={onOpenRoutesTab}>
          <RouteIcon className="w-3.5 h-3.5" aria-hidden="true" />
          Manage route membership
        </Button>
      }
      bodyClassName="p-4 space-y-3"
    >
      {assignmentConflict && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-[var(--status-danger-soft)] border border-[var(--status-danger-border)] text-[var(--status-danger-text)] flex items-start justify-between gap-2 text-sm"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-bold">Driver assignment conflict</p>
              <p className="font-medium mt-0.5">{assignmentConflict.message}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setAssignmentConflict(null)}
            aria-label="Dismiss conflict"
            className="p-1.5 rounded-lg hover:bg-black/10 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {routes.length === 0 ? (
        <EmptyState
          icon={<RouteIcon className="w-5 h-5" />}
          title="No reusable routes created yet"
          description="Create routes and add kindergartens in the Routes tab, then assign routes to drivers here."
          action={
            <Button variant="primary" size="sm" onClick={onOpenRoutesTab}>
              Open Routes
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {routes.map((route) => {
            const needsDriver = route.scheduledCount > 0 && !route.assignedDriverId;
            return (
              <div
                key={route.id}
                className={`p-4 rounded-xl border space-y-3 ${
                  needsDriver
                    ? 'bg-[var(--status-warning-soft)] border-[var(--status-warning-border)]'
                    : 'surface-elevated border-[var(--border-subtle)]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3
                      className="text-base font-bold leading-snug break-words"
                      style={{ color: 'var(--text-heading)' }}
                    >
                      {route.name}
                    </h3>
                    <p
                      className="text-sm font-medium tabular-nums mt-0.5"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {route.scheduledCount} of {route.kindergartenCount} scheduled
                      {route.scheduledCount > 0
                        ? ` · ${route.deliveredCount}/${route.scheduledCount} delivered`
                        : ''}
                    </p>
                  </div>
                  {route.assignedDriverId ? (
                    <Badge tone="success" className="shrink-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full inline-block"
                        style={{ backgroundColor: route.assignedDriverColor || '#2563EB' }}
                        aria-hidden="true"
                      />
                      {route.assignedDriverName?.split(' ')[0]}
                    </Badge>
                  ) : (
                    <Badge tone={needsDriver ? 'warning' : 'neutral'} className="shrink-0">
                      No driver
                    </Badge>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <select
                    aria-label={`Assign driver to ${route.name} on ${selectedDate}`}
                    value={route.assignedDriverId || ''}
                    disabled={busyRouteId === route.id}
                    onChange={(e) => handleRouteDriverChange(route.id, e.target.value || null)}
                    className="input-field flex-1 min-h-[38px] text-sm font-medium rounded-lg px-3 py-1.5 cursor-pointer"
                  >
                    <option value="">Unassigned (no driver)</option>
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
                      disabled={busyRouteId === route.id}
                      onClick={() => handleRouteDriverChange(route.id, null)}
                      aria-label={`Unassign driver from ${route.name}`}
                      title={`Unassign driver from ${route.name}`}
                    >
                      <UserMinus className="w-4 h-4" />
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </GlassPanel>
  );

  // Empty state when no delivery list has been imported for selectedDate
  if (!loading && assignments.length === 0) {
    return (
      <div className="space-y-5 animate-enter">
        <GlassPanel
          title={`Daily Deliveries · ${displayDate}`}
          subtitle="Daily delivery schedules are populated from MATiBOX kitchen PDF imports and kept separate from the permanent kindergarten directory"
          bodyClassName="p-0"
        >
          <EmptyState
            icon={<FileUp className="w-6 h-6" />}
            title={`No delivery list imported for ${displayDate}`}
            description="Upload a MATiBOX kitchen PDF to schedule stops for this date. You can also assign routes to drivers below ahead of time."
            action={
              <Button variant="primary" size="md" onClick={onOpenPdfImport}>
                <FileUp className="w-4 h-4" />
                Upload delivery PDF
              </Button>
            }
          />
        </GlassPanel>

        {dailyRouteAssignmentPanel}
      </div>
    );
  }

  // Map Panel
  const mapPanelNode = (
    <GlassPanel
      allowExpand
      title={
        <span className="inline-flex items-center gap-2">
          <MapPin className="w-5 h-5 text-[var(--accent-primary-text)]" aria-hidden="true" />
          <span>Deliveries Map · {displayDate}</span>
        </span>
      }
      subtitle="Filter stops by assignment status, driver, or route · Click any pin to assign route or mark delivered"
      headerRight={
        <Button
          variant="secondary"
          size="xs"
          onClick={onToggleSwapPanels}
          title="Swap map and deliveries list sides"
          className="hidden lg:inline-flex"
        >
          <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" />
          Swap sides
        </Button>
      }
      bodyClassName="p-4 space-y-3"
    >
      {/* Coordinated Filter Bar */}
      <div className="flex items-center gap-2 flex-wrap" role="group" aria-label="Filter deliveries">
        <button
          type="button"
          onClick={() => onFilterChange('ALL')}
          aria-pressed={activeFilter === 'ALL'}
          className={`px-3 py-1.5 min-h-[34px] rounded-lg text-[13px] font-semibold transition cursor-pointer tabular-nums ${
            activeFilter === 'ALL'
              ? 'btn-primary'
              : 'surface-elevated border border-[var(--border-subtle)] hover:border-[var(--accent-primary)]'
          }`}
          style={activeFilter !== 'ALL' ? { color: 'var(--text-heading)' } : undefined}
        >
          All ({assignments.length})
        </button>

        <button
          type="button"
          onClick={() => onFilterChange('NO_ROUTE')}
          aria-pressed={activeFilter === 'NO_ROUTE'}
          className={`px-3 py-1.5 min-h-[34px] rounded-lg text-[13px] font-semibold transition cursor-pointer tabular-nums inline-flex items-center gap-1.5 ${
            activeFilter === 'NO_ROUTE'
              ? 'bg-[var(--status-danger)] text-white border border-transparent'
              : noRouteCount > 0
              ? 'bg-[var(--status-danger-soft)] border border-[var(--status-danger-border)] text-[var(--status-danger-text)]'
              : 'surface-elevated border border-[var(--border-subtle)]'
          }`}
          style={
            activeFilter !== 'NO_ROUTE' && noRouteCount === 0
              ? { color: 'var(--text-heading)' }
              : undefined
          }
        >
          <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
          <span>No route ({noRouteCount})</span>
        </button>

        <button
          type="button"
          onClick={() => onFilterChange('ROUTE_NO_DRIVER')}
          aria-pressed={activeFilter === 'ROUTE_NO_DRIVER'}
          className={`px-3 py-1.5 min-h-[34px] rounded-lg text-[13px] font-semibold transition cursor-pointer tabular-nums ${
            activeFilter === 'ROUTE_NO_DRIVER'
              ? 'bg-[var(--status-warning)] text-white border border-transparent'
              : routeWithoutDriverCount > 0
              ? 'bg-[var(--status-warning-soft)] border border-[var(--status-warning-border)] text-[var(--status-warning-text)]'
              : 'surface-elevated border border-[var(--border-subtle)]'
          }`}
          style={
            activeFilter !== 'ROUTE_NO_DRIVER' && routeWithoutDriverCount === 0
              ? { color: 'var(--text-heading)' }
              : undefined
          }
        >
          No driver ({routeWithoutDriverCount})
        </button>

        {drivers.map((drv) => {
          const count = assignments.filter((a) => a.driverId === drv.id).length;
          const isSelected = activeFilter === `DRIVER:${drv.id}`;
          const drvColor = drv.color || '#2563EB';

          return (
            <div
              key={drv.id}
              className={`inline-flex items-center gap-1.5 pl-2 pr-3 py-1 min-h-[34px] rounded-lg text-[13px] font-semibold transition border ${
                isSelected
                  ? 'border-transparent text-white shadow-sm'
                  : 'surface-elevated border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
              }`}
              style={
                isSelected
                  ? { backgroundColor: drvColor, color: '#FFFFFF' }
                  : { color: 'var(--text-heading)' }
              }
            >
              <label
                title={`Change map color for ${drv.name}`}
                className="relative w-3.5 h-3.5 rounded-full border border-white/90 cursor-pointer shrink-0 overflow-hidden"
                style={{ backgroundColor: drvColor }}
                onClick={(e) => e.stopPropagation()}
              >
                <input
                  type="color"
                  aria-label={`Change map color for ${drv.name}`}
                  value={drvColor}
                  onChange={(e) => onChangeDriverColor(drv.id, e.target.value)}
                  className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                />
              </label>

              <button
                type="button"
                aria-pressed={isSelected}
                onClick={() => onFilterChange(`DRIVER:${drv.id}`)}
                className="cursor-pointer inline-flex items-center gap-1.5 tabular-nums"
              >
                <span>
                  {drv.name.split(' ')[0]} ({count})
                </span>
                {drv.isOnline && (
                  <span
                    className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"
                    title={`${drv.name} is online and sharing live GPS`}
                  />
                )}
              </button>
            </div>
          );
        })}

        {routes.length > 0 && (
          <select
            aria-label="Filter deliveries by route"
            value={activeFilter.startsWith('ROUTE:') ? activeFilter : ''}
            onChange={(e) => onFilterChange(e.target.value || 'ALL')}
            className="input-field px-3 py-1 min-h-[34px] rounded-lg text-[13px] font-semibold cursor-pointer"
          >
            <option value="">Filter by route...</option>
            {routes.map((r) => (
              <option key={r.id} value={`ROUTE:${r.id}`}>
                {r.name} ({r.scheduledCount})
              </option>
            ))}
          </select>
        )}
      </div>

      <LogisticsMap
        assignments={filteredAssignments}
        drivers={drivers}
        onToggleDelivered={onToggleDelivered}
        onAssignRoute={(a) => setAssignRouteTarget(a)}
        onSendToDriver={(a) => setTransferTarget({ assignment: a })}
        heightClass="h-[360px] sm:h-[440px] lg:h-[520px]"
      />
    </GlassPanel>
  );

  // Queue Panel
  const selectedDriverId = activeFilter.startsWith('DRIVER:')
    ? activeFilter.slice('DRIVER:'.length)
    : null;

  const queuePanelNode = (
    <GlassPanel
      allowExpand
      title={`Scheduled Stops (${filteredAssignments.length})`}
      subtitle={`Showing deliveries for ${displayDate} · Click actions below any stop to assign or update`}
      headerRight={
        selectedDriverId ? (
          <Button variant="primary" size="xs" onClick={() => onOptimizeDriver(selectedDriverId)}>
            <Compass className="w-3.5 h-3.5" aria-hidden="true" />
            Optimize order
          </Button>
        ) : activeFilter !== 'ALL' ? (
          <Button variant="secondary" size="xs" onClick={() => onFilterChange('ALL')}>
            Show all ({assignments.length})
          </Button>
        ) : undefined
      }
      bodyClassName="divide-y divide-[var(--border-subtle)] max-h-[620px] overflow-y-auto"
    >
      {loading ? (
        <div
          role="status"
          className="p-8 text-center text-sm font-medium"
          style={{ color: 'var(--text-muted)' }}
        >
          Loading daily deliveries...
        </div>
      ) : filteredAssignments.length === 0 ? (
        <EmptyState
          icon={<MapPin className="w-5 h-5" />}
          title="No deliveries match your current filter"
          description="Clear the filter or search query to see all scheduled stops for this date."
          action={
            <Button variant="secondary" size="sm" onClick={() => onFilterChange('ALL')}>
              Show all deliveries
            </Button>
          }
        />
      ) : (
        filteredAssignments.map((a, idx) => {
          const k = a.kindergarten;
          const assignedDriver = drivers.find((d) => d.id === a.driverId);
          const badgeColor = assignedDriver?.color || a.driverColor || '#2563EB';
          const mapsHref = buildMapsHref(k);
          const canReorder = Boolean(selectedDriverId && a.driverId === selectedDriverId);

          return (
            <div
              key={a.id}
              draggable={canReorder}
              onDragStart={
                canReorder
                  ? (e) => {
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', String(a.id));
                      setDraggedStopId(a.id);
                    }
                  : undefined
              }
              onDragEnd={() => {
                setDraggedStopId(null);
                setDragOverStopId(null);
              }}
              onDragOver={
                canReorder
                  ? (e) => {
                      e.preventDefault();
                      if (dragOverStopId !== a.id) setDragOverStopId(a.id);
                    }
                  : undefined
              }
              onDrop={
                canReorder
                  ? (e) => {
                      e.preventDefault();
                      handleDropReorderWithinDriver(a);
                    }
                  : undefined
              }
              className={`p-4 transition-colors ${
                canReorder ? 'cursor-grab active:cursor-grabbing' : ''
              } ${dragOverStopId === a.id ? 'drop-zone-active' : ''} ${
                a.isDelivered
                  ? 'bg-[var(--status-success-soft)]'
                  : a.assignmentStatus === 'NoRoute'
                  ? 'bg-[var(--status-danger-soft)] border-l-4 border-l-[var(--status-danger)]'
                  : a.assignmentStatus === 'RouteWithoutDriver'
                  ? 'bg-[var(--status-warning-soft)] border-l-4 border-l-[var(--status-warning)]'
                  : 'hover:bg-[var(--surface-hover)]/45'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  {canReorder && (
                    <div className="mt-1.5 shrink-0" style={{ color: 'var(--text-muted)' }}>
                      <GripVertical className="w-4 h-4" aria-hidden="true" />
                    </div>
                  )}

                  {a.assignmentStatus === 'Assigned' ? (
                    <span
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 mt-0.5 text-white tabular-nums"
                      style={{
                        backgroundColor: a.isDelivered ? '#047857' : badgeColor
                      }}
                    >
                      {a.isDelivered ? '✓' : `#${a.sequenceOrder || idx + 1}`}
                    </span>
                  ) : a.assignmentStatus === 'NoRoute' ? (
                    <span
                      className="w-8 h-8 rounded-lg bg-[var(--status-danger)] text-white flex items-center justify-center text-sm font-bold shrink-0 mt-0.5"
                      title="No route assigned"
                    >
                      !
                    </span>
                  ) : (
                    <span
                      className="w-8 h-8 rounded-lg bg-[var(--status-warning)] text-white flex items-center justify-center text-xs font-bold shrink-0 mt-0.5"
                      title="Route has no driver for selected date"
                    >
                      R
                    </span>
                  )}

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-baseline justify-between gap-2 flex-wrap">
                      <h3
                        className={`text-base font-bold leading-snug break-words ${
                          a.isDelivered ? 'line-through opacity-75' : ''
                        }`}
                        style={{ color: 'var(--text-heading)' }}
                      >
                        {k.name}
                      </h3>
                    </div>

                    <p
                      className="text-sm leading-snug break-words"
                      style={{ color: 'var(--text-body-color)' }}
                    >
                      {k.address || (
                        <span className="text-[var(--status-danger-text)] font-semibold">
                          Missing address
                        </span>
                      )}
                    </p>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm tabular-nums pt-0.5">
                      <span
                        className="inline-flex items-center gap-1 font-semibold"
                        style={{ color: 'var(--text-heading)' }}
                      >
                        <Clock className="w-3.5 h-3.5 text-[var(--status-warning-text)]" aria-hidden="true" />
                        By {a.deliveryTime || k.time || '—'}
                      </span>
                      <span
                        className="inline-flex items-center gap-1 font-semibold"
                        style={{ color: 'var(--text-body-color)' }}
                      >
                        <Package className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
                        {a.total} units
                      </span>
                      {k.contact && (
                        <a
                          href={`tel:${k.contact}`}
                          className="inline-flex items-center gap-1 font-semibold text-[var(--accent-primary-text)] hover:underline"
                        >
                          <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                          {k.contact}
                        </a>
                      )}
                      {mapsHref && (
                        <a
                          href={mapsHref}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-[var(--accent-primary-text)] hover:underline"
                        >
                          Maps
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        </a>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      {renderStatusBadges(a)}
                      {!k.hasCoordinates && <Badge tone="neutral">No coordinates</Badge>}
                    </div>
                  </div>
                </div>

                {canReorder && selectedDriverId && (
                  <div className="flex flex-col gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onMoveStop(selectedDriverId, idx, -1)}
                      disabled={idx === 0}
                      aria-label={`Move ${k.name} earlier`}
                      className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-lg surface-card border border-[var(--border-strong)] hover:bg-[var(--surface-hover)] disabled:opacity-35 cursor-pointer"
                    >
                      <ArrowUp className="w-4 h-4" style={{ color: 'var(--text-heading)' }} />
                    </button>
                    <button
                      type="button"
                      onClick={() => onMoveStop(selectedDriverId, idx, 1)}
                      disabled={idx === filteredAssignments.length - 1}
                      aria-label={`Move ${k.name} later`}
                      className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-lg surface-card border border-[var(--border-strong)] hover:bg-[var(--surface-hover)] disabled:opacity-35 cursor-pointer"
                    >
                      <ArrowDown className="w-4 h-4" style={{ color: 'var(--text-heading)' }} />
                    </button>
                  </div>
                )}
              </div>

              <div className="mt-3 pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant={a.assignmentStatus === 'NoRoute' ? 'primary' : 'secondary'}
                    size="xs"
                    onClick={() => setAssignRouteTarget(a)}
                  >
                    <RouteIcon className="w-3.5 h-3.5" aria-hidden="true" />
                    {a.routeId ? 'Change route' : 'Assign route'}
                  </Button>
                  <Button
                    variant="secondary"
                    size="xs"
                    onClick={() => setTransferTarget({ assignment: a })}
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    Send to driver
                  </Button>
                </div>

                <Button
                  variant={a.isDelivered ? 'success' : 'secondary'}
                  size="xs"
                  onClick={() => onToggleDelivered(a)}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  {a.isDelivered ? 'Delivered' : 'Mark delivered'}
                </Button>
              </div>
            </div>
          );
        })
      )}
    </GlassPanel>
  );

  return (
    <div className="space-y-6 animate-enter">
      {/* Unassigned Deliveries Action Banner */}
      {noRouteCount > 0 && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-[var(--status-danger-soft)] border border-[var(--status-danger-border)] flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle
              className="w-5 h-5 text-[var(--status-danger-text)] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="text-sm leading-snug">
              <p className="font-bold text-[var(--status-danger-text)]">
                {isTodaySelected
                  ? "Today's unassigned deliveries need attention"
                  : `Unassigned deliveries on ${displayDate}`}
              </p>
              <p className="font-medium mt-0.5" style={{ color: 'var(--text-heading)' }}>
                <strong>{noRouteCount}</strong> scheduled{' '}
                {noRouteCount === 1 ? 'kindergarten' : 'kindergartens'} for {displayDate}{' '}
                {noRouteCount === 1 ? 'has' : 'have'} <strong>no route assigned</strong> and will
                not appear on any driver&apos;s delivery list.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant={activeFilter === 'NO_ROUTE' ? 'primary' : 'danger'}
              size="sm"
              onClick={() => onFilterChange(activeFilter === 'NO_ROUTE' ? 'ALL' : 'NO_ROUTE')}
            >
              {activeFilter === 'NO_ROUTE' ? 'Show all' : `Filter unassigned (${noRouteCount})`}
            </Button>
            <Button variant="secondary" size="sm" onClick={onOpenRoutesTab}>
              <RouteIcon className="w-4 h-4" aria-hidden="true" />
              Manage routes
            </Button>
          </div>
        </div>
      )}

      {/* Map + Daily Deliveries Split (list gets generous 6 cols on xl so names never cramp!) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {swapSplitPanels ? (
          <>
            <div className="lg:col-span-6">{queuePanelNode}</div>
            <div className="lg:col-span-6">{mapPanelNode}</div>
          </>
        ) : (
          <>
            <div className="lg:col-span-6">{mapPanelNode}</div>
            <div className="lg:col-span-6">{queuePanelNode}</div>
          </>
        )}
      </div>

      {/* Daily Route-to-Driver Assignments */}
      {dailyRouteAssignmentPanel}

      {/* Drivers on Route */}
      <section className="space-y-3" aria-label="Drivers on route">
        <div className="px-0.5">
          <h2
            className="font-bold tracking-[-0.01em] flex items-center gap-2"
            style={{ fontSize: 'var(--font-size-title)', color: 'var(--text-heading)' }}
          >
            <Truck className="w-5 h-5 text-[var(--accent-primary-text)]" aria-hidden="true" />
            <span>Drivers on Route · {displayDate}</span>
          </h2>
          <p className="text-sm mt-0.5" style={{ color: 'var(--text-muted)' }}>
            Each driver&apos;s daily stops are derived from their assigned route plus any single-day
            transfers. Use arrow buttons or drag to reorder stops.
          </p>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
          {drivers.map((drv) => {
            const assignedRoute = routes.find((r) => r.assignedDriverId === drv.id) || null;
            const drvStops = assignments
              .filter((a) => a.driverId === drv.id)
              .sort((a, b) => (a.sequenceOrder || 9999) - (b.sequenceOrder || 9999));
            const drvDone = drvStops.filter((a) => a.isDelivered).length;
            const drvTotal = drvStops.length;
            const drvPct = drvTotal > 0 ? Math.round((drvDone / drvTotal) * 100) : 0;
            const drvUnitsTotal = drvStops.reduce((s, a) => s + a.total, 0);
            const drvUnitsRemaining = drvStops
              .filter((a) => !a.isDelivered)
              .reduce((s, a) => s + a.total, 0);
            const driverColor = drv.color || '#2563EB';

            return (
              <div
                key={`under_map_drv_${drv.id}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragOverDriverId !== drv.id) setDragOverDriverId(drv.id);
                }}
                onDragLeave={() => setDragOverDriverId((cur) => (cur === drv.id ? null : cur))}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverDriverId(null);
                  if (draggedStopId === null) return;
                  const draggedStop = assignments.find((a) => a.id === draggedStopId);
                  setDraggedStopId(null);
                  if (draggedStop && draggedStop.driverId !== drv.id) {
                    setTransferTarget({ assignment: draggedStop, initialDriverId: drv.id });
                  }
                }}
                className={`rounded-2xl transition ${
                  dragOverDriverId === drv.id ? 'drop-zone-active' : ''
                }`}
              >
                <GlassPanel
                  title={
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className="w-3.5 h-3.5 rounded-full border-2 border-white shrink-0 shadow-sm"
                        style={{ backgroundColor: driverColor }}
                        aria-hidden="true"
                      />
                      <span>{drv.name}</span>
                      {assignedRoute ? (
                        <Badge tone="info">
                          <RouteIcon className="w-3.5 h-3.5" aria-hidden="true" />
                          {assignedRoute.name}
                        </Badge>
                      ) : (
                        <Badge tone="neutral">No route assigned</Badge>
                      )}
                      {drv.isOnline ? (
                        <Badge tone="success" dot pulse>
                          Live GPS
                        </Badge>
                      ) : (
                        <Badge tone="neutral">Offline</Badge>
                      )}
                    </div>
                  }
                  subtitle={`${drv.car || 'No vehicle'} · ${drv.contact}`}
                  headerRight={
                    <div className="flex items-center gap-2">
                      <label
                        title={`Change route color for ${drv.name}`}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[34px] rounded-lg surface-elevated border border-[var(--border-strong)] hover:bg-[var(--surface-hover)] text-xs font-semibold cursor-pointer"
                        style={{ color: 'var(--text-heading)' }}
                      >
                        <Palette className="w-3.5 h-3.5" style={{ color: driverColor }} aria-hidden="true" />
                        <span className="hidden sm:inline">Color</span>
                        <input
                          type="color"
                          aria-label={`Change route color for ${drv.name}`}
                          value={driverColor}
                          onChange={(e) => onChangeDriverColor(drv.id, e.target.value)}
                          className="w-4 h-4 rounded cursor-pointer border-0 bg-transparent"
                        />
                      </label>

                      {drvTotal > 1 && (
                        <Button
                          variant="secondary"
                          size="xs"
                          onClick={() => onOptimizeDriver(drv.id)}
                        >
                          <Compass className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Optimize</span>
                        </Button>
                      )}
                    </div>
                  }
                  bodyClassName="p-4 space-y-3"
                >
                  {/* Progress Summary Strip (no redundant nested card border) */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-sm gap-2 tabular-nums">
                      <span className="font-semibold" style={{ color: 'var(--text-heading)' }}>
                        {drvDone} of {drvTotal} stops delivered ({drvPct}%)
                      </span>
                      <span className="font-semibold shrink-0" style={{ color: 'var(--text-muted)' }}>
                        {drvUnitsRemaining} / {drvUnitsTotal} units left
                      </span>
                    </div>
                    <div className="w-full h-2 bg-[var(--surface-subtle)] rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${drvPct}%`,
                          backgroundColor: driverColor
                        }}
                      />
                    </div>
                  </div>

                  <div className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)] max-h-[360px] overflow-y-auto">
                    {drvStops.length === 0 ? (
                      <div
                        className="py-6 text-center text-sm font-medium"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {assignedRoute
                          ? `Route "${assignedRoute.name}" has ${assignedRoute.kindergartenCount} kindergartens, with 0 scheduled for ${displayDate}.`
                          : `Assign a route to ${drv.name.split(' ')[0]} above for ${displayDate}.`}
                      </div>
                    ) : (
                      drvStops.map((stop, idx) => {
                        const k = stop.kindergarten;
                        return (
                          <div
                            key={stop.id}
                            draggable
                            onDragStart={(e) => {
                              e.dataTransfer.effectAllowed = 'move';
                              e.dataTransfer.setData('text/plain', String(stop.id));
                              setDraggedStopId(stop.id);
                            }}
                            onDragEnd={() => {
                              setDraggedStopId(null);
                              setDragOverStopId(null);
                            }}
                            onDragOver={(e) => {
                              e.preventDefault();
                              setDragOverStopId(stop.id);
                            }}
                            onDrop={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              handleDropReorderWithinDriver(stop);
                            }}
                            className={`py-3 flex flex-wrap sm:flex-nowrap items-start justify-between gap-3 cursor-grab active:cursor-grabbing ${
                              stop.isDelivered ? 'opacity-75' : ''
                            }`}
                          >
                            <div className="flex items-start gap-2.5 min-w-0 flex-1">
                              <span
                                className="w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold text-white shrink-0 mt-0.5 tabular-nums"
                                style={{
                                  backgroundColor: stop.isDelivered ? '#047857' : driverColor
                                }}
                              >
                                {stop.isDelivered ? '✓' : `#${stop.sequenceOrder || idx + 1}`}
                              </span>

                              <div className="min-w-0 flex-1">
                                <div
                                  className={`text-sm font-bold leading-snug break-words ${
                                    stop.isDelivered ? 'line-through' : ''
                                  }`}
                                  style={{ color: 'var(--text-heading)' }}
                                >
                                  {k.name}
                                </div>
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs mt-1 tabular-nums">
                                  <span style={{ color: 'var(--text-body-color)' }}>
                                    By <strong>{stop.deliveryTime || k.time || '—'}</strong>
                                  </span>
                                  <span style={{ color: 'var(--text-body-color)' }}>
                                    <strong>{stop.total}</strong> units
                                  </span>
                                  {k.contact && (
                                    <a
                                      href={`tel:${k.contact}`}
                                      className="font-semibold text-[var(--accent-primary-text)] hover:underline"
                                    >
                                      {k.contact}
                                    </a>
                                  )}
                                  {stop.isDriverOverride && (
                                    <Badge tone="warning">
                                      Today only{stop.routeName ? ` (${stop.routeName})` : ''}
                                    </Badge>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                              <button
                                type="button"
                                onClick={() => setTransferTarget({ assignment: stop })}
                                title={`Send ${k.name} to another driver or route`}
                                aria-label={`Send ${k.name} to another driver`}
                                className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg surface-elevated border border-[var(--border-strong)] hover:bg-[var(--surface-hover)] cursor-pointer"
                              >
                                <ArrowRightLeft className="w-3.5 h-3.5 text-[var(--accent-primary-text)]" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onMoveStop(drv.id, idx, -1)}
                                disabled={idx === 0}
                                aria-label={`Move ${k.name} up`}
                                className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg surface-elevated border border-[var(--border-strong)] hover:bg-[var(--surface-hover)] disabled:opacity-35 cursor-pointer"
                              >
                                <ArrowUp className="w-3.5 h-3.5" style={{ color: 'var(--text-heading)' }} />
                              </button>
                              <button
                                type="button"
                                onClick={() => onMoveStop(drv.id, idx, 1)}
                                disabled={idx === drvStops.length - 1}
                                aria-label={`Move ${k.name} down`}
                                className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg surface-elevated border border-[var(--border-strong)] hover:bg-[var(--surface-hover)] disabled:opacity-35 cursor-pointer"
                              >
                                <ArrowDown className="w-3.5 h-3.5" style={{ color: 'var(--text-heading)' }} />
                              </button>
                              <Button
                                variant={stop.isDelivered ? 'success' : 'secondary'}
                                size="xs"
                                onClick={() => onToggleDelivered(stop)}
                              >
                                {stop.isDelivered ? 'Delivered' : 'Mark done'}
                              </Button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </GlassPanel>
              </div>
            );
          })}
        </div>
      </section>

      {/* Assign Kindergarten to Route Modal */}
      <AssignKindergartenRouteModal
        assignment={assignRouteTarget}
        routes={routes}
        selectedDate={selectedDate}
        onClose={() => setAssignRouteTarget(null)}
        onAddKindergartenToRoute={onAddKindergartenToRoute}
        onRemoveKindergartenFromRoute={onRemoveKindergartenFromRoute}
        onOpenRoutesTab={onOpenRoutesTab}
      />

      {/* Send Kindergarten to Another Driver Modal */}
      <SendToDriverModal
        assignment={transferTarget?.assignment ?? null}
        initialDriverId={transferTarget?.initialDriverId}
        routes={routes}
        drivers={drivers}
        selectedDate={selectedDate}
        onClose={() => setTransferTarget(null)}
        onTransfer={onTransferDeliveryDriver}
      />
    </div>
  );
};
