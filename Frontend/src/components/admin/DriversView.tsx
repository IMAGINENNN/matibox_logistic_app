import React from 'react';
import { Edit3, Phone, Radio, Trash2, Truck, Users } from 'lucide-react';
import { DeliveryAssignment, Driver } from '../../types';
import { GlassPanel } from '../GlassPanel';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { EmptyState } from '../ui/EmptyState';

// Distinct driver route identification palette — deliberately avoids error red and warning amber
export const DRIVER_COLOR_SWATCHES = [
  '#2563EB',
  '#7C3AED',
  '#0D9488',
  '#DB2777',
  '#0284C7',
  '#4F46E5',
  '#059669',
  '#9333EA'
];

interface DriversViewProps {
  drivers: Driver[];
  assignments: DeliveryAssignment[];
  onChangeColor: (driverId: string, color: string) => void;
  onEdit: (driver: Driver) => void;
  onDelete: (driver: Driver) => void;
  onCreate: () => void;
}

export const DriversView: React.FC<DriversViewProps> = ({
  drivers,
  assignments,
  onChangeColor,
  onEdit,
  onDelete,
  onCreate
}) => {
  return (
    <GlassPanel
      title={`Delivery Drivers (${drivers.length})`}
      subtitle="Manage driver accounts, distinct map route colors, live GPS status, and delivery progress"
      bodyClassName="p-0"
    >
      {drivers.length === 0 ? (
        <EmptyState
          icon={<Users className="w-5 h-5" />}
          title="No drivers found"
          description="Create a driver account so they can sign in, share live GPS, and complete daily routes."
          action={
            <Button variant="primary" size="sm" onClick={onCreate}>
              Add driver
            </Button>
          }
        />
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden lg:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr
                  className="border-b border-[var(--border-subtle)] text-[13px] font-semibold surface-elevated"
                  style={{ color: 'var(--text-body-color)' }}
                >
                  <th className="py-3 px-4">Driver &amp; Status</th>
                  <th className="py-3 px-4">Map Route Color</th>
                  <th className="py-3 px-4">Contact</th>
                  <th className="py-3 px-4">Vehicle</th>
                  <th className="py-3 px-4 whitespace-nowrap">Daily Progress</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] text-sm">
                {drivers.map((drv) => {
                  const drvStops = assignments.filter((a) => a.driverId === drv.id);
                  const drvDone = drvStops.filter((a) => a.isDelivered).length;
                  const drvColor = drv.color || '#2563EB';

                  return (
                    <tr key={drv.id} className="hover:bg-[var(--surface-hover)]/40 transition-colors">
                      <td className="py-3.5 px-4 align-top">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className="w-3 h-3 rounded-full shrink-0"
                            style={{ backgroundColor: drvColor }}
                            aria-hidden="true"
                          />
                          <span className="font-semibold" style={{ color: 'var(--text-heading)' }}>
                            {drv.name}
                          </span>
                          {drv.isOnline ? (
                            <Badge tone="success" dot pulse>
                              Live GPS
                            </Badge>
                          ) : (
                            <Badge tone="neutral">Offline</Badge>
                          )}
                        </div>
                        {drv.isOnline && drv.lastLatitude != null && drv.lastLongitude != null && (
                          <div className="text-xs text-[var(--status-success-text)] mt-1 tabular-nums">
                            {drv.lastLatitude.toFixed(4)}, {drv.lastLongitude.toFixed(4)}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 align-top">
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <label className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg surface-elevated border border-[var(--border-strong)] cursor-pointer">
                            <input
                              type="color"
                              aria-label={`Custom route color for ${drv.name}`}
                              value={drvColor}
                              onChange={(e) => onChangeColor(drv.id, e.target.value)}
                              className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent"
                            />
                            <span
                              className="text-xs font-mono font-semibold"
                              style={{ color: 'var(--text-heading)' }}
                            >
                              {drvColor.toUpperCase()}
                            </span>
                          </label>
                          <div className="flex items-center gap-1.5">
                            {DRIVER_COLOR_SWATCHES.slice(0, 5).map((sw) => (
                              <button
                                key={sw}
                                type="button"
                                aria-label={`Set ${drv.name} color to ${sw}`}
                                aria-pressed={drvColor.toLowerCase() === sw.toLowerCase()}
                                onClick={() => onChangeColor(drv.id, sw)}
                                className={`w-5 h-5 rounded-full border cursor-pointer transition ${
                                  drvColor.toLowerCase() === sw.toLowerCase()
                                    ? 'border-white ring-2 ring-[var(--accent-primary)] scale-110'
                                    : 'border-black/20 opacity-85 hover:opacity-100'
                                }`}
                                style={{ backgroundColor: sw }}
                              />
                            ))}
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 align-top">
                        <div className="text-sm" style={{ color: 'var(--text-body-color)' }}>
                          {drv.email}
                        </div>
                        {drv.contact && (
                          <a
                            href={`tel:${drv.contact}`}
                            className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--accent-primary-text)] hover:underline mt-0.5 tabular-nums"
                          >
                            <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                            {drv.contact}
                          </a>
                        )}
                      </td>
                      <td className="py-3.5 px-4 align-top">
                        <Badge tone="neutral">
                          <Truck className="w-3.5 h-3.5 shrink-0" style={{ color: drvColor }} aria-hidden="true" />
                          <span>{drv.car || 'Unassigned vehicle'}</span>
                        </Badge>
                      </td>
                      <td
                        className="py-3.5 px-4 align-top text-sm font-semibold tabular-nums whitespace-nowrap"
                        style={{ color: 'var(--text-heading)' }}
                      >
                        {drvDone} / {drvStops.length} delivered
                      </td>
                      <td className="py-3.5 px-4 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <Button variant="secondary" size="xs" onClick={() => onEdit(drv)}>
                            <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                            Edit
                          </Button>
                          <Button variant="danger" size="xs" onClick={() => onDelete(drv)}>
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

          {/* Mobile/Tablet Cards (< lg) */}
          <div className="lg:hidden divide-y divide-[var(--border-subtle)]">
            {drivers.map((drv) => {
              const drvStops = assignments.filter((a) => a.driverId === drv.id);
              const drvDone = drvStops.filter((a) => a.isDelivered).length;
              const drvColor = drv.color || '#2563EB';

              return (
                <div key={drv.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className="w-3 h-3 rounded-full shrink-0"
                          style={{ backgroundColor: drvColor }}
                          aria-hidden="true"
                        />
                        <h3 className="text-base font-bold" style={{ color: 'var(--text-heading)' }}>
                          {drv.name}
                        </h3>
                        {drv.isOnline ? (
                          <Badge tone="success" dot pulse>
                            <Radio className="w-3 h-3" aria-hidden="true" />
                            Live GPS
                          </Badge>
                        ) : (
                          <Badge tone="neutral">Offline</Badge>
                        )}
                      </div>
                      <p className="text-sm mt-0.5 break-all" style={{ color: 'var(--text-muted)' }}>
                        {drv.email}
                      </p>
                      {drv.contact && (
                        <a
                          href={`tel:${drv.contact}`}
                          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--accent-primary-text)] hover:underline mt-0.5 tabular-nums"
                        >
                          <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                          {drv.contact}
                        </a>
                      )}
                    </div>
                    <span
                      className="text-sm font-bold tabular-nums shrink-0"
                      style={{ color: 'var(--text-heading)' }}
                    >
                      {drvDone}/{drvStops.length} done
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-2 text-xs font-semibold surface-elevated border border-[var(--border-strong)] rounded-lg px-2.5 py-1.5 cursor-pointer">
                        <input
                          type="color"
                          aria-label={`Route color for ${drv.name}`}
                          value={drvColor}
                          onChange={(e) => onChangeColor(drv.id, e.target.value)}
                          className="w-4 h-4 rounded cursor-pointer border-0 bg-transparent"
                        />
                        <span style={{ color: 'var(--text-heading)' }}>Route color</span>
                      </label>
                      <Badge tone="neutral">
                        <Truck className="w-3.5 h-3.5 shrink-0" style={{ color: drvColor }} aria-hidden="true" />
                        <span>{drv.car || 'No vehicle'}</span>
                      </Badge>
                    </div>

                    <div className="flex items-center gap-2">
                      <Button variant="secondary" size="xs" onClick={() => onEdit(drv)}>
                        <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                        Edit
                      </Button>
                      <Button
                        variant="danger"
                        size="xs"
                        aria-label={`Delete ${drv.name}`}
                        onClick={() => onDelete(drv)}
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
  );
};
