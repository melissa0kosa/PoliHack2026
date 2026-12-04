import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';

import { ReviewList } from '@/components/review-list';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useItems } from '@/lib/items-store';
import { clearPendingReceipt, getPendingReceipt, type ParsedReceipt } from '@/lib/receipt-scan';
import { supabase } from '@/lib/supabase';

type Load = { status: 'loading' } | { status: 'ready'; receipt: ParsedReceipt } | { status: 'missing' };

/** Loads a parsed receipt saved by parse-receipt (after an app restart, the in-memory copy is gone). */
async function loadReceipt(receiptId: string): Promise<ParsedReceipt | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('receipts')
    .select('store, purchase_date, lines, status')
    .eq('id', receiptId)
    .maybeSingle();
  if (error || !data || data.status !== 'parsed' || !Array.isArray(data.lines)) return null;
  return {
    store: data.store,
    purchaseDate: data.purchase_date,
    products: data.lines as unknown as ParsedReceipt['products'],
  };
}

/** Review products from a scanned receipt (issue #6), then add them to the fridge. */
export default function ReviewScreen() {
  const { receiptId } = useLocalSearchParams<{ receiptId: string }>();
  const { addMany } = useItems();
  // Read once: it is cleared after adding, and the screen must not reload then.
  const [pending] = useState(() => getPendingReceipt(receiptId));
  const [load, setLoad] = useState<Load>(pending ? { status: 'ready', receipt: pending } : { status: 'loading' });

  useEffect(() => {
    if (pending) return;
    let active = true;
    loadReceipt(receiptId).then(
      (receipt) => active && setLoad(receipt ? { status: 'ready', receipt } : { status: 'missing' }),
      () => active && setLoad({ status: 'missing' }),
    );
    return () => {
      active = false;
    };
  }, [pending, receiptId]);

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen options={{ title: 'Review products' }} />
      {load.status === 'loading' && <ActivityIndicator style={styles.center} />}
      {load.status === 'missing' && (
        <ThemedView style={styles.center}>
          <ThemedText themeColor="textSecondary" style={styles.text}>
            This receipt could not be found. Scan it again from the Fridge.
          </ThemedText>
        </ThemedView>
      )}
      {load.status === 'ready' && (
        <ReviewList
          receipt={load.receipt}
          receiptId={receiptId}
          onSubmit={addMany}
          onDone={() => {
            clearPendingReceipt(receiptId);
            router.dismissTo('/(tabs)');
          }}
        />
      )}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.four },
  text: { textAlign: 'center' },
});
