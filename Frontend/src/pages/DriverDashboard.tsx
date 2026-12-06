import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Calendar,
  CarFront,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  ExternalLink,
  GripVertical,
  ListChecks,
  LogOut,
  Map as MapIcon,
  MapPin,
  Moon,
  Navigation,
  Package,
  Phone,
  Radio,
  RefreshCw,
  Route as RouteIcon,
  Sun,
  Truck,
  UserCheck,
  UserMinus,
  X
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useGlassTheme } from '../context/ThemeContext';
import { useLogisticsHub } from '../hooks/useLogisticsHub';
import { buildMapsHref, formatDisplayDate, getTodayInOslo, shiftIsoDate } from '../utils/date';
import { Car, DeliveryAssignment, Driver, DriverDailySchedule } from '../types';
import { LogisticsMap } from '../components/LogisticsMap';
import { MatiboxLogo } from '../components/MatiboxLogo';
import { GlassPanel } from '../components/GlassPanel';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { Toast } from '../components/ui/Toast';
import { EmptyState } from '../components/ui/EmptyState';

type DriverViewTab = 'route' | 'cars';

// Oslo Central Hub fallback coordinates (Maridalsveien 300, Oslo)
const HUB_LAT = 59.953677;
const HUB_LNG = 10.760444;

export const DriverDashboard: React.FC = () => {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useGlassTheme();

  const todayInOslo = useMemo(() => getTodayInOslo(), []);

  const [activeTab, setActiveTab] = useState<DriverViewTab>('route');
  const [showMap, setShowMap] = useState<boolean>(false);
  const [selectedDate, setSelectedDate] = useState<string>(todayInOslo);
  const [schedule, setSchedule] = useState<DriverDailySchedule | null>(null);
  const [cars, setCars] = useState<Car[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [optimizing, setOptimizing] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [gpsSharingActive, setGpsSharingActive] = useState<boolean>(false);
  const [busyAssignmentId, setBusyAssignmentId] = useState<number | null>(null);
  const [busyCarId, setBusyCarId] = useState<number | null>(null);

  const [draggedStopId, setDraggedStopId] = useState<number | null>(null);
  const [dragOverStopId, setDragOverStopId] = useState<number | null>(null);

  const displayDate = formatDisplayDate(selectedDate);

  const showToast = (msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg((cur) => (cur === msg ? null : cur)), 3400);
  };

  const fetchDeliveries = useCallback(async () => {
    try {
      const [daySchedule, carData, driverData] = await Promise.all([
        api.deliveries.getMyDay(selectedDate),
        api.cars.getAll().catch(() => [] as Car[]),
        api.drivers.getAll().catch(() => [] as Driver[])
      ]);
      setSchedule(daySchedule);
      setCars(carData);
      setDrivers(driverData);
      setErrorMsg(null);
    } catch (err: any) {
      setErrorMsg(err.message || 'Could not load your delivery schedule. Please retry.');
    } finally {
      setLoading(false);
    }
  }, [selectedDate]);

  useEffect(() => {
    fetchDeliveries();
  }, [fetchDeliveries]);

  const { connected } = useLogisticsHub(fetchDeliveries);

  const myDriverRecord = useMemo(
    () => drivers.find((d) => d.id === user?.id) || null,
    [drivers, user?.id]
  );

  const myColor = myDriverRecord?.color || user?.color || '#2563EB';

  const myTakenCars = useMemo(
    () => cars.filter((c) => (c.drivers || []).some((d) => d.id === user?.id)),
    [cars, user?.id]
  );

  const myStops = useMemo(
    () =>
      [...(schedule?.stops ?? [])].sort(
        (a, b) => (a.sequenceOrder || 9999) - (b.sequenceOrder || 9999)
      ),
    [schedule]
  );

  const nextActiveStop = useMemo(
    () => myStops.find((s) => !s.isDelivered) || null,
    [myStops]
  );

  // Live GPS Location Sharing while Driver is Online
  useEffect(() => {
    if (!user?.id) return;

    let watchId: number | null = null;
    let isMounted = true;

    const hashOffset =
      ((user.id.charCodeAt(0) + user.id.charCodeAt(user.id.length - 1)) % 12) * 0.0022;

    const sendCoords = async (lat: number, lng: number) => {
      if (!isMounted) return;
      try {
        await api.drivers.updateLocation(lat, lng);
        if (isMounted) setGpsSharingActive(true);
      } catch {
        // ignore transient network errors
      }
    };

    const reportFallbackOrCurrentGps = () => {
      if (!navigator.geolocation) {
        sendCoords(HUB_LAT - 0.015 + hashOffset, HUB_LNG - 0.015 + hashOffset);
        return;
      }

      navigator.geolocation.getCurrentPosition(
        (pos) => {
          sendCoords(pos.coords.latitude, pos.coords.longitude);
        },
        () => {
          sendCoords(HUB_LAT - 0.015 + hashOffset, HUB_LNG - 0.015 + hashOffset);
        },
        { enableHighAccuracy: true, timeout: 4000, maximumAge: 10000 }
      );
    };

    reportFallbackOrCurrentGps();

    if (navigator.geolocation) {
      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          sendCoords(pos.coords.latitude, pos.coords.longitude);
        },
        () => {
          // handled by interval fallback
        },
        { enableHighAccuracy: true, maximumAge: 10000 }
      );
    }

    const intervalId = window.setInterval(reportFallbackOrCurrentGps, 15000);

    return () => {
      isMounted = false;
      if (watchId !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchId);
      }
      window.clearInterval(intervalId);
    };
  }, [user?.id]);

  const handleExit = async () => {
    try {
      await api.drivers.goOffline();
    } catch {
      // ignore
    }
    logout();
  };

  const deliveredCount = myStops.filter((s) => s.isDelivered).length;
  const totalStops = myStops.length;
  const remainingCrates = myStops
    .filter((s) => !s.isDelivered)
    .reduce((sum, s) => sum + s.total, 0);
  const progressPct = totalStops > 0 ? Math.round((deliveredCount / totalStops) * 100) : 0;

  const getDriverCoordinates = (): Promise<{ lat?: number; lng?: number }> => {
    return new Promise((resolve) => {
      if (!navigator.geolocation) {
        resolve({});
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
        () => resolve({}),
        { enableHighAccuracy: true, timeout: 3500 }
      );
    });
  };

  const handleToggleDelivered = async (stop: DeliveryAssignment) => {
    if (busyAssignmentId === stop.id) return;
    setBusyAssignmentId(stop.id);
    setErrorMsg(null);
    try {
      await api.deliveries.toggleDelivered(stop.id, !stop.isDelivered);
      await fetchDeliveries();
      showToast(
        !stop.isDelivered
          ? `Marked "${stop.kindergarten.name}" delivered`
          : `Marked "${stop.kindergarten.name}" pending`
      );
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setBusyAssignmentId((cur) => (cur === stop.id ? null : cur));
    }
  };

  const handleOptimizeRoute = async () => {
    if (optimizing) return;
    setOptimizing(true);
    setErrorMsg(null);
    try {
      const coords = await getDriverCoordinates();
      await api.deliveries.optimize({
        date: selectedDate,
        startLatitude: coords.lat,
        startLongitude: coords.lng
      });
      await fetchDeliveries();
      showToast(
        coords.lat
          ? 'Stop order optimized by deadline and live GPS'
          : 'Stop order optimized by deadline and hub distance'
      );
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setOptimizing(false);
    }
  };

  const handleMoveStop = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= myStops.length) return;

    const updated = [...myStops];
    const [moved] = updated.splice(index, 1);
    updated.splice(targetIdx, 0, moved);

    try {
      await api.deliveries.reorder({
        date: selectedDate,
        orderedAssignmentIds: updated.map((s) => s.id)
      });
      await fetchDeliveries();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleDropReorderStop = async (targetStopId: number) => {
    if (draggedStopId === null || draggedStopId === targetStopId) {
      setDragOverStopId(null);
      return;
    }

    const fromIdx = myStops.findIndex((s) => s.id === draggedStopId);
    const toIdx = myStops.findIndex((s) => s.id === targetStopId);
    if (fromIdx === -1 || toIdx === -1) {
      setDraggedStopId(null);
      setDragOverStopId(null);
      return;
    }

    const updated = [...myStops];
    const [moved] = updated.splice(fromIdx, 1);
    updated.splice(toIdx, 0, moved);

    setDraggedStopId(null);
    setDragOverStopId(null);

    try {
      await api.deliveries.reorder({
        date: selectedDate,
        orderedAssignmentIds: updated.map((s) => s.id)
      });
      await fetchDeliveries();
      showToast('Route stop order updated');
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleTakeCar = async (car: Car) => {
    if (busyCarId === car.id) return;
    setBusyCarId(car.id);
    setErrorMsg(null);
    try {
      await api.cars.take(car.id);
      await fetchDeliveries();
      showToast(`Assigned "${car.name}" (${car.numberPlate}) to your shift`);
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setBusyCarId(null);
    }
  };

  const handleDropCar = async (car: Car) => {
    if (busyCarId === car.id) return;
    setBusyCarId(car.id);
    setErrorMsg(null);
    try {
      await api.cars.drop(car.id);
      await fetchDeliveries();
      showToast(`Released "${car.name}" (${car.numberPlate})`);
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setBusyCarId(null);
    }
  };

  const navItems: { id: DriverViewTab; label: string; count: number; icon: React.ElementType }[] = [
    { id: 'route', label: 'My Route', count: myStops.length, icon: ListChecks },
    { id: 'cars', label: 'Vehicles', count: cars.length, icon: CarFront }
  ];

  const nextStopMapsHref = nextActiveStop ? buildMapsHref(nextActiveStop.kindergarten) : null;

  return (
    <div className="min-h-[100dvh] pb-32 lg:pb-12 flex flex-col">
      {/* Clean Solid Sticky Driver Header — zero overlap on 390px mobile */}
      <header className="sticky top-0 z-40 surface-header">
        <div className="max-w-5xl mx-auto px-3 sm:px-6 py-2.5 sm:py-3 space-y-2.5">
          {/* Row 1: Brand + Desktop Tabs + Status / Theme / Sign Out */}
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-3 min-w-0">
              <MatiboxLogo size="sm" />

              <div className="hidden lg:block min-w-0 pl-3 border-l border-[var(--border-subtle)]">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: myColor }}
                    aria-hidden="true"
                  />
                  <span
                    className="font-bold text-sm truncate"
                    style={{ color: 'var(--text-heading)' }}
                  >
                    {user?.name}
                  </span>
                  <Badge tone={gpsSharingActive ? 'success' : 'warning'} dot pulse={gpsSharingActive}>
                    {gpsSharingActive ? 'GPS live' : 'GPS'}
                  </Badge>
                </div>
                <p
                  className="text-xs font-medium flex items-center gap-1.5 mt-0.5 truncate"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <Truck className="w-3.5 h-3.5 shrink-0" style={{ color: myColor }} aria-hidden="true" />
                  <span className="truncate">
                    {myTakenCars.length > 0
                      ? myTakenCars.map((c) => `${c.name} (${c.numberPlate})`).join(', ')
                      : 'No vehicle selected'}
                  </span>
                </p>
              </div>
            </div>

            {/* Desktop Tab Switcher */}
            <div
              role="tablist"
              aria-label="Driver sections"
              className="hidden lg:flex items-center surface-elevated border border-[var(--border-subtle)] p-1 rounded-xl gap-1"
            >
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    role="tab"
                    aria-selected={isActive}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`inline-flex items-center gap-2 px-3.5 py-1.5 min-h-[36px] rounded-lg text-sm font-semibold transition cursor-pointer tabular-nums ${
                      isActive
                        ? 'btn-primary'
                        : 'text-[var(--text-body-color)] hover:text-[var(--text-heading)] hover:bg-[var(--surface-hover)]'
                    }`}
                  >
                    <Icon className="w-4 h-4" aria-hidden="true" />
                    <span>{item.label}</span>
                    <span
                      className={`text-xs px-1.5 py-0.5 rounded-md ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : 'bg-[var(--surface-subtle)] text-[var(--text-muted)]'
                      }`}
                    >
                      {item.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Right Utility Controls (compact, never collides with logo) */}
            <div className="flex items-center gap-1.5 shrink-0">
              <span
                className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-semibold border ${
                  connected
                    ? 'bg-[var(--status-success-soft)] border-[var(--status-success-border)] text-[var(--status-success-text)]'
                    : 'bg-[var(--status-warning-soft)] border-[var(--status-warning-border)] text-[var(--status-warning-text)]'
                }`}
                title={connected ? 'Live dispatch connected' : 'Reconnecting'}
              >
                <Radio className={`w-3.5 h-3.5 ${connected ? 'animate-pulse' : ''}`} aria-hidden="true" />
                <span className="hidden sm:inline">{connected ? 'Live' : 'Sync'}</span>
              </span>

              <button
                type="button"
                onClick={toggleTheme}
                aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                className="btn-secondary min-h-[38px] min-w-[38px] px-2.5 rounded-lg inline-flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer"
              >
                {theme === 'dark' ? (
                  <Sun className="w-4 h-4 text-[var(--status-warning-text)]" aria-hidden="true" />
                ) : (
                  <Moon className="w-4 h-4 text-[var(--accent-primary-text)]" aria-hidden="true" />
                )}
                <span className="hidden sm:inline">{theme === 'dark' ? 'Light' : 'Dark'}</span>
              </button>

              <button
                type="button"
                onClick={handleExit}
                aria-label="Sign out"
                className="btn-secondary min-h-[38px] px-2.5 sm:px-3 rounded-lg inline-flex items-center justify-center gap-1.5 text-xs sm:text-sm font-semibold cursor-pointer"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                <span className="hidden sm:inline">Sign out</span>
              </button>
            </div>
          </div>

          {/* Row 2: Mobile Identity + Delivery Date Controls (clean, spacious, zero clipping) */}
          <div className="pt-2 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            {/* Driver Identity Strip (mobile/tablet) */}
            <div className="lg:hidden flex items-center justify-between gap-2 min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: myColor }}
                  aria-hidden="true"
                />
                <span
                  className="font-bold text-sm truncate"
                  style={{ color: 'var(--text-heading)' }}
                >
                  {user?.name}
                </span>
              </div>
              <div
                className="flex items-center gap-1.5 text-xs font-medium min-w-0 max-w-[55%]"
                style={{ color: 'var(--text-muted)' }}
              >
                <Truck className="w-3.5 h-3.5 shrink-0" style={{ color: myColor }} aria-hidden="true" />
                <span className="truncate">
                  {myTakenCars.length > 0
                    ? myTakenCars.map((c) => `${c.name} (${c.numberPlate})`).join(', ')
                    : 'No vehicle'}
                </span>
              </div>
            </div>

            {/* Unmistakable Date Stepper & Picker */}
            <div className="flex items-center justify-between sm:justify-end gap-2 w-full lg:w-auto lg:ml-auto">
              <div className="inline-flex items-center gap-1 rounded-xl surface-elevated border border-[var(--border-subtle)] p-1 flex-1 sm:flex-initial justify-between">
                <button
                  type="button"
                  onClick={() => setSelectedDate(shiftIsoDate(selectedDate, -1))}
                  aria-label="Previous day"
                  className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg hover:bg-[var(--surface-hover)] cursor-pointer"
                  style={{ color: 'var(--text-heading)' }}
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                <label className="inline-flex items-center gap-1.5 px-1.5 cursor-pointer min-w-0">
                  <Calendar
                    className="w-4 h-4 text-[var(--accent-primary-text)] shrink-0"
                    aria-hidden="true"
                  />
                  <span
                    className="text-xs sm:text-sm font-bold whitespace-nowrap"
                    style={{ color: 'var(--text-heading)' }}
                  >
                    {displayDate}
                  </span>
                  <input
                    type="date"
                    aria-label="Delivery date"
                    value={selectedDate}
                    onChange={(e) => {
                      if (e.target.value) setSelectedDate(e.target.value);
                    }}
                    className="input-field px-1.5 py-0.5 rounded-md text-xs font-semibold tabular-nums w-[114px] sm:w-auto cursor-pointer"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => setSelectedDate(shiftIsoDate(selectedDate, 1))}
                  aria-label="Next day"
                  className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg hover:bg-[var(--surface-hover)] cursor-pointer"
                  style={{ color: 'var(--text-heading)' }}
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {selectedDate !== todayInOslo && (
                <Button
                  variant="secondary"
                  size="xs"
                  onClick={() => setSelectedDate(todayInOslo)}
                  className="shrink-0"
                >
                  Today
                </Button>
              )}
            </div>
          </div>
        </div>
      </header>

      <Toast message={statusMsg} onDismiss={() => setStatusMsg(null)} />

      {/* Main Responsive Driver Cockpit */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-3 sm:px-6 pt-4 space-y-4">
        {errorMsg && (
          <div
            role="alert"
            className="p-3.5 rounded-xl bg-[var(--status-danger-soft)] border border-[var(--status-danger-border)] text-[var(--status-danger-text)] text-sm font-medium flex flex-wrap items-center justify-between gap-2"
          >
            <div className="flex items-start gap-2 min-w-0 flex-1">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
              <span className="break-words">{errorMsg}</span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <Button variant="secondary" size="xs" onClick={fetchDeliveries}>
                <RefreshCw className="w-3.5 h-3.5" />
                Retry
              </Button>
              <button
                type="button"
                onClick={() => setErrorMsg(null)}
                aria-label="Dismiss error"
                className="p-1.5 rounded-lg hover:bg-black/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Shift & Assigned Route Progress Card */}
        <GlassPanel bodyClassName="px-4 py-4 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <RouteIcon
                  className="w-4 h-4 text-[var(--accent-primary-text)] shrink-0"
                  aria-hidden="true"
                />
                {schedule?.assignedRouteName ? (
                  <h1
                    className="text-base font-bold leading-snug"
                    style={{ color: 'var(--text-heading)' }}
                  >
                    Route: {schedule.assignedRouteName}
                  </h1>
                ) : (
                  <h1 className="text-base font-bold" style={{ color: 'var(--text-muted)' }}>
                    No route assigned for {displayDate}
                  </h1>
                )}
              </div>
              {schedule?.assignedRouteName && (
                <p className="text-sm tabular-nums" style={{ color: 'var(--text-muted)' }}>
                  {totalStops} of {schedule.routeKindergartenCount} route kindergartens scheduled
                </p>
              )}
            </div>

            <div className="text-left sm:text-right tabular-nums">
              <div className="text-sm font-bold" style={{ color: 'var(--text-heading)' }}>
                {deliveredCount} / {totalStops} delivered ({progressPct}%)
              </div>
              <div className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                {remainingCrates} units remaining
              </div>
            </div>
          </div>

          <div className="w-full h-2.5 bg-[var(--surface-subtle)] rounded-full overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${progressPct}%`,
                backgroundColor: progressPct === 100 && totalStops > 0 ? 'var(--status-success)' : myColor
              }}
            />
          </div>
        </GlassPanel>

        {/* NEXT STOP SPOTLIGHT HERO CARD — Unmistakable top task for the driver */}
        {activeTab === 'route' && nextActiveStop && (
          <section
            aria-label="Next delivery stop"
            className="surface-card rounded-2xl border-2 border-[var(--accent-primary)] p-4 sm:p-5 space-y-4 animate-enter"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className="px-2.5 py-1 rounded-md text-white text-xs font-bold tabular-nums"
                  style={{ backgroundColor: myColor }}
                >
                  Next stop · #{nextActiveStop.sequenceOrder || 1}
                </span>
                {nextActiveStop.isDriverOverride && (
                  <Badge tone="warning">Sent to you today</Badge>
                )}
              </div>

              <div className="flex items-center gap-2 tabular-nums">
                <Badge tone="warning">
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                  By {nextActiveStop.deliveryTime || nextActiveStop.kindergarten.time || '—'}
                </Badge>
                <Badge tone="neutral">
                  <Package className="w-3.5 h-3.5" aria-hidden="true" />
                  {nextActiveStop.total} units
                </Badge>
              </div>
            </div>

            <div className="space-y-1.5">
              <h2
                className="text-xl font-bold leading-snug break-words"
                style={{ color: 'var(--text-heading)' }}
              >
                {nextActiveStop.kindergarten.name}
              </h2>
              <p
                className="text-base flex items-start gap-2 leading-snug break-words"
                style={{ color: 'var(--text-body-color)' }}
              >
                <MapPin
                  className="w-4 h-4 shrink-0 mt-1 text-[var(--text-muted)]"
                  aria-hidden="true"
                />
                <span>{nextActiveStop.kindergarten.address || 'Address not listed'}</span>
              </p>
              {nextActiveStop.kindergarten.contact && (
                <a
                  href={`tel:${nextActiveStop.kindergarten.contact}`}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--accent-primary-text)] hover:underline tabular-nums pt-0.5"
                >
                  <Phone className="w-4 h-4" aria-hidden="true" />
                  {nextActiveStop.kindergarten.contact}
                </a>
              )}
            </div>

            {/* Large Mobile Touch Controls — Clear Primary Completion CTA + Navigation/Call */}
            <div className="space-y-2.5 pt-1">
              <Button
                variant="primary"
                size="lg"
                fullWidth
                disabled={busyAssignmentId === nextActiveStop.id}
                loading={busyAssignmentId === nextActiveStop.id}
                onClick={() => handleToggleDelivered(nextActiveStop)}
                className="min-h-[52px]"
              >
                <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                <span>Mark stop delivered</span>
              </Button>

              <div className="grid grid-cols-1 xs:grid-cols-2 gap-2.5">
                {nextStopMapsHref && (
                  <a
                    href={nextStopMapsHref}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-secondary min-h-[48px] px-4 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2"
                  >
                    <Navigation
                      className="w-4 h-4 text-[var(--accent-primary-text)] shrink-0"
                      aria-hidden="true"
                    />
                    <span>Navigate (Maps)</span>
                    <ExternalLink className="w-3.5 h-3.5 opacity-70 shrink-0" aria-hidden="true" />
                  </a>
                )}

                {nextActiveStop.kindergarten.contact && (
                  <a
                    href={`tel:${nextActiveStop.kindergarten.contact}`}
                    className="btn-secondary min-h-[48px] px-4 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2"
                  >
                    <Phone
                      className="w-4 h-4 text-[var(--status-success-text)] shrink-0"
                      aria-hidden="true"
                    />
                    <span>Call kindergarten</span>
                  </a>
                )}
              </div>
            </div>
          </section>
        )}

        {/* Secondary Route Controls: Optimize Order + Map Toggle (quiet secondary styling — never truncated!) */}
        {activeTab === 'route' && (
          <div className="grid grid-cols-2 gap-2.5">
            <Button
              variant="secondary"
              size="md"
              onClick={handleOptimizeRoute}
              disabled={optimizing || myStops.length < 2}
              loading={optimizing}
              className="min-h-[46px]"
            >
              <Compass
                className={`w-4 h-4 shrink-0 ${optimizing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{optimizing ? 'Optimizing...' : 'Optimize order'}</span>
            </Button>

            <Button
              variant={showMap ? 'primary' : 'secondary'}
              size="md"
              onClick={() => setShowMap((s) => !s)}
              aria-pressed={showMap}
              className="min-h-[46px]"
            >
              <MapIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{showMap ? 'Hide map' : 'Show map'}</span>
            </Button>
          </div>
        )}

        {/* Responsive Split Grid when Map is open */}
        {activeTab === 'route' && (
          <div
            className={`grid grid-cols-1 gap-4 items-start ${
              showMap ? 'lg:grid-cols-12' : ''
            }`}
          >
            {showMap && (
              <div className="lg:col-span-5 lg:sticky lg:top-28 animate-enter">
                <GlassPanel
                  allowExpand
                  title={
                    schedule?.assignedRouteName
                      ? `Map · ${schedule.assignedRouteName}`
                      : 'Route Map'
                  }
                  subtitle="Your live GPS position is shared with Central Dispatch"
                  bodyClassName="p-3.5"
                >
                  <LogisticsMap
                    assignments={myStops}
                    drivers={drivers}
                    onToggleDelivered={handleToggleDelivered}
                    heightClass="h-[320px] sm:h-[380px] lg:h-[500px]"
                  />
                </GlassPanel>
              </div>
            )}

            <div className={showMap ? 'lg:col-span-7' : ''}>
              <GlassPanel
                title={`Daily Stops (${myStops.length})`}
                subtitle="Use Up/Down buttons or drag stops to adjust delivery order"
                bodyClassName="divide-y divide-[var(--border-subtle)]"
              >
                {loading ? (
                  <div
                    role="status"
                    className="p-8 text-center text-sm font-medium"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Loading your daily route...
                  </div>
                ) : !schedule?.hasImportedDeliveries ? (
                  <EmptyState
                    icon={<Calendar className="w-5 h-5" />}
                    title={`No delivery list imported for ${displayDate}`}
                    description={
                      schedule?.assignedRouteName
                        ? `You are assigned to route "${schedule.assignedRouteName}". Your stops will appear automatically once Dispatch imports the daily kitchen PDF.`
                        : `Dispatch has not imported a delivery list for ${displayDate} yet.`
                    }
                  />
                ) : !schedule.assignedRouteId && myStops.length === 0 ? (
                  <EmptyState
                    icon={<RouteIcon className="w-5 h-5" />}
                    title={`No route assigned for ${displayDate}`}
                    description="Dispatch has not assigned a delivery route to you for this date. Check back once your route is assigned."
                  />
                ) : myStops.length === 0 ? (
                  <EmptyState
                    icon={<CheckCircle2 className="w-5 h-5 text-[var(--status-success-text)]" />}
                    title="No deliveries scheduled on your route"
                    description={`Route "${schedule.assignedRouteName}" has ${schedule.routeKindergartenCount} kindergartens, and none appear on the imported list for ${displayDate}.`}
                  />
                ) : (
                  myStops.map((stop, idx) => {
                    const k = stop.kindergarten;
                    const isDraggingThis = draggedStopId === stop.id;
                    const isDropTargetThis = dragOverStopId === stop.id;
                    const mapsHref = buildMapsHref(k);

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
                          if (dragOverStopId !== stop.id) setDragOverStopId(stop.id);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          handleDropReorderStop(stop.id);
                        }}
                        className={`p-4 draggable-item space-y-3 transition-colors ${
                          isDraggingThis ? 'is-dragging' : ''
                        } ${isDropTargetThis ? 'drop-zone-active' : ''} ${
                          stop.isDelivered
                            ? 'bg-[var(--status-success-soft)] border-l-4 border-l-[var(--status-success)]'
                            : 'hover:bg-[var(--surface-hover)]/35'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="flex items-start gap-3 min-w-0 flex-1">
                            <div
                              className="mt-2 shrink-0 hidden sm:block cursor-grab"
                              style={{ color: 'var(--text-muted)' }}
                              title="Drag to reorder stop"
                            >
                              <GripVertical className="w-4 h-4" aria-hidden="true" />
                            </div>

                            <div
                              className="w-9 h-9 rounded-xl flex items-center justify-center font-bold text-sm shrink-0 text-white tabular-nums"
                              style={{
                                backgroundColor: stop.isDelivered ? '#047857' : myColor
                              }}
                            >
                              {stop.isDelivered ? '✓' : `#${stop.sequenceOrder || idx + 1}`}
                            </div>

                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h3
                                  className={`font-bold text-base leading-snug break-words ${
                                    stop.isDelivered ? 'line-through opacity-75' : ''
                                  }`}
                                  style={{ color: 'var(--text-heading)' }}
                                >
                                  {k.name}
                                </h3>
                                {stop.isDelivered ? (
                                  <Badge tone="success">Delivered</Badge>
                                ) : (
                                  <Badge tone="neutral">Pending</Badge>
                                )}
                              </div>

                              <p
                                className="text-sm leading-snug break-words"
                                style={{ color: 'var(--text-body-color)' }}
                              >
                                {k.address || 'Address not listed'}
                              </p>

                              {k.contact && (
                                <a
                                  href={`tel:${k.contact}`}
                                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--accent-primary-text)] hover:underline tabular-nums"
                                >
                                  <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                                  {k.contact}
                                </a>
                              )}
                            </div>
                          </div>

                          {/* Accessible Touch-Friendly Reorder Buttons */}
                          <div className="flex flex-col sm:flex-row items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleMoveStop(idx, -1)}
                              disabled={idx === 0}
                              aria-label={`Move ${k.name} earlier`}
                              className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg surface-elevated border border-[var(--border-strong)] hover:bg-[var(--surface-hover)] disabled:opacity-35 cursor-pointer"
                            >
                              <ArrowUp className="w-4 h-4" style={{ color: 'var(--text-heading)' }} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveStop(idx, 1)}
                              disabled={idx === myStops.length - 1}
                              aria-label={`Move ${k.name} later`}
                              className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg surface-elevated border border-[var(--border-strong)] hover:bg-[var(--surface-hover)] disabled:opacity-35 cursor-pointer"
                            >
                              <ArrowDown className="w-4 h-4" style={{ color: 'var(--text-heading)' }} />
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 tabular-nums">
                          <Badge tone="warning">
                            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                            By {stop.deliveryTime || k.time || '—'}
                          </Badge>
                          <Badge tone="neutral">
                            <Package className="w-3.5 h-3.5" aria-hidden="true" />
                            {stop.total} units
                          </Badge>
                          {stop.isDriverOverride && (
                            <Badge tone="info">
                              Sent to you today{stop.routeName ? ` (${stop.routeName})` : ''}
                            </Badge>
                          )}
                          {!k.hasCoordinates && <Badge tone="neutral">No coordinates</Badge>}
                        </div>

                        <div className="pt-2 border-t border-[var(--border-subtle)] grid grid-cols-1 xs:grid-cols-2 gap-2">
                          {mapsHref && (
                            <a
                              href={mapsHref}
                              target="_blank"
                              rel="noreferrer"
                              className="btn-secondary min-h-[46px] px-4 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2"
                            >
                              <Navigation
                                className="w-4 h-4 text-[var(--accent-primary-text)] shrink-0"
                                aria-hidden="true"
                              />
                              <span>Navigate</span>
                              <ExternalLink className="w-3.5 h-3.5 opacity-70 shrink-0" aria-hidden="true" />
                            </a>
                          )}

                          <Button
                            variant={stop.isDelivered ? 'secondary' : 'primary'}
                            size="md"
                            disabled={busyAssignmentId === stop.id}
                            loading={busyAssignmentId === stop.id}
                            onClick={() => handleToggleDelivered(stop)}
                            className={`min-h-[46px] ${!mapsHref ? 'xs:col-span-2' : ''}`}
                          >
                            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span>{stop.isDelivered ? 'Delivered (Undo)' : 'Mark delivered'}</span>
                          </Button>
                        </div>
                      </div>
                    );
                  })
                )}
              </GlassPanel>
            </div>
          </div>
        )}

        {/* TAB 2: VEHICLES FLEET */}
        {activeTab === 'cars' && (
          <GlassPanel
            title={`Fleet Vehicles (${cars.length})`}
            subtitle="Claim or release a vehicle for your shift · Multiple drivers can share the same vehicle"
            bodyClassName="divide-y divide-[var(--border-subtle)]"
          >
            {cars.length === 0 ? (
              <EmptyState
                icon={<CarFront className="w-5 h-5" />}
                title="No vehicles registered"
                description="Ask Dispatch to add fleet vehicles."
              />
            ) : (
              cars.map((c) => {
                const carDrivers = c.drivers || [];
                const isTakenByMe = carDrivers.some((d) => d.id === user?.id);

                return (
                  <div
                    key={c.id}
                    className={`p-4 space-y-3 transition-colors ${
                      isTakenByMe
                        ? 'bg-[var(--accent-primary-soft)] border-l-4 border-l-[var(--accent-primary)]'
                        : ''
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-11 h-11 rounded-xl surface-subtle border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
                          <CarFront
                            className="w-5 h-5 text-[var(--accent-primary-text)]"
                            aria-hidden="true"
                          />
                        </div>
                        <div className="min-w-0 space-y-1">
                          <div
                            className="font-bold text-base break-words"
                            style={{ color: 'var(--text-heading)' }}
                          >
                            {c.name}
                          </div>
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-md surface-subtle border border-[var(--border-strong)] font-mono text-xs font-bold tracking-wider text-[var(--text-heading)]">
                            {c.numberPlate || '—'}
                          </span>
                        </div>
                      </div>

                      <div className="shrink-0 w-full sm:w-auto">
                        {isTakenByMe ? (
                          <Button
                            variant="danger"
                            size="md"
                            fullWidth
                            loading={busyCarId === c.id}
                            onClick={() => handleDropCar(c)}
                            className="min-h-[46px]"
                          >
                            <UserMinus className="w-4 h-4" aria-hidden="true" />
                            Release vehicle
                          </Button>
                        ) : (
                          <Button
                            variant="primary"
                            size="md"
                            fullWidth
                            loading={busyCarId === c.id}
                            onClick={() => handleTakeCar(c)}
                            className="min-h-[46px]"
                          >
                            <UserCheck className="w-4 h-4" aria-hidden="true" />
                            Take vehicle
                          </Button>
                        )}
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-[var(--border-subtle)] flex flex-wrap items-center gap-2">
                      <span
                        className="text-xs font-semibold"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        Active drivers:
                      </span>
                      {carDrivers.length === 0 ? (
                        <span className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                          Available
                        </span>
                      ) : (
                        carDrivers.map((d) => (
                          <span
                            key={d.id}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold text-white"
                            style={{ backgroundColor: d.color || '#2563EB' }}
                          >
                            <span>{d.name}</span>
                            {d.id === user?.id && <span className="opacity-90">(You)</span>}
                          </span>
                        ))
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </GlassPanel>
        )}
      </main>

      {/* Mobile Bottom Navigation Bar (< lg) — Solid, crisp, non-overlapping */}
      <nav
        aria-label="Driver navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 surface-header border-t border-[var(--border-subtle)] px-3 pt-2 pb-safe"
      >
        <div className="max-w-md mx-auto grid grid-cols-2 gap-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => setActiveTab(item.id)}
                className={`min-h-[50px] flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-sm font-semibold cursor-pointer tabular-nums ${
                  isActive
                    ? 'btn-primary'
                    : 'btn-secondary'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  {item.label} ({item.count})
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
