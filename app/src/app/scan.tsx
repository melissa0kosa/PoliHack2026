import { File } from 'expo-file-system';
import { randomUUID } from 'expo-crypto';
import { Stack, router } from 'expo-router';
import { useMemo } from 'react';

import { ReceiptScanner } from '@/components/receipt-scanner';
import { ThemedView } from '@/components/themed-view';
import { useAuth } from '@/lib/auth';
import { pickReceiptPhoto, prepareReceiptPhoto } from '@/lib/photo';
import { demoScanService, setPendingReceipt, supabaseScanService } from '@/lib/receipt-scan';
import { supabase } from '@/lib/supabase';

/** Set EXPO_PUBLIC_DEMO_SCAN=true in app/.env to test without using the shared AI quota. */
const forceDemo = process.env.EXPO_PUBLIC_DEMO_SCAN === 'true';

/** Receipt scan (issue #5), opened from the Fridge + button. */
export default function ScanScreen() {
  const auth = useAuth();
  const demo = forceDemo || auth.status !== 'signedIn' || !supabase;
  const service = useMemo(
    () =>
      demo || !supabase
        ? demoScanService()
        : supabaseScanService(supabase, {
            readFile: (uri) => new File(uri).arrayBuffer(),
            uuid: randomUUID,
          }),
    [demo],
  );

  return (
    <ThemedView style={{ flex: 1 }}>
      <Stack.Screen options={{ title: 'Scan receipt' }} />
      <ReceiptScanner
        service={service}
        demo={demo}
        pickPhoto={pickReceiptPhoto}
        preparePhoto={prepareReceiptPhoto}
        onParsed={(receiptId, receipt) => {
          setPendingReceipt(receiptId, receipt);
          router.replace({ pathname: '/review/[receiptId]', params: { receiptId } });
        }}
      />
    </ThemedView>
  );
}
