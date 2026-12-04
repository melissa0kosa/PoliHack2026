import mockAsyncStorage from '@react-native-async-storage/async-storage/jest/async-storage-mock';
import {
  countExpiringSoon,
  localDateString,
  nextFireDate,
  RECIPES_URL,
  REMINDER_CHANNEL_ID,
  REMINDER_ID,
  reminderContent,
  updateExpiryReminder,
  urlFromNotificationData,
} from '@/lib/expiry-reminder';
import { clampHour } from '@/lib/reminder-settings';

jest.mock('@react-native-async-storage/async-storage', () => mockAsyncStorage);

function fakeNotifications() {
  return {
    cancelScheduledNotificationAsync: jest.fn(async () => {}),
    scheduleNotificationAsync: jest.fn(async () => REMINDER_ID),
  };
}

// 4 December 2026, local time
const at = (hour: number, minute = 0) => new Date(2026, 11, 4, hour, minute);

describe('nextFireDate', () => {
  it('is today when the reminder hour is still ahead', () => {
    expect(localDateString(nextFireDate(at(9), 18))).toBe('2026-12-04');
  });

  it('is tomorrow once the reminder hour has passed', () => {
    expect(localDateString(nextFireDate(at(18), 18))).toBe('2026-12-05');
    expect(localDateString(nextFireDate(at(21, 30), 18))).toBe('2026-12-05');
  });

  it('crosses month ends', () => {
    expect(localDateString(nextFireDate(new Date(2026, 11, 31, 20), 8))).toBe('2027-01-01');
  });
});

describe('countExpiringSoon', () => {
  const items = [
    { expiryDate: '2026-12-03' }, // expired: not counted
    { expiryDate: '2026-12-04' }, // today
    { expiryDate: '2026-12-05' },
    { expiryDate: '2026-12-06' }, // day after tomorrow: still "next 2 days"
    { expiryDate: '2026-12-07' }, // too far
    { expiryDate: null },
  ];

  it('counts items expiring on the day or within the next 2 days', () => {
    expect(countExpiringSoon(items, '2026-12-04')).toBe(3);
    expect(countExpiringSoon(items, '2026-12-05')).toBe(3);
    expect(countExpiringSoon([], '2026-12-04')).toBe(0);
  });
});

describe('reminderContent', () => {
  it('says how many items expire and invites a tap', () => {
    expect(reminderContent(3)?.body).toBe('3 items expire in the next 2 days — tap for a recipe');
    expect(reminderContent(1)?.body).toBe('1 item expires in the next 2 days — tap for a recipe');
  });

  it('is null when nothing expires soon', () => {
    expect(reminderContent(0)).toBeNull();
  });
});

describe('updateExpiryReminder', () => {
  const soon = [{ expiryDate: '2026-12-05' }, { expiryDate: '2026-12-06' }];

  it('replaces the previous reminder with one daily notification at the chosen hour', async () => {
    const n = fakeNotifications();
    await expect(updateExpiryReminder(n, { items: soon, enabled: true, hour: 19, now: at(10) })).resolves.toBe(
      'scheduled',
    );
    expect(n.cancelScheduledNotificationAsync).toHaveBeenCalledWith(REMINDER_ID);
    expect(n.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
    expect(n.scheduleNotificationAsync).toHaveBeenCalledWith({
      identifier: REMINDER_ID,
      content: {
        title: 'Smart Fridge',
        body: '2 items expire in the next 2 days — tap for a recipe',
        data: { url: RECIPES_URL },
      },
      trigger: { type: 'daily', hour: 19, minute: 0, channelId: REMINDER_CHANNEL_ID },
    });
  });

  it('counts for the day it will fire: after the hour, tomorrow', async () => {
    const n = fakeNotifications();
    // at 20:00 on the 4th the next reminder is on the 5th; 2026-12-04 is then expired
    await updateExpiryReminder(n, {
      items: [{ expiryDate: '2026-12-04' }, { expiryDate: '2026-12-07' }],
      enabled: true,
      hour: 18,
      now: at(20),
    });
    const [[request]] = n.scheduleNotificationAsync.mock.calls as unknown as [[{ content: { body: string } }]];
    expect(request.content.body).toBe('1 item expires in the next 2 days — tap for a recipe');
  });

  it('schedules nothing when no item expires soon', async () => {
    const n = fakeNotifications();
    await expect(
      updateExpiryReminder(n, { items: [{ expiryDate: '2027-01-01' }], enabled: true, hour: 18, now: at(9) }),
    ).resolves.toBe('none');
    expect(n.cancelScheduledNotificationAsync).toHaveBeenCalledWith(REMINDER_ID);
    expect(n.scheduleNotificationAsync).not.toHaveBeenCalled();
  });

  it('only cancels when the reminder is switched off', async () => {
    const n = fakeNotifications();
    await expect(updateExpiryReminder(n, { items: soon, enabled: false, hour: 18, now: at(9) })).resolves.toBe('none');
    expect(n.cancelScheduledNotificationAsync).toHaveBeenCalledWith(REMINDER_ID);
    expect(n.scheduleNotificationAsync).not.toHaveBeenCalled();
  });

  it('never has more than one reminder, however often it is recomputed', async () => {
    const n = fakeNotifications();
    for (let i = 0; i < 3; i++) await updateExpiryReminder(n, { items: soon, enabled: true, hour: 18, now: at(9) });
    const ids = (n.scheduleNotificationAsync.mock.calls as unknown as [{ identifier: string }][]).map(
      ([r]) => r.identifier,
    );
    expect(new Set(ids)).toEqual(new Set([REMINDER_ID]));
    expect(n.cancelScheduledNotificationAsync).toHaveBeenCalledTimes(3);
  });
});

describe('urlFromNotificationData', () => {
  it('opens Recipes only for our reminder', () => {
    expect(urlFromNotificationData({ url: '/recipes' })).toBe('/recipes');
    expect(urlFromNotificationData({ url: 'https://evil.example' })).toBeNull();
    expect(urlFromNotificationData(undefined)).toBeNull();
  });
});

describe('clampHour', () => {
  it('wraps around the clock', () => {
    expect(clampHour(24)).toBe(0);
    expect(clampHour(-1)).toBe(23);
    expect(clampHour(18)).toBe(18);
  });
});
