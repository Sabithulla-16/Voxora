import React from 'react';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme';
import { AppText } from '../AppText';

export interface ServerWakingStateProps {
  message?: string;
  subMessage?: string;
}

export const ServerWakingState: React.FC<ServerWakingStateProps> = ({
  message = 'Connecting to Voxora...',
  subMessage = 'The server is waking up from idle. This takes a few moments on the first request.',
}) => {
  const { colors, spacing, radii, isDark } = useTheme();

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderRadius: radii.xl,
          padding: spacing.xl,
        },
      ]}
      accessibilityRole="progressbar"
    >
      <View style={styles.iconRow}>
        <View
          style={[
            styles.iconCircle,
            {
              backgroundColor: isDark ? 'rgba(217, 119, 87, 0.12)' : 'rgba(217, 119, 87, 0.08)',
              borderColor: colors.border,
            },
          ]}
        >
          <ActivityIndicator size="small" color={colors.accent} />
        </View>
      </View>

      <AppText variant="subhead" weight="semibold" style={styles.title}>
        {message}
      </AppText>

      <AppText variant="caption" color="secondary" style={styles.subtitle}>
        {subMessage}
      </AppText>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 12,
  },
  iconRow: {
    marginBottom: 12,
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    textAlign: 'center',
    marginBottom: 4,
  },
  subtitle: {
    textAlign: 'center',
    lineHeight: 18,
    maxWidth: 280,
  },
});
