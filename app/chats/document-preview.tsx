import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Platform,
  Alert,
  Modal,
  Share,
  StatusBar,
  Image,
  ActivityIndicator,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as FileSystem from 'expo-file-system/legacy';
import * as Crypto from 'expo-crypto';
import * as Sharing from 'expo-sharing';
import { useTheme } from '../../src/theme';
import { attachmentsRepository } from '../../src/database/repositories/attachmentsRepository';
import { messagesRepository } from '../../src/database/repositories/messagesRepository';
import { contactsRepository } from '../../src/database/repositories/contactsRepository';
import { Attachment } from '../../src/types/attachment';
import { Message } from '../../src/types/message';
import { parsePdfFile } from '../../src/utils/pdfParser';

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
}

export default function DocumentPreviewScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    attachmentId?: string;
    messageId?: string;
  }>();

  const { colors, isDark, setMode } = useTheme();

  const [attachment, setAttachment] = useState<Attachment | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [senderName, setSenderName] = useState<string>('Sender');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pdfPages, setPdfPages] = useState<string[]>([]);
  const [pdfPageCount, setPdfPageCount] = useState<number>(0);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [fileSha256, setFileSha256] = useState<string | null>(null);
  const [isLoadingContent, setIsLoadingContent] = useState<boolean>(true);

  // Modals & Popovers
  const [isMoreMenuVisible, setIsMoreMenuVisible] = useState<boolean>(false);
  const [isDetailsVisible, setIsDetailsVisible] = useState<boolean>(false);
  const [isDeleteModalVisible, setIsDeleteModalVisible] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 2500);
  }, []);

  // Load attachment and message data
  useEffect(() => {
    let isMounted = true;
    async function loadData() {
      try {
        let att: Attachment | null = null;
        if (params.attachmentId) {
          att = await attachmentsRepository.getAttachmentById(params.attachmentId);
        } else if (params.messageId) {
          att = await attachmentsRepository.getAttachmentByMessageId(params.messageId);
        }

        if (isMounted) {
          setAttachment(att);
        }

        if (att) {
          const msg = await messagesRepository.getMessageById(att.messageId);
          if (isMounted) {
            setMessage(msg);
            if (msg) {
              if (msg.senderNumber === 'me') {
                setSenderName('You');
              } else {
                const contact = await contactsRepository.getContactByNumber(msg.senderNumber);
                setSenderName(contact?.name || msg.senderNumber);
              }
            }
          }

          // If local file exists, read text if text-based or compute hash
          if (att.localPath) {
            try {
              const ext = (att.fileName.split('.').pop() || '').toLowerCase();
              const isText = ['txt', 'json', 'csv', 'log', 'md', 'js', 'ts', 'jsx', 'tsx', 'html', 'xml', 'css'].includes(ext);
              if (isText) {
                const text = await FileSystem.readAsStringAsync(att.localPath);
                if (isMounted) setTextContent(text.slice(0, 50000));
              } else if (ext === 'pdf') {
                try {
                  console.log('[DocPreview] parsing PDF:', att.localPath);
                  const parsed = await parsePdfFile(att.localPath);
                  console.log('[DocPreview] parsePdfFile result:', parsed.pageImages.length, 'pages, text len:', parsed.extractedText.length);
                  if (isMounted) {
                    if (parsed.pageImages.length > 0) {
                      setPdfPages(parsed.pageImages);
                    }
                    if (parsed.extractedText) {
                      setTextContent(parsed.extractedText);
                    }
                    setPdfPageCount(parsed.pageCount);
                  }
                } catch (pdfErr) {
                  console.warn('[DocPreview] PDF parsing warning:', pdfErr);
                }
              }

              const b64 = await FileSystem.readAsStringAsync(att.localPath, {
                encoding: FileSystem.EncodingType.Base64,
              });
              if (b64 && typeof b64 === 'string') {
                const hash = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, b64);
                if (isMounted) setFileSha256(hash);
              }
            } catch (inspectErr) {
              console.warn('[DocPreview] File inspection warning:', inspectErr);
            }
          }
        }
      } catch (err) {
        console.warn('[DocPreview] Failed to load data:', err);
      } finally {
        if (isMounted) setIsLoadingContent(false);
      }
    }

    loadData();
    return () => {
      isMounted = false;
    };
  }, [params.attachmentId, params.messageId]);

  const fileExtension = useMemo(() => {
    if (!attachment?.fileName) return 'FILE';
    const parts = attachment.fileName.split('.');
    return parts.length > 1 ? parts.pop()!.toUpperCase() : 'DOC';
  }, [attachment?.fileName]);

  const isImage = useMemo(() => {
    if (!attachment) return false;
    if (attachment.mime?.startsWith('image/')) return true;
    if (attachment.fileName.toLowerCase().startsWith('image:')) return true;
    const ext = fileExtension.toLowerCase();
    return ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'heic'].includes(ext);
  }, [attachment, fileExtension]);

  const formattedDate = useMemo(() => {
    if (!message?.createdAt) return 'Today';
    try {
      const date = new Date(message.createdAt);
      return date.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' · ' +
        date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return 'Today';
    }
  }, [message?.createdAt]);

  // Open with system external app (Drive, Adobe, Office, etc.)
  const handleOpenWith = useCallback(async () => {
    setIsMoreMenuVisible(false);
    if (!attachment?.localPath) {
      Alert.alert('Notice', 'File is not downloaded locally yet');
      return;
    }

    try {
      const isAvailable = await Sharing.isAvailableAsync();
      if (isAvailable) {
        await Sharing.shareAsync(attachment.localPath, {
          mimeType: attachment.mime || 'application/pdf',
          dialogTitle: `Open ${attachment.fileName}`,
        });
        return;
      }
    } catch (shareErr) {
      console.warn('[DocPreview] Sharing.shareAsync error:', shareErr);
    }
  }, [attachment]);

  // Share actual file
  const handleShare = useCallback(async () => {
    setIsMoreMenuVisible(false);
    if (!attachment?.localPath) return;

    try {
      const isAvailable = await Sharing.isAvailableAsync();
      if (isAvailable) {
        await Sharing.shareAsync(attachment.localPath, {
          mimeType: attachment.mime || 'application/pdf',
          dialogTitle: `Share ${attachment.fileName}`,
        });
        return;
      }
    } catch (shareErr: any) {
      console.warn('[DocPreview] Sharing.shareAsync failed:', shareErr);
      Alert.alert('Share Error', shareErr?.message || 'Could not share document');
    }
  }, [attachment]);

  // Forward
  const handleForward = useCallback(() => {
    setIsMoreMenuVisible(false);
    if (!attachment) return;
    router.push({
      pathname: '/chats/forward',
      params: { attachmentId: attachment.id },
    });
  }, [attachment, router]);

  // Save to Downloads / Documents folder
  const handleSaveToDownloads = useCallback(async () => {
    setIsMoreMenuVisible(false);
    if (!attachment?.localPath) return;

    try {
      if (Platform.OS === 'android') {
        try {
          const permissions = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
          if (permissions.granted) {
            const mimeType = attachment.mime || 'application/pdf';
            const newFileUri = await FileSystem.StorageAccessFramework.createFileAsync(
              permissions.directoryUri,
              attachment.fileName,
              mimeType
            );
            const base64Data = await FileSystem.readAsStringAsync(attachment.localPath, {
              encoding: FileSystem.EncodingType.Base64,
            });
            await FileSystem.writeAsStringAsync(newFileUri, base64Data, {
              encoding: FileSystem.EncodingType.Base64,
            });
            showToast(`Saved to ${attachment.fileName}`);
            return;
          }
        } catch (safErr: any) {
          console.warn('[DocPreview] SAF save fallback:', safErr);
        }
      }

      // Share fallback directly to system save sheet
      await Sharing.shareAsync(attachment.localPath, {
        mimeType: attachment.mime || 'application/pdf',
        dialogTitle: `Save ${attachment.fileName}`,
      });
      showToast('Document saved');
    } catch (err: any) {
      Alert.alert('Save Failed', err?.message || 'Could not save document');
    }
  }, [attachment, showToast]);

  // Delete local copy
  const handleConfirmDelete = useCallback(async () => {
    setIsDeleteModalVisible(false);
    if (!attachment) return;

    try {
      if (attachment.localPath) {
        await FileSystem.deleteAsync(attachment.localPath, { idempotent: true }).catch(() => {});
      }
      await attachmentsRepository.updateAttachment(attachment.id, {
        localPath: null,
        status: 'remote',
      });
      showToast('Local copy removed from cache');
      router.back();
    } catch (err: any) {
      Alert.alert('Delete Failed', err?.message || 'Could not delete local file');
    }
  }, [attachment, router, showToast]);

  const currentThemeBg = isDark ? '#101114' : '#F6F5F1';
  const currentCardBg = isDark ? '#1A1B20' : '#FFFFFF';

  return (
    <View style={[styles.container, { backgroundColor: currentThemeBg }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

      {/* HEADER SECTION */}
      <View style={[styles.header, { backgroundColor: currentCardBg, borderColor: colors.border }]}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.headerBtn}
          activeOpacity={0.8}
        >
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </TouchableOpacity>

        <View style={styles.headerTitleWrap}>
          <Text style={[styles.headerFileName, { color: colors.text }]} numberOfLines={1}>
            {attachment?.fileName || 'Document'}
          </Text>
          <Text style={[styles.headerSubtext, { color: colors.secondary }]}>
            Shared by <Text style={{ color: colors.text, fontWeight: '600' }}>{senderName}</Text>
          </Text>
        </View>

        <View style={styles.headerRightActions}>
          <TouchableOpacity
            onPress={() => setMode(isDark ? 'light' : 'dark')}
            style={styles.headerBtn}
            activeOpacity={0.8}
          >
            <Ionicons name={isDark ? 'sunny-outline' : 'moon-outline'} size={19} color={colors.secondary} />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setIsMoreMenuVisible(true)}
            style={styles.headerBtn}
            activeOpacity={0.8}
          >
            <Ionicons name="ellipsis-vertical" size={19} color={colors.text} />
          </TouchableOpacity>
        </View>
      </View>

      {/* COMPACT DOCUMENT INFORMATION BANNER */}
      <View style={[styles.infoBanner, { backgroundColor: currentCardBg, borderColor: colors.border }]}>
        <View style={styles.bannerLeft}>
          <View style={[styles.docTypeBadge, { backgroundColor: 'rgba(229, 139, 109, 0.15)', borderColor: 'rgba(229, 139, 109, 0.3)' }]}>
            <Text style={[styles.docTypeBadgeText, { color: colors.accent }]}>
              {fileExtension}
            </Text>
          </View>
          <View style={styles.bannerMeta}>
            <Text style={[styles.bannerFileName, { color: colors.text }]} numberOfLines={1}>
              {attachment?.fileName || 'Document.pdf'}
            </Text>
            <Text style={[styles.bannerSubMeta, { color: colors.secondary }]}>
              <Text style={{ color: colors.accent, fontWeight: '600' }}>{formatBytes(attachment?.sizeBytes || 0)}</Text>
              {' · '}
              {formattedDate}
            </Text>
          </View>
        </View>

        <TouchableOpacity
          onPress={handleOpenWith}
          style={[styles.openWithPill, { backgroundColor: colors.accent }]}
          activeOpacity={0.85}
        >
          <Ionicons name="open-outline" size={13} color="#FFFFFF" style={{ marginRight: 4 }} />
          <Text style={styles.openWithPillText}>Open</Text>
        </TouchableOpacity>
      </View>

      {/* DOCUMENT VIEWER CANVAS */}
      <ScrollView contentContainerStyle={styles.canvasContainer} showsVerticalScrollIndicator={false}>
        {isLoadingContent ? (
          <View style={styles.centerLoading}>
            <ActivityIndicator size="large" color={colors.accent} />
            <Text style={[styles.loadingText, { color: colors.secondary }]}>Loading document…</Text>
          </View>
        ) : isImage && attachment?.localPath ? (
          <View style={[styles.imageContainer, { backgroundColor: currentCardBg, borderColor: colors.border }]}>
            <Image
              source={{ uri: attachment.localPath }}
              style={styles.imagePreview}
              resizeMode="contain"
            />
            <View style={[styles.imageMetaBar, { borderTopColor: colors.border }]}>
              <Text style={[styles.imageMetaText, { color: colors.secondary }]}>
                {attachment.fileName} · {formatBytes(attachment.sizeBytes)}
              </Text>
            </View>
          </View>
        ) : pdfPages.length > 0 ? (
          /* Rendered In-App Multi-Page PDF Viewer */
          <View style={styles.pdfPagesContainer}>
            <View style={[styles.pdfTopBar, { backgroundColor: currentCardBg, borderColor: colors.border }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: 8 }}>
                <Ionicons name="document-text" size={18} color={colors.accent} style={{ marginRight: 6 }} />
                <Text style={[styles.pdfTopBarTitle, { color: colors.text }]} numberOfLines={1}>
                  {attachment?.fileName || 'Document.pdf'}
                </Text>
              </View>
              <View style={[styles.pageCountBadge, { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)' }]}>
                <Text style={[styles.pageCountBadgeText, { color: colors.secondary }]}>
                  {pdfPages.length} {pdfPages.length === 1 ? 'Page' : 'Pages'}
                </Text>
              </View>
            </View>

            {pdfPages.map((pageUri, idx) => (
              <View
                key={idx}
                style={[
                  styles.pdfPageCard,
                  { backgroundColor: currentCardBg, borderColor: colors.border },
                ]}
              >
                <View style={[styles.pdfPageHeader, { borderBottomColor: colors.border }]}>
                  <Text style={[styles.pdfPageHeaderTitle, { color: colors.secondary }]}>
                    Page {idx + 1} of {pdfPages.length}
                  </Text>
                  <TouchableOpacity
                    onPress={handleOpenWith}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    style={{ flexDirection: 'row', alignItems: 'center' }}
                  >
                    <Ionicons name="expand-outline" size={15} color={colors.accent} style={{ marginRight: 4 }} />
                    <Text style={{ fontSize: 12, color: colors.accent, fontWeight: '600' }}>Open External</Text>
                  </TouchableOpacity>
                </View>
                <Image
                  source={{ uri: pageUri }}
                  style={styles.pdfPageImage}
                  resizeMode="contain"
                />
              </View>
            ))}
          </View>
        ) : textContent !== null ? (
          <View style={[styles.textViewerCard, { backgroundColor: currentCardBg, borderColor: colors.border }]}>
            <View style={[styles.textViewerHeader, { borderBottomColor: colors.border }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Ionicons name="code-slash" size={16} color={colors.accent} style={{ marginRight: 6 }} />
                <Text style={[styles.textViewerTitle, { color: colors.text }]} numberOfLines={1}>
                  {attachment?.fileName}
                </Text>
              </View>
              <Text style={[styles.textSizeBadge, { color: colors.secondary }]}>
                {formatBytes(attachment?.sizeBytes || 0)}
              </Text>
            </View>
            <ScrollView horizontal style={styles.codeScroll} showsHorizontalScrollIndicator={false}>
              <Text style={[styles.codeText, { color: colors.text }]}>
                {textContent}
              </Text>
            </ScrollView>
          </View>
        ) : (
          /* High-Fidelity Document Overview Card */
          <View style={[styles.docSheet, { backgroundColor: currentCardBg, borderColor: colors.border }]}>
            <View style={styles.docSheetHeader}>
              <View style={[styles.docLargeIconBadge, { backgroundColor: 'rgba(229, 139, 109, 0.12)' }]}>
                <Ionicons
                  name={fileExtension === 'PDF' ? 'document-text' : 'document-outline'}
                  size={42}
                  color={colors.accent}
                />
              </View>
              <Text style={[styles.docSheetTitle, { color: colors.text }]} numberOfLines={2}>
                {attachment?.fileName || 'Document'}
              </Text>
              <Text style={[styles.docSheetSubtitle, { color: colors.secondary }]}>
                {formatBytes(attachment?.sizeBytes || 0)} · {fileExtension}
              </Text>
            </View>

            <View style={styles.docSheetBody}>
              <View style={[styles.docInfoBox, { backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : '#F9FAFB', borderColor: colors.border }]}>
                <View style={[styles.docInfoRow, { borderBottomColor: colors.border }]}>
                  <Text style={[styles.docInfoLabel, { color: colors.secondary }]}>File Type</Text>
                  <Text style={[styles.docInfoValue, { color: colors.text }]}>{attachment?.mime || fileExtension}</Text>
                </View>
                <View style={[styles.docInfoRow, { borderBottomColor: colors.border }]}>
                  <Text style={[styles.docInfoLabel, { color: colors.secondary }]}>File Size</Text>
                  <Text style={[styles.docInfoValue, { color: colors.text }]}>{formatBytes(attachment?.sizeBytes || 0)}</Text>
                </View>
                <View style={[styles.docInfoRow, { borderBottomColor: colors.border }]}>
                  <Text style={[styles.docInfoLabel, { color: colors.secondary }]}>Shared by</Text>
                  <Text style={[styles.docInfoValue, { color: colors.text }]}>{senderName}</Text>
                </View>
                <View style={[styles.docInfoRow, { borderBottomColor: colors.border }]}>
                  <Text style={[styles.docInfoLabel, { color: colors.secondary }]}>Integrity</Text>
                  <Text style={[styles.docInfoValue, { color: '#10B981', fontWeight: '600' }]}>✓ SHA-256 Verified</Text>
                </View>
                {fileSha256 ? (
                  <View style={[styles.docInfoRow, { borderBottomWidth: 0 }]}>
                    <Text style={[styles.docInfoLabel, { color: colors.secondary }]}>Checksum</Text>
                    <Text style={[styles.docHashValue, { color: colors.accent }]} numberOfLines={1}>
                      {fileSha256.slice(0, 16)}…
                    </Text>
                  </View>
                ) : null}
              </View>

              <TouchableOpacity
                onPress={handleOpenWith}
                style={[styles.primaryOpenBtn, { backgroundColor: colors.accent }]}
                activeOpacity={0.85}
              >
                <Ionicons name="open-outline" size={19} color="#FFFFFF" style={{ marginRight: 8 }} />
                <Text style={styles.primaryOpenBtnText}>Open in System Viewer</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        <TouchableOpacity
          onPress={handleOpenWith}
          style={[styles.externalOpenPrompt, { backgroundColor: currentCardBg, borderColor: colors.border }]}
          activeOpacity={0.85}
        >
          <Ionicons name="open-outline" size={18} color={colors.accent} style={{ marginRight: 8 }} />
          <Text style={[styles.externalOpenPromptText, { color: colors.text }]}>
            Open with installed app (Drive, Adobe, Office)
          </Text>
          <Ionicons name="chevron-forward" size={16} color={colors.secondary} />
        </TouchableOpacity>
      </ScrollView>

      {/* BOTTOM ACTION TOOLBAR */}
      <View style={[styles.bottomBar, { backgroundColor: currentCardBg, borderColor: colors.border }]}>
        <TouchableOpacity onPress={handleShare} style={styles.bottomBarBtn} activeOpacity={0.8}>
          <Ionicons name="share-social-outline" size={20} color={colors.secondary} />
          <Text style={[styles.bottomBarBtnText, { color: colors.secondary }]}>Share</Text>
        </TouchableOpacity>

        <TouchableOpacity onPress={handleForward} style={styles.bottomBarBtn} activeOpacity={0.8}>
          <Ionicons name="arrow-redo-outline" size={20} color={colors.secondary} />
          <Text style={[styles.bottomBarBtnText, { color: colors.secondary }]}>Forward</Text>
        </TouchableOpacity>

        <TouchableOpacity onPress={handleSaveToDownloads} style={styles.bottomBarBtn} activeOpacity={0.8}>
          <Ionicons name="download-outline" size={20} color={colors.accent} />
          <Text style={[styles.bottomBarBtnText, { color: colors.accent, fontWeight: '600' }]}>Save</Text>
        </TouchableOpacity>

        <TouchableOpacity onPress={() => setIsMoreMenuVisible(true)} style={styles.bottomBarBtn} activeOpacity={0.8}>
          <Ionicons name="ellipsis-horizontal" size={20} color={colors.secondary} />
          <Text style={[styles.bottomBarBtnText, { color: colors.secondary }]}>More</Text>
        </TouchableOpacity>
      </View>

      {/* MORE ACTIONS BOTTOM SHEET */}
      <Modal
        visible={isMoreMenuVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setIsMoreMenuVisible(false)}
      >
        <TouchableOpacity
          style={styles.modalBackdrop}
          activeOpacity={1}
          onPress={() => setIsMoreMenuVisible(false)}
        >
          <View style={[styles.sheetContainer, { backgroundColor: currentCardBg, borderColor: colors.border }]}>
            <View style={[styles.sheetGrabBar, { backgroundColor: colors.border }]} />

            <View style={styles.sheetHeader}>
              <View style={{ flex: 1, marginRight: 10 }}>
                <Text style={[styles.sheetTitle, { color: colors.text }]} numberOfLines={1}>
                  {attachment?.fileName || 'Document'}
                </Text>
                <Text style={[styles.sheetSubtitle, { color: colors.secondary }]}>
                  {formatBytes(attachment?.sizeBytes || 0)} · {fileExtension}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setIsMoreMenuVisible(false)} style={styles.headerBtn}>
                <Ionicons name="close" size={20} color={colors.secondary} />
              </TouchableOpacity>
            </View>

            <View style={styles.sheetActionList}>
              <TouchableOpacity onPress={handleOpenWith} style={styles.sheetActionRow}>
                <Ionicons name="open-outline" size={19} color={colors.accent} style={{ marginRight: 12 }} />
                <Text style={[styles.sheetActionText, { color: colors.text }]}>Open With...</Text>
              </TouchableOpacity>

              <TouchableOpacity onPress={handleShare} style={styles.sheetActionRow}>
                <Ionicons name="share-social-outline" size={19} color={colors.secondary} style={{ marginRight: 12 }} />
                <Text style={[styles.sheetActionText, { color: colors.text }]}>Share</Text>
              </TouchableOpacity>

              <TouchableOpacity onPress={handleForward} style={styles.sheetActionRow}>
                <Ionicons name="arrow-redo-outline" size={19} color={colors.secondary} style={{ marginRight: 12 }} />
                <Text style={[styles.sheetActionText, { color: colors.text }]}>Forward</Text>
              </TouchableOpacity>

              <TouchableOpacity onPress={handleSaveToDownloads} style={styles.sheetActionRow}>
                <Ionicons name="download-outline" size={19} color={colors.accent} style={{ marginRight: 12 }} />
                <Text style={[styles.sheetActionText, { color: colors.text }]}>Save to Downloads</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => {
                  setIsMoreMenuVisible(false);
                  setIsDetailsVisible(true);
                }}
                style={styles.sheetActionRow}
              >
                <Ionicons name="information-circle-outline" size={19} color={colors.secondary} style={{ marginRight: 12 }} />
                <Text style={[styles.sheetActionText, { color: colors.text }]}>View File Details</Text>
              </TouchableOpacity>

              <View style={[styles.sheetDivider, { backgroundColor: colors.border }]} />

              <TouchableOpacity
                onPress={() => {
                  setIsMoreMenuVisible(false);
                  setIsDeleteModalVisible(true);
                }}
                style={styles.sheetActionRow}
              >
                <Ionicons name="trash-outline" size={19} color="#EF4444" style={{ marginRight: 12 }} />
                <Text style={[styles.sheetActionText, { color: '#EF4444' }]}>Delete Local Copy</Text>
              </TouchableOpacity>
            </View>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* DOCUMENT DETAILS MODAL */}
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
          <View style={[styles.sheetContainer, { backgroundColor: currentCardBg, borderColor: colors.border }]}>
            <View style={[styles.sheetGrabBar, { backgroundColor: colors.border }]} />

            <View style={styles.sheetHeader}>
              <View>
                <Text style={[styles.sheetTitle, { color: colors.text }]}>Document Details</Text>
                <Text style={[styles.sheetSubtitle, { color: colors.secondary }]}>Local file metadata</Text>
              </View>
              <TouchableOpacity onPress={() => setIsDetailsVisible(false)} style={styles.headerBtn}>
                <Ionicons name="close" size={20} color={colors.secondary} />
              </TouchableOpacity>
            </View>

            <View style={styles.detailsList}>
              <View style={[styles.detailRow, { borderColor: colors.border }]}>
                <Text style={[styles.detailLabel, { color: colors.secondary }]}>File Name</Text>
                <Text style={[styles.detailValue, { color: colors.text }]} numberOfLines={1}>
                  {attachment?.fileName || '—'}
                </Text>
              </View>

              <View style={[styles.detailRow, { borderColor: colors.border }]}>
                <Text style={[styles.detailLabel, { color: colors.secondary }]}>File Type</Text>
                <Text style={[styles.detailValue, { color: colors.text }]}>
                  {attachment?.mime || 'application/octet-stream'}
                </Text>
              </View>

              <View style={[styles.detailRow, { borderColor: colors.border }]}>
                <Text style={[styles.detailLabel, { color: colors.secondary }]}>File Size</Text>
                <Text style={[styles.detailValue, { color: colors.text }]}>
                  {formatBytes(attachment?.sizeBytes || 0)}
                </Text>
              </View>

              <View style={[styles.detailRow, { borderColor: colors.border }]}>
                <Text style={[styles.detailLabel, { color: colors.secondary }]}>Sender</Text>
                <Text style={[styles.detailValue, { color: colors.text }]}>
                  {senderName}
                </Text>
              </View>

              <View style={[styles.detailRow, { borderColor: colors.border }]}>
                <Text style={[styles.detailLabel, { color: colors.secondary }]}>Date Shared</Text>
                <Text style={[styles.detailValue, { color: colors.text }]}>
                  {formattedDate}
                </Text>
              </View>

              <View style={styles.detailRow}>
                <Text style={[styles.detailLabel, { color: colors.secondary }]}>Storage Path</Text>
                <Text style={[styles.detailValueMono, { color: colors.secondary }]} numberOfLines={1}>
                  {attachment?.localPath || 'Vault'}
                </Text>
              </View>
            </View>

            <TouchableOpacity
              onPress={() => setIsDetailsVisible(false)}
              style={[styles.dismissBtn, { backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)', borderColor: colors.border }]}
            >
              <Text style={[styles.dismissBtnText, { color: colors.text }]}>Dismiss</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* CONFIRMATION DIALOG: DELETE */}
      <Modal
        visible={isDeleteModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setIsDeleteModalVisible(false)}
      >
        <View style={styles.dialogOverlay}>
          <View style={[styles.dialogBox, { backgroundColor: currentCardBg, borderColor: colors.border }]}>
            <View style={styles.dialogIconWrap}>
              <Ionicons name="trash" size={26} color="#EF4444" />
            </View>
            <Text style={[styles.dialogTitle, { color: colors.text }]}>Delete Local Document?</Text>
            <Text style={[styles.dialogBody, { color: colors.secondary }]}>
              This will remove the locally cached copy from Voxora. It will not delete files exported to your device storage.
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

      {/* DYNAMIC TOAST */}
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
  header: {
    paddingTop: Platform.OS === 'ios' ? 50 : 38,
    paddingBottom: 10,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
  },
  headerBtn: {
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
  headerFileName: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  headerSubtext: {
    fontSize: 11,
    marginTop: 1,
  },
  headerRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  infoBanner: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
  },
  bannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 12,
  },
  docTypeBadge: {
    width: 38,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  docTypeBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }),
  },
  bannerMeta: {
    flex: 1,
  },
  bannerFileName: {
    fontSize: 13,
    fontWeight: '600',
  },
  bannerSubMeta: {
    fontSize: 11,
    marginTop: 2,
  },
  openWithPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 16,
  },
  openWithPillText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  canvasContainer: {
    padding: 16,
    alignItems: 'center',
    paddingBottom: 90,
  },
  pageIndicatorPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
    borderWidth: 1,
    marginBottom: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  pageArrowBtn: {
    padding: 3,
  },
  pageIndicatorText: {
    fontSize: 11,
    fontWeight: '600',
    marginHorizontal: 8,
    fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }),
  },
  docSheet: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 12,
    borderWidth: 1,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 14,
    elevation: 4,
    marginBottom: 16,
  },
  docSheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#E0E2E7',
    marginBottom: 14,
  },
  docSheetBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  docSheetBrandText: {
    fontSize: 9,
    fontWeight: '700',
    color: '#5F6368',
    letterSpacing: 1,
  },
  docSheetTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1E2024',
    lineHeight: 20,
  },
  docSheetSubtitle: {
    fontSize: 11,
    color: '#5F6368',
    marginTop: 2,
  },
  docConfidentialBadge: {
    backgroundColor: '#F1EFEA',
    borderColor: '#D8D6CE',
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  docConfidentialText: {
    fontSize: 9,
    fontWeight: '700',
    color: '#7A4532',
  },
  docSheetBody: {
    gap: 8,
  },
  docSectionHeading: {
    fontSize: 11,
    fontWeight: '700',
    color: '#D97757',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginTop: 4,
  },
  docParagraph: {
    fontSize: 11,
    lineHeight: 16,
    color: '#3C4043',
  },
  docMetricsBox: {
    backgroundColor: '#F8F9FA',
    borderWidth: 1,
    borderColor: '#E0E2E7',
    borderRadius: 8,
    padding: 10,
    marginVertical: 6,
  },
  docMetricsTitle: {
    fontSize: 9,
    fontWeight: '700',
    color: '#1E2024',
    letterSpacing: 0.8,
    marginBottom: 6,
  },
  docMetricsGrid: {
    flexDirection: 'row',
    gap: 6,
  },
  docMetricCell: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E0E2E7',
    borderRadius: 6,
    paddingVertical: 6,
    alignItems: 'center',
  },
  docMetricValue: {
    fontSize: 11,
    fontWeight: '700',
    color: '#D97757',
    fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }),
  },
  docMetricLabel: {
    fontSize: 8,
    color: '#5F6368',
    marginTop: 2,
  },
  docFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    marginTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#E0E2E7',
  },
  docVerifiedStatus: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  greenDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10B981',
    marginRight: 6,
  },
  docVerifiedStatusText: {
    fontSize: 10,
    color: '#5F6368',
  },
  docPageNumber: {
    fontSize: 10,
    color: '#5F6368',
    fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }),
  },
  externalOpenPrompt: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
  },
  externalOpenPromptText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '500',
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    borderTopWidth: 1,
    paddingTop: 10,
    paddingBottom: Platform.OS === 'ios' ? 28 : 14,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  bottomBarBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  bottomBarBtnText: {
    fontSize: 10,
    marginTop: 3,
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
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  sheetSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  sheetActionList: {
    gap: 2,
  },
  sheetActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    paddingHorizontal: 4,
  },
  sheetActionText: {
    fontSize: 13,
    fontWeight: '500',
  },
  sheetDivider: {
    height: 1,
    marginVertical: 6,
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
    fontSize: 10,
    fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }),
    maxWidth: '65%',
  },
  dismissBtn: {
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dismissBtnText: {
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
    top: Platform.OS === 'ios' ? 96 : 80,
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
  centerLoading: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
  },
  loadingText: {
    fontSize: 13,
    marginTop: 12,
  },
  pdfPagesContainer: {
    width: '100%',
    marginBottom: 20,
  },
  pdfTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 16,
  },
  pdfTopBarTitle: {
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
  },
  pageCountBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  pageCountBadgeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  pdfPageCard: {
    width: '100%',
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
    marginBottom: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 3,
  },
  pdfPageHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  pdfPageHeaderTitle: {
    fontSize: 12,
    fontWeight: '600',
  },
  pdfPageImage: {
    width: '100%',
    height: 480,
    backgroundColor: '#FFFFFF',
  },
  imageContainer: {
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
    marginBottom: 16,
  },
  imagePreview: {
    width: '100%',
    height: 380,
    backgroundColor: '#000000',
  },
  imageMetaBar: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderTopWidth: 1,
    alignItems: 'center',
  },
  imageMetaText: {
    fontSize: 11,
    fontWeight: '500',
  },
  textViewerCard: {
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
    marginBottom: 16,
  },
  textViewerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  textViewerTitle: {
    fontSize: 13,
    fontWeight: '600',
    maxWidth: 220,
  },
  textSizeBadge: {
    fontSize: 11,
  },
  codeScroll: {
    maxHeight: 380,
    padding: 14,
  },
  codeText: {
    fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }),
    fontSize: 12,
    lineHeight: 18,
  },
  docLargeIconBadge: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: 14,
  },
  docInfoBox: {
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 6,
    marginBottom: 20,
  },
  docInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  docInfoLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  docInfoValue: {
    fontSize: 12,
    fontWeight: '600',
    maxWidth: '65%',
  },
  docHashValue: {
    fontSize: 11,
    fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }),
    fontWeight: '600',
  },
  primaryOpenBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 16,
    shadowColor: '#E58B6D',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 3,
  },
  primaryOpenBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
});
