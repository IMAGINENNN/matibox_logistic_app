import React, { useEffect, useState } from 'react';
import { AlertCircle, Eye, EyeOff } from 'lucide-react';
import {
  Car,
  Dispatcher,
  Driver,
  Kindergarten,
  SaveCarPayload,
  SaveKindergartenPayload
} from '../../types';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';

interface AdminModalsProps {
  saving: boolean;
  modalError: string | null;
  onClearModalError: () => void;

  // Kindergarten modal
  kgModalOpen: boolean;
  onCloseKgModal: () => void;
  editingKg: Kindergarten | null;
  kgForm: SaveKindergartenPayload;
  setKgForm: (v: SaveKindergartenPayload) => void;
  onSaveKg: (e: React.FormEvent) => void;

  // Driver modal
  driverModalOpen: boolean;
  onCloseDriverModal: () => void;
  editingDriver: Driver | null;
  driverForm: {
    name: string;
    email: string;
    password: string;
    contact: string;
    car: string;
    color: string;
  };
  setDriverForm: (v: {
    name: string;
    email: string;
    password: string;
    contact: string;
    car: string;
    color: string;
  }) => void;
  onSaveDriver: (e: React.FormEvent) => void;

  // Dispatcher modal
  isMasterAdmin: boolean;
  dispatcherModalOpen: boolean;
  onCloseDispatcherModal: () => void;
  editingDispatcher: Dispatcher | null;
  dispatcherForm: {
    name: string;
    email: string;
    password: string;
    contact: string;
  };
  setDispatcherForm: (v: {
    name: string;
    email: string;
    password: string;
    contact: string;
  }) => void;
  onSaveDispatcher: (e: React.FormEvent) => void;

  // Car modal
  carModalOpen: boolean;
  onCloseCarModal: () => void;
  editingCar: Car | null;
  carForm: SaveCarPayload;
  setCarForm: (v: SaveCarPayload) => void;
  drivers: Driver[];
  onSaveCar: (e: React.FormEvent) => void;
}

const ModalErrorBanner: React.FC<{ message: string | null }> = ({ message }) => {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="p-3.5 rounded-xl bg-[var(--status-danger-soft)] border border-[var(--status-danger-border)] text-[var(--status-danger-text)] text-sm font-medium flex items-start gap-2.5"
    >
      <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
      <span className="break-words">{message}</span>
    </div>
  );
};

export const AdminModals: React.FC<AdminModalsProps> = ({
  saving,
  modalError,
  onClearModalError,
  kgModalOpen,
  onCloseKgModal,
  editingKg,
  kgForm,
  setKgForm,
  onSaveKg,
  driverModalOpen,
  onCloseDriverModal,
  editingDriver,
  driverForm,
  setDriverForm,
  onSaveDriver,
  isMasterAdmin,
  dispatcherModalOpen,
  onCloseDispatcherModal,
  editingDispatcher,
  dispatcherForm,
  setDispatcherForm,
  onSaveDispatcher,
  carModalOpen,
  onCloseCarModal,
  editingCar,
  carForm,
  setCarForm,
  drivers,
  onSaveCar
}) => {
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [showDriverPw, setShowDriverPw] = useState(false);
  const [showDispPw, setShowDispPw] = useState(false);

  useEffect(() => {
    setFieldErrors({});
    setShowDriverPw(false);
    setShowDispPw(false);
  }, [kgModalOpen, driverModalOpen, dispatcherModalOpen, carModalOpen]);

  const clearFieldError = (key: string) => {
    if (fieldErrors[key]) {
      setFieldErrors((prev) => {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
    }
    if (modalError) onClearModalError();
  };

  const handleKgSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!kgForm.name.trim()) errs.kgName = 'Enter a kindergarten name.';
    if (!kgForm.address.trim()) errs.kgAddress = 'Enter a delivery address.';
    if (!kgForm.time.trim()) errs.kgTime = 'Select a default delivery time.';
    if (kgForm.total < 0 || Number.isNaN(kgForm.total)) errs.kgTotal = 'Units must be 0 or greater.';
    if (
      (kgForm.latitude !== null && kgForm.longitude === null) ||
      (kgForm.latitude === null && kgForm.longitude !== null)
    ) {
      errs.kgCoords = 'Enter both latitude and longitude, or leave both blank.';
    }
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;
    onSaveKg(e);
  };

  const handleDriverSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!driverForm.name.trim()) errs.drvName = 'Enter the driver full name.';
    if (!driverForm.email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(driverForm.email.trim())) {
      errs.drvEmail = 'Enter a valid email address.';
    }
    if (!editingDriver && !driverForm.password.trim()) {
      errs.drvPassword = 'Enter an initial password for this driver.';
    }
    if (!driverForm.contact.trim()) errs.drvContact = 'Enter a phone number.';
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;
    onSaveDriver(e);
  };

  const handleDispatcherSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!dispatcherForm.name.trim()) errs.dispName = 'Enter the dispatcher name.';
    if (
      !dispatcherForm.email.trim() ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(dispatcherForm.email.trim())
    ) {
      errs.dispEmail = 'Enter a valid email address.';
    }
    if (!editingDispatcher && !dispatcherForm.password.trim()) {
      errs.dispPassword = 'Enter a password for this dispatcher.';
    }
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;
    onSaveDispatcher(e);
  };

  const handleCarSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!carForm.name.trim()) errs.carName = 'Enter a vehicle name.';
    if (!carForm.numberPlate.trim()) errs.carPlate = 'Enter a license plate number.';
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;
    onSaveCar(e);
  };

  return (
    <>
      {/* KINDERGARTEN MODAL */}
      <Modal
        open={kgModalOpen}
        onClose={onCloseKgModal}
        title={editingKg ? 'Edit Kindergarten' : 'Add Kindergarten'}
        subtitle={
          editingKg
            ? 'Update permanent directory details and optional GPS coordinates'
            : 'Add a kindergarten to the permanent directory for reusable routes'
        }
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleKgSubmit} noValidate className="space-y-4">
          <ModalErrorBanner message={modalError} />

          <div className="space-y-1.5">
            <label
              htmlFor="kg-name"
              className="block text-sm font-semibold"
              style={{ color: 'var(--text-heading)' }}
            >
              Kindergarten name <span className="text-[var(--status-danger-text)]">*</span>
            </label>
            <input
              id="kg-name"
              type="text"
              required
              value={kgForm.name}
              onChange={(e) => {
                setKgForm({ ...kgForm, name: e.target.value });
                clearFieldError('kgName');
              }}
              aria-invalid={Boolean(fieldErrors.kgName)}
              aria-describedby={fieldErrors.kgName ? 'kg-name-error' : undefined}
              className="input-field w-full px-3.5 py-2.5 rounded-xl text-sm min-h-[42px]"
              placeholder="e.g. Aker Brygge barnehage"
            />
            {fieldErrors.kgName && (
              <p id="kg-name-error" role="alert" className="text-xs font-medium text-[var(--status-danger-text)]">
                {fieldErrors.kgName}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="kg-address"
              className="block text-sm font-semibold"
              style={{ color: 'var(--text-heading)' }}
            >
              Delivery address <span className="text-[var(--status-danger-text)]">*</span>
            </label>
            <input
              id="kg-address"
              type="text"
              required
              value={kgForm.address}
              onChange={(e) => {
                setKgForm({ ...kgForm, address: e.target.value });
                clearFieldError('kgAddress');
              }}
              aria-invalid={Boolean(fieldErrors.kgAddress)}
              aria-describedby={fieldErrors.kgAddress ? 'kg-address-error' : undefined}
              className="input-field w-full px-3.5 py-2.5 rounded-xl text-sm min-h-[42px]"
              placeholder="Holmens gate 6, 0250 Oslo"
            />
            {fieldErrors.kgAddress && (
              <p id="kg-address-error" role="alert" className="text-xs font-medium text-[var(--status-danger-text)]">
                {fieldErrors.kgAddress}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label
                htmlFor="kg-phone"
                className="block text-sm font-semibold"
                style={{ color: 'var(--text-heading)' }}
              >
                Phone number
              </label>
              <input
                id="kg-phone"
                type="tel"
                value={kgForm.contact}
                onChange={(e) => setKgForm({ ...kgForm, contact: e.target.value })}
                className="input-field w-full px-3 py-2.5 rounded-xl text-sm min-h-[42px]"
                placeholder="+47 ..."
              />
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="kg-time"
                className="block text-sm font-semibold"
                style={{ color: 'var(--text-heading)' }}
              >
                Deliver by <span className="text-[var(--status-danger-text)]">*</span>
              </label>
              <input
                id="kg-time"
                type="time"
                required
                value={kgForm.time}
                onChange={(e) => {
                  setKgForm({ ...kgForm, time: e.target.value });
                  clearFieldError('kgTime');
                }}
                aria-invalid={Boolean(fieldErrors.kgTime)}
                className="input-field w-full px-3 py-2.5 rounded-xl text-sm min-h-[42px] tabular-nums"
              />
              {fieldErrors.kgTime && (
                <p role="alert" className="text-xs font-medium text-[var(--status-danger-text)]">
                  {fieldErrors.kgTime}
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="kg-total"
                className="block text-sm font-semibold"
                style={{ color: 'var(--text-heading)' }}
              >
                Default units
              </label>
              <input
                id="kg-total"
                type="number"
                required
                min={0}
                value={kgForm.total}
                onChange={(e) => {
                  setKgForm({ ...kgForm, total: Number(e.target.value) });
                  clearFieldError('kgTotal');
                }}
                aria-invalid={Boolean(fieldErrors.kgTotal)}
                className="input-field w-full px-3 py-2.5 rounded-xl text-sm min-h-[42px] tabular-nums"
              />
              {fieldErrors.kgTotal && (
                <p role="alert" className="text-xs font-medium text-[var(--status-danger-text)]">
                  {fieldErrors.kgTotal}
                </p>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="kg-lat"
                  className="block text-sm font-semibold"
                  style={{ color: 'var(--text-heading)' }}
                >
                  Latitude (optional)
                </label>
                <input
                  id="kg-lat"
                  type="number"
                  step="any"
                  value={kgForm.latitude ?? ''}
                  placeholder="e.g. 59.9139"
                  onChange={(e) => {
                    setKgForm({
                      ...kgForm,
                      latitude: e.target.value === '' ? null : Number(e.target.value)
                    });
                    clearFieldError('kgCoords');
                  }}
                  aria-invalid={Boolean(fieldErrors.kgCoords)}
                  className="input-field w-full px-3 py-2.5 rounded-xl text-sm min-h-[42px] tabular-nums"
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="kg-lng"
                  className="block text-sm font-semibold"
                  style={{ color: 'var(--text-heading)' }}
                >
                  Longitude (optional)
                </label>
                <input
                  id="kg-lng"
                  type="number"
                  step="any"
                  value={kgForm.longitude ?? ''}
                  placeholder="e.g. 10.7522"
                  onChange={(e) => {
                    setKgForm({
                      ...kgForm,
                      longitude: e.target.value === '' ? null : Number(e.target.value)
                    });
                    clearFieldError('kgCoords');
                  }}
                  aria-invalid={Boolean(fieldErrors.kgCoords)}
                  className="input-field w-full px-3 py-2.5 rounded-xl text-sm min-h-[42px] tabular-nums"
                />
              </div>
            </div>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Coordinates are used for map pins and GPS optimization. Leave blank if unknown.
            </p>
            {fieldErrors.kgCoords && (
              <p role="alert" className="text-xs font-medium text-[var(--status-danger-text)]">
                {fieldErrors.kgCoords}
              </p>
            )}
          </div>

          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2.5 pt-3 border-t border-[var(--border-subtle)]">
            <Button variant="secondary" onClick={onCloseKgModal} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              {saving ? 'Saving...' : editingKg ? 'Save changes' : 'Create kindergarten'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* DRIVER MODAL */}
      <Modal
        open={driverModalOpen}
        onClose={onCloseDriverModal}
        title={editingDriver ? 'Edit Driver Account' : 'Add Driver'}
        subtitle="Configure driver sign-in credentials, phone contact, and route map color"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleDriverSubmit} noValidate className="space-y-4">
          <ModalErrorBanner message={modalError} />

          <div className="space-y-1.5">
            <label
              htmlFor="driver-name"
              className="block text-sm font-semibold"
              style={{ color: 'var(--text-heading)' }}
            >
              Full name <span className="text-[var(--status-danger-text)]">*</span>
            </label>
            <input
              id="driver-name"
              type="text"
              required
              value={driverForm.name}
              onChange={(e) => {
                setDriverForm({ ...driverForm, name: e.target.value });
                clearFieldError('drvName');
              }}
              aria-invalid={Boolean(fieldErrors.drvName)}
              className="input-field w-full px-3.5 py-2.5 rounded-xl text-sm min-h-[42px]"
              placeholder="e.g. Ola Nordmann"
            />
            {fieldErrors.drvName && (
              <p role="alert" className="text-xs font-medium text-[var(--status-danger-text)]">
                {fieldErrors.drvName}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="driver-email"
              className="block text-sm font-semibold"
              style={{ color: 'var(--text-heading)' }}
            >
              Email address <span className="text-[var(--status-danger-text)]">*</span>
            </label>
            <input
              id="driver-email"
              type="email"
              required
              value={driverForm.email}
              onChange={(e) => {
                setDriverForm({ ...driverForm, email: e.target.value });
                clearFieldError('drvEmail');
              }}
              aria-invalid={Boolean(fieldErrors.drvEmail)}
              className="input-field w-full px-3.5 py-2.5 rounded-xl text-sm min-h-[42px]"
              placeholder="ola@matibox.no"
            />
            {fieldErrors.drvEmail && (
              <p role="alert" className="text-xs font-medium text-[var(--status-danger-text)]">
                {fieldErrors.drvEmail}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="driver-password"
              className="block text-sm font-semibold"
              style={{ color: 'var(--text-heading)' }}
            >
              {editingDriver ? 'New password (optional)' : 'Initial password'}{' '}
              {!editingDriver && <span className="text-[var(--status-danger-text)]">*</span>}
            </label>
            <div className="relative">
              <input
                id="driver-password"
                type={showDriverPw ? 'text' : 'password'}
                required={!editingDriver}
                value={driverForm.password}
                onChange={(e) => {
                  setDriverForm({ ...driverForm, password: e.target.value });
                  clearFieldError('drvPassword');
                }}
                aria-invalid={Boolean(fieldErrors.drvPassword)}
                placeholder={
                  editingDriver ? 'Leave blank to keep current password' : 'Enter initial password'
                }
                className="input-field w-full pl-3.5 pr-11 py-2.5 rounded-xl text-sm min-h-[42px]"
              />
              <button
                type="button"
                onClick={() => setShowDriverPw((v) => !v)}
                aria-label={showDriverPw ? 'Hide characters' : 'Reveal characters'}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg hover:bg-[var(--surface-hover)] cursor-pointer"
                style={{ color: 'var(--text-body-color)' }}
              >
                {showDriverPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {fieldErrors.drvPassword && (
              <p role="alert" className="text-xs font-medium text-[var(--status-danger-text)]">
                {fieldErrors.drvPassword}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label
                htmlFor="driver-phone"
                className="block text-sm font-semibold"
                style={{ color: 'var(--text-heading)' }}
              >
                Phone number <span className="text-[var(--status-danger-text)]">*</span>
              </label>
              <input
                id="driver-phone"
                type="tel"
                required
                value={driverForm.contact}
                onChange={(e) => {
                  setDriverForm({ ...driverForm, contact: e.target.value });
                  clearFieldError('drvContact');
                }}
                aria-invalid={Boolean(fieldErrors.drvContact)}
                className="input-field w-full px-3.5 py-2.5 rounded-xl text-sm min-h-[42px]"
              />
              {fieldErrors.drvContact && (
                <p role="alert" className="text-xs font-medium text-[var(--status-danger-text)]">
                  {fieldErrors.drvContact}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="driver-color"
                className="block text-sm font-semibold"
                style={{ color: 'var(--text-heading)' }}
              >
                Route map color
              </label>
              <div className="flex items-center gap-2.5 input-field px-3 py-1.5 rounded-xl min-h-[42px]">
                <input
                  id="driver-color"
                  type="color"
                  value={driverForm.color}
                  onChange={(e) => setDriverForm({ ...driverForm, color: e.target.value })}
                  className="w-7 h-7 rounded cursor-pointer border-0 bg-transparent shrink-0"
                />
                <span
                  className="text-sm font-mono font-semibold"
                  style={{ color: 'var(--text-heading)' }}
                >
                  {driverForm.color.toUpperCase()}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2.5 pt-3 border-t border-[var(--border-subtle)]">
            <Button variant="secondary" onClick={onCloseDriverModal} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              {saving ? 'Saving...' : editingDriver ? 'Save driver' : 'Create driver'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* DISPATCHER MODAL (Master Admin Only) */}
      {isMasterAdmin && (
        <Modal
          open={dispatcherModalOpen}
          onClose={onCloseDispatcherModal}
          title={editingDispatcher ? 'Edit Dispatcher' : 'Create Dispatcher'}
          subtitle="Dispatchers manage daily routes, imports, and fleet except managing other dispatchers"
          maxWidthClass="max-w-md"
        >
          <form onSubmit={handleDispatcherSubmit} noValidate className="space-y-4">
            <ModalErrorBanner message={modalError} />

            <div className="space-y-1.5">
              <label
                htmlFor="disp-name"
                className="block text-sm font-semibold"
                style={{ color: 'var(--text-heading)' }}
              >
                Dispatcher name <span className="text-[var(--status-danger-text)]">*</span>
              </label>
              <input
                id="disp-name"
                type="text"
                required
                value={dispatcherForm.name}
                onChange={(e) => {
                  setDispatcherForm({ ...dispatcherForm, name: e.target.value });
                  clearFieldError('dispName');
                }}
                aria-invalid={Boolean(fieldErrors.dispName)}
                placeholder="e.g. Henrik Solberg"
                className="input-field w-full px-3.5 py-2.5 rounded-xl text-sm min-h-[42px]"
              />
              {fieldErrors.dispName && (
                <p role="alert" className="text-xs font-medium text-[var(--status-danger-text)]">
                  {fieldErrors.dispName}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="disp-email"
                className="block text-sm font-semibold"
                style={{ color: 'var(--text-heading)' }}
              >
                Email address <span className="text-[var(--status-danger-text)]">*</span>
              </label>
              <input
                id="disp-email"
                type="email"
                required
                value={dispatcherForm.email}
                onChange={(e) => {
                  setDispatcherForm({ ...dispatcherForm, email: e.target.value });
                  clearFieldError('dispEmail');
                }}
                aria-invalid={Boolean(fieldErrors.dispEmail)}
                placeholder="henrik@matibox.no"
                className="input-field w-full px-3.5 py-2.5 rounded-xl text-sm min-h-[42px]"
              />
              {fieldErrors.dispEmail && (
                <p role="alert" className="text-xs font-medium text-[var(--status-danger-text)]">
                  {fieldErrors.dispEmail}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="disp-password"
                className="block text-sm font-semibold"
                style={{ color: 'var(--text-heading)' }}
              >
                {editingDispatcher ? 'New password (optional)' : 'Password'}{' '}
                {!editingDispatcher && <span className="text-[var(--status-danger-text)]">*</span>}
              </label>
              <div className="relative">
                <input
                  id="disp-password"
                  type={showDispPw ? 'text' : 'password'}
                  required={!editingDispatcher}
                  value={dispatcherForm.password}
                  onChange={(e) => {
                    setDispatcherForm({ ...dispatcherForm, password: e.target.value });
                    clearFieldError('dispPassword');
                  }}
                  aria-invalid={Boolean(fieldErrors.dispPassword)}
                  placeholder={editingDispatcher ? 'Leave blank to keep existing' : 'Enter password'}
                  className="input-field w-full pl-3.5 pr-11 py-2.5 rounded-xl text-sm min-h-[42px]"
                />
                <button
                  type="button"
                  onClick={() => setShowDispPw((v) => !v)}
                  aria-label={showDispPw ? 'Hide characters' : 'Reveal characters'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg hover:bg-[var(--surface-hover)] cursor-pointer"
                  style={{ color: 'var(--text-body-color)' }}
                >
                  {showDispPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {fieldErrors.dispPassword && (
                <p role="alert" className="text-xs font-medium text-[var(--status-danger-text)]">
                  {fieldErrors.dispPassword}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="disp-phone"
                className="block text-sm font-semibold"
                style={{ color: 'var(--text-heading)' }}
              >
                Phone contact
              </label>
              <input
                id="disp-phone"
                type="tel"
                value={dispatcherForm.contact}
                onChange={(e) => setDispatcherForm({ ...dispatcherForm, contact: e.target.value })}
                placeholder="+47 900 00 000"
                className="input-field w-full px-3.5 py-2.5 rounded-xl text-sm min-h-[42px]"
              />
            </div>

            <div className="flex flex-col-reverse sm:flex-row justify-end gap-2.5 pt-3 border-t border-[var(--border-subtle)]">
              <Button variant="secondary" onClick={onCloseDispatcherModal} disabled={saving}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" loading={saving}>
                {saving ? 'Saving...' : editingDispatcher ? 'Save dispatcher' : 'Create dispatcher'}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* CAR MODAL */}
      <Modal
        open={carModalOpen}
        onClose={onCloseCarModal}
        title={editingCar ? 'Edit Vehicle' : 'Add Vehicle'}
        subtitle="Multiple drivers can share the same delivery vehicle"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleCarSubmit} noValidate className="space-y-4">
          <ModalErrorBanner message={modalError} />

          <div className="space-y-1.5">
            <label
              htmlFor="car-name"
              className="block text-sm font-semibold"
              style={{ color: 'var(--text-heading)' }}
            >
              Vehicle name <span className="text-[var(--status-danger-text)]">*</span>
            </label>
            <input
              id="car-name"
              type="text"
              required
              value={carForm.name}
              onChange={(e) => {
                setCarForm({ ...carForm, name: e.target.value });
                clearFieldError('carName');
              }}
              aria-invalid={Boolean(fieldErrors.carName)}
              placeholder="e.g. VW ID.Buzz Cargo"
              className="input-field w-full px-3.5 py-2.5 rounded-xl text-sm min-h-[42px]"
            />
            {fieldErrors.carName && (
              <p role="alert" className="text-xs font-medium text-[var(--status-danger-text)]">
                {fieldErrors.carName}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="car-plate"
              className="block text-sm font-semibold"
              style={{ color: 'var(--text-heading)' }}
            >
              Number plate <span className="text-[var(--status-danger-text)]">*</span>
            </label>
            <input
              id="car-plate"
              type="text"
              required
              value={carForm.numberPlate}
              onChange={(e) => {
                setCarForm({ ...carForm, numberPlate: e.target.value });
                clearFieldError('carPlate');
              }}
              aria-invalid={Boolean(fieldErrors.carPlate)}
              placeholder="e.g. EV 48291"
              className="input-field w-full px-3.5 py-2.5 rounded-xl text-sm font-mono font-semibold min-h-[42px]"
            />
            {fieldErrors.carPlate && (
              <p role="alert" className="text-xs font-medium text-[var(--status-danger-text)]">
                {fieldErrors.carPlate}
              </p>
            )}
          </div>

          <fieldset className="space-y-1.5">
            <legend
              className="block text-sm font-semibold"
              style={{ color: 'var(--text-heading)' }}
            >
              Assigned drivers (multiple allowed)
            </legend>
            <div className="space-y-1 max-h-44 overflow-y-auto p-2.5 rounded-xl surface-elevated border border-[var(--border-subtle)]">
              {drivers.length === 0 ? (
                <p className="text-xs p-1" style={{ color: 'var(--text-muted)' }}>
                  No drivers registered yet.
                </p>
              ) : (
                drivers.map((drv) => {
                  const checked = (carForm.driverIds || []).includes(drv.id);
                  return (
                    <label
                      key={drv.id}
                      className="flex items-center gap-2.5 text-sm font-medium cursor-pointer py-1.5 px-2 rounded-lg hover:bg-[var(--surface-hover)] transition"
                      style={{ color: 'var(--text-heading)' }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          const current = carForm.driverIds || [];
                          const next = e.target.checked
                            ? [...current, drv.id]
                            : current.filter((id) => id !== drv.id);
                          setCarForm({ ...carForm, driverIds: next });
                        }}
                        className="w-4 h-4 rounded border-[var(--border-strong)]"
                      />
                      <span
                        className="w-2.5 h-2.5 rounded-full inline-block shrink-0"
                        style={{ backgroundColor: drv.color || '#2563EB' }}
                        aria-hidden="true"
                      />
                      <span>{drv.name}</span>
                    </label>
                  );
                })
              )}
            </div>
          </fieldset>

          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2.5 pt-3 border-t border-[var(--border-subtle)]">
            <Button variant="secondary" onClick={onCloseCarModal} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={saving}>
              {saving ? 'Saving...' : editingCar ? 'Save vehicle' : 'Add vehicle'}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
};
