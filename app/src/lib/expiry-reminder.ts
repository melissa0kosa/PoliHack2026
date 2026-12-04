import type * as Notifications from 'expo-notifications';

/**
 * Daily expiry reminder (issue #8): one local notification a day at the user's
 * chosen hour, "N items expire in the next 2 days — tap for a recipe".
 * Pure logic; the notification module is passed in so it can be tested.
 */

/** Fixed id, so rescheduling replaces the reminder instead of adding a second one. */
export const REMINDER_ID = 'daily-expiry-reminder';
export const REMINDER_CHANNEL_ID = 'expiry-reminder';
export const DEFAULT_REMINDER_HOUR = 18;
/** "Expiring soon" = expires today, tomorrow or the day after. */
export const SOON_DAYS = 2;
/** Where a tap on the notification goes. */
export const RECIPES_URL = '/recipes';

export type ReminderItem = { expiryDate: string | null };

export type ReminderNotifications = Pick<
  typeof Notifications,
  'scheduleNotificationAsync' | 'cancelScheduledNotificationAsync'
>;

const DAY_MS = 86_400_000;

/** YYYY-MM-DD of a date in the phone's time zone. */
export function localDateString(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** The next time the reminder fires: today at `hour` if that is still ahead, else tomorrow. */
export function nextFireDate(now: Date, hour: number): Date {
  const fire = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, 0, 0, 0);
  if (fire.getTime() <= now.getTime()) fire.setDate(fire.getDate() + 1);
  return fire;
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / DAY_MS);
}

/** Active items that expire on `day` or within SOON_DAYS after it (already expired ones are not counted). */
export function countExpiringSoon(items: ReminderItem[], day: string): number {
  return items.filter((i) => {
    if (!i.expiryDate) return false;
    const d = daysBetween(day, i.expiryDate);
    return d >= 0 && d <= SOON_DAYS;
  }).length;
}

/** Notification text, or null when nothing expires soon (no reminder = no spam). */
export function reminderContent(count: number): { title: string; body: string } | null {
  if (count <= 0) return null;
  const items = count === 1 ? '1 item expires' : `${count} items expire`;
  return { title: 'Smart Fridge', body: `${items} in the next 2 days — tap for a recipe` };
}

export type ReminderOptions = {
  items: ReminderItem[];
  enabled: boolean;
  hour: number;
  now?: Date;
};

/**
 * Replaces the daily reminder with one computed for its next firing.
 * Called on app start, when the app comes back to the foreground, when items change
 * and when the settings change, so the text stays current. At most one is ever
 * scheduled because it always uses REMINDER_ID.
 */
export async function updateExpiryReminder(
  notifications: ReminderNotifications,
  { items, enabled, hour, now = new Date() }: ReminderOptions,
): Promise<'scheduled' | 'none'> {
  await notifications.cancelScheduledNotificationAsync(REMINDER_ID);
  if (!enabled) return 'none';

  const content = reminderContent(countExpiringSoon(items, localDateString(nextFireDate(now, hour))));
  if (!content) return 'none';

  await notifications.scheduleNotificationAsync({
    identifier: REMINDER_ID,
    content: { ...content, data: { url: RECIPES_URL } },
    trigger: {
      type: 'daily' as Notifications.SchedulableTriggerInputTypes.DAILY,
      hour,
      minute: 0,
      channelId: REMINDER_CHANNEL_ID,
    },
  });
  return 'scheduled';
}

/** The route to open for a tapped notification, if it is one of ours. */
export function urlFromNotificationData(data: unknown): string | null {
  const url = (data as { url?: unknown } | null | undefined)?.url;
  return url === RECIPES_URL ? url : null;
}
