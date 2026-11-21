import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Switch,
  Platform,
  Modal,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Screen } from '../../src/components';
import { useTheme } from '../../src/theme';
import {
  settingsRepository,
  PrivacySettings,
} from '../../src/database/repositories/settingsRepository';

export default function PrivacySettingsScreen() {
  const router = useRouter();
  const { colors, spacing, isDark } = useTheme();

  const [settings, setSettings] = useState<PrivacySettings>({
    readReceipts: true,
    discoverability: true,
    linkPreviews: false,
    typingIndicators: true,
    lastSeen: 'everyone',
    onlineStatus: 'everyone',
    profileVisibility: 'everyone',
  });
  const [loading, setLoading] = useState(true);

  // Modals for selection
  const [lastSeenModalVisible, setLastSeenModalVisible] = useState(false);
  const [onlineStatusModalVisible, setOnlineStatusModalVisible] = useState(false);
  const [profileVisibilityModalVisible, setProfileVisibilityModalVisible] = useState(false);

  // Load persisted privacy settings
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        await settingsRepository.syncPendingPrivacy();
        const loaded = await settingsRepository.getPrivacySettings();
        if (mounted) {
          setSettings(loaded);
          setLoading(false);
        }
      } catch {
        if (mounted) setLoading(false);
      }
    })();

    const unsubscribe = settingsRepository.subscribe(async () => {
      try {
        const updated = await settingsRepository.getPrivacySettings();
        if (mounted) setSettings(updated);
      } catch {
        // Ignored
      }
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const handleToggleReadReceipts = useCallback(async (val: boolean) => {
    setSettings((prev) => ({ ...prev, readReceipts: val }));
    await settingsRepository.updatePrivacySettings({ readReceipts: val });
  }, []);

  const handleToggleTypingIndicators = useCallback(async (val: boolean) => {
    setSettings((prev) => ({ ...prev, typingIndicators: val }));
    await settingsRepository.updatePrivacySettings({ typingIndicators: val });
  }, []);

  const handleToggleLinkPreviews = useCallback(async (val: boolean) => {
    setSettings((prev) => ({ ...prev, linkPreviews: val }));
    await settingsRepository.updatePrivacySettings({ linkPreviews: val });
  }, []);

  const handleToggleDiscoverability = useCallback(async (val: boolean) => {
    setSettings((prev) => ({ ...prev, discoverability: val }));
    await settingsRepository.updatePrivacySettings({ discoverability: val });
  }, []);

  const handleSelectLastSeen = useCallback(async (val: 'everyone' | 'nobody') => {
    setSettings((prev) => ({ ...prev, lastSeen: val }));
    await settingsRepository.updatePrivacySettings({ lastSeen: val });
    setLastSeenModalVisible(false);
  }, []);

  const handleSelectOnlineStatus = useCallback(async (val: 'everyone' | 'same_as_last_seen') => {
    setSettings((prev) => ({ ...prev, onlineStatus: val }));
    await settingsRepository.updatePrivacySettings({ onlineStatus: val });
    setOnlineStatusModalVisible(false);
  }, []);

  const handleSelectProfileVisibility = useCallback(async (val: 'everyone' | 'nobody') => {
    setSettings((prev) => ({ ...prev, profileVisibility: val }));
    await settingsRepository.updatePrivacySettings({ profileVisibility: val });
    setProfileVisibilityModalVisible(false);
  }, []);

  return (
    <Screen edges={['top', 'left', 'right']}>
      {/* ----------------------------------------------------------- */}
      {/* HEADER                                                      */}
      {/* ----------------------------------------------------------- */}
      <View style={[styles.header, { borderBottomColor: 'transparent' }]}>
        <TouchableOpacity
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace('/(tabs)/settings');
          }}
          style={[styles.backBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
          activeOpacity={0.7}
          aria-label="Go back"
        >
          <Ionicons name="chevron-back" size={20} color={colors.text} />
        </TouchableOpacity>

        <Text style={[styles.headerTitle, { color: colors.text }]}>Privacy Settings</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingHorizontal: spacing.lg }]}
        showsVerticalScrollIndicator={false}
      >
        {/* ----------------------------------------------------------- */}
        {/* EDITORIAL HEADING                                           */}
        {/* ----------------------------------------------------------- */}
        <View style={styles.titleSection}>
          <Text style={[styles.mainHeading, { color: colors.text }]}>
            Control your <Text style={{ color: colors.accent }}>privacy.</Text>
          </Text>
          <Text style={[styles.subtitle, { color: colors.secondary }]}>
            Decide what you share and who can reach you on Voxora.
          </Text>
        </View>

        {/* ----------------------------------------------------------- */}
        {/* SECTION 1: MESSAGING PRIVACY                                */}
        {/* ----------------------------------------------------------- */}
        <View style={styles.sectionWrap}>
          <Text style={[styles.sectionLabel, { color: colors.secondary }]}>MESSAGING PRIVACY</Text>
          <View
            style={[
              styles.cardGroup,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            {/* Row: Read Receipts */}
            <View style={styles.switchRow}>
              <View style={styles.switchRowLeft}>
                <Ionicons
                  name="checkmark-done"
                  size={20}
                  color={settings.readReceipts ? colors.accent : colors.secondary}
                  style={styles.rowIcon}
                />
                <View style={styles.switchTextCol}>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>Read Receipts</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                    {"When turned off, you won't send read receipts, and you won't see read receipts sent by others."}
                  </Text>
                </View>
              </View>
              <Switch
                value={settings.readReceipts}
                onValueChange={handleToggleReadReceipts}
                trackColor={{ false: colors.border, true: colors.accent }}
                thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined}
                disabled={loading}
              />
            </View>

            <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />

            {/* Row: Typing Indicators */}
            <View style={styles.switchRow}>
              <View style={styles.switchRowLeft}>
                <Ionicons
                  name="ellipsis-horizontal-circle-outline"
                  size={20}
                  color={settings.typingIndicators ? colors.accent : colors.secondary}
                  style={styles.rowIcon}
                />
                <View style={styles.switchTextCol}>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>Typing Indicators</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                    Shows a live indicator when you are typing a reply.
                  </Text>
                </View>
              </View>
              <Switch
                value={settings.typingIndicators}
                onValueChange={handleToggleTypingIndicators}
                trackColor={{ false: colors.border, true: colors.accent }}
                thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined}
                disabled={loading}
              />
            </View>

            <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />

            {/* Row: Link Previews */}
            <View style={styles.switchRow}>
              <View style={styles.switchRowLeft}>
                <Ionicons
                  name="link-outline"
                  size={20}
                  color={settings.linkPreviews ? colors.accent : colors.secondary}
                  style={styles.rowIcon}
                />
                <View style={styles.switchTextCol}>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>Link Previews</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                    Generate rich previews when sending links. Sending a preview makes your phone contact the website.
                  </Text>
                </View>
              </View>
              <Switch
                value={settings.linkPreviews}
                onValueChange={handleToggleLinkPreviews}
                trackColor={{ false: colors.border, true: colors.accent }}
                thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined}
                disabled={loading}
              />
            </View>
          </View>
        </View>

        {/* ----------------------------------------------------------- */}
        {/* SECTION 2: DISCOVERY & VISIBILITY                           */}
        {/* ----------------------------------------------------------- */}
        <View style={styles.sectionWrap}>
          <Text style={[styles.sectionLabel, { color: colors.secondary }]}>DISCOVERY & VISIBILITY</Text>
          <View
            style={[
              styles.cardGroup,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            {/* Row: Number Discoverability */}
            <View style={styles.switchRow}>
              <View style={styles.switchRowLeft}>
                <Ionicons
                  name={settings.discoverability ? 'search' : 'eye-off-outline'}
                  size={20}
                  color={settings.discoverability ? colors.accent : colors.secondary}
                  style={styles.rowIcon}
                />
                <View style={styles.switchTextCol}>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>Number Discoverability</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                    Allow other Voxora users to find you by entering your phone number. When off, your number cannot be looked up.
                  </Text>
                </View>
              </View>
              <Switch
                value={settings.discoverability}
                onValueChange={handleToggleDiscoverability}
                trackColor={{ false: colors.border, true: colors.accent }}
                thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined}
                disabled={loading}
              />
            </View>

            <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />

            {/* Row: Last Seen */}
            <TouchableOpacity
              style={styles.optionRow}
              onPress={() => setLastSeenModalVisible(true)}
              activeOpacity={0.7}
            >
              <View style={styles.optionRowLeft}>
                <Ionicons name="time-outline" size={20} color={colors.accent} style={styles.rowIcon} />
                <View style={styles.switchTextCol}>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>Last Seen</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                    Timestamp of your last active session.
                  </Text>
                </View>
              </View>
              <View style={styles.valueWithChevron}>
                <Text style={[styles.currentValueText, { color: colors.text }]}>
                  {settings.lastSeen === 'nobody' ? 'Nobody' : 'Everyone'}
                </Text>
                <Ionicons name="chevron-forward" size={16} color={colors.secondary} />
              </View>
            </TouchableOpacity>

            <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />

            {/* Row: Online Status */}
            <TouchableOpacity
              style={styles.optionRow}
              onPress={() => setOnlineStatusModalVisible(true)}
              activeOpacity={0.7}
            >
              <View style={styles.optionRowLeft}>
                <Ionicons name="radio-outline" size={20} color={colors.accent} style={styles.rowIcon} />
                <View style={styles.switchTextCol}>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>Online Status</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                    Show green indicator when you are actively connected.
                  </Text>
                </View>
              </View>
              <View style={styles.valueWithChevron}>
                <Text style={[styles.currentValueText, { color: colors.text }]}>
                  {settings.onlineStatus === 'same_as_last_seen' ? 'Same as Last Seen' : 'Everyone'}
                </Text>
                <Ionicons name="chevron-forward" size={16} color={colors.secondary} />
              </View>
            </TouchableOpacity>

            <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />

            {/* Row: Who can see my name and about */}
            <TouchableOpacity
              style={styles.optionRow}
              onPress={() => setProfileVisibilityModalVisible(true)}
              activeOpacity={0.7}
            >
              <View style={styles.optionRowLeft}>
                <Ionicons name="person-circle-outline" size={20} color={colors.accent} style={styles.rowIcon} />
                <View style={styles.switchTextCol}>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>Who can see my name and about</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                    Allow other users to see your display name and about info when searching your number.
                  </Text>
                </View>
              </View>
              <View style={styles.valueWithChevron}>
                <Text style={[styles.currentValueText, { color: colors.text }]}>
                  {settings.profileVisibility === 'nobody' ? 'Nobody' : 'Everyone'}
                </Text>
                <Ionicons name="chevron-forward" size={16} color={colors.secondary} />
              </View>
            </TouchableOpacity>
          </View>

          {/* Reciprocity Note */}
          <View style={[styles.reciprocityCard, { backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.03)', borderColor: colors.border }]}>
            <Ionicons name="information-circle-outline" size={16} color={colors.secondary} style={{ marginRight: 8, marginTop: 2 }} />
            <Text style={[styles.reciprocityText, { color: colors.secondary }]}>
              {"If you hide your last seen, you won't see others' either. Blocked users never see your presence or typing in either direction."}
            </Text>
          </View>
        </View>

        {/* ----------------------------------------------------------- */}
        {/* SECTION 3: PRIVACY NOTICE                                   */}
        {/* ----------------------------------------------------------- */}
        <View
          style={[
            styles.noticeCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
            },
          ]}
        >
          <View style={styles.noticeHeader}>
            <Ionicons name="shield-checkmark" size={18} color={colors.accent} />
            <Text style={[styles.noticeTitle, { color: colors.text }]}>
              Zero-Knowledge Privacy
            </Text>
          </View>
          <Text style={[styles.noticeBody, { color: colors.secondary }]}>
            Voxora is architected so the server cannot read your messages, view your contacts, or log your conversation graphs. When you disable Number Discoverability, your record is hidden from public query endpoints.
          </Text>
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* ----------------------------------------------------------- */}
      {/* MODAL: LAST SEEN VISIBILITY                                 */}
      {/* ----------------------------------------------------------- */}
      <Modal
        visible={lastSeenModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setLastSeenModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={() => setLastSeenModalVisible(false)}
          />
          <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>Who can see my Last Seen</Text>
            
            <TouchableOpacity
              style={styles.modalOption}
              onPress={() => handleSelectLastSeen('everyone')}
            >
              <Text style={[styles.modalOptionText, { color: colors.text }]}>Everyone</Text>
              {settings.lastSeen === 'everyone' && (
                <Ionicons name="checkmark" size={20} color={colors.accent} />
              )}
            </TouchableOpacity>

            <View style={[styles.modalDivider, { backgroundColor: colors.border }]} />

            <TouchableOpacity
              style={styles.modalOption}
              onPress={() => handleSelectLastSeen('nobody')}
            >
              <Text style={[styles.modalOptionText, { color: colors.text }]}>Nobody</Text>
              {settings.lastSeen === 'nobody' && (
                <Ionicons name="checkmark" size={20} color={colors.accent} />
              )}
            </TouchableOpacity>

            <View style={[styles.modalNoteBox, { backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.04)' }]}>
              <Text style={[styles.modalNoteText, { color: colors.secondary }]}>
                {"If you hide your last seen, you won't see others' either."}
              </Text>
            </View>
          </View>
        </View>
      </Modal>

      {/* ----------------------------------------------------------- */}
      {/* MODAL: ONLINE STATUS VISIBILITY                             */}
      {/* ----------------------------------------------------------- */}
      <Modal
        visible={onlineStatusModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setOnlineStatusModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={() => setOnlineStatusModalVisible(false)}
          />
          <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>{"Who can see when I'm Online"}</Text>
            
            <TouchableOpacity
              style={styles.modalOption}
              onPress={() => handleSelectOnlineStatus('everyone')}
            >
              <Text style={[styles.modalOptionText, { color: colors.text }]}>Everyone</Text>
              {settings.onlineStatus === 'everyone' && (
                <Ionicons name="checkmark" size={20} color={colors.accent} />
              )}
            </TouchableOpacity>

            <View style={[styles.modalDivider, { backgroundColor: colors.border }]} />

            <TouchableOpacity
              style={styles.modalOption}
              onPress={() => handleSelectOnlineStatus('same_as_last_seen')}
            >
              <Text style={[styles.modalOptionText, { color: colors.text }]}>Same as last seen</Text>
              {settings.onlineStatus === 'same_as_last_seen' && (
                <Ionicons name="checkmark" size={20} color={colors.accent} />
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ----------------------------------------------------------- */}
      {/* MODAL: PROFILE VISIBILITY (Name and About)                  */}
      {/* ----------------------------------------------------------- */}
      <Modal
        visible={profileVisibilityModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setProfileVisibilityModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={() => setProfileVisibilityModalVisible(false)}
          />
          <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>{"Who can see my Name and About"}</Text>

            <TouchableOpacity
              style={styles.modalOption}
              onPress={() => handleSelectProfileVisibility('everyone')}
            >
              <Text style={[styles.modalOptionText, { color: colors.text }]}>Everyone</Text>
              {settings.profileVisibility !== 'nobody' && (
                <Ionicons name="checkmark" size={20} color={colors.accent} />
              )}
            </TouchableOpacity>

            <View style={[styles.modalDivider, { backgroundColor: colors.border }]} />

            <TouchableOpacity
              style={styles.modalOption}
              onPress={() => handleSelectProfileVisibility('nobody')}
            >
              <Text style={[styles.modalOptionText, { color: colors.text }]}>Nobody</Text>
              {settings.profileVisibility === 'nobody' && (
                <Ionicons name="checkmark" size={20} color={colors.accent} />
              )}
            </TouchableOpacity>

            <View style={[styles.modalNoteBox, { backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.04)' }]}>
              <Text style={[styles.modalNoteText, { color: colors.secondary }]}>
                {"When set to Nobody, people looking up your number will not see your name, about text, or generated avatar."}
              </Text>
            </View>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '600',
  },
  headerSpacer: {
    width: 38,
  },
  scrollContent: {
    paddingTop: 8,
    paddingBottom: 24,
  },
  titleSection: {
    marginBottom: 24,
  },
  mainHeading: {
    fontSize: 26,
    fontWeight: '700',
    letterSpacing: -0.5,
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 22,
  },
  sectionWrap: {
    marginBottom: 24,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.8,
    marginBottom: 8,
    marginLeft: 4,
  },
  cardGroup: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  switchRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 12,
  },
  rowIcon: {
    marginRight: 14,
  },
  switchTextCol: {
    flex: 1,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '600',
    marginBottom: 3,
  },
  rowSubtitle: {
    fontSize: 12,
    lineHeight: 17,
  },
  rowDivider: {
    height: 1,
    marginLeft: 50,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  optionRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 12,
  },
  valueWithChevron: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  currentValueText: {
    fontSize: 14,
    fontWeight: '500',
  },
  reciprocityCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: 8,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  reciprocityText: {
    fontSize: 12,
    lineHeight: 17,
    flex: 1,
  },
  noticeCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
  },
  noticeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  noticeTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  noticeBody: {
    fontSize: 13,
    lineHeight: 19,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalCard: {
    width: '100%',
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '700',
    marginBottom: 16,
  },
  modalOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
  },
  modalOptionText: {
    fontSize: 15,
    fontWeight: '500',
  },
  modalDivider: {
    height: 1,
  },
  modalNoteBox: {
    marginTop: 14,
    padding: 10,
    borderRadius: 10,
  },
  modalNoteText: {
    fontSize: 12,
    lineHeight: 16,
  },
});
