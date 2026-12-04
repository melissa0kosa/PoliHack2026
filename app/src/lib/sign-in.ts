import type { SupabaseClient } from '@supabase/supabase-js';

import { isNetworkError } from './connection';
import type { KeyValueStorage } from './offline-queue';

export type AuthState =
  | { status: 'loading' }
  | { status: 'signedIn'; userId: string }
  | { status: 'offline'; reason: string };

/** Who was signed in last on this phone, so the app can open their saved data offline. */
export const LAST_USER_KEY = 'smart-fridge:last-user';

/**
 * Reuses the stored session, or signs in anonymously. Never throws.
 * Without internet, a phone that was signed in before opens that user's saved data
 * (offline mode, issue #16); only a phone that never signed in falls back to the
 * sample data.
 */
export async function signInOnStart(
  client: Pick<SupabaseClient, 'auth'> | null,
  configError: string | null,
  storage?: KeyValueStorage,
): Promise<AuthState> {
  if (!client) {
    return { status: 'offline', reason: configError ?? 'Supabase is not configured' };
  }

  const remember = async (userId: string): Promise<AuthState> => {
    try {
      await storage?.setItem(LAST_USER_KEY, userId);
    } catch {
      // Only costs the offline fallback.
    }
    return { status: 'signedIn', userId };
  };

  const fallback = async (reason: string): Promise<AuthState> => {
    try {
      const last = await storage?.getItem(LAST_USER_KEY);
      if (last) return { status: 'signedIn', userId: last };
    } catch {
      // Fall through to sample data.
    }
    return { status: 'offline', reason };
  };

  try {
    const { data: sessionData } = await client.auth.getSession();
    const existing = sessionData.session?.user;
    if (existing) return remember(existing.id);

    const { data, error } = await client.auth.signInAnonymously();
    if (error || !data.user) {
      const reason = error?.message ?? 'Anonymous sign-in failed';
      return error && isNetworkError(error) ? fallback(reason) : { status: 'offline', reason };
    }
    return remember(data.user.id);
  } catch {
    return fallback('Could not reach Supabase');
  }
}
