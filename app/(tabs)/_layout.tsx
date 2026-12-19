import React, { useMemo, useCallback } from 'react';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../src/theme';
import { hapticFeedback } from '../../src/services/haptics';

export default function TabsLayout() {
  const { colors, typography } = useTheme();
  const insets = useSafeAreaInsets();

  const screenOptions = useMemo(
    () => ({
      headerShown: false,
      lazy: true,
      sceneStyle: { backgroundColor: colors.bg },
      sceneContainerStyle: { backgroundColor: colors.bg },
      tabBarActiveTintColor: colors.accent,
      tabBarInactiveTintColor: colors.secondary,
      tabBarStyle: {
        backgroundColor: colors.surface,
        borderTopColor: colors.border,
        borderTopWidth: 1,
        height: 58 + insets.bottom,
        paddingBottom: insets.bottom,
        paddingTop: 6,
      },
      tabBarItemStyle: {
        minHeight: 48,
      },
      tabBarLabelStyle: {
        fontSize: typography.fontSize.caption,
        fontWeight: typography.fontWeight.medium,
      },
    }),
    [colors, insets.bottom, typography]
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
    <Tabs
      screenOptions={screenOptions}
      screenListeners={{
        tabPress: () => {
          hapticFeedback.navigation();
        },
      }}
    >
      <Tabs.Screen
        name="chats"
        options={{
          title: 'Chats',
          tabBarIcon: renderChatsIcon,
          popToTopOnBlur: true,
        }}
      />
      <Tabs.Screen
        name="calls"
        options={{
          title: 'Calls',
          tabBarIcon: renderCallsIcon,
          popToTopOnBlur: true,
        }}
      />
      <Tabs.Screen
        name="contacts"
        options={{
          title: 'Contacts',
          tabBarIcon: renderContactsIcon,
          popToTopOnBlur: true,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Settings',
          tabBarIcon: renderSettingsIcon,
          popToTopOnBlur: true,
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
