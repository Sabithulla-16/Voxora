import React from 'react';
import { View, ViewStyle, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { hapticFeedback } from '../services/haptics';

export interface HeaderProps {
  title: string;
  subtitle?: string;
  showBack?: boolean;
  onBack?: () => void;
  leftAction?: React.ReactNode;
  rightAction?: React.ReactNode;
  borderBottom?: boolean;
  style?: ViewStyle;
}

export const Header: React.FC<HeaderProps> = ({
  title,
  subtitle,
  showBack = false,
  onBack,
  leftAction,
  rightAction,
  borderBottom = true,
  style,
}) => {
  const { colors, spacing } = useTheme();
  const router = useRouter();

  const handleBack = () => {
    hapticFeedback.navigation();
    if (onBack) {
      onBack();
    } else if (router.canGoBack()) {
      router.back();
    }
  };

  return (
    <View
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: spacing.lg,
          paddingVertical: spacing.md,
          backgroundColor: colors.bg,
          borderBottomWidth: borderBottom ? 1 : 0,
          borderBottomColor: colors.border,
          minHeight: 56,
        },
        style,
      ]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
        {showBack ? (
          <TouchableOpacity
            onPress={handleBack}
            activeOpacity={0.7}
            style={{
              marginRight: spacing.sm,
              padding: spacing.xs,
            }}
          >
            <Ionicons name="arrow-back" size={24} color={colors.text} />
          </TouchableOpacity>
        ) : null}

        {leftAction ? (
          <View style={{ marginRight: spacing.sm }}>{leftAction}</View>
        ) : null}

        <View style={{ flex: 1 }}>
          <AppText
            variant="headline"
            weight="semibold"
            color="text"
            numberOfLines={1}
          >
            {title}
          </AppText>
          {subtitle ? (
            <AppText
              variant="caption"
              color="secondary"
              numberOfLines={1}
              style={{ marginTop: 1 }}
            >
              {subtitle}
            </AppText>
          ) : null}
        </View>
      </View>

      {rightAction ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', marginLeft: spacing.md }}>
          {rightAction}
        </View>
      ) : null}
    </View>
  );
};
