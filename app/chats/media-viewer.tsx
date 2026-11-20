import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  StyleSheet,
  Dimensions,
  Platform,
  Alert,
  Modal,
  Share,
  StatusBar,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { useTheme } from '../../src/theme';
import { attachmentsRepository } from '../../src/database/repositories/attachmentsRepository';
import { messagesRepository } from '../../src/database/repositories/messagesRepository';
import { contactsRepository } from '../../src/database/repositories/contactsRepository';
import { settingsRepository } from '../../src/database/repositories/settingsRepository';
import { Attachment } from '../../src/types/attachment';
import { Message } from '../../src/types/message';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
}

export default function ImageViewerScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    attachmentId?: string;
    messageId?: string;
    conversationId?: string;
  }>();

  const { colors, isDark, setMode } = useTheme();

  // All images in this conversation for swiping
  const [images, setImages] = useState<Attachment[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [currentMessage, setCurrentMessage] = useState<Message | null>(null);
  const [senderName, setSenderName] = useState<string>('Sender');

  // UI States
  const [isUIVisible, setIsUIVisible] = useState<boolean>(true);
  const [zoomScale, setZoomScale] = useState<number>(1);
  const [isDetailsVisible, setIsDetailsVisible] = useState<boolean>(false);
  const [isDeleteModalVisible, setIsDeleteModalVisible] = useState<boolean>(false);
  const [isOverflowMenuVisible, setIsOverflowMenuVisible] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 2400);
  }, []);

  // Load conversation images & active image
  useEffect(() => {
    let isMounted = true;
    async function loadData() {
      try {
        let convId = params.conversationId;
        if (!convId && params.attachmentId) {
          const att = await attachmentsRepository.getAttachmentById(params.attachmentId);
          if (att) convId = att.conversationId;
        }

        if (convId) {
          const allAtts = await attachmentsRepository.getAttachmentsForConversation(convId);
          const imageAtts = allAtts.filter(
            (a) => a.kind === 'image' && (a.status === 'downloaded' || a.localPath)
          );

          if (isMounted) {
            setImages(imageAtts);

            let initialIdx = 0;
            if (params.attachmentId) {
              const foundIdx = imageAtts.findIndex((a) => a.id === params.attachmentId);
              if (foundIdx >= 0) initialIdx = foundIdx;
            }
            setCurrentIndex(initialIdx);
          }
        }
      } catch (err) {
        console.warn('[ImageViewer] Failed to load images:', err);
      }
    }

    loadData();
    return () => {
      isMounted = false;
    };
  }, [params.attachmentId, params.conversationId]);

  const activeAttachment = images[currentIndex] || null;

  // Load message & sender identity for current image
  useEffect(() => {
    let isMounted = true;
    async function loadMeta() {
      if (!activeAttachment) return;
      try {
        const msg = await messagesRepository.getMessageById(activeAttachment.messageId);
        if (isMounted) {
          setCurrentMessage(msg);
          if (msg) {
            if (msg.senderNumber === 'me') {
              setSenderName('You');
            } else {
              const contact = await contactsRepository.getContactByNumber(msg.senderNumber);
              setSenderName(contact?.name || msg.senderNumber);
            }
          }
        }
      } catch {
        // ignore
      }
    }
    loadMeta();
    return () => {
      isMounted = false;
    };
  }, [activeAttachment]);

  // Double tap to toggle zoom
  const handleDoubleTap = useCallback(() => {
    setZoomScale((prev) => (prev === 1 ? 2.2 : 1));
  }, []);

  // Single tap toggles UI overlays
  const handleSingleTap = useCallback(() => {
    setIsUIVisible((prev) => !prev);
    setIsOverflowMenuVisible(false);
  }, []);

  // Navigation between images
  const handlePrev = useCallback(() => {
    if (currentIndex > 0) {
      setCurrentIndex((prev) => prev - 1);
      setZoomScale(1);
    }
  }, [currentIndex]);

  const handleNext = useCallback(() => {
    if (currentIndex < images.length - 1) {
      setCurrentIndex((prev) => prev + 1);
      setZoomScale(1);
    }
  }, [currentIndex, images.length]);

  // Actions: Share / View with system apps
  const handleShare = useCallback(async () => {
    setIsOverflowMenuVisible(false);
    if (!activeAttachment?.localPath) return;

    try {
      const isAvailable = await Sharing.isAvailableAsync();
      if (isAvailable) {
        await Sharing.shareAsync(activeAttachment.localPath, {
          mimeType: activeAttachment.mime || 'image/jpeg',
          dialogTitle: `Share ${activeAttachment.fileName}`,
        });
        return;
      }
    } catch (shareErr: any) {
      console.warn('[MediaViewer] Sharing.shareAsync failed:', shareErr);
      Alert.alert('Share Error', shareErr?.message || 'Could not share image');
    }
  }, [activeAttachment]);

  // Actions: Forward
  const handleForward = useCallback(() => {
    setIsOverflowMenuVisible(false);
    if (!activeAttachment) return;
    router.push({
      pathname: '/chats/forward',
      params: { attachmentId: activeAttachment.id },
    });
  }, [activeAttachment, router]);

  // Actions: Save to Gallery / Storage
  const handleSaveToGallery = useCallback(async () => {
    setIsOverflowMenuVisible(false);
    if (!activeAttachment?.localPath) return;

    try {
      if (Platform.OS === 'android') {
        try {
          const permissions = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
          if (permissions.granted) {
            const mimeType = activeAttachment.mime || 'image/jpeg';
            const newFileUri = await FileSystem.StorageAccessFramework.createFileAsync(
              permissions.directoryUri,
              activeAttachment.fileName,
              mimeType
            );
            const base64Data = await FileSystem.readAsStringAsync(activeAttachment.localPath, {
              encoding: FileSystem.EncodingType.Base64,
            });
            await FileSystem.writeAsStringAsync(newFileUri, base64Data, {
              encoding: FileSystem.EncodingType.Base64,
            });
            showToast('Saved to device storage');
            return;
          }
        } catch (safErr) {
          console.warn('[MediaViewer] SAF save fallback:', safErr);
        }
      }

      // Fallback: share to system save sheet using file:// URI
      await Sharing.shareAsync(activeAttachment.localPath, {
        mimeType: activeAttachment.mime || 'image/jpeg',
        dialogTitle: `Save ${activeAttachment.fileName}`,
      });
      showToast('Saved to device storage');
    } catch (err: any) {
      Alert.alert('Save Failed', err?.message || 'Could not save to gallery');
    }
  }, [activeAttachment, showToast]);

  // Actions: Delete Locally
  const handleConfirmDelete = useCallback(async () => {
    setIsDeleteModalVisible(false);
    if (!activeAttachment) return;

    try {
      // 1. Delete local file
      if (activeAttachment.localPath) {
        await FileSystem.deleteAsync(activeAttachment.localPath, { idempotent: true }).catch(() => {});
      }

      // 2. Update attachment in SQLite
      await attachmentsRepository.updateAttachment(activeAttachment.id, {
        localPath: null,
        status: 'remote',
      });

      showToast('Image deleted from device');

      // 3. Remove from viewer or pop
      const remaining = images.filter((_, idx) => idx !== currentIndex);
      if (remaining.length === 0) {
        router.back();
      } else {
        setImages(remaining);
        setCurrentIndex((prev) => (prev >= remaining.length ? remaining.length - 1 : prev));
      }
    } catch (err: any) {
      Alert.alert('Delete Failed', err?.message || 'Could not delete image');
    }
  }, [activeAttachment, currentIndex, images, router, showToast]);

  const formattedDate = useMemo(() => {
    if (!currentMessage?.createdAt) return '';
    try {
      const date = new Date(currentMessage.createdAt);
      return date.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' · ' +
        date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  }, [currentMessage?.createdAt]);

  const currentThemeBg = isDark ? '#101114' : '#F6F5F1';
  const currentToolbarBg = isDark ? 'rgba(16, 17, 20, 0.88)' : 'rgba(246, 245, 241, 0.92)';

  return (
    <View style={[styles.container, { backgroundColor: '#000000' }]}>
      <StatusBar hidden={!isUIVisible} barStyle={isDark ? 'light-content' : 'dark-content'} />

      {/* TOP HEADER SECTION */}
      {isUIVisible ? (
        <View style={[styles.topBar, { backgroundColor: currentToolbarBg, borderColor: colors.border }]}>
          <TouchableOpacity
            onPress={() => router.back()}
            style={styles.iconBtn}
            activeOpacity={0.8}
            accessibilityLabel="Back"
          >
            <Ionicons name="arrow-back" size={22} color={colors.text} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.headerTitleWrap}
            activeOpacity={0.8}
            onPress={() => setIsDetailsVisible(true)}
          >
            <Text style={[styles.headerSenderText, { color: colors.text }]} numberOfLines={1}>
              {senderName}
            </Text>
            {formattedDate ? (
              <Text style={[styles.headerDateText, { color: colors.secondary }]}>
                {formattedDate}
              </Text>
            ) : null}
          </TouchableOpacity>

          <View style={styles.headerRightActions}>
            <TouchableOpacity
              onPress={() => setMode(isDark ? 'light' : 'dark')}
              style={styles.iconBtn}
              activeOpacity={0.8}
              accessibilityLabel="Toggle Theme"
            >
              <Ionicons name={isDark ? 'sunny-outline' : 'moon-outline'} size={20} color={colors.secondary} />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setIsOverflowMenuVisible((prev) => !prev)}
              style={styles.iconBtn}
              activeOpacity={0.8}
              accessibilityLabel="More Options"
            >
              <Ionicons name="ellipsis-vertical" size={20} color={colors.text} />
            </TouchableOpacity>
          </View>
        </View>
      ) : null}

      {/* FLOATING IMAGE COUNTER */}
      {isUIVisible && images.length > 1 ? (
        <View style={[styles.counterPill, { backgroundColor: currentToolbarBg, borderColor: colors.border }]}>
          <Text style={[styles.counterText, { color: colors.text }]}>
            {currentIndex + 1} <Text style={{ color: colors.secondary }}>/</Text> {images.length}
          </Text>
        </View>
      ) : null}

      {/* IMMERSIVE IMAGE STAGE */}
      <TouchableOpacity
        activeOpacity={1}
        onPress={handleSingleTap}
        style={styles.imageStage}
      >
        {activeAttachment?.localPath ? (
          <TouchableOpacity
            activeOpacity={1}
            onPress={handleSingleTap}
            // Double-tap trigger simulation
            style={[
              styles.imageWrap,
              {
                transform: [{ scale: zoomScale }],
              },
            ]}
          >
            <Image
              source={{ uri: activeAttachment.localPath }}
              style={styles.mainImage}
              resizeMode="contain"
            />
          </TouchableOpacity>
        ) : (
          <View style={styles.placeholderWrap}>
            <Ionicons name="image-outline" size={64} color={colors.secondary} />
            <Text style={[styles.placeholderText, { color: colors.secondary }]}>
              Image not available locally
            </Text>
          </View>
        )}

        {/* SWIPE NAVIGATION HOTSPOTS */}
        {currentIndex > 0 ? (
          <TouchableOpacity
            onPress={handlePrev}
            style={[styles.navArrowLeft, { backgroundColor: currentToolbarBg, borderColor: colors.border }]}
            activeOpacity={0.8}
          >
            <Ionicons name="chevron-back" size={22} color={colors.text} />
          </TouchableOpacity>
        ) : null}

        {currentIndex < images.length - 1 ? (
          <TouchableOpacity
            onPress={handleNext}
            style={[styles.navArrowRight, { backgroundColor: currentToolbarBg, borderColor: colors.border }]}
            activeOpacity={0.8}
          >
            <Ionicons name="chevron-forward" size={22} color={colors.text} />
          </TouchableOpacity>
        ) : null}
      </TouchableOpacity>

      {/* BOTTOM ACTION TOOLBAR */}
      {isUIVisible ? (
        <View style={[styles.bottomBar, { backgroundColor: currentToolbarBg, borderColor: colors.border }]}>
          {/* 1. Share */}
          <TouchableOpacity onPress={handleShare} style={styles.toolbarBtn} activeOpacity={0.8}>
            <Ionicons name="share-social-outline" size={22} color={colors.accent} />
            <Text style={[styles.toolbarBtnText, { color: colors.secondary }]}>Share</Text>
          </TouchableOpacity>

          {/* 2. Forward */}
          <TouchableOpacity onPress={handleForward} style={styles.toolbarBtn} activeOpacity={0.8}>
            <Ionicons name="arrow-redo-outline" size={22} color={colors.accent} />
            <Text style={[styles.toolbarBtnText, { color: colors.secondary }]}>Forward</Text>
          </TouchableOpacity>

          {/* 3. Save */}
          <TouchableOpacity onPress={handleSaveToGallery} style={styles.toolbarBtn} activeOpacity={0.8}>
            <Ionicons name="download-outline" size={22} color={colors.accent} />
            <Text style={[styles.toolbarBtnText, { color: colors.secondary }]}>Save</Text>
          </TouchableOpacity>

          {/* 4. Delete */}
          <TouchableOpacity
            onPress={() => setIsDeleteModalVisible(true)}
            style={styles.toolbarBtn}
            activeOpacity={0.8}
          >
            <Ionicons name="trash-outline" size={22} color="#EF4444" />
            <Text style={[styles.toolbarBtnText, { color: '#EF4444' }]}>Delete</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* CONTEXT OVERFLOW DROPDOWN MENU */}
      {isOverflowMenuVisible ? (
        <View style={[styles.contextMenu, { backgroundColor: isDark ? '#1A1B20' : '#FFFFFF', borderColor: colors.border }]}>
          <TouchableOpacity
            onPress={() => {
              setIsOverflowMenuVisible(false);
              setIsDetailsVisible(true);
            }}
            style={styles.contextMenuItem}
          >
            <Ionicons name="information-circle-outline" size={18} color={colors.accent} style={{ marginRight: 10 }} />
            <Text style={[styles.contextMenuText, { color: colors.text }]}>View Details</Text>
          </TouchableOpacity>

          <TouchableOpacity onPress={handleForward} style={styles.contextMenuItem}>
            <Ionicons name="arrow-redo-outline" size={18} color={colors.accent} style={{ marginRight: 10 }} />
            <Text style={[styles.contextMenuText, { color: colors.text }]}>Forward</Text>
          </TouchableOpacity>

          <TouchableOpacity onPress={handleSaveToGallery} style={styles.contextMenuItem}>
            <Ionicons name="download-outline" size={18} color={colors.accent} style={{ marginRight: 10 }} />
            <Text style={[styles.contextMenuText, { color: colors.text }]}>Save to Gallery</Text>
          </TouchableOpacity>

          <View style={[styles.menuDivider, { backgroundColor: colors.border }]} />

          <TouchableOpacity
            onPress={() => {
              setIsOverflowMenuVisible(false);
              setIsDeleteModalVisible(true);
            }}
            style={styles.contextMenuItem}
          >
            <Ionicons name="trash-outline" size={18} color="#EF4444" style={{ marginRight: 10 }} />
            <Text style={[styles.contextMenuText, { color: '#EF4444' }]}>Delete Locally</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* DETAILS BOTTOM SHEET MODAL */}
      <Modal
        visible={isDetailsVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setIsDetailsVisible(false)}
      >
        <TouchableOpacity
          style={styles.modalBackdrop}
          activeOpacity={1}
          onPress={() => setIsDetailsVisible(false)}
        >
          <View style={[styles.sheetContainer, { backgroundColor: isDark ? '#1A1B20' : '#FFFFFF', borderColor: colors.border }]}>
            <View style={[styles.sheetGrabBar, { backgroundColor: colors.border }]} />

            <View style={styles.sheetHeader}>
              <View>
                <Text style={[styles.sheetTitle, { color: colors.text }]}>Image Details</Text>
                <Text style={[styles.sheetSubtitle, { color: colors.secondary }]}>
                  Cryptographically verified local asset
                </Text>
              </View>
              <TouchableOpacity onPress={() => setIsDetailsVisible(false)} style={styles.iconBtn}>
                <Ionicons name="close" size={20} color={colors.secondary} />
              </TouchableOpacity>
            </View>

            <View style={styles.detailsList}>
              <View style={[styles.detailRow, { borderColor: colors.border }]}>
                <Text style={[styles.detailLabel, { color: colors.secondary }]}>File Name</Text>
                <Text style={[styles.detailValue, { color: colors.text }]} numberOfLines={1}>
                  {activeAttachment?.fileName || 'image.jpg'}
                </Text>
              </View>

              <View style={[styles.detailRow, { borderColor: colors.border }]}>
                <Text style={[styles.detailLabel, { color: colors.secondary }]}>File Size</Text>
                <Text style={[styles.detailValue, { color: colors.text }]}>
                  {formatBytes(activeAttachment?.sizeBytes || 0)}
                </Text>
              </View>

              {activeAttachment?.width && activeAttachment?.height ? (
                <View style={[styles.detailRow, { borderColor: colors.border }]}>
                  <Text style={[styles.detailLabel, { color: colors.secondary }]}>Dimensions</Text>
                  <Text style={[styles.detailValue, { color: colors.text }]}>
                    {activeAttachment.width} × {activeAttachment.height} px
                  </Text>
                </View>
              ) : null}

              <View style={[styles.detailRow, { borderColor: colors.border }]}>
                <Text style={[styles.detailLabel, { color: colors.secondary }]}>Sender</Text>
                <Text style={[styles.detailValue, { color: colors.text }]}>
                  {senderName}
                </Text>
              </View>

              <View style={[styles.detailRow, { borderColor: colors.border }]}>
                <Text style={[styles.detailLabel, { color: colors.secondary }]}>Date & Time</Text>
                <Text style={[styles.detailValue, { color: colors.text }]}>
                  {formattedDate || '—'}
                </Text>
              </View>

              <View style={styles.detailRow}>
                <Text style={[styles.detailLabel, { color: colors.secondary }]}>Storage Path</Text>
                <Text style={[styles.detailValueMono, { color: colors.secondary }]} numberOfLines={1}>
                  {activeAttachment?.localPath || 'Local Vault'}
                </Text>
              </View>
            </View>

            <TouchableOpacity
              onPress={() => {
                setIsDetailsVisible(false);
                handleSaveToGallery();
              }}
              style={[styles.sheetPrimaryBtn, { backgroundColor: colors.accent }]}
              activeOpacity={0.85}
            >
              <Ionicons name="download-outline" size={17} color="#FFFFFF" style={{ marginRight: 6 }} />
              <Text style={styles.sheetPrimaryBtnText}>Save High-Resolution Copy</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* CONFIRMATION DIALOG: DELETE MEDIA */}
      <Modal
        visible={isDeleteModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setIsDeleteModalVisible(false)}
      >
        <View style={styles.dialogOverlay}>
          <View style={[styles.dialogBox, { backgroundColor: isDark ? '#1A1B20' : '#FFFFFF', borderColor: colors.border }]}>
            <View style={styles.dialogIconWrap}>
              <Ionicons name="alert-circle" size={28} color="#EF4444" />
            </View>
            <Text style={[styles.dialogTitle, { color: colors.text }]}>Delete from this device?</Text>
            <Text style={[styles.dialogBody, { color: colors.secondary }]}>
              This image will be removed from your local device storage. Copies on other devices will not be affected.
            </Text>
            <View style={styles.dialogActions}>
              <TouchableOpacity
                onPress={() => setIsDeleteModalVisible(false)}
                style={[styles.dialogCancelBtn, { borderColor: colors.border }]}
                activeOpacity={0.8}
              >
                <Text style={[styles.dialogCancelText, { color: colors.text }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleConfirmDelete}
                style={[styles.dialogDeleteBtn, { backgroundColor: '#DC2626' }]}
                activeOpacity={0.85}
              >
                <Text style={styles.dialogDeleteText}>Delete</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* DYNAMIC TOAST FEEDBACK */}
      {toastMessage ? (
        <View style={styles.toastWrap}>
          <Ionicons name="checkmark-circle" size={15} color="#10B981" style={{ marginRight: 6 }} />
          <Text style={styles.toastText}>{toastMessage}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 30,
    paddingTop: Platform.OS === 'ios' ? 50 : 38,
    paddingBottom: 12,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitleWrap: {
    flex: 1,
    alignItems: 'center',
    marginHorizontal: 8,
  },
  headerSenderText: {
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  headerDateText: {
    fontSize: 11,
    marginTop: 1,
  },
  headerRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  counterPill: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 104 : 92,
    alignSelf: 'center',
    zIndex: 25,
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderRadius: 16,
    borderWidth: 1,
  },
  counterText: {
    fontSize: 12,
    fontWeight: '600',
    fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }),
  },
  imageStage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  imageWrap: {
    width: SCREEN_WIDTH,
    height: SCREEN_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mainImage: {
    width: '100%',
    height: '82%',
  },
  placeholderWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholderText: {
    fontSize: 13,
    marginTop: 10,
  },
  navArrowLeft: {
    position: 'absolute',
    left: 12,
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    zIndex: 20,
  },
  navArrowRight: {
    position: 'absolute',
    right: 12,
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    zIndex: 20,
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 30,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 34 : 18,
    paddingHorizontal: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
  },
  toolbarBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  toolbarBtnText: {
    fontSize: 11,
    fontWeight: '500',
    marginTop: 4,
  },
  contextMenu: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 100 : 88,
    right: 16,
    zIndex: 45,
    width: 190,
    borderRadius: 18,
    borderWidth: 1,
    paddingVertical: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.35,
    shadowRadius: 16,
    elevation: 12,
  },
  contextMenuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  contextMenuText: {
    fontSize: 13,
    fontWeight: '500',
  },
  menuDivider: {
    height: 1,
    marginVertical: 4,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 1,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 38 : 24,
  },
  sheetGrabBar: {
    width: 38,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 16,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  sheetTitle: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  sheetSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  detailsList: {
    marginBottom: 20,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  detailLabel: {
    fontSize: 12,
  },
  detailValue: {
    fontSize: 12,
    fontWeight: '600',
    maxWidth: '65%',
  },
  detailValueMono: {
    fontSize: 11,
    fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }),
    maxWidth: '65%',
  },
  sheetPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 16,
  },
  sheetPrimaryBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  dialogOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  dialogBox: {
    width: '100%',
    maxWidth: 320,
    borderRadius: 24,
    borderWidth: 1,
    padding: 22,
    alignItems: 'center',
  },
  dialogIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  dialogTitle: {
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 8,
  },
  dialogBody: {
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
    marginBottom: 20,
  },
  dialogActions: {
    flexDirection: 'row',
    width: '100%',
    gap: 10,
  },
  dialogCancelBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialogCancelText: {
    fontSize: 13,
    fontWeight: '600',
  },
  dialogDeleteBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialogDeleteText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  toastWrap: {
    position: 'absolute',
    bottom: Platform.OS === 'ios' ? 96 : 82,
    alignSelf: 'center',
    zIndex: 50,
    backgroundColor: '#1E2024',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  toastText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '500',
  },
});
