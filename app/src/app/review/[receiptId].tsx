import { Stack, useLocalSearchParams } from 'expo-router';
import { FlatList, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { categoryInfo } from '@/lib/categories';
import { getPendingReceipt } from '@/lib/receipt-scan';

/** Placeholder: lists what was read from the receipt. Issue #6 turns this into the Review screen. */
export default function ReviewScreen() {
  const { receiptId } = useLocalSearchParams<{ receiptId: string }>();
  const receipt = getPendingReceipt(receiptId);

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen options={{ title: 'Review products' }} />
      <FlatList
        data={receipt?.products ?? []}
        keyExtractor={(_, i) => String(i)}
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          <ThemedText type="small" themeColor="textSecondary">
            {receipt ? `${receipt.store ?? 'Unknown store'} · ${receipt.products.length} products` : 'Receipt not found.'}
          </ThemedText>
        }
        renderItem={({ item }) => (
          <ThemedText>
            {categoryInfo(item.category).emoji} {item.name} · {item.quantity} {item.unit ?? ''}
          </ThemedText>
        )}
      />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.two },
});
