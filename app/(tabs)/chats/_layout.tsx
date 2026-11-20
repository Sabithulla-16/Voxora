import React from 'react';
import { Stack } from 'expo-router';

export default function ChatsLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: 'none',
      }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen name="new-message" options={{ animation: 'slide_from_bottom' }} />
      <Stack.Screen name="[number]" options={{ animation: 'none' }} />
    </Stack>
  );
}
