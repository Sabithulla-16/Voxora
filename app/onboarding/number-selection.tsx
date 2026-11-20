import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Platform,
  Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Line } from 'react-native-svg';
import { validateVoxoraNumber, formatVoxoraNumber, toCanonicalVoxoraNumber, extractVoxoraDigits } from '@voxora/shared';
import { Screen, AppText } from '../../src/components';
import { useTheme } from '../../src/theme';
import { NumbersApi, AuthApi, SecureSession, ApiError } from '../../src/services';
import { useServerWakeState } from '../../src/services/api/serverHealth';

interface SuggestionItem {
  id: string;
  number: string;
  formatted: string;
  raw: string;
  reservationToken: string;
  expiresAt: string;
}

interface ActiveReservation {
  number: string;
  reservationToken: string;
  expiresAt: number;
}

export default function NumberSelectionScreen() {
  const router = useRouter();
  const { colors, spacing, radii, isDark } = useTheme();
  const wakeState = useServerWakeState();

  const [suggestions, setSuggestions] = useState<SuggestionItem[]>([]);
  const [rawDigits, setRawDigits] = useState('');
  const [selectedChipId, setSelectedChipId] = useState('');
  const [isChecking, setIsChecking] = useState(false);
  const [isLoadingNumbers, setIsLoadingNumbers] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isRegistering, setIsRegistering] = useState(false);
  const [status, setStatus] = useState<'available' | 'taken' | 'invalid' | 'checking' | 'error'>('checking');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [activeReservation, setActiveReservation] = useState<ActiveReservation | null>(null);

  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const rawDigitsRef = useRef(rawDigits);
  rawDigitsRef.current = rawDigits;

  const activeReservationRef = useRef(activeReservation);
  activeReservationRef.current = activeReservation;

  const suggestionsRef = useRef(suggestions);
  suggestionsRef.current = suggestions;

  const checkAndReserveCustomNumber = async (canonicalNumber: string) => {
    try {
      setIsChecking(true);
      setStatus('checking');
      setStatusMessage('Checking availability...');

      const res = await NumbersApi.reserve(canonicalNumber);

      // Verify the user hasn't changed input while the network request was in-flight
      const currentCanonical = toCanonicalVoxoraNumber(rawDigitsRef.current);
      if (currentCanonical !== canonicalNumber) {
        // User moved on: release this reservation immediately
        NumbersApi.releaseReservation(res.number, res.reservationToken).catch(() => {});
        return;
      }

      // Release previous reservation if different
      if (
        activeReservationRef.current &&
        activeReservationRef.current.reservationToken !== res.reservationToken
      ) {
        NumbersApi.releaseReservation(
          activeReservationRef.current.number,
          activeReservationRef.current.reservationToken
        ).catch(() => {});
      }

      const newReservation: ActiveReservation = {
        number: res.number,
        reservationToken: res.reservationToken,
        expiresAt: new Date(res.expiresAt).getTime(),
      };
      setActiveReservation(newReservation);
      activeReservationRef.current = newReservation;
      setStatus('available');
      setStatusMessage('This number is available.');
    } catch (err: unknown) {
      const currentCanonical = toCanonicalVoxoraNumber(rawDigitsRef.current);
      if (currentCanonical !== canonicalNumber) return;

      const apiErr = err as ApiError;
      if (
        apiErr?.status === 409 ||
        apiErr?.code === 'NUMBER_UNAVAILABLE' ||
        apiErr?.message?.includes("isn't available")
      ) {
        setStatus('taken');
        setStatusMessage("That number isn't available");
      } else {
        setStatus('error');
        setStatusMessage(apiErr?.message || 'Network error checking number');
      }
    } finally {
      setIsChecking(false);
    }
  };

  const loadNumbers = async (isManualRefresh = false) => {
    try {
      setIsLoadingNumbers(true);
      setLoadError(null);
      const data = await NumbersApi.suggest(6);

      if (data.items && data.items.length > 0) {
        // Release unused previous suggestions, preserving current active reservation if picked
        const currentActiveToken = activeReservationRef.current?.reservationToken;
        if (suggestionsRef.current && suggestionsRef.current.length > 0) {
          for (const old of suggestionsRef.current) {
            if (old.reservationToken !== currentActiveToken) {
              NumbersApi.releaseReservation(old.raw, old.reservationToken).catch(() => {});
            }
          }
        }

        const mapped: SuggestionItem[] = data.items.map((item, idx) => {
          const digits = extractVoxoraDigits(item.number);
          return {
            id: String(idx + 1),
            number: digits,
            formatted: formatVoxoraNumber(digits),
            raw: item.number,
            reservationToken: item.reservationToken,
            expiresAt: item.reservedUntil,
          };
        });

        setSuggestions(mapped);
        suggestionsRef.current = mapped;

        // Auto-select first suggestion if initial load or manual refresh
        const shouldSelectFirst = isManualRefresh || !activeReservationRef.current;
        if (shouldSelectFirst && mapped[0]) {
          if (
            activeReservationRef.current &&
            activeReservationRef.current.reservationToken !== mapped[0].reservationToken
          ) {
            NumbersApi.releaseReservation(
              activeReservationRef.current.number,
              activeReservationRef.current.reservationToken
            ).catch(() => {});
          }

          setRawDigits(mapped[0].number);
          rawDigitsRef.current = mapped[0].number;
          setSelectedChipId(mapped[0].id);

          const firstReservation: ActiveReservation = {
            number: mapped[0].raw,
            reservationToken: mapped[0].reservationToken,
            expiresAt: new Date(mapped[0].expiresAt).getTime(),
          };
          setActiveReservation(firstReservation);
          activeReservationRef.current = firstReservation;
          setStatus('available');
          setStatusMessage('This number is available.');
        }
      }
    } catch (err: unknown) {
      const message = (err as Error)?.message || 'Failed to fetch available numbers';
      setLoadError(message);
      if (isManualRefresh) {
        Alert.alert('Unable to load numbers', message);
      }
    } finally {
      setIsLoadingNumbers(false);
    }
  };

  useEffect(() => {
    loadNumbers(false);

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  const handleTextChange = (text: string) => {
    const cleaned = text.replace(/\D/g, '').slice(0, 10);
    setRawDigits(cleaned);
    rawDigitsRef.current = cleaned;

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    // Check if input matches one of the suggested numbers
    const matched = suggestions.find((s) => s.number === cleaned);
    if (matched) {
      setSelectedChipId(matched.id);
      setStatus('available');
      setStatusMessage('This number is available.');
      if (
        activeReservation &&
        activeReservation.reservationToken !== matched.reservationToken
      ) {
        NumbersApi.releaseReservation(
          activeReservation.number,
          activeReservation.reservationToken
        ).catch(() => {});
      }
      const matchedRes: ActiveReservation = {
        number: matched.raw,
        reservationToken: matched.reservationToken,
        expiresAt: new Date(matched.expiresAt).getTime(),
      };
      setActiveReservation(matchedRes);
      activeReservationRef.current = matchedRes;
      return;
    }

    setSelectedChipId('');

    if (cleaned.length === 0) {
      setStatus('invalid');
      setStatusMessage(null);
      return;
    }

    if (cleaned.length < 10) {
      setStatus('invalid');
      setStatusMessage('Enter a valid 10-digit Voxora number.');
      return;
    }

    // Local validation via shared validator (no network call if obviously unusable)
    const validation = validateVoxoraNumber(cleaned);
    if (!validation.valid || !validation.canonical) {
      setStatus('invalid');
      setStatusMessage(validation.error || 'Invalid Voxora number format');
      return;
    }

    // Valid format: trigger debounced reservation check (500ms)
    setStatus('checking');
    setStatusMessage('Checking availability...');

    debounceTimerRef.current = setTimeout(() => {
      checkAndReserveCustomNumber(validation.canonical!);
    }, 500);
  };

  const handleSelectChip = (item: SuggestionItem) => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    if (
      activeReservation &&
      activeReservation.reservationToken !== item.reservationToken
    ) {
      NumbersApi.releaseReservation(
        activeReservation.number,
        activeReservation.reservationToken
      ).catch(() => {});
    }

    setRawDigits(item.number);
    rawDigitsRef.current = item.number;
    setSelectedChipId(item.id);

    const chipReservation: ActiveReservation = {
      number: item.raw,
      reservationToken: item.reservationToken,
      expiresAt: new Date(item.expiresAt).getTime(),
    };
    setActiveReservation(chipReservation);
    activeReservationRef.current = chipReservation;
    setStatus('available');
    setStatusMessage('This number is available.');
  };

  const handlePickSuggestion = () => {
    if (suggestions.length > 0) {
      handleSelectChip(suggestions[0]);
    }
  };

  const handleRetryCheck = () => {
    const validation = validateVoxoraNumber(rawDigits);
    if (validation.valid && validation.canonical) {
      checkAndReserveCustomNumber(validation.canonical);
    }
  };

  const isValid = rawDigits.length === 10 && status === 'available' && activeReservation !== null;

  const handleContinue = async () => {
    if (!isValid || isRegistering || !activeReservation) return;

    try {
      setIsRegistering(true);
      const chosenNumber = activeReservation.number;
      let token = activeReservation.reservationToken;

      // Silent re-reservation check if 10-minute window expired
      if (activeReservation.expiresAt <= Date.now()) {
        try {
          const reRes = await NumbersApi.reserve(chosenNumber);
          token = reRes.reservationToken;
          const updated: ActiveReservation = {
            number: reRes.number,
            reservationToken: reRes.reservationToken,
            expiresAt: new Date(reRes.expiresAt).getTime(),
          };
          setActiveReservation(updated);
          activeReservationRef.current = updated;
        } catch {
          Alert.alert(
            'Reservation Expired',
            'Your reservation for this number has expired. We have refreshed the suggestions list for you.',
            [{ text: 'OK' }]
          );
          await loadNumbers(true);
          return;
        }
      }

      // 1. Generate 32-random-byte base64url secret on device (never logged, never displayed)
      const secret = await SecureSession.generateDeviceSecret();

      // 2. Call backend register endpoint with reservationToken (stores session in SecureStorage)
      const result = await AuthApi.register(chosenNumber, secret, token);

      // 3. Navigate to success page passing registered number
      router.push({
        pathname: '/onboarding/registration-success',
        params: { number: result.number },
      });
    } catch (err: unknown) {
      const apiErr = err as ApiError;
      // Handle "number no longer available" or expired token by fetching new numbers
      if (
        apiErr?.status === 409 ||
        apiErr?.status === 400 ||
        apiErr?.code === 'CONFLICT' ||
        apiErr?.code === 'NUMBER_UNAVAILABLE' ||
        apiErr?.code === 'NUMBER_TAKEN' ||
        apiErr?.code === 'RESERVATION_EXPIRED' ||
        apiErr?.code === 'INVALID_TOKEN'
      ) {
        Alert.alert(
          'Number No Longer Available',
          'This number was taken or its reservation has expired. We have refreshed the list with newly available numbers.',
          [{ text: 'OK' }]
        );
        await loadNumbers(true);
        return;
      }

      Alert.alert(
        'Registration Failed',
        (err as Error)?.message || 'Could not complete registration. Please try again.'
      );
    } finally {
      setIsRegistering(false);
    }
  };

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/onboarding/welcome');
    }
  };

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']} keyboardAvoiding>
      <View style={styles.container}>
        {/* Top Header: Back Button + Centered Brand Mark + Theme Toggle */}
        <View style={[styles.headerRow, { paddingHorizontal: spacing.lg, paddingTop: spacing.sm }]}>
          <TouchableOpacity
            onPress={handleBack}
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
            <Ionicons name="arrow-back" size={18} color={colors.text} />
          </TouchableOpacity>

          {/* Centered Brand Emblem + Wordmark */}
          <View style={styles.brandGroup}>
            <View
              style={[
                styles.emblemBox,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  borderRadius: radii.full,
                },
              ]}
            >
              <Svg width={14} height={14} viewBox="0 0 24 24" fill="none">
                <Line x1="4" y1="10" x2="4" y2="14" stroke={colors.accent} strokeWidth="2.2" strokeLinecap="round" />
                <Line x1="8" y1="7" x2="8" y2="17" stroke={colors.text} strokeWidth="2.2" strokeLinecap="round" />
                <Line x1="12" y1="4" x2="12" y2="20" stroke={colors.accent} strokeWidth="2.2" strokeLinecap="round" />
                <Line x1="16" y1="7" x2="16" y2="17" stroke={colors.text} strokeWidth="2.2" strokeLinecap="round" />
                <Line x1="20" y1="10" x2="20" y2="14" stroke={colors.accent} strokeWidth="2.2" strokeLinecap="round" />
              </Svg>
            </View>
            <AppText variant="title" weight="bold" color="text" letterSpacing={-0.5}>
              Voxora<AppText variant="title" weight="bold" color="accent">.</AppText>
            </AppText>
          </View>

          <View style={{ width: 36 }} />
        </View>

        {/* Scrollable Main Content Frame */}
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.lg }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Headline & Description */}
          <View style={{ marginBottom: spacing.xl }}>
            <AppText variant="display" weight="bold" color="text" letterSpacing={-0.6}>
              Choose your{' '}
              <AppText variant="display" weight="bold" color="accent">
                number.
              </AppText>
            </AppText>
            <AppText
              variant="bodySm"
              color="secondary"
              style={{ marginTop: spacing.xs + 2, lineHeight: 22 }}
            >
              This will be your unique Voxora identity. Friends can use it to find you and start a conversation.
            </AppText>
          </View>

          {/* Number Input Section */}
          <View style={{ marginBottom: spacing.lg }}>
            <View style={styles.fieldHeader}>
              <AppText variant="subhead" weight="semibold" color="text">
                Your Voxora number <AppText variant="subhead" weight="bold" color="accent">*</AppText>
              </AppText>
              <AppText variant="caption" color="secondary">
                {rawDigits.length} / 10 digits
              </AppText>
            </View>

            {/* Input Box with Country Code Prefix */}
            <View
              style={[
                styles.numberInputContainer,
                {
                  backgroundColor: colors.surface,
                  borderColor: status === 'taken' || status === 'error'
                    ? colors.error
                    : status === 'available'
                    ? colors.accent
                    : colors.border,
                  borderRadius: radii.xl,
                },
              ]}
            >
              {/* Prefix Pill */}
              <View
                style={[
                  styles.prefixPill,
                  {
                    borderRightColor: colors.border,
                  },
                ]}
              >
                <AppText variant="body" weight="semibold" color="text">
                  +91
                </AppText>
                <Ionicons
                  name="chevron-down"
                  size={14}
                  color={colors.secondary}
                  style={{ marginLeft: 4 }}
                />
              </View>

              {/* Formatted Number Input */}
              <TextInput
                value={formatVoxoraNumber(rawDigits)}
                onChangeText={handleTextChange}
                keyboardType="phone-pad"
                maxLength={12}
                placeholder="Enter preferred number"
                placeholderTextColor={colors.secondary}
                style={[styles.phoneInput, { color: colors.text }]}
              />

              {/* Clear Button */}
              {rawDigits.length > 0 ? (
                <TouchableOpacity
                  onPress={() => handleTextChange('')}
                  activeOpacity={0.7}
                  style={styles.clearBtn}
                >
                  <Ionicons name="close-circle" size={18} color={colors.secondary} />
                </TouchableOpacity>
              ) : null}
            </View>

            {/* Dynamic Real-Time Availability Status Feedback */}
            <View style={{ marginTop: spacing.xs + 2, minHeight: 20 }}>
              {isChecking || status === 'checking' ? (
                <View style={styles.statusRow}>
                  <ActivityIndicator size="small" color={colors.accent} style={{ transform: [{ scale: 0.7 }] }} />
                  <AppText variant="caption" color="secondary" style={{ marginLeft: 4 }}>
                    Checking availability...
                  </AppText>
                </View>
              ) : status === 'available' && rawDigits.length === 10 ? (
                <View style={styles.statusRow}>
                  <Ionicons name="checkmark-circle" size={16} color={colors.success} />
                  <AppText variant="caption" color="success" weight="medium" style={{ marginLeft: 4 }}>
                    This number is available.
                  </AppText>
                </View>
              ) : status === 'taken' ? (
                <View style={[styles.statusRow, { flexWrap: 'wrap' }]}>
                  <Ionicons name="close-circle" size={16} color={colors.error} />
                  <AppText variant="caption" color="error" weight="medium" style={{ marginLeft: 4 }}>
                    That number isn't available.
                  </AppText>
                  <TouchableOpacity onPress={handlePickSuggestion} activeOpacity={0.7} style={{ marginLeft: 6 }}>
                    <AppText variant="caption" weight="bold" color="accent">
                      Pick a suggestion
                    </AppText>
                  </TouchableOpacity>
                </View>
              ) : status === 'error' ? (
                <View style={styles.statusRow}>
                  <Ionicons name="alert-circle" size={16} color={colors.error} />
                  <AppText variant="caption" color="error" weight="medium" style={{ marginLeft: 4 }}>
                    {statusMessage || 'Unable to check availability.'}
                  </AppText>
                  <TouchableOpacity onPress={handleRetryCheck} activeOpacity={0.7} style={{ marginLeft: 6 }}>
                    <AppText variant="caption" weight="bold" color="accent">
                      Retry
                    </AppText>
                  </TouchableOpacity>
                </View>
              ) : rawDigits.length > 0 && status === 'invalid' ? (
                <View style={styles.statusRow}>
                  <Ionicons name="information-circle-outline" size={15} color={colors.secondary} />
                  <AppText variant="caption" color="secondary" style={{ marginLeft: 4 }}>
                    {statusMessage || 'Enter a valid 10-digit Voxora number.'}
                  </AppText>
                </View>
              ) : null}
            </View>
          </View>

          {/* Suggested Available Numbers Section */}
          <View style={{ marginBottom: spacing.lg }}>
            {wakeState.isWaking ? (
              <View
                style={{
                  backgroundColor: colors.surface,
                  borderColor: colors.accent,
                  borderWidth: 1,
                  borderRadius: radii.lg,
                  padding: spacing.md,
                  marginBottom: spacing.md,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <ActivityIndicator size="small" color={colors.accent} style={{ marginRight: 8 }} />
                  <AppText variant="caption" weight="bold" color="accent">
                    Waking up secure server...
                  </AppText>
                </View>
                <AppText variant="caption" color="secondary" style={{ marginTop: 4, lineHeight: 16 }}>
                  {wakeState.message || 'Free cloud instance is booting up (~30s). Please hold on...'}
                </AppText>
              </View>
            ) : null}

            <View style={styles.sectionHeaderRow}>
              <AppText variant="caption" weight="bold" color="secondary" uppercase letterSpacing={0.8}>
                Suggestions for you
              </AppText>
              <TouchableOpacity
                onPress={() => loadNumbers(true)}
                disabled={isLoadingNumbers}
                activeOpacity={0.7}
                style={{ flexDirection: 'row', alignItems: 'center', opacity: isLoadingNumbers ? 0.6 : 1 }}
              >
                {isLoadingNumbers ? (
                  <ActivityIndicator
                    size="small"
                    color={colors.accent}
                    style={{ marginRight: 4, transform: [{ scale: 0.75 }] }}
                  />
                ) : (
                  <Ionicons name="shuffle" size={13} color={colors.accent} style={{ marginRight: 4 }} />
                )}
                <AppText variant="caption" color="accent" weight="semibold">
                  {isLoadingNumbers ? 'Refreshing...' : 'Shuffle'}
                </AppText>
              </TouchableOpacity>
            </View>

            {/* Error + Retry State */}
            {loadError ? (
              <View
                style={{
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  borderWidth: 1,
                  borderRadius: radii.lg,
                  padding: spacing.md,
                  alignItems: 'center',
                  marginBottom: spacing.sm,
                }}
              >
                <AppText variant="caption" color="error" align="center" style={{ marginBottom: spacing.xs }}>
                  {loadError}
                </AppText>
                <TouchableOpacity onPress={() => loadNumbers(true)} activeOpacity={0.7}>
                  <AppText variant="caption" weight="bold" color="accent">
                    Tap to Retry
                  </AppText>
                </TouchableOpacity>
              </View>
            ) : null}

            {/* Selectable Chips */}
            <View style={{ gap: spacing.sm }}>
              {suggestions.map((item) => {
                const isSelected = selectedChipId === item.id;
                return (
                  <TouchableOpacity
                    key={item.id}
                    onPress={() => handleSelectChip(item)}
                    activeOpacity={0.8}
                    style={[
                      styles.suggestionChip,
                      {
                        backgroundColor: colors.surface,
                        borderColor: isSelected ? colors.accent : colors.border,
                        borderRadius: radii.lg,
                        paddingVertical: spacing.md,
                        paddingHorizontal: spacing.md,
                      },
                    ]}
                  >
                    <View style={styles.chipLeft}>
                      {/* Radio Circle */}
                      <View
                        style={[
                          styles.radioCircle,
                          {
                            borderColor: isSelected ? colors.accent : colors.secondary,
                            backgroundColor: isSelected ? colors.accent : 'transparent',
                          },
                        ]}
                      >
                        {isSelected ? <View style={styles.radioDot} /> : null}
                      </View>

                      {/* Number Text */}
                      <AppText
                        variant="body"
                        weight={isSelected ? 'semibold' : 'medium'}
                        color="text"
                        style={{ marginLeft: spacing.sm, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' }}
                      >
                        +91 {item.formatted}
                      </AppText>
                    </View>

                    {/* Available Badge */}
                    <View
                      style={[
                        styles.availableBadge,
                        {
                          backgroundColor: isDark ? 'rgba(98, 221, 158, 0.12)' : 'rgba(27, 135, 63, 0.08)',
                          borderRadius: radii.xs,
                        },
                      ]}
                    >
                      <AppText variant="caption" color="success" weight="medium" style={{ fontSize: 11 }}>
                        Available
                      </AppText>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Subtle Security Callout Box with Lock Icon */}
          <View
            style={[
              styles.securityBox,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderRadius: radii.xl,
                padding: spacing.md + 2,
              },
            ]}
          >
            <View
              style={[
                styles.lockIconBox,
                {
                  backgroundColor: isDark ? 'rgba(229, 139, 109, 0.12)' : 'rgba(217, 119, 87, 0.1)',
                  borderRadius: radii.md,
                },
              ]}
            >
              <Ionicons name="lock-closed" size={16} color={colors.accent} />
            </View>
            <View style={{ flex: 1, marginLeft: spacing.md }}>
              <AppText variant="subhead" weight="semibold" color="text">
                Your number is your identity.
              </AppText>
              <AppText variant="caption" color="secondary" style={{ marginTop: 2, lineHeight: 18 }}>
                Once registered, this number belongs to your Voxora account and cannot be claimed by another user.
              </AppText>
            </View>
          </View>
        </ScrollView>

        {/* Bottom Section: Primary CTA + Supporting Text + Gesture Pill */}
        <View style={[styles.bottomSection, { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg }]}>
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={handleContinue}
            disabled={!isValid || isRegistering}
            style={[
              styles.continueBtn,
              {
                backgroundColor: colors.accent,
                borderRadius: radii.xl,
                opacity: isValid && !isRegistering ? 1 : 0.45,
              },
            ]}
          >
            {isRegistering ? (
              <ActivityIndicator size="small" color="#FFFFFF" style={{ marginRight: spacing.xs }} />
            ) : null}
            <AppText variant="bodyLg" weight="semibold" customColor="#FFFFFF">
              {isRegistering ? 'Registering...' : 'Continue'}
            </AppText>
            {!isRegistering ? (
              <Ionicons name="arrow-forward" size={18} color="#FFFFFF" style={{ marginLeft: spacing.xs }} />
            ) : null}
          </TouchableOpacity>

          <AppText
            variant="caption"
            color="secondary"
            align="center"
            style={{ marginTop: spacing.sm, fontSize: 11.5 }}
          >
            You can share your number with people you trust.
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
  navBtn: {
    width: 38,
    height: 38,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  emblemBox: {
    width: 24,
    height: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fieldHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 4,
    marginBottom: 6,
  },
  numberInputContainer: {
    height: 54,
    borderWidth: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: 12,
  },
  prefixPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    borderRightWidth: 1,
    height: '100%',
  },
  phoneInput: {
    flex: 1,
    fontSize: 15,
    fontWeight: '500',
    paddingHorizontal: 12,
    letterSpacing: 0.5,
    paddingVertical: 0,
  },
  clearBtn: {
    padding: 4,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 4,
    marginBottom: 8,
  },
  suggestionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
  },
  chipLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  radioCircle: {
    width: 15,
    height: 15,
    borderRadius: 7.5,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#FFFFFF',
  },
  availableBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
  },
  securityBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderWidth: 1,
  },
  lockIconBox: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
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
