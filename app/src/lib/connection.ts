import { useSyncExternalStore } from 'react';

/**
 * Connection state for offline mode (issue #16). There is no network-status
 * library: the data layer reports whether its last request reached Supabase,
 * which also catches "Wi-Fi is on but nothing gets through".
 */

export type ConnectionState = {
  /** False once a request failed for network reasons, true again after one succeeds. */
  online: boolean;
  /** Changes made offline that still have to be sent, across all data sources. */
  pending: number;
  /** When data was last loaded from Supabase (ISO time), or null if never. */
  lastSyncedAt: string | null;
};

let state: ConnectionState = { online: true, pending: 0, lastSyncedAt: null };
const pendingBySource = new Map<string, number>();
const listeners = new Set<() => void>();

function set(next: Partial<ConnectionState>): void {
  const merged = { ...state, ...next };
  if (merged.online === state.online && merged.pending === state.pending && merged.lastSyncedAt === state.lastSyncedAt) {
    return;
  }
  state = merged;
  listeners.forEach((l) => l());
}

export function getConnection(): ConnectionState {
  return state;
}

export function subscribeConnection(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** A request reached Supabase. */
export function reportOnline(synced = false): void {
  set({ online: true, ...(synced ? { lastSyncedAt: new Date().toISOString() } : {}) });
}

/** A request failed because the network is unavailable. */
export function reportOffline(): void {
  set({ online: false });
}

/** Number of queued changes for one data source ("items", "shopping"). */
export function reportPending(source: string, count: number): void {
  pendingBySource.set(source, count);
  set({ pending: [...pendingBySource.values()].reduce((a, b) => a + b, 0) });
}

/** Tests only. */
export function resetConnection(): void {
  pendingBySource.clear();
  state = { online: true, pending: 0, lastSyncedAt: null };
  listeners.forEach((l) => l());
}

export function useConnection(): ConnectionState {
  return useSyncExternalStore(subscribeConnection, getConnection, getConnection);
}

/** Thrown when a request could not reach the server (no internet, timeout). */
export class NetworkError extends Error {
  constructor(message = 'No internet connection') {
    super(message);
    this.name = 'NetworkError';
  }
}

const NETWORK_MESSAGE =
  /network request failed|failed to fetch|network ?error|failed to send a request|load failed|timed? ?out|aborted|offline|could not reach|internet connection/i;

/** True when an error means "the server could not be reached", not "the server said no". */
export function isNetworkError(e: unknown): boolean {
  if (e instanceof NetworkError) return true;
  if (e instanceof TypeError) return true; // fetch() rejects with TypeError when offline
  const message =
    typeof e === 'string'
      ? e
      : e && typeof e === 'object' && typeof (e as { message?: unknown }).message === 'string'
        ? (e as { message: string }).message
        : '';
  return NETWORK_MESSAGE.test(message);
}

/** Requests on a weak connection can hang for minutes; give up and use saved data instead. */
export const REQUEST_TIMEOUT_MS = 8000;

export function withTimeout<T>(promise: Promise<T>, ms = REQUEST_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new NetworkError('The request timed out')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}
