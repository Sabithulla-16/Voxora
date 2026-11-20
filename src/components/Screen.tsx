import React from 'react';
import {
  View,
  StyleSheet,
  ViewStyle,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import {
  SafeAreaView,
  Edge,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useTheme } from '../theme';

export interface ScreenProps {
  children: React.ReactNode;
  style?: ViewStyle;
  contentContainerStyle?: ViewStyle;
  edges?: Edge[];
  scroll?: boolean;
  keyboardAvoiding?: boolean;
  statusBarStyle?: 'light' | 'dark' | 'auto';
  backgroundColor?: string;
}

export const Screen: React.FC<ScreenProps> = ({
  children,
  style,
  contentContainerStyle,
  edges = ['top', 'bottom', 'left', 'right'],
  scroll = false,
  keyboardAvoiding = Platform.OS === 'ios',
  statusBarStyle,
  backgroundColor,
}) => {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();

  const resolvedBg = backgroundColor || colors.bg;
  const barStyle = statusBarStyle || (isDark ? 'light' : 'dark');

  const containerStyle: ViewStyle = {
    flex: 1,
    backgroundColor: resolvedBg,
  };

  const content = scroll ? (
    <ScrollView
      style={[{ flex: 1 }, style]}
      contentContainerStyle={contentContainerStyle}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[{ flex: 1 }, style, contentContainerStyle]}>
      {children}
    </View>
  );

  const wrappedContent = keyboardAvoiding ? (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1 }}
    >
      {content}
    </KeyboardAvoidingView>
  ) : (
    content
  );

  return (
    <SafeAreaView
      edges={edges}
      style={containerStyle}
    >
      <StatusBar style={barStyle} />
      {wrappedContent}
    </SafeAreaView>
  );
};
