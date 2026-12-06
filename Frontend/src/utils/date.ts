/**
 * Returns today's calendar date in Europe/Oslo timezone as YYYY-MM-DD.
 */
export function getTodayInOslo(): string {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Oslo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    });
    return formatter.format(new Date());
  } catch {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
}

/**
 * Formats an ISO YYYY-MM-DD date into an unambiguous human-readable label
 * e.g. "Sun, 6 Dec 2026" so operators never confuse MM/DD vs DD/MM.
 */
export function formatDisplayDate(isoDate: string): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  if (Number.isNaN(dt.getTime())) return isoDate;
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'UTC',
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    }).format(dt);
  } catch {
    return isoDate;
  }
}

/**
 * Shifts an ISO YYYY-MM-DD date by deltaDays (-1 for previous day, +1 for next day).
 */
export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return getTodayInOslo();
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays, 12, 0, 0));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function buildMapsHref(kg: {
  googleMapsUrl?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  address?: string | null;
}): string | null {
  if (kg.googleMapsUrl) return kg.googleMapsUrl;
  if (typeof kg.latitude === 'number' && typeof kg.longitude === 'number') {
    return `https://www.google.com/maps/dir/?api=1&destination=${kg.latitude},${kg.longitude}`;
  }
  if (kg.address && kg.address.trim()) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(kg.address.trim())}`;
  }
  return null;
}
