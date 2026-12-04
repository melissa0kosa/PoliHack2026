import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '@/lib/auth';
import { useConnection } from '@/lib/connection';

import { ThemedText } from './themed-text';
import { ThemedView } from './themed-view';

function syncedAgo(iso: string | null): string {
  if (!iso) return '';
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return ' · updated just now';
  if (minutes < 60) return ` · updated ${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  return hours < 24 ? ` · updated ${hours} h ago` : ' · updated over a day ago';
}

/** Shown without internet (saved data, changes waiting) or when sign-in never worked (sample data). */
export function OfflineBanner() {
  const auth = useAuth();
  const { online, pending, lastSyncedAt } = useConnection();

  let message: string | null = null;
  if (auth.status === 'offline') {
    message = `Offline mode: ${auth.reason}`;
  } else if (!online) {
    const waiting = pending > 0 ? ` · ${pending} ${pending === 1 ? 'change' : 'changes'} will sync` : '';
    message = `You're offline, showing saved data${syncedAgo(lastSyncedAt)}${waiting}`;
  }
  if (!message) return null;

  return (
    <ThemedView type="backgroundElement" testID="offline-banner">
      <SafeAreaView edges={['top']} style={styles.inner}>
        <ThemedText type="small" accessibilityRole="alert">
          {message}
        </ThemedText>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  inner: { paddingHorizontal: 16, paddingBottom: 8 },
});
