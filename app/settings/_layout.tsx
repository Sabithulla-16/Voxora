import React from 'react';
import { Stack } from 'expo-router';
import { useTheme } from '../../src/theme';

export default function SettingsLayout() {
  const { colors } = useTheme();

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: 'slide_from_right',
        contentStyle: { backgroundColor: colors.bg },
      }}
    >
      <Stack.Screen name="profile" />
      <Stack.Screen name="edit-profile" />
      <Stack.Screen name="appearance" />
      <Stack.Screen name="notifications" />
      <Stack.Screen name="privacy" />
      <Stack.Screen name="security" />
      <Stack.Screen name="storage" />
      <Stack.Screen name="calling" />
      <Stack.Screen name="call-troubleshoot" />
      <Stack.Screen name="account" />
      <Stack.Screen name="blocked" />
    </Stack>
  );
}
