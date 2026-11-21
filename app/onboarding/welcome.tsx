import React, { useEffect, useRef } from 'react';
import {
  View,
  TouchableOpacity,
  StyleSheet,
  Animated,
  Easing,
  Dimensions,
  ActivityIndicator,
} from 'react-native';
import { useRouter } from 'expo-router';
import Svg, { Path, Circle, Ellipse, Line } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { Screen, AppText } from '../../src/components';
import { useTheme } from '../../src/theme';
import { serverHealth, useServerWakeState } from '../../src/services/api/serverHealth';

const { width } = Dimensions.get('window');

export default function WelcomeScreen() {
  const router = useRouter();
  const { colors, spacing, radii, isDark } = useTheme();
  const wakeState = useServerWakeState();

  // Floating animations for the two participant nodes
  const floatAnim1 = useRef(new Animated.Value(0)).current;
  const floatAnim2 = useRef(new Animated.Value(0)).current;

  // Pulsing bars animation
  const barPulse1 = useRef(new Animated.Value(0.75)).current;
  const barPulse2 = useRef(new Animated.Value(1.1)).current;

  useEffect(() => {
    // Warm up backend server in background immediately on Welcome screen
    serverHealth.warmup();

    // Float loop node 1
    const loop1 = Animated.loop(
      Animated.sequence([
        Animated.timing(floatAnim1, {
          toValue: -5,
          duration: 2500,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(floatAnim1, {
          toValue: 0,
          duration: 2500,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );

    // Float loop node 2
    const loop2 = Animated.loop(
      Animated.sequence([
        Animated.timing(floatAnim2, {
          toValue: 5,
          duration: 2800,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(floatAnim2, {
          toValue: 0,
          duration: 2800,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );

    // Soundwave bar pulse loop
    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(barPulse1, {
          toValue: 1.2,
          duration: 1200,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(barPulse1, {
          toValue: 0.7,
          duration: 1200,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );

    loop1.start();
    loop2.start();
    pulseLoop.start();

    return () => {
      loop1.stop();
      loop2.stop();
      pulseLoop.stop();
    };
  }, []);

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']}>
      <View style={styles.container}>
        {/* Top Header: Brand Emblem + Wordmark */}
        <View style={[styles.headerRow, { paddingHorizontal: spacing.lg, paddingTop: spacing.sm }]}>
          <View style={styles.brandGroup}>
            {/* Small Geometric Soundwave Emblem */}
            <View
              style={[
                styles.emblemBox,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  borderRadius: radii.md,
                },
              ]}
            >
              <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
                <Path
                  d="M4 12C4 7.58172 7.58172 4 12 4C16.4183 4 20 7.58172 20 12"
                  stroke={colors.secondary}
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeDasharray="2 3"
                />
                <Line x1="8" y1="14" x2="8" y2="10" stroke={colors.secondary} strokeWidth="2" strokeLinecap="round" />
                <Line x1="12" y1="16.5" x2="12" y2="7.5" stroke={colors.accent} strokeWidth="2" strokeLinecap="round" />
                <Line x1="16" y1="14" x2="16" y2="10" stroke={colors.secondary} strokeWidth="2" strokeLinecap="round" />
              </Svg>
            </View>

            {/* Wordmark */}
            <View style={styles.wordmarkRow}>
              <AppText variant="title" weight="bold" color="text" letterSpacing={-0.5}>
                Vox
              </AppText>
              <AppText variant="title" weight="regular" color="secondary" letterSpacing={-0.5}>
                ora
              </AppText>
              <View style={[styles.brandDot, { backgroundColor: colors.accent, marginLeft: 2, marginBottom: 2 }]} />
            </View>
          </View>

          <View style={{ width: 36 }} />
        </View>

        {/* Center Section: Abstract Connection Visual + Editorial Text */}
        <View style={styles.centerSection}>
          {/* Connection Graphic */}
          <View style={styles.visualContainer}>
            {/* SVG Resonance Rings & Encrypted Connection Arcs */}
            <Svg width={256} height={200} viewBox="0 0 256 200" fill="none" style={StyleSheet.absoluteFill}>
              {/* Outer Resonance Field */}
              <Ellipse
                cx="128"
                cy="100"
                rx="105"
                ry="65"
                stroke={colors.border}
                strokeWidth="1"
                strokeDasharray="3 5"
                opacity={0.6}
              />
              {/* Inner Ring */}
              <Ellipse
                cx="128"
                cy="100"
                rx="70"
                ry="44"
                stroke={colors.accent}
                strokeWidth="1"
                opacity={0.25}
              />
              {/* Encrypted Connection Arc */}
              <Path
                d="M 68 100 C 96 55, 160 55, 188 100"
                stroke={colors.accent}
                strokeWidth="2"
                strokeLinecap="round"
                fill="none"
              />
              <Path
                d="M 68 100 C 96 142, 160 142, 188 100"
                stroke={colors.secondary}
                strokeWidth="1.2"
                strokeLinecap="round"
                fill="none"
                opacity={0.45}
              />
              {/* Center Privacy Convergence Node */}
              <Circle cx="128" cy="100" r="14" fill={colors.surface} stroke={colors.border} strokeWidth="1.5" />
              <Circle cx="128" cy="100" r="4.5" fill={colors.accent} />
              <Circle cx="128" cy="100" r="9" stroke={colors.accent} strokeWidth="1" opacity={0.35} />
            </Svg>

            {/* Left Participant (VOX • 01) */}
            <Animated.View
              style={[
                styles.nodeLeft,
                {
                  transform: [{ translateY: floatAnim1 }],
                },
              ]}
            >
              <View
                style={[
                  styles.nodeCard,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                    borderRadius: radii.xl,
                  },
                ]}
              >
                {/* Voice bars */}
                <View style={styles.soundBarsRow}>
                  <View style={[styles.bar, { height: 10, backgroundColor: colors.secondary }]} />
                  <Animated.View style={[styles.bar, { height: 20, backgroundColor: colors.text, transform: [{ scaleY: barPulse1 }] }]} />
                  <View style={[styles.bar, { height: 14, backgroundColor: colors.accent }]} />
                  <View style={[styles.bar, { height: 8, backgroundColor: colors.secondary }]} />
                </View>

                {/* Lock badge */}
                <View style={[styles.lockBadge, { backgroundColor: colors.accent }]}>
                  <Ionicons name="lock-closed" size={8} color="#FFFFFF" />
                </View>
              </View>
              <AppText variant="caption" color="secondary" weight="semibold" style={styles.nodeLabel}>
                VOX • 01
              </AppText>
            </Animated.View>

            {/* Right Participant (VOX • 02) */}
            <Animated.View
              style={[
                styles.nodeRight,
                {
                  transform: [{ translateY: floatAnim2 }],
                },
              ]}
            >
              <View
                style={[
                  styles.nodeCard,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                    borderRadius: radii.xl,
                  },
                ]}
              >
                {/* Voice bars */}
                <View style={styles.soundBarsRow}>
                  <View style={[styles.bar, { height: 8, backgroundColor: colors.secondary }]} />
                  <View style={[styles.bar, { height: 16, backgroundColor: colors.accent }]} />
                  <Animated.View style={[styles.bar, { height: 20, backgroundColor: colors.text, transform: [{ scaleY: barPulse2 }] }]} />
                  <View style={[styles.bar, { height: 11, backgroundColor: colors.secondary }]} />
                </View>

                {/* Lock badge */}
                <View style={[styles.lockBadge, { backgroundColor: colors.accent }]}>
                  <Ionicons name="lock-closed" size={8} color="#FFFFFF" />
                </View>
              </View>
              <AppText variant="caption" color="secondary" weight="semibold" style={styles.nodeLabel}>
                VOX • 02
              </AppText>
            </Animated.View>
          </View>

          {/* Editorial Headline & Copy */}
          <View style={[styles.copyContainer, { paddingHorizontal: spacing.lg }]}>
            <AppText variant="display" weight="bold" color="text" align="center" letterSpacing={-0.8}>
              Your conversations.{'\n'}
              <AppText variant="display" weight="bold" color="accent">
                Your connection.
              </AppText>
            </AppText>

            <AppText
              variant="bodySm"
              color="secondary"
              align="center"
              style={{ marginTop: spacing.md, lineHeight: 22 }}
            >
              A more personal way to stay connected. Message and call the people who matter, wherever they are.
            </AppText>
          </View>
        </View>

        {/* Bottom Section: Primary CTA + Secondary Link */}
        <View style={[styles.bottomSection, { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg }]}>
          {wakeState.isWaking ? (
            <View
              style={[
                styles.wakePill,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              <ActivityIndicator size="small" color={colors.accent} style={{ marginRight: 8 }} />
              <AppText variant="caption" color="secondary" numberOfLines={1}>
                {wakeState.message || 'Waking up secure server...'}
              </AppText>
            </View>
          ) : null}

          {/* Primary Button: Create a number */}
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => router.push('/onboarding/number-selection')}
            style={[
              styles.ctaButton,
              {
                backgroundColor: colors.accent,
                borderRadius: radii.xl,
              },
            ]}
          >
            <AppText variant="bodyLg" weight="semibold" customColor="#FFFFFF">
              Create a number
            </AppText>
            <Ionicons name="arrow-forward" size={18} color="#FFFFFF" style={{ marginLeft: spacing.xs }} />
          </TouchableOpacity>

          {/* Secondary Button: I already have a number: Log in */}
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => router.push('/onboarding/login')}
            style={[styles.secondaryLink, { marginTop: spacing.md }]}
          >
            <AppText variant="subhead" color="secondary">
              I already have a number:{' '}
              <AppText variant="subhead" weight="semibold" color="accent">
                Log in
              </AppText>
            </AppText>
          </TouchableOpacity>

          {/* Android Home Bar Indicator */}
          <View
            style={[
              styles.androidIndicator,
              {
                backgroundColor: colors.text,
                borderRadius: radii.full,
                marginTop: spacing.lg,
              },
            ]}
          />
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'space-between',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
  },
  brandGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  emblemBox: {
    width: 30,
    height: 30,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wordmarkRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  brandDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  themeBtn: {
    width: 36,
    height: 36,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerSection: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  visualContainer: {
    width: 256,
    height: 200,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  nodeLeft: {
    position: 'absolute',
    left: 8,
    top: 60,
    alignItems: 'center',
  },
  nodeRight: {
    position: 'absolute',
    right: 8,
    top: 60,
    alignItems: 'center',
  },
  nodeCard: {
    width: 54,
    height: 54,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 3,
  },
  soundBarsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    height: 24,
  },
  bar: {
    width: 2.5,
    borderRadius: 1.25,
  },
  lockBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    width: 15,
    height: 15,
    borderRadius: 7.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nodeLabel: {
    fontSize: 9,
    letterSpacing: 1,
    marginTop: 6,
    opacity: 0.65,
  },
  copyContainer: {
    marginTop: 24,
    maxWidth: 340,
    alignItems: 'center',
  },
  bottomSection: {
    width: '100%',
    alignItems: 'center',
  },
  wakePill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    marginBottom: 12,
  },
  ctaButton: {
    width: '100%',
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#E58B6D',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 4,
  },
  secondaryLink: {
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  androidIndicator: {
    width: 128,
    height: 4,
    opacity: 0.25,
  },
});
