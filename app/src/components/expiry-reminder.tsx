import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';

import { useAuth } from '@/lib/auth';
import {
  REMINDER_CHANNEL_ID,
  REMINDER_ID,
  updateExpiryReminder,
  urlFromNotificationData,
  type ReminderItem,
} from '@/lib/expiry-reminder';
import { loadReminderSettings, onReminderInputsChanged } from '@/lib/reminder-settings';
import { supabase } from '@/lib/supabase';

// Show the reminder even if the app is open when it fires.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

/** Asks once for permission (Android needs a channel first). True when allowed. */
async function ensurePermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(REMINDER_CHANNEL_ID, {
      name: 'Expiry reminder',
      importance: AndroidImportance.DEFAULT,
    });
  }
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

async function activeItems(): Promise<ReminderItem[] | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.from('items').select('expiry_date').eq('status', 'active');
  if (error) return null;
  return data.map((r) => ({ expiryDate: r.expiry_date }));
}

async function refreshReminder(): Promise<void> {
  const settings = await loadReminderSettings();
  if (!settings.enabled) {
    await Notifications.cancelScheduledNotificationAsync(REMINDER_ID);
    return;
  }
  if (!(await ensurePermission())) return;
  const items = await activeItems();
  if (!items) return; // offline: keep whatever was scheduled last time
  await updateExpiryReminder(Notifications, { items, ...settings });
}

function openFromNotification(response: Notifications.NotificationResponse | null | undefined) {
  const url = urlFromNotificationData(response?.notification.request.content.data);
  if (url) router.navigate(url as '/recipes');
}

/**
 * Keeps the daily expiry reminder (issue #8) up to date and opens the Recipes tab
 * when it is tapped. Renders nothing; mounted once in the root layout.
 */
export function ExpiryReminder() {
  const auth = useAuth();
  const signedIn = auth.status === 'signedIn';

  // Recompute on sign-in, when the app returns to the foreground, and when items or settings change.
  useEffect(() => {
    if (!signedIn || Platform.OS === 'web') return;
    const run = () => {
      refreshReminder().catch(() => {});
    };
    run();
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') run();
    });
    const unsubscribe = onReminderInputsChanged(run);
    return () => {
      appState.remove();
      unsubscribe();
    };
  }, [signedIn]);

  // Tap on the reminder: when the app was closed, and while it is running.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const launch = Notifications.getLastNotificationResponse();
    if (launch) {
      openFromNotification(launch);
      Notifications.clearLastNotificationResponse();
    }
    const sub = Notifications.addNotificationResponseReceivedListener(openFromNotification);
    return () => sub.remove();
  }, []);

  return null;
}
