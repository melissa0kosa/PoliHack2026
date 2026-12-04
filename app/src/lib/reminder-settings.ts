import AsyncStorage from '@react-native-async-storage/async-storage';

import { DEFAULT_REMINDER_HOUR } from './expiry-reminder';

/** Reminder settings, stored on the phone (issue #8). */
export type ReminderSettings = { enabled: boolean; hour: number };

export const DEFAULT_REMINDER_SETTINGS: ReminderSettings = { enabled: true, hour: DEFAULT_REMINDER_HOUR };

const KEY = 'smartfridge.reminder';

const listeners = new Set<() => void>();

/** Runs `listener` when the settings change or items change; returns an unsubscribe function. */
export function onReminderInputsChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Call after adding, consuming, wasting or editing items, so the reminder text is
 * recomputed (e.g. from the Fridge and Review screens).
 */
export function notifyItemsChanged(): void {
  listeners.forEach((l) => l());
}

export function clampHour(hour: number): number {
  return ((Math.round(hour) % 24) + 24) % 24;
}

export async function loadReminderSettings(): Promise<ReminderSettings> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return DEFAULT_REMINDER_SETTINGS;
    const saved = JSON.parse(raw) as Partial<ReminderSettings>;
    return {
      enabled: typeof saved.enabled === 'boolean' ? saved.enabled : DEFAULT_REMINDER_SETTINGS.enabled,
      hour: typeof saved.hour === 'number' ? clampHour(saved.hour) : DEFAULT_REMINDER_SETTINGS.hour,
    };
  } catch {
    return DEFAULT_REMINDER_SETTINGS;
  }
}

export async function saveReminderSettings(settings: ReminderSettings): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify({ ...settings, hour: clampHour(settings.hour) }));
  listeners.forEach((l) => l());
}
