import type { SupabaseClient } from '@supabase/supabase-js';

export type AuthState =
  | { status: 'loading' }
  | { status: 'signedIn'; userId: string }
  | { status: 'offline'; reason: string };

/**
 * Reuses the stored session, or signs in anonymously. Never throws: on any
 * failure the app keeps working in offline mode with mock data.
 */
export async function signInOnStart(
  client: Pick<SupabaseClient, 'auth'> | null,
  configError: string | null,
): Promise<AuthState> {
  if (!client) {
    return { status: 'offline', reason: configError ?? 'Supabase is not configured' };
  }
  try {
    const { data: sessionData } = await client.auth.getSession();
    const existing = sessionData.session?.user;
    if (existing) return { status: 'signedIn', userId: existing.id };

    const { data, error } = await client.auth.signInAnonymously();
    if (error || !data.user) {
      return { status: 'offline', reason: error?.message ?? 'Anonymous sign-in failed' };
    }
    return { status: 'signedIn', userId: data.user.id };
  } catch {
    return { status: 'offline', reason: 'Could not reach Supabase' };
  }
}
