import React, { useMemo, useCallback } from 'react';
import { Tabs, useSegments } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../src/theme';

export default function TabsLayout() {
  const { colors, typography } = useTheme();
  const segments = useSegments();

  // Hide the bottom tab bar when inside a child screen (like [number] in chats or contacts)
  const shouldHideTabBar = useMemo(() => {
    return segments.includes('[number]');
  }, [segments]);

  const screenOptions = useMemo(
    () => ({
      headerShown: false,
      sceneStyle: { backgroundColor: colors.bg },
      sceneContainerStyle: { backgroundColor: colors.bg },
      tabBarActiveTintColor: colors.accent,
      tabBarInactiveTintColor: colors.secondary,
      tabBarStyle: {
        backgroundColor: colors.surface,
        borderTopColor: colors.border,
        borderTopWidth: 1,
        height: 60,
        paddingBottom: 8,
        paddingTop: 8,
        display: shouldHideTabBar ? ('none' as const) : ('flex' as const),
      },
      tabBarLabelStyle: {
        fontSize: typography.fontSize.caption,
        fontWeight: typography.fontWeight.medium,
      },
    }),
    [colors, typography, shouldHideTabBar]
  );

  const renderChatsIcon = useCallback(
    (props: any) => (
      <Ionicons
        name={props.focused ? 'chatbubbles' : 'chatbubbles-outline'}
        size={props.size || 22}
        color={props.color ? String(props.color) : colors.secondary}
      />
    ),
    [colors.secondary]
  );

  const renderCallsIcon = useCallback(
    (props: any) => (
      <Ionicons
        name={props.focused ? 'call' : 'call-outline'}
        size={props.size || 22}
        color={props.color ? String(props.color) : colors.secondary}
      />
    ),
    [colors.secondary]
  );

  const renderContactsIcon = useCallback(
    (props: any) => (
      <Ionicons
        name={props.focused ? 'people' : 'people-outline'}
        size={props.size || 22}
        color={props.color ? String(props.color) : colors.secondary}
      />
    ),
    [colors.secondary]
  );

  const renderSettingsIcon = useCallback(
    (props: any) => (
      <Ionicons
        name={props.focused ? 'settings' : 'settings-outline'}
        size={props.size || 22}
        color={props.color ? String(props.color) : colors.secondary}
      />
    ),
    [colors.secondary]
  );

  return (
    <Tabs screenOptions={screenOptions}>
      <Tabs.Screen
        name="chats"
        options={{
          title: 'Chats',
          tabBarIcon: renderChatsIcon,
        }}
      />
      <Tabs.Screen
        name="calls"
        options={{
          title: 'Calls',
          tabBarIcon: renderCallsIcon,
        }}
      />
      <Tabs.Screen
        name="contacts"
        options={{
          title: 'Contacts',
          tabBarIcon: renderContactsIcon,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Settings',
          tabBarIcon: renderSettingsIcon,
        }}
      />
      <Tabs.Screen
        name="index"
        options={{
          href: null,
        }}
      />
    </Tabs>
  );
}
