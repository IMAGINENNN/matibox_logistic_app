import React from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  FileUp,
  LogOut,
  Moon,
  Radio,
  RotateCcw,
  Search,
  Sun,
  X
} from 'lucide-react';
import { User } from '../../types';
import { formatDisplayDate, getTodayInOslo, shiftIsoDate } from '../../utils/date';
import { MatiboxLogo } from '../MatiboxLogo';
import { Button } from '../ui/Button';

interface AdminHeaderProps {
  user: User | null;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  connected: boolean;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  selectedDate: string;
  setSelectedDate: (d: string) => void;
  onOpenPdfImport: () => void;
  onOpenRefreshConfirm: () => void;
  onLogout: () => void;
}

export const AdminHeader: React.FC<AdminHeaderProps> = ({
  user,
  theme,
  toggleTheme,
  connected,
  searchQuery,
  setSearchQuery,
  selectedDate,
  setSelectedDate,
  onOpenPdfImport,
  onOpenRefreshConfirm,
  onLogout
}) => {
  const todayInOslo = getTodayInOslo();
  const isToday = selectedDate === todayInOslo;
  const formattedDate = formatDisplayDate(selectedDate);

  return (
    <header className="sticky top-0 z-40 surface-header">
      <div className="max-w-[1440px] mx-auto px-3 sm:px-6 py-2.5 sm:py-3 space-y-2.5">
        {/* Row 1: Brand + Primary Actions + Account Controls */}
        <div className="flex items-center justify-between gap-3 min-w-0">
          <div className="min-w-0">
            <div className="hidden sm:block">
              <MatiboxLogo
                size="md"
                subtitle="Central Dispatch · Maridalsveien 300"
                badge={user?.role || 'Admin'}
              />
            </div>
            <div className="sm:hidden">
              <MatiboxLogo size="sm" />
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <span
              className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border ${
                connected
                  ? 'bg-[var(--status-success-soft)] border-[var(--status-success-border)] text-[var(--status-success-text)]'
                  : 'bg-[var(--status-warning-soft)] border-[var(--status-warning-border)] text-[var(--status-warning-text)]'
              }`}
              title={connected ? 'Live dispatch sync connected' : 'Reconnecting to live updates'}
            >
              <Radio className={`w-3.5 h-3.5 ${connected ? 'animate-pulse' : ''}`} aria-hidden="true" />
              <span>{connected ? 'Live' : 'Syncing'}</span>
            </span>

            <Button
              variant="primary"
              size="sm"
              onClick={onOpenPdfImport}
              className="whitespace-nowrap !px-3 sm:!px-3.5"
            >
              <FileUp className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Upload delivery PDF</span>
              <span className="sm:hidden">PDF</span>
            </Button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="btn-secondary min-h-[38px] px-2.5 sm:px-3 rounded-lg inline-flex items-center justify-center gap-1.5 text-sm font-semibold cursor-pointer"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-4 h-4 text-[var(--status-warning-text)]" aria-hidden="true" />
                  <span className="hidden xl:inline">Light</span>
                </>
              ) : (
                <>
                  <Moon className="w-4 h-4 text-[var(--accent-primary-text)]" aria-hidden="true" />
                  <span className="hidden xl:inline">Dark</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onLogout}
              aria-label="Sign out"
              title="Sign out"
              className="btn-secondary min-h-[38px] px-2.5 sm:px-3 rounded-lg inline-flex items-center justify-center gap-1.5 text-sm font-semibold cursor-pointer"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              <span className="hidden md:inline">Sign out</span>
            </button>
          </div>
        </div>

        {/* Row 2: Unmistakable Selected Delivery Date Bar + Search + Reset Day */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 pt-2 border-t border-[var(--border-subtle)]">
          {/* Selected Date Selector & Quick Steppers */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 rounded-xl surface-elevated border border-[var(--border-subtle)] p-1">
              <button
                type="button"
                onClick={() => setSelectedDate(shiftIsoDate(selectedDate, -1))}
                aria-label="Previous day"
                title="Previous day"
                className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg hover:bg-[var(--surface-hover)] transition cursor-pointer"
                style={{ color: 'var(--text-heading)' }}
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <label className="inline-flex items-center gap-2 px-2 py-1 rounded-lg cursor-pointer">
                <Calendar
                  className="w-4 h-4 text-[var(--accent-primary-text)] shrink-0"
                  aria-hidden="true"
                />
                <span
                  className="text-sm font-bold whitespace-nowrap"
                  style={{ color: 'var(--text-heading)' }}
                >
                  {formattedDate}
                </span>
                <input
                  type="date"
                  aria-label="Delivery date"
                  value={selectedDate}
                  onChange={(e) => {
                    if (e.target.value) setSelectedDate(e.target.value);
                  }}
                  className="input-field px-2 py-0.5 rounded-md text-xs font-semibold tabular-nums cursor-pointer"
                />
              </label>

              <button
                type="button"
                onClick={() => setSelectedDate(shiftIsoDate(selectedDate, 1))}
                aria-label="Next day"
                title="Next day"
                className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg hover:bg-[var(--surface-hover)] transition cursor-pointer"
                style={{ color: 'var(--text-heading)' }}
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {isToday ? (
              <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold bg-[var(--accent-primary-soft)] text-[var(--accent-primary-text)] border border-[var(--accent-primary-border)]">
                Today
              </span>
            ) : (
              <Button variant="secondary" size="xs" onClick={() => setSelectedDate(todayInOslo)}>
                Jump to today
              </Button>
            )}

            <span
              className={`sm:hidden inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-semibold border ${
                connected
                  ? 'bg-[var(--status-success-soft)] border-[var(--status-success-border)] text-[var(--status-success-text)]'
                  : 'bg-[var(--status-warning-soft)] border-[var(--status-warning-border)] text-[var(--status-warning-text)]'
              }`}
            >
              <Radio className={`w-3 h-3 ${connected ? 'animate-pulse' : ''}`} aria-hidden="true" />
              <span>{connected ? 'Live' : 'Sync'}</span>
            </span>
          </div>

          {/* Global Search + Reset Day */}
          <div className="flex items-center gap-2 flex-1 md:max-w-lg min-w-0">
            <div className="relative flex-1 min-w-0">
              <Search
                className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: 'var(--text-muted)' }}
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search kindergartens, routes, drivers, vehicles..."
                aria-label="Search deliveries, kindergartens, routes, drivers, or vehicles"
                className={`input-field w-full pl-9 ${
                  searchQuery ? 'pr-9' : 'pr-3'
                } py-2 rounded-xl text-sm min-h-[40px]`}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md hover:bg-[var(--surface-hover)] cursor-pointer"
                  style={{ color: 'var(--text-body-color)' }}
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <Button
              variant="secondary"
              size="sm"
              onClick={onOpenRefreshConfirm}
              title="Reset daily route driver assignments and delivery checkmarks for selected date"
              className="shrink-0 whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>Reset day</span>
            </Button>
          </div>
        </div>
      </div>
    </header>
  );
};
