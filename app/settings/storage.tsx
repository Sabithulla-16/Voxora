import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Switch,
  Modal,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Paths, File, Directory } from 'expo-file-system';
import * as FileSystem from 'expo-file-system/legacy';
import * as MediaLibrary from 'expo-media-library';
import { Screen } from '../../src/components';
import { showDialog, confirm, strongConfirm } from '../../src/components/feedback';
import { useTheme } from '../../src/theme';
import { getDatabase, deleteAllMessages } from '../../src/database/db';
import {
  settingsRepository,
  MediaSettings,
} from '../../src/database/repositories/settingsRepository';
import { notificationService } from '../../src/services';

function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
}

export default function StorageDataSettingsScreen() {
  const router = useRouter();
  const { colors, spacing, isDark } = useTheme();

  const [dbSize, setDbSize] = useState<number>(0);
  const [cacheSize, setCacheSize] = useState<number>(0);
  const [mediaSize, setMediaSize] = useState<number>(0);
  const [isLoadingSizes, setIsLoadingSizes] = useState<boolean>(true);

  const [mediaSettings, setMediaSettings] = useState<MediaSettings>({
    autoDownloadMode: 'never',
    autoDownloadVoice: 'wifi',
    saveToGallery: false,
  });

  const [convMediaList, setConvMediaList] = useState<
    Array<{
      conversationId: string;
      name: string;
      fileCount: number;
      totalBytes: number;
    }>
  >([]);

  // Dialog States for Double Confirmation
  const [isConfirmModal1Visible, setIsConfirmModal1Visible] = useState(false);
  const [isConfirmModal2Visible, setIsConfirmModal2Visible] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 2800);
  }, []);

  const calculateDirectorySize = (dir: Directory): number => {
    let total = 0;
    try {
      const items = dir.list();
      for (const item of items) {
        if (item instanceof File) {
          total += item.size || 0;
        } else if (item instanceof Directory) {
          total += calculateDirectorySize(item);
        }
      }
    } catch {
      // Directory empty or inaccessible
    }
    return total;
  };

  const loadSizes = useCallback(async () => {
    setIsLoadingSizes(true);
    try {
      // 1. Calculate SQLite DB Size
      const db = await getDatabase();
      const pageCount = await db.getFirstAsync<{ page_count: number }>('PRAGMA page_count;');
      const pageSize = await db.getFirstAsync<{ page_size: number }>('PRAGMA page_size;');
      const calculatedDbSize = (pageCount?.page_count || 0) * (pageSize?.page_size || 4096);
      setDbSize(calculatedDbSize);

      // 2. Calculate Cache Size
      if (Platform.OS !== 'web') {
        const cSize = calculateDirectorySize(Paths.cache);
        setCacheSize(cSize);

        // 3. Calculate Media / Document Size
        const mSize = calculateDirectorySize(Paths.document);
        setMediaSize(mSize);
      } else {
        setCacheSize(0);
        setMediaSize(0);
      }
      // 4. Calculate per-conversation downloaded media
      try {
        const breakdownRows = await db.getAllAsync<{
          conversationId: string;
          fileCount: number;
          totalBytes: number;
        }>(
          `SELECT conversationId, COUNT(*) as fileCount, SUM(sizeBytes) as totalBytes
           FROM attachments
           WHERE status = 'downloaded' AND localPath IS NOT NULL
           GROUP BY conversationId`
        );

        const list: Array<{
          conversationId: string;
          name: string;
          fileCount: number;
          totalBytes: number;
        }> = [];

        for (const row of breakdownRows) {
          const conv = await db.getFirstAsync<{ phoneNumber: string; name: string }>(
            'SELECT phoneNumber, name FROM conversations WHERE id = ?',
            row.conversationId
          );
          list.push({
            conversationId: row.conversationId,
            name: conv?.name || conv?.phoneNumber || row.conversationId,
            fileCount: row.fileCount,
            totalBytes: row.totalBytes || 0,
          });
        }
        setConvMediaList(list);
      } catch {
        setConvMediaList([]);
      }
    } catch {
      // Fallback
    } finally {
      setIsLoadingSizes(false);
    }
  }, []);

  const handleClearConversationMedia = useCallback(
    async (convId: string, convName: string) => {
      const ok = await confirm({
        title: `Clear Media for ${convName}?`,
        message: 'Downloaded files for this conversation will be deleted from your phone. You can redownload them anytime.',
        confirmLabel: 'Clear Media',
        destructive: true,
        cancelLabel: 'Cancel',
      });
      if (!ok) return;

      try {
        const db = await getDatabase();
        const atts = await db.getAllAsync<{ id: string; localPath: string }>(
          "SELECT id, localPath FROM attachments WHERE conversationId = ? AND status = 'downloaded'",
          convId
        );
        for (const a of atts) {
          if (a.localPath) {
            await FileSystem.deleteAsync(a.localPath, { idempotent: true }).catch(() => {});
          }
        }
        await db.runAsync(
          "UPDATE attachments SET localPath = NULL, status = 'remote' WHERE conversationId = ?",
          convId
        );
        showToast(`Cleared media for ${convName}`);
        await loadSizes();
      } catch (err: any) {
        showDialog({
          title: 'Clear Failed',
          message: err?.message || 'Could not clear media',
        });
      }
    },
    [loadSizes, showToast]
  );

  useEffect(() => {
    let mounted = true;
    (async () => {
      await loadSizes();
      const s = await settingsRepository.getMediaSettings();
      if (mounted) setMediaSettings(s);
    })();
    return () => {
      mounted = false;
    };
  }, [loadSizes]);

  const totalStorage = useMemo(() => {
    return dbSize + cacheSize + mediaSize;
  }, [dbSize, cacheSize, mediaSize]);

  // Actions
  const handleClearCache = useCallback(async () => {
    if (Platform.OS === 'web') {
      showToast('Cache is managed by your browser.');
      return;
    }

    const ok = await confirm({
      title: 'Clear Cache?',
      message: 'Temporary cached files and thumbnails will be deleted to free up space. Cached media in chats can be redownloaded anytime.',
      confirmLabel: 'Clear Cache',
      destructive: true,
      cancelLabel: 'Cancel',
    });
    if (!ok) return;

    const previousCache = cacheSize;
    try {
      const items = Paths.cache.list();
      for (const item of items) {
        try {
          item.delete();
        } catch {}
      }
      await loadSizes();
      showToast(`Cache cleared (${formatBytes(previousCache)} freed)`);
    } catch {
      showToast('Failed to clear cache.');
    }
  }, [cacheSize, loadSizes, showToast]);

  const handleStep1Proceed = useCallback(() => {
    setIsConfirmModal1Visible(false);
    setTimeout(() => {
      setIsConfirmModal2Visible(true);
    }, 150);
  }, []);

  const handleExecuteDeleteAll = useCallback(async () => {
    setIsDeleting(true);
    const beforeBytes = totalStorage;

    try {
      // 1. Delete all SQLite conversations, messages, pending messages, and run VACUUM
      await deleteAllMessages();

      // 2. Cancel all active notifications
      await notificationService.cancelAllNotifications();

      // 3. Clear cache
      if (Platform.OS !== 'web') {
        try {
          const items = Paths.cache.list();
          for (const item of items) {
            try { item.delete(); } catch {}
          }
        } catch {}
      }

      await loadSizes();
      setIsConfirmModal2Visible(false);
      const freed = Math.max(0, beforeBytes - dbSize);
      showToast(`All messages deleted (${formatBytes(freed)} freed)`);
    } catch {
      setIsConfirmModal2Visible(false);
      showToast('Error deleting messages.');
    } finally {
      setIsDeleting(false);
    }
  }, [totalStorage, dbSize, loadSizes, showToast]);

  const handlePromptDeleteAll = useCallback(async () => {
    const ok = await strongConfirm({
      title: 'Delete All Messages?',
      message: 'This will permanently obliterate all message threads and local conversations on this device. Type DELETE to confirm.',
      confirmWord: 'DELETE',
      confirmLabel: 'Delete All Messages',
      destructive: true,
    });
    if (ok) {
      await handleExecuteDeleteAll();
    }
  }, [handleExecuteDeleteAll]);

  const handleSelectAutoDownload = useCallback(
    async (mode: 'always' | 'wifi_only' | 'never') => {
      setMediaSettings((prev) => ({ ...prev, autoDownloadMode: mode }));
      await settingsRepository.updateMediaSettings({ autoDownloadMode: mode });
    },
    []
  );

  const handleSelectAutoDownloadVoice = useCallback(
    async (mode: 'always' | 'wifi' | 'never') => {
      setMediaSettings((prev) => ({ ...prev, autoDownloadVoice: mode }));
      await settingsRepository.updateMediaSettings({ autoDownloadVoice: mode });
    },
    []
  );

  const handleToggleSaveToGallery = useCallback(async (val: boolean) => {
    if (val) {
      try {
        const permission = await MediaLibrary.requestPermissionsAsync(true);
        if (!permission.granted) {
          showDialog({
            title: 'Permission Required',
            message: 'Allow photo library access to automatically save downloaded photos and videos to your gallery.',
          });
          return;
        }
      } catch (err: any) {
        showDialog({
          title: 'Permission Error',
          message: err?.message || 'Could not request gallery permission.',
        });
        return;
      }
    }
    setMediaSettings((prev) => ({ ...prev, saveToGallery: val }));
    await settingsRepository.updateMediaSettings({ saveToGallery: val });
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

        <Text style={[styles.headerTitle, { color: colors.text }]}>Storage & Data</Text>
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
            Clear space, <Text style={{ color: colors.accent }}>stay lean.</Text>
          </Text>
          <Text style={[styles.subtitle, { color: colors.secondary }]}>
            Inspect local SQLite storage and manage cached media files.
          </Text>
        </View>

        {/* ----------------------------------------------------------- */}
        {/* STORAGE BREAKDOWN OVERVIEW CARD                             */}
        {/* ----------------------------------------------------------- */}
        <View
          style={[
            styles.overviewCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.overviewHeader}>
            <View>
              <Text style={[styles.overviewTotalLabel, { color: colors.secondary }]}>TOTAL VOXORA STORAGE</Text>
              <Text style={[styles.overviewTotalValue, { color: colors.text }]}>
                {isLoadingSizes ? 'Calculating...' : formatBytes(totalStorage)}
              </Text>
            </View>
            <TouchableOpacity
              onPress={loadSizes}
              style={[styles.refreshBtn, { backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)' }]}
              activeOpacity={0.7}
            >
              <Ionicons name="refresh" size={16} color={colors.accent} />
            </TouchableOpacity>
          </View>

          {/* Breakdown Rows */}
          <View style={styles.breakdownList}>
            {/* Database */}
            <View style={styles.breakdownRow}>
              <View style={styles.breakdownLabelRow}>
                <View style={[styles.colorDot, { backgroundColor: colors.accent }]} />
                <Text style={[styles.breakdownLabel, { color: colors.text }]}>Messages & Database</Text>
              </View>
              <Text style={[styles.breakdownValue, { color: colors.secondary }]}>
                {formatBytes(dbSize)}
              </Text>
            </View>

            {/* Media / Photos */}
            <View style={styles.breakdownRow}>
              <View style={styles.breakdownLabelRow}>
                <View style={[styles.colorDot, { backgroundColor: '#38BDF8' }]} />
                <Text style={[styles.breakdownLabel, { color: colors.text }]}>Media & Attachments</Text>
              </View>
              <Text style={[styles.breakdownValue, { color: colors.secondary }]}>
                {formatBytes(mediaSize)}
              </Text>
            </View>

            {/* Cache */}
            <View style={styles.breakdownRow}>
              <View style={styles.breakdownLabelRow}>
                <View style={[styles.colorDot, { backgroundColor: '#A1A1AA' }]} />
                <Text style={[styles.breakdownLabel, { color: colors.text }]}>Temporary Cache</Text>
              </View>
              <Text style={[styles.breakdownValue, { color: colors.secondary }]}>
                {formatBytes(cacheSize)}
              </Text>
            </View>
          </View>
        </View>

        {/* ----------------------------------------------------------- */}
        {/* SECTION 1: STORAGE MANAGEMENT ACTIONS                       */}
        {/* ----------------------------------------------------------- */}
        <View style={styles.sectionWrap}>
          <Text style={[styles.sectionLabel, { color: colors.secondary }]}>STORAGE ACTIONS</Text>
          <View
            style={[
              styles.cardGroup,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            {/* Clear Cache */}
            <TouchableOpacity
              style={styles.actionRow}
              onPress={handleClearCache}
              activeOpacity={0.7}
            >
              <View style={styles.actionRowLeft}>
                <Ionicons name="trash-bin-outline" size={20} color={colors.accent} style={styles.rowIcon} />
                <View style={styles.switchTextCol}>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>Clear Temporary Cache</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                    Safely removes cached images and temporary files ({formatBytes(cacheSize)}).
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.secondary} />
            </TouchableOpacity>

            <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />

            {/* Delete All Messages */}
            <TouchableOpacity
              style={styles.actionRow}
              onPress={handlePromptDeleteAll}
              activeOpacity={0.7}
            >
              <View style={styles.actionRowLeft}>
                <Ionicons name="alert-circle-outline" size={20} color="#F43F5E" style={styles.rowIcon} />
                <View style={styles.switchTextCol}>
                  <Text style={[styles.rowTitle, { color: '#F43F5E' }]}>Delete All Messages</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                    Permanently deletes all message threads and runs database vacuum.
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.secondary} />
            </TouchableOpacity>
          </View>
        </View>

        {/* ----------------------------------------------------------- */}
        {/* SECTION 2: AUTO-DOWNLOAD PREFERENCES                        */}
        {/* ----------------------------------------------------------- */}
        <View style={styles.sectionWrap}>
          <Text style={[styles.sectionLabel, { color: colors.secondary }]}>MEDIA AUTO-DOWNLOAD</Text>
          <View
            style={[
              styles.cardGroup,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            {[
              { id: 'wifi_only', label: 'Wi-Fi Only', sub: 'Download attachments when connected to Wi-Fi' },
              { id: 'always', label: 'Wi-Fi & Cellular', sub: 'Always download incoming attachments' },
              { id: 'never', label: 'Never (Manual)', sub: 'Download attachments only when tapped manually' },
            ].map((opt, idx) => {
              const isSelected = mediaSettings.autoDownloadMode === opt.id;
              return (
                <React.Fragment key={opt.id}>
                  {idx > 0 && <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />}
                  <TouchableOpacity
                    style={styles.optionRow}
                    onPress={() => handleSelectAutoDownload(opt.id as any)}
                    activeOpacity={0.7}
                  >
                    <View style={styles.optionRowLeft}>
                      <View
                        style={[
                          styles.radioCircle,
                          {
                            borderColor: isSelected ? colors.accent : colors.border,
                            backgroundColor: isSelected ? colors.accent : 'transparent',
                          },
                        ]}
                      >
                        {isSelected && <View style={styles.radioDot} />}
                      </View>
                      <View style={styles.switchTextCol}>
                        <Text style={[styles.rowTitle, { color: colors.text }]}>{opt.label}</Text>
                        <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>{opt.sub}</Text>
                      </View>
                    </View>
                  </TouchableOpacity>
                </React.Fragment>
              );
            })}
          </View>
        </View>

        {/* ----------------------------------------------------------- */}
        {/* SECTION 2B: VOICE MESSAGES AUTO-DOWNLOAD                    */}
        {/* ----------------------------------------------------------- */}
        <View style={styles.sectionWrap}>
          <Text style={[styles.sectionLabel, { color: colors.secondary }]}>VOICE MESSAGES AUTO-DOWNLOAD</Text>
          <View
            style={[
              styles.cardGroup,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            {[
              { id: 'wifi', label: 'Wi-Fi Only (Default)', sub: 'Download voice messages automatically on Wi-Fi' },
              { id: 'always', label: 'Wi-Fi & Cellular', sub: 'Always download incoming voice messages' },
              { id: 'never', label: 'Never (Manual)', sub: 'Show download pill and download on tap' },
            ].map((opt, idx) => {
              const isSelected = (mediaSettings.autoDownloadVoice || 'wifi') === opt.id;
              return (
                <React.Fragment key={opt.id}>
                  {idx > 0 && <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />}
                  <TouchableOpacity
                    style={styles.optionRow}
                    onPress={() => handleSelectAutoDownloadVoice(opt.id as any)}
                    activeOpacity={0.7}
                  >
                    <View style={styles.optionRowLeft}>
                      <View
                        style={[
                          styles.radioCircle,
                          {
                            borderColor: isSelected ? colors.accent : colors.border,
                            backgroundColor: isSelected ? colors.accent : 'transparent',
                          },
                        ]}
                      >
                        {isSelected && <View style={styles.radioDot} />}
                      </View>
                      <View style={styles.switchTextCol}>
                        <Text style={[styles.rowTitle, { color: colors.text }]}>{opt.label}</Text>
                        <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>{opt.sub}</Text>
                      </View>
                    </View>
                  </TouchableOpacity>
                </React.Fragment>
              );
            })}
          </View>
        </View>

        {/* ----------------------------------------------------------- */}
        {/* SECTION 3: MANAGE STORAGE BY CHAT                           */}
        {/* ----------------------------------------------------------- */}
        {convMediaList.length > 0 ? (
          <View style={styles.sectionWrap}>
            <Text style={[styles.sectionLabel, { color: colors.secondary }]}>MANAGE STORAGE BY CHAT</Text>
            <View
              style={[
                styles.cardGroup,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              {convMediaList.map((conv, idx) => (
                <React.Fragment key={conv.conversationId}>
                  {idx > 0 && <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />}
                  <View style={styles.actionRow}>
                    <View style={styles.actionRowLeft}>
                      <Ionicons name="chatbubbles-outline" size={19} color={colors.accent} style={styles.rowIcon} />
                      <View style={styles.switchTextCol}>
                        <Text style={[styles.rowTitle, { color: colors.text }]} numberOfLines={1}>
                          {conv.name}
                        </Text>
                        <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                          {conv.fileCount} file{conv.fileCount > 1 ? 's' : ''} · {formatBytes(conv.totalBytes)}
                        </Text>
                      </View>
                    </View>
                    <TouchableOpacity
                      onPress={() => handleClearConversationMedia(conv.conversationId, conv.name)}
                      style={[styles.clearBtn, { borderColor: colors.border }]}
                      activeOpacity={0.7}
                    >
                      <Text style={[styles.clearBtnText, { color: '#EF4444' }]}>Clear</Text>
                    </TouchableOpacity>
                  </View>
                </React.Fragment>
              ))}
            </View>
          </View>
        ) : null}

        {/* ----------------------------------------------------------- */}
        {/* SECTION 3: SAVE TO GALLERY                                  */}
        {/* ----------------------------------------------------------- */}
        <View style={styles.sectionWrap}>
          <Text style={[styles.sectionLabel, { color: colors.secondary }]}>DEVICE INTEGRATION</Text>
          <View
            style={[
              styles.cardGroup,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={styles.switchRow}>
              <View style={styles.switchRowLeft}>
                <Ionicons name="images-outline" size={20} color={colors.accent} style={styles.rowIcon} />
                <View style={styles.switchTextCol}>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>Save to Gallery</Text>
                  <Text style={[styles.rowSubtitle, { color: colors.secondary }]}>
                    Automatically save downloaded photos and videos to device photo library.
                  </Text>
                </View>
              </View>
              <Switch
                value={mediaSettings.saveToGallery}
                onValueChange={handleToggleSaveToGallery}
                trackColor={{ false: colors.border, true: colors.accent }}
                thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined}
              />
            </View>
          </View>
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* ----------------------------------------------------------- */}
      {/* CONFIRMATION MODAL 1: INITIAL WARNING                       */}
      {/* ----------------------------------------------------------- */}
      {isConfirmModal1Visible ? (
        <Modal
          transparent
          animationType="fade"
          visible={isConfirmModal1Visible}
          onRequestClose={() => setIsConfirmModal1Visible(false)}
        >
          <View style={styles.modalBackdrop}>
            <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={[styles.modalIconCircle, { backgroundColor: 'rgba(244, 63, 94, 0.12)' }]}>
                <Ionicons name="alert-circle" size={26} color="#F43F5E" />
              </View>
              <Text style={[styles.modalTitle, { color: colors.text }]}>Delete all messages?</Text>
              <Text style={[styles.modalBody, { color: colors.secondary }]}>
                This will delete all conversations, messages, and attachment history from this phone. Contacts and settings will be preserved.
              </Text>
              <View style={styles.modalButtonRow}>
                <TouchableOpacity
                  style={[styles.modalCancelBtn, { borderColor: colors.border }]}
                  onPress={() => setIsConfirmModal1Visible(false)}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.modalCancelText, { color: colors.secondary }]}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.modalActionBtn, { backgroundColor: '#F43F5E' }]}
                  onPress={handleStep1Proceed}
                  activeOpacity={0.8}
                >
                  <Text style={styles.modalActionText}>Continue</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      ) : null}

      {/* ----------------------------------------------------------- */}
      {/* CONFIRMATION MODAL 2: FINAL CONFIRMATION (DOUBLE CONFIRM)   */}
      {/* ----------------------------------------------------------- */}
      {isConfirmModal2Visible ? (
        <Modal
          transparent
          animationType="fade"
          visible={isConfirmModal2Visible}
          onRequestClose={() => {
            if (!isDeleting) setIsConfirmModal2Visible(false);
          }}
        >
          <View style={styles.modalBackdrop}>
            <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={[styles.modalIconCircle, { backgroundColor: 'rgba(244, 63, 94, 0.2)' }]}>
                <Ionicons name="trash" size={26} color="#F43F5E" />
              </View>
              <Text style={[styles.modalTitle, { color: colors.text }]}>Are you absolutely sure?</Text>
              <Text style={[styles.modalBody, { color: colors.secondary }]}>
                This action is irreversible. All local database rows will be cleared and reclaimed with SQLite vacuum.
              </Text>
              <View style={styles.modalButtonRow}>
                <TouchableOpacity
                  style={[styles.modalCancelBtn, { borderColor: colors.border }]}
                  onPress={() => setIsConfirmModal2Visible(false)}
                  disabled={isDeleting}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.modalCancelText, { color: colors.secondary }]}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.modalActionBtn, { backgroundColor: '#F43F5E', opacity: isDeleting ? 0.7 : 1 }]}
                  onPress={handleExecuteDeleteAll}
                  disabled={isDeleting}
                  activeOpacity={0.8}
                >
                  {isDeleting ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.modalActionText}>Delete Permanently</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      ) : null}

      {/* ----------------------------------------------------------- */}
      {/* TOAST NOTIFICATION OVERLAY                                  */}
      {/* ----------------------------------------------------------- */}
      {toastMessage ? (
        <View style={[styles.toastContainer, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Ionicons name="checkmark-circle" size={16} color="#10B981" style={{ marginRight: 6 }} />
          <Text style={[styles.toastText, { color: colors.text }]}>{toastMessage}</Text>
        </View>
      ) : null}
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
    marginBottom: 20,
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
  overviewCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 18,
    marginBottom: 24,
  },
  overviewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  overviewTotalLabel: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.8,
    marginBottom: 4,
  },
  overviewTotalValue: {
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  refreshBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  breakdownList: {
    gap: 12,
  },
  breakdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  breakdownLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  colorDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  breakdownLabel: {
    fontSize: 14,
    fontWeight: '500',
  },
  breakdownValue: {
    fontSize: 13,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontWeight: '500',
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
  comingSoonBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 4,
    marginLeft: 8,
  },
  comingSoonText: {
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  cardGroup: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  actionRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    paddingRight: 12,
  },
  rowIcon: {
    marginRight: 14,
  },
  switchTextCol: {
    flex: 1,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '500',
    marginBottom: 2,
  },
  rowSubtitle: {
    fontSize: 12.5,
    lineHeight: 17,
  },
  rowDivider: {
    height: 1,
    marginLeft: 50,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  optionRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  radioCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  radioDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#FFFFFF',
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
    paddingRight: 12,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalCard: {
    width: '100%',
    maxWidth: 340,
    borderRadius: 22,
    borderWidth: 1,
    padding: 20,
    alignItems: 'center',
  },
  modalIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 6,
    textAlign: 'center',
  },
  modalBody: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 20,
    paddingHorizontal: 8,
  },
  modalButtonRow: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
  modalCancelBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: {
    fontSize: 13,
    fontWeight: '600',
  },
  modalActionBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalActionText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  toastContainer: {
    position: 'absolute',
    top: 64,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 24,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 6,
    zIndex: 99,
  },
  toastText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  clearBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
  },
  clearBtnText: {
    fontSize: 11,
    fontWeight: '600',
  },
});
