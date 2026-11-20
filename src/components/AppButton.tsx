import React from 'react';
import {
  TouchableOpacity,
  ActivityIndicator,
  ViewStyle,
  TextStyle,
  View,
} from 'react-native';
import { useTheme } from '../theme';
import { AppText } from './AppText';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface AppButtonProps {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  disabled?: boolean;
  icon?: React.ReactNode;
  iconPosition?: 'left' | 'right';
  style?: ViewStyle;
  textStyle?: TextStyle;
  fullWidth?: boolean;
}

export const AppButton: React.FC<AppButtonProps> = ({
  title,
  onPress,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  icon,
  iconPosition = 'left',
  style,
  textStyle,
  fullWidth = false,
}) => {
  const { colors, spacing, radii } = useTheme();

  let backgroundColor: string = colors.accent;
  let borderColor: string = 'transparent';
  let borderWidth: number = 0;
  let textColor: string = colors.surface;

  switch (variant) {
    case 'primary':
      backgroundColor = colors.accent;
      textColor = colors.bg;
      break;
    case 'secondary':
      backgroundColor = colors.surface;
      textColor = colors.text;
      borderColor = colors.border;
      borderWidth = 1;
      break;
    case 'outline':
      backgroundColor = 'transparent';
      textColor = colors.accent;
      borderColor = colors.accent;
      borderWidth = 1;
      break;
    case 'ghost':
      backgroundColor = 'transparent';
      textColor = colors.text;
      break;
  }

  let verticalPadding: number = spacing.md;
  let horizontalPadding: number = spacing.lg;
  let textVariant: 'subhead' | 'body' | 'bodyLg' = 'body';

  switch (size) {
    case 'sm':
      verticalPadding = spacing.xs + 2;
      horizontalPadding = spacing.md;
      textVariant = 'subhead';
      break;
    case 'md':
      verticalPadding = spacing.md;
      horizontalPadding = spacing.xl;
      textVariant = 'body';
      break;
    case 'lg':
      verticalPadding = spacing.lg;
      horizontalPadding = spacing.xxl;
      textVariant = 'bodyLg';
      break;
  }

  const containerStyle: ViewStyle = {
    backgroundColor,
    borderColor,
    borderWidth,
    borderRadius: radii.chamfer,
    paddingVertical: verticalPadding,
    paddingHorizontal: horizontalPadding,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    opacity: disabled || loading ? 0.6 : 1,
    alignSelf: fullWidth ? 'stretch' : 'auto',
  };

  return (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={onPress}
      disabled={disabled || loading}
      style={[containerStyle, style]}
    >
      {loading ? (
        <ActivityIndicator color={textColor} size="small" />
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}>
          {icon && iconPosition === 'left' ? (
            <View style={{ marginRight: spacing.sm }}>{icon}</View>
          ) : null}
          <AppText
            variant={textVariant}
            weight="semibold"
            customColor={textColor}
            style={textStyle}
          >
            {title}
          </AppText>
          {icon && iconPosition === 'right' ? (
            <View style={{ marginLeft: spacing.sm }}>{icon}</View>
          ) : null}
        </View>
      )}
    </TouchableOpacity>
  );
};
