/**
 * Date helpers for expiry dates. Dates are plain `YYYY-MM-DD` strings in the
 * phone's local time zone, the same format Postgres `date` columns use, so
 * there are no time-of-day or UTC surprises.
 */

import { localDateString, SOON_DAYS } from './expiry-reminder';

export type ExpiryState = 'expired' | 'soon' | 'ok' | 'unknown';

/** Items expiring within SOON_DAYS days (today included) are "soon", same rule as the daily reminder. */
export { SOON_DAYS };

/** Local calendar date of `date` as `YYYY-MM-DD`. */
export const toISODate = localDateString;

/** Local midnight of a `YYYY-MM-DD` string. */
export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function today(): string {
  return toISODate(new Date());
}

export function addDays(iso: string, days: number): string {
  const date = parseISODate(iso);
  date.setDate(date.getDate() + days);
  return toISODate(date);
}

/** Whole days from `from` to `expiry` (negative once expired); null when there is no date. */
export function daysUntil(expiry: string | null, from: string = today()): number | null {
  if (!expiry) return null;
  const ms = parseISODate(expiry).getTime() - parseISODate(from).getTime();
  // Round, not floor: a daylight-saving change makes some days 23 or 25 hours long.
  return Math.round(ms / 86_400_000);
}

export function expiryState(days: number | null): ExpiryState {
  if (days === null) return 'unknown';
  if (days < 0) return 'expired';
  if (days <= SOON_DAYS) return 'soon';
  return 'ok';
}

export function expiryLabel(days: number | null): string {
  if (days === null) return 'No date';
  if (days < -1) return `Expired ${-days} days ago`;
  if (days === -1) return 'Expired yesterday';
  if (days === 0) return 'Expires today';
  if (days === 1) return 'Expires tomorrow';
  return `${days} days left`;
}

/** Short date for display, e.g. "Fri 4 Dec". */
export function formatDate(iso: string): string {
  return parseISODate(iso).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

/** Soonest expiry first; items without a date go last; ties sorted by name. */
export function sortByExpiry<T extends { expiry_date: string | null; name: string }>(
  items: readonly T[],
): T[] {
  return [...items].sort((a, b) => {
    if (a.expiry_date !== b.expiry_date) {
      if (a.expiry_date === null) return 1;
      if (b.expiry_date === null) return -1;
      return a.expiry_date < b.expiry_date ? -1 : 1;
    }
    return a.name.localeCompare(b.name);
  });
}
