import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Screen, AppText, AppInput, AppButton, Header } from '../../src/components';
import { useTheme } from '../../src/theme';
import { AuthApi, accountScope, accountLifecycle, notificationService, DevicesApi } from '../../src/services';
import { useAuth } from '../../src/contexts';
import { formatVoxoraNumber, extractVoxoraDigits, toCanonicalVoxoraNumber } from '@voxora/shared';

/**
 * Login Screen (Undesigned)
 * Built with standard design tokens and existing components.
 */
export default function LoginScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ reason?: string; number?: string }>();
  const { colors, spacing, radii, isDark } = useTheme();
  const { reloadUser } = useAuth();

  const [number, setNumber] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Lockout state (429)
  const [lockoutRemainingSec, setLockoutRemainingSec] = useState<number>(0);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  // Arrived via signed in elsewhere?
  const isRevoked = params.reason === 'signed_in_elsewhere' || params.reason === 'session_revoked';

  useEffect(() => {
    // 1. Prefill number from route params or global accounts index
    const loadPrefill = async () => {
      if (params.number) {
        setNumber(formatVoxoraNumber(params.number));
        return;
      }
      const last = await accountScope.getLastActiveNumber();
      if (last) {
        setNumber(formatVoxoraNumber(last));
      }
    };
    loadPrefill();
  }, [params.number]);

  useEffect(() => {
    // Countdown timer for lockout
    if (lockoutRemainingSec > 0) {
      timerRef.current = setInterval(() => {
        setLockoutRemainingSec((prev) => {
          if (prev <= 1) {
            if (timerRef.current) clearInterval(timerRef.current);
            setErrorMessage(null);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [lockoutRemainingSec]);

  const handleNumberChange = (raw: string) => {
    const digits = extractVoxoraDigits(raw);
    if (digits.length <= 10) {
      setNumber(formatVoxoraNumber(digits));
    }
    setErrorMessage(null);
  };

  const formatTimer = (totalSeconds: number): string => {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const handleLogin = async () => {
    const digits = extractVoxoraDigits(number);
    if (digits.length < 10) {
      setErrorMessage('Please enter a valid 10-digit Voxora number');
      return;
    }
    if (!password) {
      setErrorMessage('Please enter your password');
      return;
    }

    setLoading(true);
    setErrorMessage(null);

    const canonical = toCanonicalVoxoraNumber(digits);

    try {
      const response = await AuthApi.login({
        number: canonical,
        password,
      });

      // Open that account's scope and migrate/load DB with profile from server
      await accountLifecycle.openAccount(
        response.number,
        {
          accessToken: response.accessToken,
          refreshToken: response.refreshToken,
        },
        {
          displayName: response.profile?.displayName || undefined,
          about: response.profile?.about || undefined,
          avatarKind: response.profile?.avatar?.kind,
          avatarValue: response.profile?.avatar?.value,
        }
      );

      // Reload auth context
      await reloadUser?.();

      // Register / sync FCM push token with backend for this account
      notificationService.registerForPushNotifications().catch(() => {});
      DevicesApi.syncPendingPushToken().catch(() => {});

      // Reset navigation directly to Chats
      router.replace('/(tabs)/chats');
    } catch (err: any) {
      setLoading(false);

      if (err?.status === 429) {
        setPassword('');
        const retrySec = Number(err?.details?.retryAfter) || 60;
        setLockoutRemainingSec(retrySec);
        setErrorMessage(
          `Too many failed attempts. Account temporarily locked. Please try again in ${formatTimer(retrySec)}.`
        );
      } else if (err?.status === 401 || err?.code === 'UNAUTHORIZED') {
        setPassword('');
        // Generic error: backend and app intentionally treat non-existent and wrong-password identically
        setErrorMessage('Invalid number or password');
      } else {
        setErrorMessage(err?.message || 'Login failed. Please check your internet connection and try again.');
      }
    }
  };

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']}>
      <Header
        title="Sign In"
        showBack
        onBack={() => router.replace('/onboarding/welcome')}
      />

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={[styles.content, { padding: spacing.lg }]}
          keyboardShouldPersistTaps="handled"
        >
          {/* Top Hero Section matching app theme and onboarding flow */}
          <View style={styles.heroSection}>
            <View
              style={[
                styles.heroIconCircle,
                {
                  backgroundColor: isDark ? 'rgba(217, 119, 87, 0.12)' : 'rgba(217, 119, 87, 0.08)',
                  borderColor: colors.border,
                },
              ]}
            >
              <Ionicons name="shield-checkmark" size={32} color={colors.accent} />
            </View>
            <AppText variant="title" weight="bold" style={styles.heroTitle}>
              Welcome Back
            </AppText>
            <AppText variant="subhead" color="secondary" style={styles.heroSubtitle}>
              Sign in to your Voxora account with your number and password.
            </AppText>
          </View>

          {/* Revocation Banner */}
          {isRevoked ? (
            <View style={[styles.banner, { backgroundColor: colors.surface, borderColor: colors.accent }]}>
              <Ionicons name="information-circle-outline" size={20} color={colors.accent} style={{ marginRight: 10 }} />
              <View style={{ flex: 1 }}>
                <AppText variant="subhead" weight="semibold" color="accent">
                  Signed in on another device
                </AppText>
                <AppText variant="caption" color="secondary" style={{ marginTop: 2 }}>
                  Your session was revoked because this account was logged into from another device. Please enter your password to sign back in.
                </AppText>
              </View>
            </View>
          ) : null}

          {/* Error Banner */}
          {errorMessage ? (
            <View style={[styles.banner, { backgroundColor: colors.surface, borderColor: colors.error, marginBottom: spacing.lg }]}>
              <Ionicons name="alert-circle-outline" size={20} color={colors.error} style={{ marginRight: 10 }} />
              <AppText variant="body" color="error" style={{ flex: 1 }}>
                {errorMessage}
              </AppText>
            </View>
          ) : null}

          {/* Number Field */}
          <AppInput
            label="Voxora Number"
            value={number}
            onChangeText={handleNumberChange}
            placeholder="(555) 000-0000"
            keyboardType="phone-pad"
            autoCapitalize="none"
            editable={!loading && lockoutRemainingSec === 0}
            leftIcon={<Ionicons name="call-outline" size={20} color={colors.secondary} />}
            containerStyle={{ marginBottom: spacing.lg }}
          />

          {/* Password Field */}
          <AppInput
            label="Password"
            value={password}
            onChangeText={(txt) => {
              setPassword(txt);
              setErrorMessage(null);
            }}
            placeholder="Enter your account password"
            secureTextEntry={!showPassword}
            autoCapitalize="none"
            editable={!loading && lockoutRemainingSec === 0}
            leftIcon={<Ionicons name="lock-closed-outline" size={20} color={colors.secondary} />}
            rightIcon={
              <TouchableOpacity
                onPress={() => setShowPassword(!showPassword)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons
                  name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                  size={20}
                  color={colors.secondary}
                />
              </TouchableOpacity>
            }
            containerStyle={{ marginBottom: spacing.xl }}
          />

          {/* Submit Button */}
          <AppButton
            title={
              lockoutRemainingSec > 0
                ? `Locked (${formatTimer(lockoutRemainingSec)})`
                : 'Log In'
            }
            onPress={handleLogin}
            loading={loading}
            disabled={loading || lockoutRemainingSec > 0}
            fullWidth
            size="lg"
            variant="primary"
          />

          {/* Secondary links */}
          <View style={styles.footerRow}>
            <TouchableOpacity
              onPress={() => router.push('/onboarding/number-selection')}
              style={{ paddingVertical: spacing.sm }}
            >
              <AppText variant="subhead" color="secondary">
                Don't have a number?{' '}
                <AppText variant="subhead" weight="semibold" color="accent">
                  Create a number
                </AppText>
              </AppText>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
  },
  heroSection: {
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 24,
  },
  heroIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    marginBottom: 16,
  },
  heroTitle: {
    textAlign: 'center',
    marginBottom: 6,
  },
  heroSubtitle: {
    textAlign: 'center',
    paddingHorizontal: 16,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 16,
  },
  footerRow: {
    marginTop: 24,
    alignItems: 'center',
  },
});
