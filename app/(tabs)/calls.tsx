import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Screen, Header, AppText } from '../../src/components';
import { useTheme } from '../../src/theme';

export default function CallsScreen() {
  const { colors, spacing, radii, isDark } = useTheme();

  return (
    <Screen edges={['top', 'left', 'right']}>
      <Header
        title="Calls"
        subtitle="Peer-to-peer audio & video"
      />
      <View style={[styles.centerState, { paddingHorizontal: spacing.xl }]}>
        <View
          style={[
            styles.iconCircle,
            {
              backgroundColor: isDark ? 'rgba(229, 139, 109, 0.12)' : 'rgba(217, 119, 87, 0.10)',
              borderColor: colors.border,
            },
          ]}
        >
          <Ionicons name="call-outline" size={36} color={colors.accent} />
        </View>
        <AppText variant="title" weight="semibold" color="text" align="center" style={{ marginTop: spacing.md }}>
          {"Calling isn't available yet"}
        </AppText>
        <AppText variant="bodySm" color="secondary" align="center" style={{ marginTop: spacing.xs, maxWidth: 280, lineHeight: 20 }}>
          Voice and video calls will be available in a future update.
        </AppText>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
});

