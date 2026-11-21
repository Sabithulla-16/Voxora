import React, { useEffect, useRef } from 'react';
import { View, Animated, StyleSheet, Easing, Dimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { Screen, AppText, VoxoraLogo } from '../../src/components';
import { useTheme } from '../../src/theme';
import { SecureSession, AuthApi, DevicesApi, accountLifecycle } from '../../src/services';
import { serverHealth } from '../../src/services/api/serverHealth';

const { width } = Dimensions.get('window');

export default function SplashScreen() {
  const router = useRouter();
  const { colors, spacing, radii, isDark } = useTheme();

  // Entrance animations
  const brandAnim = useRef(new Animated.Value(0)).current;
  const brandTranslate = useRef(new Animated.Value(8)).current;

  const textAnim = useRef(new Animated.Value(0)).current;
  const textTranslate = useRef(new Animated.Value(6)).current;

  const taglineAnim = useRef(new Animated.Value(0)).current;
  const bottomAnim = useRef(new Animated.Value(0)).current;

  // Progress bar animation
  const progressAnim = useRef(new Animated.Value(0)).current;

  // Pulse dot animation
  const dotPulse = useRef(new Animated.Value(0.4)).current;

  useEffect(() => {
    // Warm up the backend server immediately in background
    serverHealth.warmup();

    // 1. Staggered reveal animations
    Animated.sequence([
      Animated.parallel([
        Animated.timing(brandAnim, {
          toValue: 1,
          duration: 700,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(brandTranslate, {
          toValue: 0,
          duration: 700,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
      Animated.parallel([
        Animated.timing(textAnim, {
          toValue: 1,
          duration: 600,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(textTranslate, {
          toValue: 0,
          duration: 600,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
      Animated.timing(taglineAnim, {
        toValue: 1,
        duration: 500,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(bottomAnim, {
        toValue: 1,
        duration: 500,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();

    // 2. Loop progress bar animation
    const progressLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(progressAnim, {
          toValue: 1,
          duration: 1600,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(progressAnim, {
          toValue: 0,
          duration: 0,
          useNativeDriver: true,
        }),
      ])
    );
    progressLoop.start();

    // 3. Loop dot pulse
    const dotLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(dotPulse, {
          toValue: 1,
          duration: 600,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(dotPulse, {
          toValue: 0.4,
          duration: 600,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    dotLoop.start();

    // 4. Session check & local-first navigation
    let isCancelled = false;
    const checkSessionAndNavigate = async () => {
      // Keep splash visible for minimum ~2 seconds for animation
      const minSplashDelay = new Promise((resolve) => setTimeout(resolve, 2000));

      let destination: '/(tabs)/chats' | '/onboarding/welcome' = '/onboarding/welcome';

      try {
        // Run safe, idempotent migration of legacy data if needed
        await accountLifecycle.migrateLegacyDataIfNeeded();

        const session = await SecureSession.getSession();
        if (session?.number) {
          try {
            await accountLifecycle.openAccount(session.number);
            try {
              // Attempt token refresh on startup
              await AuthApi.refresh();
            } catch (refreshErr: any) {
              // If the network is down or timed out, but a session is stored, still go to Chats (local-first)
              if (refreshErr?.code !== 'NETWORK_ERROR' && refreshErr?.code !== 'TIMEOUT') {
                // Token invalid or revoked -> close session locally (keep data) and go to Welcome
                await accountLifecycle.closeAccount({ eraseData: false });
                destination = '/onboarding/welcome';
              }
            }
            destination = '/(tabs)/chats';
          } catch {
            destination = '/onboarding/welcome';
          }
        }
      } catch {
        destination = '/onboarding/welcome';
      }

      await minSplashDelay;
      if (!isCancelled) {
        router.replace(destination);
      }
    };

    checkSessionAndNavigate();

    return () => {
      isCancelled = true;
      progressLoop.stop();
      dotLoop.stop();
    };
  }, [router]);

  const progressBarTranslateX = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [-70, 200],
  });

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']}>
      <View style={styles.container}>
        {/* Subtle Ambient Atmosphere in Dark Mode */}
        {isDark ? (
          <View
            pointerEvents="none"
            style={[
              styles.ambientGlow,
              {
                backgroundColor: colors.accent,
                opacity: 0.12,
              },
            ]}
          />
        ) : null}

        {/* Center Brand Block */}
        <View style={styles.centerSection}>
          {/* Logo with Soft Radial Glow */}
          <Animated.View
            style={[
              styles.logoWrapper,
              {
                opacity: brandAnim,
                transform: [{ translateY: brandTranslate }],
              },
            ]}
          >
            {isDark ? (
              <View
                pointerEvents="none"
                style={[
                  styles.logoBackGlow,
                  {
                    backgroundColor: colors.accent,
                    opacity: 0.2,
                  },
                ]}
              />
            ) : null}

            <VoxoraLogo size={96} animated={true} />
          </Animated.View>

          {/* Wordmark */}
          <Animated.View
            style={[
              styles.wordmarkRow,
              {
                opacity: textAnim,
                transform: [{ translateY: textTranslate }],
                marginTop: spacing.xxl,
              },
            ]}
          >
            <AppText
              variant="hero"
              weight="semibold"
              color="text"
              letterSpacing={-1.2}
            >
              Vox
            </AppText>
            <AppText
              variant="hero"
              weight="semibold"
              color="accent"
              letterSpacing={-1.2}
            >
              ora
            </AppText>
            {/* Signature Terracotta Dot */}
            <View
              style={[
                styles.brandDot,
                {
                  backgroundColor: colors.accent,
                  marginLeft: spacing.xs,
                  marginBottom: spacing.md,
                },
              ]}
            />
          </Animated.View>

          {/* Editorial Tagline */}
          <Animated.View
            style={{
              opacity: taglineAnim,
              marginTop: spacing.sm,
            }}
          >
            <AppText
              variant="bodySm"
              weight="regular"
              color="secondary"
              uppercase
              letterSpacing={3.2}
            >
              Connect. Privately.
            </AppText>
          </Animated.View>
        </View>

        {/* Bottom Loading Indicator */}
        <Animated.View
          style={[
            styles.bottomSection,
            {
              opacity: bottomAnim,
              paddingBottom: spacing.xxxl,
              paddingHorizontal: spacing.xl,
            },
          ]}
        >
          {/* Minimalist 2px Progress Bar */}
          <View
            style={[
              styles.progressBarTrack,
              {
                backgroundColor: colors.border,
                borderRadius: radii.full,
              },
            ]}
          >
            <Animated.View
              style={[
                styles.progressBarThumb,
                {
                  backgroundColor: colors.accent,
                  borderRadius: radii.full,
                  transform: [{ translateX: progressBarTranslateX }],
                },
              ]}
            />
          </View>

          {/* Status Text & Live Pulsing Dot */}
          <View style={[styles.statusRow, { marginTop: spacing.md }]}>
            <Animated.View
              style={[
                styles.statusDot,
                {
                  backgroundColor: colors.accent,
                  borderRadius: radii.full,
                  opacity: dotPulse,
                },
              ]}
            />
            <AppText variant="caption" color="secondary" letterSpacing={0.4}>
              Preparing your conversations
            </AppText>
          </View>
        </Animated.View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'space-between',
    alignItems: 'center',
    position: 'relative',
  },
  ambientGlow: {
    position: 'absolute',
    top: -100,
    width: 320,
    height: 320,
    borderRadius: 160,
  },
  centerSection: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  logoWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  logoBackGlow: {
    position: 'absolute',
    width: 150,
    height: 150,
    borderRadius: 75,
  },
  wordmarkRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  brandDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  bottomSection: {
    width: '100%',
    alignItems: 'center',
  },
  progressBarTrack: {
    width: 200,
    height: 2,
    overflow: 'hidden',
    position: 'relative',
  },
  progressBarThumb: {
    width: 70,
    height: 2,
    position: 'absolute',
    top: 0,
    bottom: 0,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statusDot: {
    width: 6,
    height: 6,
  },
});
