import React from 'react';
import { Stack } from 'expo-router';

export default function ChatsRouteLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: 'slide_from_right',
      }}
    >
      <Stack.Screen name="[number]/info" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="forward" options={{ animation: 'slide_from_bottom' }} />
      <Stack.Screen name="[number]/search" options={{ animation: 'fade' }} />
      <Stack.Screen name="media-viewer" options={{ presentation: 'fullScreenModal', animation: 'fade' }} />
      <Stack.Screen name="document-preview" options={{ animation: 'slide_from_right' }} />
      <Stack.Screen name="shared-media" options={{ animation: 'slide_from_right' }} />
    </Stack>
  );
}
