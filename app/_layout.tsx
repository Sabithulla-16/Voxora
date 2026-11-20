import React, { useEffect } from 'react';
import { Stack, useRouter } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ThemeProvider, useTheme } from '../src/theme';
import { AuthProvider } from '../src/contexts';
import { notificationService } from '../src/services';
import { wsTransport } from '../src/services/messaging/wsTransport';
import { AppLockOverlay } from '../src/components';

function RootNavigation() {
  const { colors } = useTheme();
  const router = useRouter();

  useEffect(() => {
    notificationService.initNotifications(router);
  }, [router]);

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: 'slide_from_right',
        contentStyle: { backgroundColor: colors.bg },
      }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen name="onboarding" options={{ headerShown: false }} />
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="chats" options={{ headerShown: false }} />
      <Stack.Screen name="settings" options={{ headerShown: false }} />
    </Stack>
  );
}

function RootInner() {
  const { colors } = useTheme();
  return (
    <SafeAreaProvider style={{ flex: 1, backgroundColor: colors.bg }}>
      <AuthProvider>
        <RootNavigation />
        <AppLockOverlay />
      </AuthProvider>
    </SafeAreaProvider>
  );
}

export default function RootLayout() {
  return (
    <ThemeProvider initialMode="system">
      <RootInner />
    </ThemeProvider>
  );
}
