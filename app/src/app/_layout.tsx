import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router';
import { Stack } from 'expo-router/stack';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { StyleSheet, useColorScheme } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { ExpiryReminder } from '@/components/expiry-reminder';
import { OfflineBanner } from '@/components/offline-banner';
import { AuthProvider, useAuth } from '@/lib/auth';
import { ItemsProvider } from '@/lib/items-store';

SplashScreen.preventAutoHideAsync();

/** Keeps the splash screen up until sign-in has finished (or failed). */
function HideSplashWhenReady() {
  const auth = useAuth();
  useEffect(() => {
    if (auth.status !== 'loading') SplashScreen.hideAsync();
  }, [auth.status]);
  return null;
}

export default function RootLayout() {
  const colorScheme = useColorScheme();
  return (
    <GestureHandlerRootView style={styles.root}>
      <AuthProvider>
        <ItemsProvider>
          <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
            <HideSplashWhenReady />
            <ExpiryReminder />
            <OfflineBanner />
            <Stack>
              <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
              <Stack.Screen name="item/[id]" options={{ presentation: 'modal' }} />
              <Stack.Screen name="scan" options={{ presentation: 'modal' }} />
              <Stack.Screen name="review/[receiptId]" />
            </Stack>
          </ThemeProvider>
        </ItemsProvider>
      </AuthProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({ root: { flex: 1 } });
