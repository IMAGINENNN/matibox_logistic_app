import React, { useEffect, useState } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from 'react-leaflet';
import L from 'leaflet';
import { DeliveryAssignment, Driver } from '../types';
import { buildMapsHref, formatDisplayDate } from '../utils/date';
import { useGlassTheme } from '../context/ThemeContext';
import {
  ExternalLink,
  CheckCircle2,
  Clock,
  Package,
  Phone,
  User,
  Truck,
  Radio,
  LocateFixed,
  Layers,
  Route as RouteIcon,
  AlertTriangle,
  ArrowRightLeft
} from 'lucide-react';

// Matibox Central Dispatch Hub coordinates — Maridalsveien 300, 0872 Oslo
const OSLO_KITCHEN: [number, number] = [59.953677, 10.760444];

const FALLBACK_COLORS = ['#2563EB', '#7C3AED', '#0D9488', '#DB2777', '#0284C7', '#4F46E5'];

function createPinIcon(assignment: DeliveryAssignment, driverColor?: string | null) {
  const resolvedDriverColor = driverColor || assignment.driverColor || '#2563EB';

  let bgStyle = '#B91C1C'; // No route (danger red)
  let ringColor = '#7F1D1D';
  let textColor = '#FFFFFF';
  let label = '!';

  if (assignment.isDelivered) {
    bgStyle = '#047857';
    ringColor = assignment.driverId ? resolvedDriverColor : '#064E3B';
    textColor = '#FFFFFF';
    label = '✓';
  } else if (assignment.assignmentStatus === 'Assigned' && assignment.driverId) {
    bgStyle = resolvedDriverColor;
    ringColor = resolvedDriverColor;
    textColor = '#FFFFFF';
    label = assignment.sequenceOrder > 0 ? String(assignment.sequenceOrder) : '•';
  } else if (assignment.assignmentStatus === 'RouteWithoutDriver') {
    bgStyle = '#B45309'; // Consistent warning amber
    ringColor = '#78350F';
    textColor = '#FFFFFF';
    label = 'R';
  }

  const html = `
    <div style="
      display:flex;
      align-items:center;
      justify-content:center;
      width:32px;
      height:32px;
      border-radius:9999px;
      background:${bgStyle};
      border:2.5px solid #FFFFFF;
      box-shadow:0 3px 10px rgba(0,0,0,0.34), 0 0 0 2px ${ringColor};
      color:${textColor};
      font-family:-apple-system, BlinkMacSystemFont, sans-serif;
      font-weight:700;
      font-size:12px;
    ">
      ${label}
    </div>
  `;

  return L.divIcon({
    className: 'custom-pin-icon',
    html,
    iconSize: [32, 32],
    iconAnchor: [16, 16],
    popupAnchor: [0, -16]
  });
}

function createLiveDriverIcon(driver: Driver) {
  const color = driver.color || '#2563EB';
  const shortName = driver.name.split(' ')[0];

  const html = `
    <div style="position:relative; display:flex; flex-direction:column; align-items:center; width:78px; height:58px;">
      <div style="position:relative; width:36px; height:36px; display:flex; align-items:center; justify-content:center;">
        <div class="driver-gps-pulse" style="
          position:absolute;
          inset:0;
          border-radius:9999px;
          background:${color};
        "></div>
        <div style="
          position:relative;
          z-index:2;
          display:flex;
          align-items:center;
          justify-content:center;
          width:32px;
          height:32px;
          border-radius:9999px;
          background:${color};
          border:2.5px solid #FFFFFF;
          box-shadow:0 4px 12px rgba(0,0,0,0.42);
          color:#FFFFFF;
          font-size:14px;
        ">
          🚚
        </div>
      </div>
      <div style="
        margin-top:2px;
        padding:2px 8px;
        border-radius:9999px;
        background:#111827;
        border:1.5px solid ${color};
        color:#FFFFFF;
        font-family:-apple-system, BlinkMacSystemFont, sans-serif;
        font-weight:700;
        font-size:11px;
        white-space:nowrap;
        box-shadow:0 2px 6px rgba(0,0,0,0.38);
      ">
        ● ${shortName}
      </div>
    </div>
  `;

  return L.divIcon({
    className: 'custom-pin-icon',
    html,
    iconSize: [78, 58],
    iconAnchor: [39, 24],
    popupAnchor: [0, -24]
  });
}

const kitchenIcon = L.divIcon({
  className: 'custom-pin-icon',
  html: `
    <div style="
      display:flex;
      align-items:center;
      justify-content:center;
      width:36px;
      height:36px;
      border-radius:9999px;
      background:#111827;
      border:2.5px solid #FFFFFF;
      box-shadow:0 4px 12px rgba(0,0,0,0.4), 0 0 0 2px #E97905;
      color:#FFFFFF;
      font-family:'Montserrat', sans-serif;
      font-weight:800;
      font-size:11px;
      letter-spacing:-0.3px;
    ">
      HQ
    </div>
  `,
  iconSize: [36, 36],
  iconAnchor: [18, 18],
  popupAnchor: [0, -18]
});

const MapFitController: React.FC<{
  fitSignal: number;
  points: [number, number][];
}> = ({ fitSignal, points }) => {
  const map = useMap();

  useEffect(() => {
    if (fitSignal === 0) return;
    if (points.length === 0) {
      map.setView(OSLO_KITCHEN, 10, { animate: true });
      return;
    }
    const bounds = L.latLngBounds([OSLO_KITCHEN, ...points]);
    map.fitBounds(bounds, { padding: [40, 40], maxZoom: 13, animate: true });
  }, [fitSignal, points, map]);

  return null;
};

interface LogisticsMapProps {
  assignments: DeliveryAssignment[];
  drivers?: Driver[];
  onToggleDelivered?: (assignment: DeliveryAssignment) => void;
  onAssignRoute?: (assignment: DeliveryAssignment) => void;
  onSendToDriver?: (assignment: DeliveryAssignment) => void;
  heightClass?: string;
}

export const LogisticsMap: React.FC<LogisticsMapProps> = ({
  assignments,
  drivers = [],
  onToggleDelivered,
  onAssignRoute,
  onSendToDriver,
  heightClass = 'h-[480px] sm:h-[540px]'
}) => {
  const { theme } = useGlassTheme();
  const [fitSignal, setFitSignal] = useState(0);
  const [mapStyleOverride, setMapStyleOverride] = useState<'street' | 'dark' | null>(null);

  // Sync default tile style with app theme while allowing explicit manual toggle
  const effectiveMapStyle: 'street' | 'dark' =
    mapStyleOverride ?? (theme === 'dark' ? 'dark' : 'street');

  useEffect(() => {
    setMapStyleOverride(null);
  }, [theme]);

  const getDriverColor = (driverId?: string | null, fallbackIdx = 0): string => {
    if (!driverId) return '#2563EB';
    const found = drivers.find((d) => d.id === driverId);
    if (found?.color) return found.color;
    return FALLBACK_COLORS[fallbackIdx % FALLBACK_COLORS.length];
  };

  // Only plot stops that have real coordinates (never invent coordinates)
  const mappableAssignments = assignments.filter(
    (a) =>
      typeof a.kindergarten.latitude === 'number' &&
      typeof a.kindergarten.longitude === 'number'
  );
  const unmappedCount = assignments.length - mappableAssignments.length;

  const driverIds = Array.from(
    new Set(mappableAssignments.filter((a) => a.driverId).map((a) => a.driverId as string))
  );

  const onlineDriversWithGps = drivers.filter(
    (d) =>
      d.isOnline &&
      typeof d.lastLatitude === 'number' &&
      typeof d.lastLongitude === 'number'
  );

  const allPoints: [number, number][] = [
    ...mappableAssignments.map((a): [number, number] => [
      a.kindergarten.latitude as number,
      a.kindergarten.longitude as number
    ]),
    ...onlineDriversWithGps.map((d): [number, number] => [
      d.lastLatitude as number,
      d.lastLongitude as number
    ])
  ];

  const tileUrl = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
  const tileAttribution =
    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

  return (
    <div className="space-y-2.5">
      <div
        className={`relative w-full ${heightClass} rounded-xl overflow-hidden border border-[var(--border-subtle)] ${
          effectiveMapStyle === 'dark' ? 'map-tiles-dark' : ''
        }`}
      >
        <MapContainer
          center={OSLO_KITCHEN}
          zoom={10}
          scrollWheelZoom={true}
          className="w-full h-full"
        >
          <TileLayer attribution={tileAttribution} url={tileUrl} />
          <MapFitController fitSignal={fitSignal} points={allPoints} />

          {/* Central Dispatch Hub Marker */}
          <Marker position={OSLO_KITCHEN} icon={kitchenIcon}>
            <Popup>
              <div className="p-1 space-y-1">
                <span className="inline-block px-2 py-0.5 rounded-md text-xs font-bold bg-[#111827] text-white">
                  MATiBOX HQ
                </span>
                <p className="font-bold text-slate-900 text-sm">Matibox Central Kitchen</p>
                <p className="text-xs font-medium text-slate-700">Maridalsveien 300, 0872 Oslo</p>
              </div>
            </Popup>
          </Marker>

          {/* Driver Route Polylines */}
          {driverIds.map((dId, idx) => {
            const orderedStops = mappableAssignments
              .filter((a) => a.driverId === dId)
              .sort((a, b) => a.sequenceOrder - b.sequenceOrder);

            if (orderedStops.length === 0) return null;

            const driverObj = drivers.find((d) => d.id === dId);
            const startPoint: [number, number] =
              driverObj?.isOnline &&
              typeof driverObj.lastLatitude === 'number' &&
              typeof driverObj.lastLongitude === 'number'
                ? [driverObj.lastLatitude, driverObj.lastLongitude]
                : OSLO_KITCHEN;

            const positions: [number, number][] = [
              startPoint,
              ...orderedStops.map((s): [number, number] => [
                s.kindergarten.latitude as number,
                s.kindergarten.longitude as number
              ])
            ];

            const routeColor =
              driverObj?.color ||
              orderedStops[0]?.driverColor ||
              getDriverColor(dId, idx);

            return (
              <Polyline
                key={dId}
                positions={positions}
                pathOptions={{
                  color: routeColor,
                  weight: 3.5,
                  dashArray: '7 6',
                  opacity: 0.9
                }}
              />
            );
          })}

          {/* Live Online Driver GPS Markers */}
          {onlineDriversWithGps.map((drv) => {
            const drvStops = assignments.filter((a) => a.driverId === drv.id);
            const drvDone = drvStops.filter((a) => a.isDelivered).length;
            return (
              <Marker
                key={`live_drv_${drv.id}`}
                position={[drv.lastLatitude as number, drv.lastLongitude as number]}
                icon={createLiveDriverIcon(drv)}
                zIndexOffset={900}
              >
                <Popup>
                  <div className="min-w-[220px] space-y-2 py-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-3 h-3 rounded-full shrink-0 border border-white shadow"
                          style={{ backgroundColor: drv.color || '#2563EB' }}
                        />
                        <span className="font-bold text-slate-900 text-sm">{drv.name}</span>
                      </div>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-300 text-xs font-bold">
                        <Radio className="w-3 h-3 animate-pulse" />
                        Live
                      </span>
                    </div>

                    <div className="text-xs text-slate-700 space-y-1">
                      <div className="flex items-center gap-1.5 font-medium">
                        <Truck className="w-3.5 h-3.5 text-slate-600" />
                        <span>{drv.car || 'Unassigned vehicle'}</span>
                      </div>
                      {drv.contact && (
                        <a
                          href={`tel:${drv.contact}`}
                          className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline tabular-nums"
                        >
                          <Phone className="w-3 h-3" />
                          {drv.contact}
                        </a>
                      )}
                      <div className="text-xs text-slate-600 tabular-nums">
                        {drv.lastLatitude?.toFixed(5)}, {drv.lastLongitude?.toFixed(5)}
                      </div>
                    </div>

                    <div className="pt-1.5 border-t border-slate-200 flex items-center justify-between text-xs font-bold text-slate-900 tabular-nums">
                      <span>Route progress</span>
                      <span>
                        {drvDone} / {drvStops.length} delivered
                      </span>
                    </div>
                  </div>
                </Popup>
              </Marker>
            );
          })}

          {/* Kindergarten Delivery Markers */}
          {mappableAssignments.map((a) => {
            const k = a.kindergarten;
            const assignedDriver = drivers.find((d) => d.id === a.driverId);
            const pinColor = assignedDriver?.color || a.driverColor || '#2563EB';
            const mapsHref = buildMapsHref(k);

            return (
              <Marker
                key={a.id}
                position={[k.latitude as number, k.longitude as number]}
                icon={createPinIcon(a, pinColor)}
              >
                <Popup>
                  <div className="min-w-[240px] space-y-2.5 py-1">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="font-bold text-slate-900 text-sm leading-snug">{k.name}</h4>
                        {k.contact && (
                          <a
                            href={`tel:${k.contact}`}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline mt-0.5 tabular-nums"
                          >
                            <Phone className="w-3 h-3" /> {k.contact}
                          </a>
                        )}
                      </div>
                      {a.sequenceOrder > 0 && (
                        <span
                          className="px-2 py-0.5 text-xs font-bold rounded-md text-white tabular-nums shrink-0"
                          style={{ backgroundColor: pinColor }}
                        >
                          #{a.sequenceOrder}
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-slate-700 leading-snug">{k.address}</p>

                    <div className="flex flex-wrap gap-1.5 text-xs tabular-nums">
                      <span className="inline-flex items-center gap-1 bg-amber-50 text-amber-900 border border-amber-300 px-2 py-0.5 rounded-md font-semibold">
                        <Clock className="w-3 h-3 text-amber-800" />
                        By {a.deliveryTime || k.time || '—'}
                      </span>
                      <span className="inline-flex items-center gap-1 bg-slate-100 text-slate-800 border border-slate-300 px-2 py-0.5 rounded-md font-semibold">
                        <Package className="w-3 h-3 text-slate-600" />
                        {a.total} units
                      </span>
                    </div>

                    <div className="pt-1.5 border-t border-slate-200 text-xs space-y-1">
                      {a.assignmentStatus === 'NoRoute' && (
                        <div className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-red-50 text-red-800 border border-red-300 font-bold">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          No route assigned
                        </div>
                      )}

                      {a.assignmentStatus === 'RouteWithoutDriver' && (
                        <div className="space-y-1">
                          <div className="inline-flex items-center gap-1 font-semibold text-slate-800">
                            <RouteIcon className="w-3.5 h-3.5 text-blue-700" />
                            Route: {a.routeName}
                          </div>
                          <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-900 border border-amber-300 font-semibold">
                            Route has no driver ({formatDisplayDate(a.deliveryDate)})
                          </div>
                        </div>
                      )}

                      {a.assignmentStatus === 'Assigned' && (
                        <div className="space-y-1">
                          {a.routeName ? (
                            <div className="inline-flex items-center gap-1 font-semibold text-slate-700">
                              <RouteIcon className="w-3.5 h-3.5 text-blue-700" />
                              Route: {a.routeName}
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1 text-red-800 font-semibold">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              No route assigned
                            </div>
                          )}
                          <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                            <span
                              className="w-2.5 h-2.5 rounded-full inline-block"
                              style={{ backgroundColor: pinColor }}
                            />
                            <User className="w-3.5 h-3.5" />
                            <span>{a.driverName}</span>
                          </div>
                          {a.isDriverOverride && (
                            <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-900 border border-amber-300 font-semibold">
                              <ArrowRightLeft className="w-3 h-3" />
                              Today only · resets next day
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Dispatcher Actions directly in the Map Card */}
                    {(onAssignRoute || onSendToDriver) && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-slate-200">
                        {onAssignRoute && (
                          <button
                            type="button"
                            onClick={() => onAssignRoute(a)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer transition"
                          >
                            <RouteIcon className="w-3.5 h-3.5" />
                            {a.routeId ? 'Change route' : 'Assign route'}
                          </button>
                        )}
                        {onSendToDriver && (
                          <button
                            type="button"
                            onClick={() => onSendToDriver(a)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold cursor-pointer transition"
                          >
                            <ArrowRightLeft className="w-3.5 h-3.5" />
                            Send to driver
                          </button>
                        )}
                      </div>
                    )}

                    <div className="flex items-center gap-2 pt-1">
                      {mapsHref && (
                        <a
                          href={mapsHref}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-900 border border-slate-300 text-xs font-semibold transition"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          Open maps
                        </a>
                      )}

                      {a.driverId && onToggleDelivered && (
                        <button
                          type="button"
                          onClick={() => onToggleDelivered(a)}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition ${
                            a.isDelivered
                              ? 'bg-emerald-50 text-emerald-900 border border-emerald-400'
                              : 'bg-emerald-700 hover:bg-emerald-800 text-white'
                          }`}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {a.isDelivered ? 'Delivered' : 'Mark delivered'}
                        </button>
                      )}
                    </div>
                  </div>
                </Popup>
              </Marker>
            );
          })}
        </MapContainer>

        {/* Top-Right Floating Map Controls */}
        <div className="absolute top-3 right-3 z-[400] flex items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              setMapStyleOverride(effectiveMapStyle === 'street' ? 'dark' : 'street')
            }
            title="Switch map tile style"
            className="surface-floating px-2.5 py-1.5 min-h-[34px] rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[var(--surface-hover)] transition cursor-pointer"
            style={{ color: 'var(--text-heading)' }}
          >
            <Layers className="w-3.5 h-3.5 text-[var(--accent-primary-text)]" aria-hidden="true" />
            <span>{effectiveMapStyle === 'dark' ? 'Street map' : 'Dark map'}</span>
          </button>

          <button
            type="button"
            onClick={() => setFitSignal((n) => n + 1)}
            title="Fit all stops in view"
            className="surface-floating px-2.5 py-1.5 min-h-[34px] rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[var(--surface-hover)] transition cursor-pointer"
            style={{ color: 'var(--text-heading)' }}
          >
            <LocateFixed
              className="w-3.5 h-3.5 text-[var(--accent-primary-text)]"
              aria-hidden="true"
            />
            <span className="hidden sm:inline">Fit all</span>
          </button>
        </div>
      </div>

      {/* Clean Below-Map Legend & Unmapped Coordinates Notice (never obscures map pins or zoom controls) */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs font-semibold">
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5">
          <span className="inline-flex items-center gap-1.5" style={{ color: 'var(--text-body-color)' }}>
            <span className="w-2.5 h-2.5 rounded-full bg-[#B91C1C] inline-block" aria-hidden="true" />
            No route
          </span>
          <span className="inline-flex items-center gap-1.5" style={{ color: 'var(--text-body-color)' }}>
            <span className="w-2.5 h-2.5 rounded-full bg-[#B45309] inline-block" aria-hidden="true" />
            Route (no driver)
          </span>
          {drivers.map((drv) => (
            <span
              key={drv.id}
              className="inline-flex items-center gap-1.5"
              style={{ color: 'var(--text-body-color)' }}
            >
              <span
                className="w-2.5 h-2.5 rounded-full inline-block"
                style={{ backgroundColor: drv.color || '#2563EB' }}
                aria-hidden="true"
              />
              <span>{drv.name.split(' ')[0]}</span>
              {drv.isOnline && (
                <span
                  className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"
                  title={`${drv.name} live GPS active`}
                />
              )}
            </span>
          ))}
          <span className="inline-flex items-center gap-1.5" style={{ color: 'var(--text-body-color)' }}>
            <span className="w-2.5 h-2.5 rounded-full bg-[#047857] inline-block" aria-hidden="true" />
            Delivered
          </span>
        </div>

        {unmappedCount > 0 && (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[var(--status-warning-soft)] border border-[var(--status-warning-border)] text-[var(--status-warning-text)] tabular-nums">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>
              {unmappedCount} stop{unmappedCount === 1 ? '' : 's'} without coordinates (shown in list)
            </span>
          </span>
        )}
      </div>
    </div>
  );
};
