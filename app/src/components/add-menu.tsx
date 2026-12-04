import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { ThemedText } from './themed-text';

export type AddChoice = 'scan' | 'manual' | 'leftover';

const OPTIONS: { choice: AddChoice; emoji: string; title: string; subtitle: string }[] = [
  { choice: 'scan', emoji: '🧾', title: 'Scan receipt', subtitle: 'Add everything you bought at once' },
  { choice: 'manual', emoji: '✏️', title: 'Add manually', subtitle: 'Type in one product' },
  { choice: 'leftover', emoji: '🍲', title: 'Add leftover', subtitle: 'A cooked dish, keeps 3 days' },
];

type Props = { visible: boolean; onClose: () => void; onChoose: (choice: AddChoice) => void };

/** Bottom sheet opened by the Fridge + button. */
export function AddMenu({ visible, onClose, onChoose }: Props) {
  const theme = useTheme();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close menu" />
      <View style={[styles.sheet, { backgroundColor: theme.background }]}>
        <SafeAreaView edges={['bottom']}>
          {OPTIONS.map((o) => (
            <Pressable
              key={o.choice}
              accessibilityRole="button"
              onPress={() => {
                onClose();
                onChoose(o.choice);
              }}
              style={({ pressed }) => [
                styles.option,
                pressed && { backgroundColor: theme.backgroundSelected },
              ]}>
              <ThemedText style={styles.emoji}>{o.emoji}</ThemedText>
              <View style={styles.text}>
                <ThemedText>{o.title}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {o.subtitle}
                </ThemedText>
              </View>
            </Pressable>
          ))}
          <Pressable accessibilityRole="button" onPress={onClose} style={styles.cancel}>
            <ThemedText themeColor="textSecondary">Cancel</ThemedText>
          </Pressable>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: Spacing.three,
    paddingHorizontal: Spacing.three,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: 12,
  },
  emoji: { fontSize: 28, lineHeight: 34 },
  text: { flex: 1 },
  cancel: { alignItems: 'center', padding: Spacing.three },
});
