import React from 'react';
import { Stack } from 'expo-router';
import { useTheme } from '../../src/theme';

export default function ChatsRouteLayout() {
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
      <Stack.Screen name="new-message" options={{ animation: 'slide_from_bottom' }} />
      <Stack.Screen name="[number]/info" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="forward" options={{ animation: 'slide_from_bottom' }} />
      <Stack.Screen name="[number]/search" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen
        name="media-viewer"
        options={{
          presentation: 'fullScreenModal',
          animation: 'slide_from_bottom',
          contentStyle: { backgroundColor: '#000000' },
        }}
      />
      <Stack.Screen name="document-preview" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="shared-media" options={{ animation: 'slide_from_right' }} />
    </Stack>
  );
}
