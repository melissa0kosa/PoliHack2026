import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { Accent, Spacing } from '@/constants/theme';
import { parseISODate, toISODate } from '@/lib/expiry';

import { ThemedText } from './themed-text';

type Props = { value: string; onChange: (iso: string) => void };

/** "Pick a date…" link: native dialog on Android, inline calendar on iOS. */
export function DatePickerButton({ value, onChange }: Props) {
  const [showInline, setShowInline] = useState(false);

  const open = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: parseISODate(value),
        mode: 'date',
        onValueChange: (_event, date) => onChange(toISODate(date)),
      });
    } else {
      setShowInline((v) => !v);
    }
  };

  return (
    <View>
      <Pressable onPress={open} accessibilityRole="button" hitSlop={8} style={styles.link}>
        <ThemedText type="smallBold" style={{ color: Accent }}>
          {showInline ? 'Hide calendar' : 'Pick a date…'}
        </ThemedText>
      </Pressable>
      {showInline && Platform.OS !== 'android' && (
        <DateTimePicker
          value={parseISODate(value)}
          mode="date"
          display="inline"
          onValueChange={(_event, date) => onChange(toISODate(date))}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  link: { paddingVertical: Spacing.two },
});
