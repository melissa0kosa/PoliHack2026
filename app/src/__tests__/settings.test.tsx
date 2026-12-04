import mockAsyncStorage from '@react-native-async-storage/async-storage/jest/async-storage-mock';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, screen } from '@testing-library/react-native';

import SettingsScreen from '@/app/(tabs)/settings';
import { loadReminderSettings, onReminderInputsChanged } from '@/lib/reminder-settings';

jest.mock('@react-native-async-storage/async-storage', () => mockAsyncStorage);

// The first render compiles the whole screen tree; on a cold Jest cache that takes >5 s.
jest.setTimeout(30_000);

beforeEach(() => AsyncStorage.clear());

describe('Settings screen', () => {
  it('shows the reminder at 18:00 by default', async () => {
    await render(<SettingsScreen />);
    expect(screen.getByText('Daily expiry reminder')).toBeTruthy();
    expect(await screen.findByText('18:00')).toBeTruthy();
  });

  it('changes the reminder time and saves it', async () => {
    const changed = jest.fn();
    const unsubscribe = onReminderInputsChanged(changed);
    await render(<SettingsScreen />);
    await screen.findByText('18:00');
    await fireEvent.press(screen.getByLabelText('Later'));
    expect(await screen.findByText('19:00')).toBeTruthy();
    await expect(loadReminderSettings()).resolves.toEqual({ enabled: true, hour: 19 });
    expect(changed).toHaveBeenCalled();
    unsubscribe();
  });

  it('turns the reminder off', async () => {
    await render(<SettingsScreen />);
    await screen.findByText('18:00');
    await fireEvent(screen.getByLabelText('Daily expiry reminder'), 'valueChange', false);
    await expect(loadReminderSettings()).resolves.toEqual({ enabled: false, hour: 18 });
  });

  it('loads saved settings', async () => {
    await AsyncStorage.setItem('smartfridge.reminder', JSON.stringify({ enabled: true, hour: 7 }));
    await render(<SettingsScreen />);
    expect(await screen.findByText('07:00')).toBeTruthy();
  });
});
