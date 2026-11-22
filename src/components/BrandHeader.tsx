import React from 'react';
import { View, StyleSheet, StyleProp, ViewStyle } from 'react-native';
import Svg, { Rect, Circle } from 'react-native-svg';
import { AppText } from './AppText';
import { useTheme } from '../theme';

export interface BrandHeaderProps {
  /** Optional right-hand elements (e.g. actions, theme switchers, avatar) */
  rightElement?: React.ReactNode;
  /** Optional container style override */
  style?: StyleProp<ViewStyle>;
  /** Optional testID */
  testID?: string;
  /** Size scale for the emblem (default: 20) */
  logoSize?: number;
}

/**
 * Reusable Stitch-compliant BrandHeader component displaying the authentic
 * Voxora acoustic soundwave emblem, geometric wordmark, and signature accent dot.
 * All colors dynamically bind to theme tokens (colors.accent and colors.text).
 */
export const BrandHeader: React.FC<BrandHeaderProps> = ({
  rightElement,
  style,
  testID = 'brand-header',
  logoSize = 22,
}) => {
  const { colors, spacing } = useTheme();

  return (
    <View
      testID={testID}
      style={[
        styles.headerRow,
        {
          paddingHorizontal: spacing.lg,
          paddingTop: spacing.xs,
          paddingBottom: spacing.xs,
        },
        style,
      ]}
    >
      {/* Brand Identity: Soundwave Glyph + Wordmark */}
      <View style={styles.brandGroup}>
        {/* Geometric Soundwave Glyph */}
        <View style={styles.soundwaveWrap}>
          <Svg
            width={logoSize}
            height={logoSize}
            viewBox="0 0 24 24"
            fill="none"
          >
            {/* 3-bar frequency spectrum signature */}
            <Rect x="4" y="9" width="3" height="10" rx="1.5" fill={colors.accent} opacity={0.65} />
            <Rect x="10.5" y="4.5" width="3" height="15" rx="1.5" fill={colors.accent} />
            <Rect x="17" y="10" width="3" height="8" rx="1.5" fill={colors.accent} opacity={0.65} />
          </Svg>
        </View>

        {/* Wordmark Typography + Signature Accent Dot */}
        <View style={styles.wordmarkGroup}>
          <AppText
            variant="title"
            weight="bold"
            color="text"
            letterSpacing={-0.5}
            style={styles.wordmarkText}
          >
            Voxora
          </AppText>
          <View
            style={[
              styles.brandDot,
              {
                backgroundColor: colors.accent,
              },
            ]}
          />
        </View>
      </View>

      {/* Right Side Action Slot */}
      {rightElement ? <View style={styles.rightSlot}>{rightElement}</View> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    minHeight: 44,
  },
  brandGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  soundwaveWrap: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  wordmarkGroup: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  wordmarkText: {
    fontSize: 20,
    lineHeight: 26,
  },
  brandDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    marginLeft: 3,
    marginBottom: 4,
  },
  rightSlot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
});
