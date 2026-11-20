import React, { useState, useEffect } from 'react';
import {
  View,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Platform,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle, Rect, G } from 'react-native-svg';
import { Screen, AppText } from '../../src/components';
import { useTheme } from '../../src/theme';
import { SecureSession } from '../../src/services';

export default function RegistrationSuccessScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ number?: string }>();
  const { colors, spacing, radii, isDark, setMode } = useTheme();
  const [copied, setCopied] = useState(false);
  const [voxoraNumber, setVoxoraNumber] = useState(params.number || '+91 8400 123456');

  useEffect(() => {
    if (params.number) {
      setVoxoraNumber(params.number);
    } else {
      SecureSession.getSession().then((session) => {
        if (session?.number) {
          setVoxoraNumber(session.number);
        }
      });
    }
  }, [params.number]);

  const handleCopy = () => {
    setCopied(true);
    setTimeout(() => {
      setCopied(false);
    }, 2000);
  };

  const toggleTheme = () => {
    setMode(isDark ? 'light' : 'dark');
  };

  const handleContinue = () => {
    router.push('/onboarding/permissions');
  };

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']}>
      <View style={styles.container}>
        {/* Top Header: Left Spacer + Centered Brand Mark + Theme Toggle */}
        <View style={[styles.headerRow, { paddingHorizontal: spacing.lg, paddingTop: spacing.sm }]}>
          {/* Spacer for symmetrical centering */}
          <View style={styles.spacer} />

          {/* Centered Brand Emblem + Wordmark */}
          <View style={styles.brandGroup}>
            <View style={styles.soundwaveGlyph}>
              <View style={[styles.glyphBar, { height: 10, backgroundColor: colors.accent }]} />
              <View style={[styles.glyphBar, { height: 16, backgroundColor: colors.accent }]} />
              <View style={[styles.glyphBar, { height: 8, backgroundColor: colors.accent }]} />
            </View>
            <View style={styles.wordmarkRow}>
              <AppText variant="title" weight="bold" color="text" letterSpacing={-0.5}>
                Vox
              </AppText>
              <AppText variant="title" weight="medium" color="secondary" letterSpacing={-0.5}>
                ora
              </AppText>
              <View style={[styles.brandDot, { backgroundColor: colors.accent }]} />
            </View>
          </View>

          {/* Theme Switcher Button */}
          <TouchableOpacity
            onPress={toggleTheme}
            activeOpacity={0.7}
            style={[
              styles.navBtn,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderRadius: radii.full,
              },
            ]}
          >
            <Ionicons
              name={isDark ? 'moon' : 'sunny'}
              size={16}
              color={colors.secondary}
            />
          </TouchableOpacity>
        </View>

        {/* Scrollable Center Content */}
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            paddingHorizontal: spacing.lg,
            alignItems: 'center',
            justifyContent: 'center',
            paddingVertical: spacing.md,
          }}
          showsVerticalScrollIndicator={false}
        >
          {/* Concentric Geometric Rings & Success Emblem */}
          <View style={styles.emblemWrapper}>
            {/* Soft atmospheric ambient glow */}
            <View
              style={[
                styles.glowCircle,
                {
                  backgroundColor: colors.accent,
                  opacity: isDark ? 0.25 : 0.15,
                },
              ]}
            />

            {/* Concentric SVG Rings */}
            <Svg width={176} height={176} viewBox="0 0 176 176" fill="none" style={StyleSheet.absoluteFill}>
              {/* Outer Dashed Orbit Ring */}
              <Circle
                cx="88"
                cy="88"
                r="82"
                stroke={colors.accent}
                strokeWidth="1.2"
                strokeDasharray="4 5"
                opacity={0.35}
              />
              {/* Mid Ring */}
              <Circle
                cx="88"
                cy="88"
                r="64"
                stroke={colors.secondary}
                strokeWidth="1"
                opacity={0.25}
              />
              {/* Inner Highlight Ring */}
              <Circle
                cx="88"
                cy="88"
                r="44"
                fill={colors.surface}
                stroke={colors.accent}
                strokeWidth="1.2"
                opacity={0.9}
              />
            </Svg>

            {/* Center Soundwave & Verified Mark Badge Composition */}
            <View style={styles.centerGlyphBox}>
              {/* 5-bar Signature Soundwave Glyph */}
              <View style={styles.fiveBarRow}>
                <View style={[styles.waveBar, { height: 14, backgroundColor: colors.accent }]} />
                <View style={[styles.waveBar, { height: 22, backgroundColor: colors.accent }]} />
                <View style={[styles.waveBar, { height: 30, backgroundColor: colors.accent }]} />
                <View style={[styles.waveBar, { height: 22, backgroundColor: colors.accent }]} />
                <View style={[styles.waveBar, { height: 14, backgroundColor: colors.accent }]} />
              </View>

              {/* Verified Checkmark Badge Nested Below Wave */}
              <View
                style={[
                  styles.verifiedBadge,
                  {
                    backgroundColor: colors.accent,
                    borderRadius: radii.full,
                  },
                ]}
              >
                <Ionicons name="checkmark" size={14} color="#FFFFFF" />
              </View>
            </View>
          </View>

          {/* Headline Copy */}
          <View style={{ alignItems: 'center', marginTop: spacing.lg }}>
            <AppText variant="display" weight="bold" color="text" align="center" letterSpacing={-0.6}>
              Your identity is{' '}
              <AppText variant="display" weight="bold" color="accent">
                yours.
              </AppText>
            </AppText>

            {/* Supporting Description */}
            <AppText
              variant="bodySm"
              color="secondary"
              align="center"
              style={{ marginTop: spacing.sm, maxWidth: 310, lineHeight: 22 }}
            >
              Your Voxora number has been successfully registered. You're ready to start connecting with people.
            </AppText>
          </View>

          {/* Registered Identity Number Card */}
          <View
            style={[
              styles.identityCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderRadius: radii.xl,
                marginTop: spacing.xl,
                padding: spacing.lg,
              },
            ]}
          >
            {/* Top Mini Label and Status */}
            <View style={styles.cardHeaderRow}>
              <AppText
                variant="caption"
                weight="bold"
                color="secondary"
                uppercase
                letterSpacing={1.2}
                style={{ fontSize: 10 }}
              >
                Your Voxora Number
              </AppText>

              
            </View>

            {/* Main Monospace Number and Copy Action */}
            <View style={styles.numberRow}>
              <AppText
                variant="headline"
                weight="bold"
                color="text"
                style={{
                  fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
                  letterSpacing: 0.5,
                }}
              >
                {voxoraNumber}
              </AppText>

              {/* Copy Clipboard Button */}
              <TouchableOpacity
                onPress={handleCopy}
                activeOpacity={0.7}
                style={[
                  styles.copyBtn,
                  {
                    backgroundColor: colors.bg,
                    borderColor: colors.border,
                    borderRadius: radii.md,
                  },
                ]}
              >
                <Ionicons
                  name={copied ? 'checkmark-sharp' : 'copy-outline'}
                  size={16}
                  color={copied ? colors.success : colors.text}
                />
              </TouchableOpacity>
            </View>

            {/* Copied Tooltip Feedback */}
            {copied ? (
              <View style={[styles.copiedTooltip, { backgroundColor: colors.accent }]}>
                <AppText variant="caption" weight="bold" customColor="#FFFFFF" uppercase letterSpacing={0.8} style={{ fontSize: 9 }}>
                  Copied!
                </AppText>
              </View>
            ) : null}

            {/* Divider line */}
            <View style={[styles.divider, { backgroundColor: colors.border }]} />

            {/* Card Sub-note with Shield Icon */}
            <View style={styles.subnoteRow}>
              <Ionicons name="shield-checkmark-outline" size={16} color={colors.accent} style={{ marginTop: 1 }} />
              <AppText variant="caption" color="secondary" style={{ marginLeft: 6, flex: 1, lineHeight: 17 }}>
                This is your unique Voxora identity. Share it with people so they can find you.
              </AppText>
            </View>
          </View>
        </ScrollView>

        {/* Bottom Actions & Navigation Safe Area */}
        <View style={[styles.bottomSection, { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg }]}>
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={handleContinue}
            style={[
              styles.continueBtn,
              {
                backgroundColor: colors.accent,
                borderRadius: radii.xl,
              },
            ]}
          >
            <AppText variant="bodyLg" weight="semibold" customColor="#FFFFFF">
              Continue
            </AppText>
            <Ionicons name="arrow-forward" size={18} color="#FFFFFF" style={{ marginLeft: spacing.xs }} />
          </TouchableOpacity>

          <AppText
            variant="caption"
            color="secondary"
            align="center"
            style={{ marginTop: spacing.sm, fontSize: 11.5 }}
          >
            Your conversations are yours to keep.
          </AppText>

          <View
            style={[
              styles.androidIndicator,
              {
                backgroundColor: colors.text,
                borderRadius: radii.full,
                marginTop: spacing.md,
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
  spacer: {
    width: 38,
    height: 38,
  },
  brandGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  soundwaveGlyph: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2.5,
    height: 16,
  },
  glyphBar: {
    width: 3,
    borderRadius: 1.5,
  },
  wordmarkRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  brandDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    marginLeft: 2,
    marginBottom: 2,
  },
  navBtn: {
    width: 38,
    height: 38,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emblemWrapper: {
    width: 176,
    height: 176,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
  },
  glowCircle: {
    position: 'absolute',
    width: 140,
    height: 140,
    borderRadius: 70,
  },
  centerGlyphBox: {
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  fiveBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 32,
    marginBottom: 6,
  },
  waveBar: {
    width: 3.5,
    borderRadius: 1.75,
  },
  verifiedBadge: {
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 2,
  },
  identityCard: {
    width: '100%',
    borderWidth: 1,
    position: 'relative',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  activePill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  activeDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  numberRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4,
  },
  copyBtn: {
    width: 36,
    height: 36,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copiedTooltip: {
    position: 'absolute',
    top: -10,
    right: 16,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    zIndex: 20,
  },
  divider: {
    height: 1,
    width: '100%',
    marginVertical: 12,
    opacity: 0.6,
  },
  subnoteRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  bottomSection: {
    width: '100%',
    alignItems: 'center',
  },
  continueBtn: {
    width: '100%',
    height: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#E58B6D',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 3,
  },
  androidIndicator: {
    width: 128,
    height: 4,
    opacity: 0.25,
  },
});
