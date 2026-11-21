import React, { useState } from 'react';
import {
  View,
  TextInput,
  TextInputProps,
  ViewStyle,
  TextStyle,
  StyleSheet,
} from 'react-native';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { hapticFeedback } from '../services/haptics';

export interface AppInputProps extends TextInputProps {
  label?: string;
  error?: string;
  helperText?: string;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  containerStyle?: ViewStyle;
  inputStyle?: TextStyle;
}

export const AppInput: React.FC<AppInputProps> = ({
  label,
  error,
  helperText,
  leftIcon,
  rightIcon,
  containerStyle,
  inputStyle,
  onFocus,
  onBlur,
  ...props
}) => {
  const { colors, spacing, radii, typography } = useTheme();
  const [isFocused, setIsFocused] = useState(false);

  const borderColor = error
    ? colors.error
    : isFocused
    ? colors.accent
    : colors.border;

  const inputContainerStyle: ViewStyle = {
    backgroundColor: colors.surface,
    borderColor,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
  };

  const textInputStyle: TextStyle = {
    flex: 1,
    color: colors.text,
    fontSize: typography.fontSize.body,
    lineHeight: typography.lineHeight.body,
    fontWeight: typography.fontWeight.regular,
    paddingVertical: 0,
  };

  return (
    <View style={[{ width: '100%' }, containerStyle]}>
      {label ? (
        <AppText
          variant="subhead"
          weight="medium"
          color="secondary"
          style={{ marginBottom: spacing.xs }}
        >
          {label}
        </AppText>
      ) : null}

      <View style={inputContainerStyle}>
        {leftIcon ? (
          <View style={{ marginRight: spacing.sm }}>{leftIcon}</View>
        ) : null}

        <TextInput
          placeholderTextColor={colors.secondary}
          style={[textInputStyle, inputStyle]}
          onFocus={(e) => {
            setIsFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setIsFocused(false);
            onBlur?.(e);
          }}
          {...props}
          onChangeText={(text) => {
            hapticFeedback.typing();
            props.onChangeText?.(text);
          }}
        />

        {rightIcon ? (
          <View style={{ marginLeft: spacing.sm }}>{rightIcon}</View>
        ) : null}
      </View>

      {error ? (
        <AppText
          variant="caption"
          color="error"
          style={{ marginTop: spacing.xs }}
        >
          {error}
        </AppText>
      ) : helperText ? (
        <AppText
          variant="caption"
          color="secondary"
          style={{ marginTop: spacing.xs }}
        >
          {helperText}
        </AppText>
      ) : null}
    </View>
  );
};
