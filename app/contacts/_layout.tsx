import React from 'react';
import { Stack } from 'expo-router';
import { useTheme } from '../../src/theme';

export default function ContactsRouteLayout() {
  const { colors } = useTheme();

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: 'slide_from_right',
        contentStyle: { backgroundColor: colors.bg },
      }}
    >
      <Stack.Screen name="[number]" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="add" options={{ animation: 'slide_from_bottom' }} />
    </Stack>
  );
}
