import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';

import AppTabs from '@/components/app-tabs';
import { ExpiryReminder } from '@/components/expiry-reminder';
import { OfflineBanner } from '@/components/offline-banner';
import { AuthProvider, useAuth } from '@/lib/auth';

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
    <AuthProvider>
      <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
        <HideSplashWhenReady />
        <ExpiryReminder />
        <OfflineBanner />
        <AppTabs />
      </ThemeProvider>
    </AuthProvider>
  );
}
