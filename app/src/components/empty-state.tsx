import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';

import { ThemedText } from './themed-text';
import { ThemedView } from './themed-view';

type Props = { title: string; heading: string; message: string };

/** Screen title plus a centred message, for tabs that have no data yet. */
export function EmptyState({ title, heading, message }: Props) {
  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ThemedText type="subtitle">{title}</ThemedText>
        <ThemedView style={styles.center}>
          <ThemedText type="default" style={styles.text}>
            {heading}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary" style={styles.text}>
            {message}
          </ThemedText>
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
  },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: Spacing.two },
  text: { textAlign: 'center' },
});
