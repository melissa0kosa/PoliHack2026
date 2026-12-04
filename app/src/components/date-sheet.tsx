import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Accent, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { parseISODate, toISODate } from '@/lib/expiry';

import { ThemedText } from './themed-text';

type Request = { value: string; onPick: (iso: string) => void };

/**
 * A date picker that opens on demand: the native dialog on Android, a bottom
 * sheet with a calendar on iOS. Render `sheet` once and call `open` from rows.
 */
export function useDateSheet() {
  const theme = useTheme();
  const [request, setRequest] = useState<Request | null>(null);
  const [draft, setDraft] = useState<string | null>(null);

  const open = (value: string, onPick: (iso: string) => void) => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: parseISODate(value),
        mode: 'date',
        onValueChange: (_event, date) => onPick(toISODate(date)),
      });
      return;
    }
    setDraft(value);
    setRequest({ value, onPick });
  };

  const close = () => setRequest(null);

  const sheet =
    Platform.OS === 'android' ? null : (
      <Modal visible={request !== null} transparent animationType="slide" onRequestClose={close}>
        <Pressable style={styles.backdrop} onPress={close} accessibilityLabel="Close calendar" />
        <View style={[styles.sheet, { backgroundColor: theme.background }]}>
          <SafeAreaView edges={['bottom']}>
            {request && (
              <DateTimePicker
                value={parseISODate(draft ?? request.value)}
                mode="date"
                display="inline"
                onValueChange={(_event, date) => setDraft(toISODate(date))}
              />
            )}
            <Pressable
              accessibilityRole="button"
              style={styles.done}
              onPress={() => {
                if (request && draft) request.onPick(draft);
                close();
              }}>
              <ThemedText type="smallBold" style={styles.doneText}>
                Done
              </ThemedText>
            </Pressable>
          </SafeAreaView>
        </View>
      </Modal>
    );

  return { open, sheet };
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: Spacing.three },
  done: { backgroundColor: Accent, borderRadius: 12, paddingVertical: Spacing.three, alignItems: 'center' },
  doneText: { color: '#ffffff', fontSize: 16 },
});
