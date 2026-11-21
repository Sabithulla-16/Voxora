import React from 'react';
import { View, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme';
import { AppText } from '../AppText';

export interface InlineErrorProps {
  message: string;
  onRetry?: () => void;
  style?: any;
}

export const InlineError: React.FC<InlineErrorProps> = ({
  message,
  onRetry,
  style,
}) => {
  const { colors, spacing, radii } = useTheme();

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.surface,
          borderColor: colors.error,
          borderRadius: radii.md,
          padding: spacing.md,
        },
        style,
      ]}
      accessibilityRole="alert"
    >
      <Ionicons
        name="alert-circle-outline"
        size={18}
        color={colors.error}
        style={{ marginRight: 8, marginTop: 1 }}
      />
      <AppText variant="subhead" color="error" style={styles.message}>
        {message}
      </AppText>
      {onRetry ? (
        <TouchableOpacity
          onPress={onRetry}
          style={[styles.retryBtn, { borderColor: colors.border }]}
          activeOpacity={0.7}
        >
          <AppText variant="caption" weight="semibold" color="accent">
            Retry
          </AppText>
        </TouchableOpacity>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    marginVertical: 8,
  },
  message: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
  },
  retryBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
    marginLeft: 10,
  },
});
