import React from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme';
import { AppText } from '../AppText';
import { AppButton } from '../AppButton';

export interface FullScreenErrorProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  onBack?: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
}

export const FullScreenError: React.FC<FullScreenErrorProps> = ({
  title = 'Something went wrong',
  message,
  onRetry,
  onBack,
  icon = 'cloud-offline-outline',
}) => {
  const { colors, spacing, radii } = useTheme();

  return (
    <View style={[styles.container, { backgroundColor: colors.bg, padding: spacing.xl }]}>
      {/* Icon circle */}
      <View
        style={[
          styles.iconCircle,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            borderRadius: radii.full,
          },
        ]}
      >
        <Ionicons name={icon} size={40} color={colors.accent} />
      </View>

      {/* Heading */}
      <AppText variant="title" weight="bold" style={styles.title}>
        {title}
      </AppText>

      {/* Message */}
      <AppText variant="body" color="secondary" style={styles.message}>
        {message}
      </AppText>

      {/* Action Buttons */}
      <View style={styles.actions}>
        {onRetry ? (
          <AppButton
            title="Try Again"
            onPress={onRetry}
            variant="primary"
            size="md"
            style={{ minWidth: 140, marginBottom: spacing.md }}
          />
        ) : null}

        {onBack ? (
          <TouchableOpacity
            onPress={onBack}
            style={[styles.backBtn, { borderColor: colors.border }]}
            activeOpacity={0.7}
          >
            <AppText variant="subhead" weight="medium" color="secondary">
              Go Back
            </AppText>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCircle: {
    width: 80,
    height: 80,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  title: {
    textAlign: 'center',
    marginBottom: 8,
  },
  message: {
    textAlign: 'center',
    lineHeight: 22,
    maxWidth: 320,
    marginBottom: 28,
  },
  actions: {
    alignItems: 'center',
    width: '100%',
  },
  backBtn: {
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 8,
    borderWidth: 1,
  },
});
