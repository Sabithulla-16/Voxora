import React, { useState, useEffect } from 'react';
import {
  View,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Platform,
  Image,
  Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import Svg, { Path, Line } from 'react-native-svg';
import { Screen, AppText } from '../../src/components';
import { useTheme } from '../../src/theme';
import { SecureStorage } from '../../src/services';

export default function ProfileSetupScreen() {
  const router = useRouter();
  const { colors, spacing, radii, isDark, setMode } = useTheme();

  const [displayName, setDisplayName] = useState('');
  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  const [isFocused, setIsFocused] = useState(false);
  const [hasInteracted, setHasInteracted] = useState(false);

  // Restore saved profile data if returning to this screen
  useEffect(() => {
    SecureStorage.getItem('display_name').then((saved) => {
      if (saved) setDisplayName(saved);
    });
    SecureStorage.getItem('avatar_uri').then((savedUri) => {
      if (savedUri) setAvatarUri(savedUri);
    });
  }, []);

  const isValid = displayName.trim().length >= 2;
  const showError = hasInteracted && displayName.length > 0 && !isValid;

  const toggleTheme = () => {
    setMode(isDark ? 'light' : 'dark');
  };

  const handlePickAvatar = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(
          'Photo Library Permission',
          'Please grant access to your photo library to select a profile avatar.'
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });

      if (!result.canceled && result.assets && result.assets[0]?.uri) {
        const uri = result.assets[0].uri;
        setAvatarUri(uri);
        await SecureStorage.setItem('avatar_uri', uri);
      }
    } catch (err) {
      console.warn('Could not pick image:', err);
    }
  };

  const handleContinue = async () => {
    if (!isValid) {
      setHasInteracted(true);
      return;
    }
    await SecureStorage.setItem('display_name', displayName.trim());
    if (avatarUri) {
      await SecureStorage.setItem('avatar_uri', avatarUri);
    }
    router.push('/onboarding/number-selection');
  };

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']} keyboardAvoiding>
      <View style={styles.container}>
        {/* Top Header: Balanced Spacer + Centered Brand Mark + Theme Toggle */}
        <View style={[styles.headerRow, { paddingHorizontal: spacing.lg, paddingTop: spacing.sm }]}>
          <View style={styles.navBtnSpacer} />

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
                <Line x1="12" y1="3" x2="12" y2="21" stroke={colors.accent} strokeWidth="2" strokeLinecap="round" />
                <Line x1="8" y1="8" x2="8" y2="16" stroke={colors.text} strokeWidth="2" strokeLinecap="round" />
                <Line x1="16" y1="8" x2="16" y2="16" stroke={colors.text} strokeWidth="2" strokeLinecap="round" />
                <Line x1="4" y1="11" x2="4" y2="13" stroke={colors.secondary} strokeWidth="2" strokeLinecap="round" />
                <Line x1="20" y1="11" x2="20" y2="13" stroke={colors.secondary} strokeWidth="2" strokeLinecap="round" />
              </Svg>
            </View>
            <AppText variant="title" weight="bold" color="text" letterSpacing={-0.5}>
              Voxora<AppText variant="title" weight="bold" color="accent">.</AppText>
            </AppText>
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

        {/* Scrollable Form Body */}
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.lg }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Headline & Subtitle */}
          <View style={{ marginBottom: spacing.xl }}>
            <AppText variant="display" weight="bold" color="text" letterSpacing={-0.6}>
              Let's get to know you<AppText variant="display" weight="bold" color="accent">.</AppText>
            </AppText>
            <AppText
              variant="bodySm"
              color="secondary"
              style={{ marginTop: spacing.xs + 2, lineHeight: 22 }}
            >
              Create your personal identity on Voxora. It only takes a moment.
            </AppText>
          </View>

          {/* Avatar Upload Section */}
          <View style={styles.avatarSection}>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={handlePickAvatar}
              style={styles.avatarContainer}
            >
              {/* Dashed Border Ring with Neutral Silhouette or Selected Image */}
              {avatarUri ? (
                <Image
                  source={{ uri: avatarUri }}
                  style={[
                    styles.avatarRing,
                    {
                      width: 112,
                      height: 112,
                      borderRadius: 56,
                      backgroundColor: colors.surface,
                    },
                  ]}
                />
              ) : (
                <View
                  style={[
                    styles.avatarRing,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                      borderRadius: 56,
                    },
                  ]}
                >
                  <Ionicons name="person" size={48} color={colors.secondary} style={{ opacity: 0.6 }} />
                </View>
              )}

              {/* Terracotta Camera Action Badge */}
              <View
                style={[
                  styles.cameraBadge,
                  {
                    backgroundColor: colors.accent,
                    borderColor: colors.bg,
                    borderRadius: radii.full,
                  },
                ]}
              >
                <Ionicons name="camera" size={16} color="#FFFFFF" />
              </View>
            </TouchableOpacity>

            {/* Label & Optional Pill */}
            <View style={[styles.avatarLabelRow, { marginTop: spacing.md }]}>
              <AppText variant="body" weight="semibold" color="text">
                Add a profile photo
              </AppText>
              <View
                style={[
                  styles.optionalPill,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                    borderRadius: radii.full,
                  },
                ]}
              >
                <AppText variant="caption" color="secondary" weight="medium">
                  Optional
                </AppText>
              </View>
            </View>

            <AppText variant="caption" color="secondary" style={{ marginTop: 2 }}>
              Tap to upload JPG or PNG
            </AppText>
          </View>

          {/* Name Input Field */}
          <View style={[styles.fieldGroup, { marginTop: spacing.xl }]}>
            {/* Field Header */}
            <View style={styles.fieldHeader}>
              <AppText variant="subhead" weight="semibold" color="text">
                Your name <AppText variant="subhead" weight="bold" color="accent">*</AppText>
              </AppText>
              <AppText variant="caption" color="secondary">
                {displayName.length}/30
              </AppText>
            </View>

            {/* Input Box */}
            <View
              style={[
                styles.inputWrapper,
                {
                  backgroundColor: colors.surface,
                  borderColor: showError
                    ? colors.error
                    : isFocused
                    ? colors.accent
                    : colors.border,
                  borderRadius: radii.xl,
                },
              ]}
            >
              <TextInput
                value={displayName}
                onChangeText={(t) => {
                  setDisplayName(t);
                  setHasInteracted(true);
                }}
                maxLength={30}
                placeholder="Enter your name"
                placeholderTextColor={colors.secondary}
                style={[styles.textInput, { color: colors.text }]}
                onFocus={() => setIsFocused(true)}
                onBlur={() => setIsFocused(false)}
              />

              {displayName.length > 0 ? (
                <TouchableOpacity
                  onPress={() => setDisplayName('')}
                  activeOpacity={0.7}
                  style={styles.clearBtn}
                >
                  <Ionicons name="close-circle" size={18} color={colors.secondary} />
                </TouchableOpacity>
              ) : null}
            </View>

            {/* Helper Info or Error */}
            {showError ? (
              <View style={[styles.infoRow, { marginTop: spacing.xs }]}>
                <Ionicons name="alert-circle" size={14} color={colors.error} />
                <AppText variant="caption" color="error" weight="medium" style={{ marginLeft: 4 }}>
                  Please enter at least 2 characters.
                </AppText>
              </View>
            ) : (
              <View style={[styles.infoRow, { marginTop: spacing.xs }]}>
                <Ionicons name="information-circle-outline" size={14} color={colors.secondary} />
                <AppText variant="caption" color="secondary" style={{ marginLeft: 4 }}>
                  This is how you'll appear to your contacts.
                </AppText>
              </View>
            )}
          </View>

          {/* Privacy & Next Step Card */}
          <View
            style={[
              styles.infoCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderRadius: radii.xl,
                marginTop: spacing.xl,
                padding: spacing.md + 2,
              },
            ]}
          >
            <View
              style={[
                styles.cardIconBox,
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
                Next: Private Number
              </AppText>
              <AppText variant="caption" color="secondary" style={{ marginTop: 2, lineHeight: 18 }}>
                You will choose your anonymous Voxora identifier on the next step.
              </AppText>
            </View>
          </View>
        </ScrollView>

        {/* Bottom Section: Continue Button + Legal Text + Android Bar */}
        <View style={[styles.bottomSection, { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg }]}>
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={handleContinue}
            disabled={!isValid}
            style={[
              styles.continueBtn,
              {
                backgroundColor: colors.accent,
                borderRadius: radii.xl,
                opacity: isValid ? 1 : 0.4,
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
            style={{ marginTop: spacing.sm, fontSize: 11 }}
          >
            By continuing, you agree to use Voxora responsibly.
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
  navBtnSpacer: {
    width: 38,
    height: 38,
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
  avatarSection: {
    alignItems: 'center',
    marginVertical: 12,
  },
  avatarContainer: {
    width: 112,
    height: 112,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarRing: {
    width: 112,
    height: 112,
    borderWidth: 2,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 36,
    height: 36,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  optionalPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderWidth: 1,
  },
  fieldGroup: {
    width: '100%',
  },
  fieldHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 4,
    marginBottom: 6,
  },
  inputWrapper: {
    height: 54,
    borderWidth: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  textInput: {
    flex: 1,
    fontSize: 15,
    fontWeight: '500',
    paddingVertical: 0,
  },
  clearBtn: {
    padding: 4,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  infoCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderWidth: 1,
  },
  cardIconBox: {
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
