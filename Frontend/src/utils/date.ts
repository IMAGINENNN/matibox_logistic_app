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
