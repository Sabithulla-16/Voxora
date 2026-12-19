import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  extractVoxoraDigits,
  formatVoxoraNumber,
  validateVoxoraNumber,
} from '@voxora/shared';
import { Screen, AppText, Header } from '../../src/components';
import { useTheme } from '../../src/theme';

export default function NumberSelectionScreen() {
  const router = useRouter();
  const { colors, spacing, radii } = useTheme();
  const [phoneDigits, setPhoneDigits] = useState('');
  const [isContinuing, setIsContinuing] = useState(false);

  const validation = useMemo(
    () => validateVoxoraNumber(phoneDigits),
    [phoneDigits]
  );
  const isValid = validation.valid && Boolean(validation.canonical);

  const handleContinue = () => {
    if (!isValid || !validation.canonical || isContinuing) return;

    setIsContinuing(true);
    router.push({
      pathname: '/onboarding/profile-setup',
      params: { number: validation.canonical },
    });
  };

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']} keyboardAvoiding>
      <Header
        title="Your Phone Number"
        showBack
        onBack={() => router.back()}
      />

      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            paddingHorizontal: spacing.lg,
            paddingTop: spacing.xl,
            paddingBottom: spacing.xl,
          },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View
          style={[
            styles.iconWrap,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: radii.full,
            },
          ]}
        >
          <Ionicons name="call-outline" size={26} color={colors.accent} />
        </View>

        <AppText
          variant="display"
          weight="bold"
          color="text"
          style={styles.title}
        >
          Use your{' '}
          <AppText variant="display" weight="bold" color="accent">
            number.
          </AppText>
        </AppText>
        <AppText
          variant="body"
          color="secondary"
          style={styles.description}
        >
          Enter your phone number to use it as your Voxora account identity.
        </AppText>

        <AppText variant="subhead" weight="semibold" color="text">
          Phone number
        </AppText>
        <View
          style={[
            styles.phoneInputContainer,
            {
              backgroundColor: colors.surface,
              borderColor: phoneDigits.length > 0 && !isValid
                ? colors.error
                : colors.border,
              borderRadius: radii.lg,
              marginTop: spacing.sm,
            },
          ]}
        >
          <View
            style={[
              styles.countryCode,
              { borderRightColor: colors.border },
            ]}
          >
            <AppText variant="body" weight="semibold" color="text">
              +91
            </AppText>
          </View>
          <TextInput
            value={formatVoxoraNumber(phoneDigits)}
            onChangeText={(text) => setPhoneDigits(extractVoxoraDigits(text).slice(0, 10))}
            keyboardType="phone-pad"
            maxLength={12}
            placeholder="Enter your 10-digit number"
            placeholderTextColor={colors.secondary}
            accessibilityLabel="Phone number"
            style={[styles.phoneInput, { color: colors.text }]}
          />
          {phoneDigits.length > 0 ? (
            <TouchableOpacity
              onPress={() => setPhoneDigits('')}
              accessibilityRole="button"
              accessibilityLabel="Clear phone number"
              hitSlop={8}
              style={styles.clearButton}
            >
              <Ionicons name="close-circle" size={20} color={colors.secondary} />
            </TouchableOpacity>
          ) : null}
        </View>

        <View style={[styles.helperRow, { marginTop: spacing.sm }]}>
          <AppText variant="caption" color="secondary" style={styles.helperText}>
            {phoneDigits.length} / 10 digits. No verification code is required.
          </AppText>
        </View>
        {phoneDigits.length > 0 && !isValid ? (
          <AppText
            variant="caption"
            color="error"
            style={{ marginTop: spacing.xs }}
          >
            {validation.error || 'Enter a valid phone number.'}
          </AppText>
        ) : null}

        <View
          style={[
            styles.note,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: radii.lg,
              marginTop: spacing.xl,
              padding: spacing.md,
            },
          ]}
        >
          <Ionicons
            name="information-circle-outline"
            size={20}
            color={colors.accent}
          />
          <AppText
            variant="caption"
            color="secondary"
            style={styles.noteText}
          >
            Anyone who can access this number may be able to create an account with it. Voxora does not verify ownership.
          </AppText>
        </View>

        <TouchableOpacity
          activeOpacity={0.85}
          onPress={handleContinue}
          disabled={!isValid || isContinuing}
          accessibilityRole="button"
          style={[
            styles.continueButton,
            {
              backgroundColor: colors.accent,
              borderRadius: radii.lg,
              marginTop: spacing.xl,
              opacity: isValid && !isContinuing ? 1 : 0.5,
            },
          ]}
        >
          {isContinuing ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <>
              <AppText variant="bodyLg" weight="semibold" customColor="#FFFFFF">
                Continue
              </AppText>
              <Ionicons
                name="arrow-forward"
                size={18}
                color="#FFFFFF"
                style={{ marginLeft: spacing.xs }}
              />
            </>
          )}
        </TouchableOpacity>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
  },
  iconWrap: {
    width: 56,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    marginBottom: 20,
  },
  title: {
    lineHeight: 40,
  },
  description: {
    lineHeight: 22,
    marginTop: 8,
    marginBottom: 28,
  },
  phoneInputContainer: {
    minHeight: 56,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
  },
  countryCode: {
    minHeight: 54,
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  phoneInput: {
    flex: 1,
    minWidth: 0,
    fontSize: 16,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  clearButton: {
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  helperRow: {
    flexDirection: 'row',
  },
  helperText: {
    flex: 1,
  },
  note: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderWidth: 1,
  },
  noteText: {
    flex: 1,
    marginLeft: 10,
    lineHeight: 18,
  },
  continueButton: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
