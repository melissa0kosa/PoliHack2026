import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Switch } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import {
  clampHour,
  DEFAULT_REMINDER_SETTINGS,
  loadReminderSettings,
  saveReminderSettings,
  type ReminderSettings,
} from '@/lib/reminder-settings';

const formatHour = (hour: number) => `${String(hour).padStart(2, '0')}:00`;

/** Settings: daily expiry reminder on/off and time (issue #8). */
export default function SettingsScreen() {
  const [settings, setSettings] = useState<ReminderSettings>(DEFAULT_REMINDER_SETTINGS);

  useEffect(() => {
    loadReminderSettings().then(setSettings);
  }, []);

  const update = (next: ReminderSettings) => {
    setSettings(next);
    saveReminderSettings(next).catch(() => {});
  };

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ThemedText type="subtitle">Settings</ThemedText>

        <ThemedView type="backgroundElement" style={styles.card}>
          <ThemedView type="backgroundElement" style={styles.row}>
            <ThemedView type="backgroundElement" style={styles.label}>
              <ThemedText type="default">Daily expiry reminder</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                One notification a day when food expires in the next 2 days.
              </ThemedText>
            </ThemedView>
            <Switch
              accessibilityLabel="Daily expiry reminder"
              value={settings.enabled}
              onValueChange={(enabled) => update({ ...settings, enabled })}
            />
          </ThemedView>

          <ThemedView type="backgroundElement" style={[styles.row, !settings.enabled && styles.disabled]}>
            <ThemedText type="default">Reminder time</ThemedText>
            <ThemedView type="backgroundElement" style={styles.stepper}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Earlier"
                disabled={!settings.enabled}
                onPress={() => update({ ...settings, hour: clampHour(settings.hour - 1) })}
                style={styles.stepButton}>
                <ThemedText type="default">−</ThemedText>
              </Pressable>
              <ThemedText type="smallBold" style={styles.time}>
                {formatHour(settings.hour)}
              </ThemedText>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Later"
                disabled={!settings.enabled}
                onPress={() => update({ ...settings, hour: clampHour(settings.hour + 1) })}
                style={styles.stepButton}>
                <ThemedText type="default">+</ThemedText>
              </Pressable>
            </ThemedView>
          </ThemedView>
        </ThemedView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, flexDirection: 'row', justifyContent: 'center' },
  safeArea: {
    flex: 1,
    maxWidth: MaxContentWidth,
    paddingHorizontal: Spacing.four,
    paddingBottom: BottomTabInset + Spacing.three,
    gap: Spacing.four,
  },
  card: { borderRadius: 16, padding: Spacing.three, gap: Spacing.three },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.three },
  label: { flex: 1, gap: Spacing.one },
  disabled: { opacity: 0.4 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  stepButton: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  time: { minWidth: 48, textAlign: 'center' },
});
