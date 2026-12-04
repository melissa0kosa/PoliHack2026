import 'react-native-url-polyfill/auto';

import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

import type { Database } from '../../../supabase/types/database.types';

/** Supabase client typed with the generated schema (supabase/types). */
export type TypedSupabaseClient = SupabaseClient<Database>;

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

/** Why Supabase is unavailable, or null when it is configured. */
export const supabaseConfigError: string | null =
  url && anonKey
    ? null
    : 'Supabase is not configured: copy app/.env.example to app/.env';

/** Null until app/.env is filled in; the app then runs in offline mode. */
export const supabase: TypedSupabaseClient | null = supabaseConfigError
  ? null
  : createClient<Database>(url!, anonKey!, {
      auth: {
        storage: AsyncStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    });

// Refresh the session only while the app is in the foreground.
if (supabase && Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}
