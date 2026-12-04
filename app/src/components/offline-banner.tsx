import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '@/lib/auth';

import { ThemedText } from './themed-text';
import { ThemedView } from './themed-view';

/** Shown when the app could not sign in to Supabase. */
export function OfflineBanner() {
  const auth = useAuth();
  if (auth.status !== 'offline') return null;
  return (
    <ThemedView type="backgroundElement" testID="offline-banner">
      <SafeAreaView edges={['top']} style={styles.inner}>
        <ThemedText type="small">Offline mode: {auth.reason}</ThemedText>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  inner: { paddingHorizontal: 16, paddingBottom: 8 },
});
