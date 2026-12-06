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
import { buildMapsHref } from '../../utils/date';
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

  // Map & List Action Modals
  const [assignRouteTarget, setAssignRouteTarget] = useState<DeliveryAssignment | null>(null);
  const [transferTarget, setTransferTarget] = useState<{
    assignment: DeliveryAssignment;
    initialDriverId?: string | null;
  } | null>(null);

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

  // Drag-and-drop reordering ONLY within the same driver's assigned route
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
          <AlertTriangle className="w-3 h-3" />
          Not assigned to a route
        </Badge>
      );
    }

    if (a.assignmentStatus === 'RouteWithoutDriver') {
      return (
        <>
          <Badge tone="info">
            <RouteIcon className="w-3 h-3" />
            Route: {a.routeName}
          </Badge>
          <Badge tone="warning">Route has no driver for {selectedDate}</Badge>
        </>
      );
    }

    return (
      <>
        {a.routeName ? (
          <Badge tone="info">
            <RouteIcon className="w-3 h-3" />
            {a.routeName}
          </Badge>
        ) : (
          <Badge tone="danger">
            <AlertTriangle className="w-3 h-3" />
            Not assigned to a route
          </Badge>
        )}
        <Badge tone={a.isDriverOverride ? 'warning' : 'success'}>
          <Truck className="w-3 h-3" />
          {a.driverName}
          {a.isDriverOverride ? ' · Today only' : ''}
        </Badge>
      </>
    );
  };

  // Daily Route-to-Driver Assignment Strip (works both BEFORE and AFTER daily PDF import!)
  const dailyRouteAssignmentPanel = (
    <GlassPanel
      title={
        <span className="inline-flex items-center gap-2">
          <RouteIcon className="w-4 h-4 text-[var(--accent-primary-vivid)]" />
          <span>Daily Route Assignments ({selectedDate})</span>
        </span>
      }
      subtitle="Assign entire routes to drivers for this date · Works before or after importing the daily PDF · Max 1 route per driver and 1 driver per route"
      headerRight={
        <Button variant="secondary" size="xs" onClick={onOpenRoutesTab}>
          <RouteIcon className="w-3.5 h-3.5" />
          Manage Route Membership
        </Button>
      }
      bodyClassName="p-4 space-y-3"
    >
      {assignmentConflict && (
        <div
          role="alert"
          className="p-3.5 rounded-2xl bg-[var(--status-danger-soft)] border border-[var(--status-danger)]/40 text-[var(--status-danger)] flex items-start justify-between gap-2 text-xs sm:text-sm"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Assignment Conflict</p>
              <p className="font-medium">{assignmentConflict.message}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setAssignmentConflict(null)}
            aria-label="Dismiss conflict"
            className="p-1 rounded-lg hover:bg-black/10 cursor-pointer"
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
          {routes.map((route) => (
            <div
              key={route.id}
              className={`p-3.5 rounded-xl surface-elevated border space-y-2.5 ${
                route.scheduledCount > 0 && !route.assignedDriverId
                  ? 'border-[var(--status-warning)]/55 bg-[var(--status-warning-soft)]/25'
                  : 'border-[var(--border-subtle)]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h4 className="text-sm font-bold truncate" style={{ color: 'var(--text-heading)' }}>
                    {route.name}
                  </h4>
                  <p className="text-[11px] font-medium tabular-nums" style={{ color: 'var(--text-muted)' }}>
                    {route.scheduledCount} of {route.kindergartenCount} kindergartens scheduled
                    {route.scheduledCount > 0 ? ` · ${route.deliveredCount}/${route.scheduledCount} done` : ''}
                  </p>
                </div>
                {route.assignedDriverId ? (
                  <Badge tone="success" className="shrink-0">
                    <span
                      className="w-2 h-2 rounded-full inline-block"
                      style={{ backgroundColor: route.assignedDriverColor || '#276EF1' }}
                    />
                    {route.assignedDriverName?.split(' ')[0]}
                  </Badge>
                ) : (
                  <Badge tone="warning" className="shrink-0">
                    No driver
                  </Badge>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <select
                  aria-label={`Assign driver to ${route.name} on ${selectedDate}`}
                  value={route.assignedDriverId || ''}
                  disabled={busyRouteId === route.id}
                  onChange={(e) => handleRouteDriverChange(route.id, e.target.value || null)}
                  className="input-field flex-1 text-xs font-semibold rounded-xl px-2.5 py-1.5 cursor-pointer"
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
                    size="xs"
                    disabled={busyRouteId === route.id}
                    onClick={() => handleRouteDriverChange(route.id, null)}
                    aria-label={`Unassign driver from ${route.name}`}
                  >
                    <UserMinus className="w-3.5 h-3.5" />
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </GlassPanel>
  );

  // If no delivery list has been imported for selectedDate, show clear empty state + route assignment panel
  if (!loading && assignments.length === 0) {
    return (
      <div className="space-y-5 animate-enter">
        <GlassPanel
          title={`Deliveries for ${selectedDate}`}
          subtitle="Daily deliveries are populated exclusively from kitchen PDF imports"
          bodyClassName="p-0"
        >
          <EmptyState
            icon={<FileUp className="w-6 h-6" />}
            title="No delivery list imported for this date"
            description={`Upload a MATiBOX kitchen PDF for ${selectedDate} to schedule deliveries. You can also assign routes to drivers below before importing.`}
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
          <MapPin className="w-4 h-4 text-[var(--accent-primary-vivid)]" />
          <span>Deliveries Map ({selectedDate})</span>
        </span>
      }
      subtitle="Color-coded by route status and assigned driver · Records without coordinates remain in the list"
      headerRight={
        <Button
          variant="secondary"
          size="xs"
          onClick={onToggleSwapPanels}
          title="Swap Map & List sides"
          className="hidden lg:inline-flex"
        >
          <ArrowLeftRight className="w-3.5 h-3.5 text-[var(--accent-primary-vivid)]" />
          Swap
        </Button>
      }
      bodyClassName="p-3.5 sm:p-4 space-y-3"
    >
      {/* Filter Pills */}
      <div className="flex items-center gap-1.5 flex-wrap">
        <button
          type="button"
          onClick={() => onFilterChange('ALL')}
          className={`px-3 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer tabular-nums ${
            activeFilter === 'ALL'
              ? 'btn-primary'
              : 'surface-elevated border border-[var(--border-subtle)] hover:border-[var(--accent-primary)]/50'
          }`}
          style={activeFilter !== 'ALL' ? { color: 'var(--text-heading)' } : undefined}
        >
          All ({assignments.length})
        </button>

        <button
          type="button"
          onClick={() => onFilterChange('NO_ROUTE')}
          className={`px-3 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer tabular-nums inline-flex items-center gap-1 ${
            activeFilter === 'NO_ROUTE'
              ? 'bg-[var(--status-danger)] text-white shadow-sm'
              : noRouteCount > 0
              ? 'bg-[var(--status-danger-soft)] border border-[var(--status-danger)]/45 text-[var(--status-danger)]'
              : 'surface-elevated border border-[var(--border-subtle)]'
          }`}
          style={
            activeFilter !== 'NO_ROUTE' && noRouteCount === 0
              ? { color: 'var(--text-heading)' }
              : undefined
          }
        >
          <AlertTriangle className="w-3 h-3" />
          <span>Unassigned ({noRouteCount})</span>
        </button>

        <button
          type="button"
          onClick={() => onFilterChange('ROUTE_NO_DRIVER')}
          className={`px-3 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer tabular-nums ${
            activeFilter === 'ROUTE_NO_DRIVER'
              ? 'btn-primary'
              : routeWithoutDriverCount > 0
              ? 'bg-[var(--status-warning-soft)] border border-[var(--status-warning)]/45 text-[var(--status-warning)]'
              : 'surface-elevated border border-[var(--border-subtle)]'
          }`}
          style={
            activeFilter !== 'ROUTE_NO_DRIVER' && routeWithoutDriverCount === 0
              ? { color: 'var(--text-heading)' }
              : undefined
          }
        >
          Route w/o Driver ({routeWithoutDriverCount})
        </button>

        {drivers.map((drv) => {
          const count = assignments.filter((a) => a.driverId === drv.id).length;
          const isSelected = activeFilter === `DRIVER:${drv.id}`;
          const drvColor = drv.color || '#276EF1';

          return (
            <div
              key={drv.id}
              className={`inline-flex items-center gap-1.5 pl-2 pr-2.5 py-1 rounded-full text-xs font-semibold transition border ${
                isSelected
                  ? 'border-white/50 shadow-sm text-white'
                  : 'surface-elevated border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
              }`}
              style={
                isSelected
                  ? { backgroundColor: drvColor, color: '#FFFFFF' }
                  : { color: 'var(--text-heading)' }
              }
            >
              <label
                title={`Change route color for ${drv.name}`}
                className="relative w-3.5 h-3.5 rounded-full border border-white/80 cursor-pointer shrink-0 overflow-hidden"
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
                onClick={() => onFilterChange(`DRIVER:${drv.id}`)}
                className="cursor-pointer inline-flex items-center gap-1 tabular-nums"
              >
                <span>
                  {drv.name.split(' ')[0]} ({count})
                </span>
                {drv.isOnline && (
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"
                    title="Online & sharing live GPS"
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
            className="input-field px-2.5 py-1 rounded-full text-xs font-semibold cursor-pointer"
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
      title={`Deliveries for ${selectedDate} (${filteredAssignments.length})`}
      subtitle="Only kindergartens scheduled for this date · Route & driver resolved from daily route assignments"
      headerRight={
        selectedDriverId ? (
          <Button variant="primary" size="xs" onClick={() => onOptimizeDriver(selectedDriverId)}>
            <Compass className="w-3.5 h-3.5" />
            Optimize
          </Button>
        ) : undefined
      }
      bodyClassName="divide-y divide-[var(--border-subtle)] max-h-[580px] overflow-y-auto"
    >
      {loading ? (
        <div className="p-8 text-center text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
          Loading deliveries...
        </div>
      ) : filteredAssignments.length === 0 ? (
        <EmptyState
          icon={<MapPin className="w-5 h-5" />}
          title="No deliveries match your filter"
          description="Try selecting All or clearing the search query."
        />
      ) : (
        filteredAssignments.map((a, idx) => {
          const k = a.kindergarten;
          const assignedDriver = drivers.find((d) => d.id === a.driverId);
          const badgeColor = assignedDriver?.color || a.driverColor || '#276EF1';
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
              className={`p-3.5 sm:p-4 transition ${
                canReorder ? 'cursor-grab active:cursor-grabbing' : ''
              } ${dragOverStopId === a.id ? 'drop-zone-active' : ''} ${
                a.isDelivered
                  ? 'bg-[var(--status-success-soft)]/50'
                  : a.assignmentStatus === 'NoRoute'
                  ? 'bg-[var(--status-danger-soft)]/35 border-l-4 border-l-[var(--status-danger)]'
                  : a.assignmentStatus === 'RouteWithoutDriver'
                  ? 'bg-[var(--status-warning-soft)]/25 border-l-4 border-l-[var(--status-warning)]'
                  : 'hover:bg-[var(--surface-hover)]/45'
              }`}
            >
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex items-start gap-2.5 min-w-0">
                  {canReorder && (
                    <div className="mt-1.5 opacity-60 shrink-0" style={{ color: 'var(--text-muted)' }}>
                      <GripVertical className="w-4 h-4" />
                    </div>
                  )}

                  {a.assignmentStatus === 'Assigned' ? (
                    <span
                      className="w-7 h-7 rounded-xl flex items-center justify-center text-xs font-bold shrink-0 mt-0.5 text-white tabular-nums shadow-sm"
                      style={{
                        backgroundColor: a.isDelivered ? '#10B981' : badgeColor
                      }}
                    >
                      {a.isDelivered ? '✓' : `#${a.sequenceOrder || idx + 1}`}
                    </span>
                  ) : a.assignmentStatus === 'NoRoute' ? (
                    <span
                      className="w-7 h-7 rounded-xl bg-[var(--status-danger)] text-white flex items-center justify-center text-xs font-bold shrink-0 mt-0.5"
                      title="Not assigned to a route"
                    >
                      !
                    </span>
                  ) : (
                    <span
                      className="w-7 h-7 rounded-xl bg-indigo-600 text-white flex items-center justify-center text-xs font-bold shrink-0 mt-0.5"
                      title="Route has no driver for selected date"
                    >
                      R
                    </span>
                  )}

                  <div className="min-w-0">
                    <h3
                      className={`text-sm font-bold leading-snug ${
                        a.isDelivered ? 'line-through opacity-60' : ''
                      }`}
                      style={{ color: 'var(--text-heading)' }}
                    >
                      {k.name}
                    </h3>

                    {k.contact && (
                      <a
                        href={`tel:${k.contact}`}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-primary-vivid)] hover:underline mt-0.5 tabular-nums"
                      >
                        <Phone className="w-3 h-3" />
                        {k.contact}
                      </a>
                    )}

                    <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                      {k.address || 'Missing address'}
                    </p>

                    <div className="flex flex-wrap items-center gap-1.5 mt-2">
                      {renderStatusBadges(a)}
                      <Badge tone="warning">
                        <Clock className="w-3 h-3" />
                        By {a.deliveryTime || k.time || '—'}
                      </Badge>
                      <Badge tone="neutral">
                        <Package className="w-3 h-3" />
                        Tot: {a.total}
                      </Badge>
                      {!k.hasCoordinates && <Badge tone="neutral">No coordinates</Badge>}
                      {mapsHref && (
                        <a
                          href={mapsHref}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-primary-vivid)] hover:underline px-1"
                        >
                          Maps
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  </div>
                </div>

                {canReorder && selectedDriverId && (
                  <div className="flex flex-col gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onMoveStop(selectedDriverId, idx, -1)}
                      disabled={idx === 0}
                      aria-label="Move stop earlier"
                      className="p-1.5 rounded-lg surface-elevated border border-[var(--border-subtle)] hover:border-[var(--accent-primary)] disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" style={{ color: 'var(--text-heading)' }} />
                    </button>
                    <button
                      type="button"
                      onClick={() => onMoveStop(selectedDriverId, idx, 1)}
                      disabled={idx === filteredAssignments.length - 1}
                      aria-label="Move stop later"
                      className="p-1.5 rounded-lg surface-elevated border border-[var(--border-subtle)] hover:border-[var(--accent-primary)] disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" style={{ color: 'var(--text-heading)' }} />
                    </button>
                  </div>
                )}
              </div>

              <div className="mt-3 pt-2.5 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    variant="secondary"
                    size="xs"
                    onClick={() => setAssignRouteTarget(a)}
                  >
                    <RouteIcon className="w-3.5 h-3.5" />
                    {a.routeId ? 'Change Route' : 'Assign Route'}
                  </Button>
                  <Button
                    variant="secondary"
                    size="xs"
                    onClick={() => setTransferTarget({ assignment: a })}
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                    Send to Driver
                  </Button>
                </div>

                <Button
                  variant={a.isDelivered ? 'success' : 'secondary'}
                  size="xs"
                  onClick={() => onToggleDelivered(a)}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {a.isDelivered ? 'Delivered' : 'Mark Done'}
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
      {/* Extra-Prominent Unassigned Deliveries Alert */}
      {noRouteCount > 0 && (
        <div
          role="alert"
          className="p-4 rounded-2xl bg-[var(--status-danger-soft)] border-2 border-[var(--status-danger)]/55 flex flex-wrap items-center justify-between gap-3 shadow-sm"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-[var(--status-danger)] shrink-0 mt-0.5" />
            <div className="text-xs sm:text-sm">
              <p className="font-bold text-[var(--status-danger)]">
                {isTodaySelected ? "Today's Unassigned Deliveries Need Attention" : `Unassigned Deliveries on ${selectedDate}`}
              </p>
              <p className="font-medium mt-0.5" style={{ color: 'var(--text-heading)' }}>
                <strong>{noRouteCount}</strong> scheduled kindergarten{noRouteCount === 1 ? '' : 's'} for{' '}
                {selectedDate} {noRouteCount === 1 ? 'is' : 'are'} <strong>Not assigned to a route</strong> and will not appear on any driver&apos;s delivery list.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant={activeFilter === 'NO_ROUTE' ? 'primary' : 'danger'}
              size="xs"
              onClick={() => onFilterChange(activeFilter === 'NO_ROUTE' ? 'ALL' : 'NO_ROUTE')}
            >
              {activeFilter === 'NO_ROUTE' ? 'Show All' : `View Unassigned (${noRouteCount})`}
            </Button>
            <Button variant="secondary" size="xs" onClick={onOpenRoutesTab}>
              <RouteIcon className="w-3.5 h-3.5" />
              Assign Routes
            </Button>
          </div>
        </div>
      )}

      {/* Map + Daily Deliveries Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {swapSplitPanels ? (
          <>
            <div className="lg:col-span-5">{queuePanelNode}</div>
            <div className="lg:col-span-7">{mapPanelNode}</div>
          </>
        ) : (
          <>
            <div className="lg:col-span-7">{mapPanelNode}</div>
            <div className="lg:col-span-5">{queuePanelNode}</div>
          </>
        )}
      </div>

      {/* Daily Route-to-Driver Assignments */}
      {dailyRouteAssignmentPanel}

      {/* Drivers on Route */}
      <section className="space-y-3">
        <div className="px-0.5">
          <h2
            className="font-bold tracking-[-0.015em] flex items-center gap-2"
            style={{ fontSize: 'var(--text-title)', color: 'var(--text-heading)' }}
          >
            <Truck className="w-4 h-4 text-[var(--accent-primary-vivid)]" />
            <span>Drivers on Route ({selectedDate})</span>
          </h2>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Each driver&apos;s daily stops are the intersection of their assigned route and scheduled deliveries for {selectedDate}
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
            const driverColor = drv.color || '#276EF1';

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
                      className="w-3 h-3 rounded-full border border-white shrink-0"
                      style={{ backgroundColor: driverColor }}
                    />
                    <span>{drv.name}</span>
                    {assignedRoute ? (
                      <Badge tone="info">
                        <RouteIcon className="w-3 h-3" />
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
                subtitle={`${drv.car || 'No Vehicle'} · ${drv.contact}`}
                headerRight={
                  <div className="flex items-center gap-1.5">
                    <label
                      title="Change driver's map & route color"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl surface-elevated border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-xs font-semibold cursor-pointer"
                      style={{ color: 'var(--text-heading)' }}
                    >
                      <Palette className="w-3.5 h-3.5" style={{ color: driverColor }} />
                      <span className="hidden sm:inline">Color</span>
                      <input
                        type="color"
                        aria-label={`Change color for ${drv.name}`}
                        value={driverColor}
                        onChange={(e) => onChangeDriverColor(drv.id, e.target.value)}
                        className="w-4 h-4 rounded cursor-pointer border-0 bg-transparent"
                      />
                    </label>

                    {drvTotal > 1 && (
                      <button
                        type="button"
                        onClick={() => onOptimizeDriver(drv.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold text-white cursor-pointer hover:opacity-90 transition shadow-sm"
                        style={{ backgroundColor: driverColor }}
                      >
                        <Compass className="w-3.5 h-3.5" />
                        <span>Optimize</span>
                      </button>
                    )}
                  </div>
                }
                bodyClassName="p-4 space-y-3.5"
              >
                <div className="p-3 rounded-xl surface-elevated border border-[var(--border-subtle)] space-y-2">
                  <div className="flex items-center justify-between text-xs gap-2 tabular-nums">
                    <span className="font-semibold" style={{ color: 'var(--text-heading)' }}>
                      Progress: {drvDone} / {drvTotal} stops ({drvPct}%)
                    </span>
                    <span className="font-bold shrink-0" style={{ color: driverColor }}>
                      {drvUnitsRemaining} / {drvUnitsTotal} units left
                    </span>
                  </div>
                  <div className="w-full h-2 bg-[var(--surface-subtle)] rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${drvPct}%`,
                        backgroundColor: driverColor
                      }}
                    />
                  </div>
                </div>

                <div className="space-y-2 max-h-[320px] overflow-y-auto pr-0.5">
                  {drvStops.length === 0 ? (
                    <div
                      className="p-6 rounded-xl border-2 border-dashed border-[var(--border-subtle)] text-center text-xs font-medium"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {assignedRoute
                        ? `Route "${assignedRoute.name}" has ${assignedRoute.kindergartenCount} kindergartens, but 0 are scheduled for ${selectedDate}.`
                        : `Assign a route to ${drv.name.split(' ')[0]} above for ${selectedDate}.`}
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
                          className={`p-3 rounded-xl surface-elevated border border-[var(--border-subtle)] flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 cursor-grab active:cursor-grabbing ${
                            stop.isDelivered ? 'opacity-65 bg-[var(--status-success-soft)]/35' : ''
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <span
                              className="w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold text-white shrink-0 tabular-nums"
                              style={{
                                backgroundColor: stop.isDelivered ? '#10B981' : driverColor
                              }}
                            >
                              {stop.isDelivered ? '✓' : `#${stop.sequenceOrder || idx + 1}`}
                            </span>

                            <div className="min-w-0">
                              <div
                                className={`text-xs font-bold truncate ${
                                  stop.isDelivered ? 'line-through' : ''
                                }`}
                                style={{ color: 'var(--text-heading)' }}
                              >
                                {k.name}
                              </div>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] mt-0.5 tabular-nums">
                                {k.contact && (
                                  <a
                                    href={`tel:${k.contact}`}
                                    className="font-semibold hover:underline"
                                    style={{ color: driverColor }}
                                  >
                                    {k.contact}
                                  </a>
                                )}
                                <span style={{ color: 'var(--text-muted)' }}>
                                  By {stop.deliveryTime || k.time || '—'}
                                </span>
                                <span className="font-semibold" style={{ color: 'var(--text-body-color)' }}>
                                  Tot: {stop.total}
                                </span>
                                {stop.isDriverOverride && (
                                  <span className="px-1.5 py-0.2 rounded-md bg-[var(--status-warning-soft)] text-[var(--status-warning)] font-bold">
                                    Today only{stop.routeName ? ` (${stop.routeName})` : ''}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0 ml-auto">
                            <button
                              type="button"
                              onClick={() => setTransferTarget({ assignment: stop })}
                              title="Send to another driver or move to another route"
                              aria-label={`Send ${k.name} to another driver`}
                              className="p-1.5 rounded-lg surface-card border border-[var(--border-subtle)] hover:border-[var(--accent-primary)] cursor-pointer"
                            >
                              <ArrowRightLeft className="w-3 h-3 text-[var(--accent-primary-vivid)]" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onMoveStop(drv.id, idx, -1)}
                              disabled={idx === 0}
                              aria-label="Move stop up"
                              className="p-1.5 rounded-lg surface-card border border-[var(--border-subtle)] hover:border-[var(--accent-primary)] disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp className="w-3 h-3" style={{ color: 'var(--text-heading)' }} />
                            </button>
                            <button
                              type="button"
                              onClick={() => onMoveStop(drv.id, idx, 1)}
                              disabled={idx === drvStops.length - 1}
                              aria-label="Move stop down"
                              className="p-1.5 rounded-lg surface-card border border-[var(--border-subtle)] hover:border-[var(--accent-primary)] disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown className="w-3 h-3" style={{ color: 'var(--text-heading)' }} />
                            </button>
                            <Button
                              variant={stop.isDelivered ? 'success' : 'secondary'}
                              size="xs"
                              onClick={() => onToggleDelivered(stop)}
                            >
                              {stop.isDelivered ? 'Done' : 'Deliver'}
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

      {/* Assign Kindergarten to Route Modal (from Map Card or Delivery List) */}
      <AssignKindergartenRouteModal
        assignment={assignRouteTarget}
        routes={routes}
        selectedDate={selectedDate}
        onClose={() => setAssignRouteTarget(null)}
        onAddKindergartenToRoute={onAddKindergartenToRoute}
        onRemoveKindergartenFromRoute={onRemoveKindergartenFromRoute}
        onOpenRoutesTab={onOpenRoutesTab}
      />

      {/* Send Kindergarten to Another Driver Modal (Today Only vs Move Permanently to Route) */}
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
