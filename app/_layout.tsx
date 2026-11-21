import React, { useEffect, useMemo } from 'react';
import {
  Stack,
  useRouter,
  ThemeProvider as NavThemeProvider,
  DarkTheme,
  DefaultTheme,
} from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ThemeProvider, useTheme } from '../src/theme';
import { AuthProvider } from '../src/contexts';
import { notificationService, wsClient, accountLifecycle } from '../src/services';
import { serverHealth } from '../src/services/api/serverHealth';
import { AppLockOverlay } from '../src/components';
import { GlobalErrorBoundary, FeedbackProvider } from '../src/components/feedback';

function RootNavigation() {
  const { colors, isDark } = useTheme();
  const router = useRouter();

  useEffect(() => {
    // Warm up the backend server immediately on app launch
    serverHealth.warmup();
    notificationService.initNotifications(router);

    // Handle WebSocket close with "Signed in on another device" code 4003 or session revoked 4002
    const unsubRevoked = wsClient.onRevoked(async (reason) => {
      console.warn(`[RootNavigation] Session revoked by server: ${reason}`);
      await accountLifecycle.closeAccount({ eraseData: false });
      router.replace({
        pathname: '/onboarding/login',
        params: { reason },
      });
    });

    return () => {
      unsubRevoked();
    };
  }, [router]);

  const navTheme = useMemo(() => {
    const baseTheme = isDark ? DarkTheme : DefaultTheme;
    return {
      ...baseTheme,
      dark: isDark,
      colors: {
        ...baseTheme.colors,
        background: colors.bg,
        card: colors.surface,
        text: colors.text,
        border: colors.border,
        primary: colors.accent,
      },
    };
  }, [isDark, colors]);

  return (
    <NavThemeProvider value={navTheme}>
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
        <Stack.Screen name="contacts" options={{ headerShown: false }} />
        <Stack.Screen name="settings" options={{ headerShown: false }} />
      </Stack>
    </NavThemeProvider>
  );
}

function RootInner() {
  const { colors } = useTheme();
  return (
    <SafeAreaProvider style={{ flex: 1, backgroundColor: colors.bg }}>
      <GlobalErrorBoundary>
        <AuthProvider>
          <FeedbackProvider>
            <RootNavigation />
            <AppLockOverlay />
          </FeedbackProvider>
        </AuthProvider>
      </GlobalErrorBoundary>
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
