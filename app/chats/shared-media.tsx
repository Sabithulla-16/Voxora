import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  StyleSheet,
  FlatList,
  Dimensions,
  Platform,
  Alert,
  StatusBar,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as FileSystem from 'expo-file-system/legacy';
import { useTheme } from '../../src/theme';
import { attachmentsRepository } from '../../src/database/repositories/attachmentsRepository';
import { contactsRepository } from '../../src/database/repositories/contactsRepository';
import { getConversationId } from '../../src/database/repositories/messagesRepository';
import { Attachment } from '../../src/types/attachment';
import { Contact } from '../../src/types';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const GRID_SPACING = 3;
const NUM_COLUMNS = 3;
const ITEM_SIZE = (SCREEN_WIDTH - (NUM_COLUMNS + 1) * GRID_SPACING) / NUM_COLUMNS;

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
}

export default function SharedMediaScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    number?: string;
    conversationId?: string;
  }>();

  const { colors, isDark, setMode } = useTheme();

  const conversationId = useMemo(() => {
    if (params.conversationId) return params.conversationId;
    if (params.number) return getConversationId(params.number);
    return '';
  }, [params.conversationId, params.number]);

  const [contact, setContact] = useState<Contact | null>(null);
  const [activeTab, setActiveTab] = useState<'photos' | 'documents'>('photos');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Multi-selection state
  const [isSelectionMode, setIsSelectionMode] = useState<boolean>(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Load Contact & Attachments
  const loadData = useCallback(async () => {
    if (!conversationId) return;
    setIsLoading(true);
    try {
      if (params.number) {
        const c = await contactsRepository.getContact(params.number);
        setContact(c);
      }

      const list = await attachmentsRepository.getAttachmentsForConversation(conversationId);
      setAttachments(list);
    } catch (err) {
      console.warn('[SharedMedia] Failed to load data:', err);
    } finally {
      setIsLoading(false);
    }
  }, [conversationId, params.number]);

  useEffect(() => {
    void loadData();
    const unsubscribe = attachmentsRepository.subscribe(loadData);
    return unsubscribe;
  }, [loadData]);

  // Filtered lists
  const photos = useMemo(() => {
    return attachments.filter((a) => a.kind === 'image');
  }, [attachments]);

  const documents = useMemo(() => {
    return attachments.filter((a) => a.kind === 'document');
  }, [attachments]);

  const totalBytes = useMemo(() => {
    return attachments.reduce((acc, curr) => acc + (curr.sizeBytes || 0), 0);
  }, [attachments]);

  const contactInitials = useMemo(() => {
    if (contact?.name) {
      return contact.name
        .split(' ')
        .map((n) => n[0])
        .join('')
        .slice(0, 2)
        .toUpperCase();
    }
    return (params.number || 'VX').slice(-2);
  }, [contact?.name, params.number]);

  // Selection toggle
  const toggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      if (next.size === 0) {
        setIsSelectionMode(false);
      }
      return next;
    });
  }, []);

  const handleItemPress = useCallback(
    (item: Attachment) => {
      if (isSelectionMode) {
        toggleSelect(item.id);
        return;
      }

      if (item.kind === 'image') {
        router.push({
          pathname: '/chats/media-viewer',
          params: {
            attachmentId: item.id,
            conversationId,
          },
        });
      } else {
        router.push({
          pathname: '/chats/document-preview',
          params: {
            attachmentId: item.id,
          },
        });
      }
    },
    [conversationId, isSelectionMode, router, toggleSelect]
  );

  const handleItemLongPress = useCallback(
    (item: Attachment) => {
      if (!isSelectionMode) {
        setIsSelectionMode(true);
        setSelectedIds(new Set([item.id]));
      } else {
        toggleSelect(item.id);
      }
    },
    [isSelectionMode, toggleSelect]
  );

  // Multi-delete
  const handleDeleteSelected = useCallback(async () => {
    if (selectedIds.size === 0) return;

    Alert.alert(
      'Delete Selected Media?',
      `Delete ${selectedIds.size} item(s) from this device?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            for (const id of selectedIds) {
              const att = attachments.find((a) => a.id === id);
              if (att?.localPath) {
                await FileSystem.deleteAsync(att.localPath, { idempotent: true }).catch(() => {});
              }
              await attachmentsRepository.updateAttachment(id, {
                localPath: null,
                status: 'remote',
              });
            }
            setSelectedIds(new Set());
            setIsSelectionMode(false);
          },
        },
      ]
    );
  }, [attachments, selectedIds]);

  // Multi-forward
  const handleForwardSelected = useCallback(() => {
    if (selectedIds.size === 0) return;
    const firstId = Array.from(selectedIds)[0];
    router.push({
      pathname: '/chats/forward',
      params: { attachmentId: firstId },
    });
  }, [router, selectedIds]);

  const currentThemeBg = isDark ? '#101114' : '#F6F5F1';
  const currentCardBg = isDark ? '#1A1B20' : '#FFFFFF';

  return (
    <View style={[styles.container, { backgroundColor: currentThemeBg }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

      {/* HEADER SECTION */}
      <View style={[styles.header, { backgroundColor: currentCardBg, borderColor: colors.border }]}>
        <TouchableOpacity
          onPress={() => {
            if (isSelectionMode) {
              setIsSelectionMode(false);
              setSelectedIds(new Set());
            } else {
              router.back();
            }
          }}
          style={styles.headerBtn}
          activeOpacity={0.8}
        >
          <Ionicons
            name={isSelectionMode ? 'close' : 'arrow-back'}
            size={22}
            color={colors.text}
          />
        </TouchableOpacity>

        <Text style={[styles.headerTitle, { color: colors.text }]}>
          {isSelectionMode ? `${selectedIds.size} Selected` : 'Shared Media'}
        </Text>

        <View style={styles.headerRightActions}>
          {!isSelectionMode ? (
            <TouchableOpacity
              onPress={() => setMode(isDark ? 'light' : 'dark')}
              style={styles.headerBtn}
              activeOpacity={0.8}
            >
              <Ionicons name={isDark ? 'sunny-outline' : 'moon-outline'} size={19} color={colors.secondary} />
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              onPress={() => {
                const all = activeTab === 'photos' ? photos : documents;
                if (selectedIds.size === all.length) {
                  setSelectedIds(new Set());
                } else {
                  setSelectedIds(new Set(all.map((a) => a.id)));
                }
              }}
              style={styles.selectAllBtn}
            >
              <Text style={[styles.selectAllText, { color: colors.accent }]}>
                {selectedIds.size === (activeTab === 'photos' ? photos.length : documents.length)
                  ? 'Deselect All'
                  : 'Select All'}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* CONTACT IDENTITY SUMMARY */}
      <View style={[styles.contactSummary, { backgroundColor: currentCardBg, borderColor: colors.border }]}>
        <View style={styles.contactLeft}>
          <View style={[styles.avatarCircle, { backgroundColor: '#3D2820', borderColor: colors.border }]}>
            <Text style={styles.avatarInitials}>{contactInitials}</Text>
          </View>
          <View style={styles.contactInfo}>
            <Text style={[styles.contactName, { color: colors.text }]} numberOfLines={1}>
              {contact?.name || params.number || 'Contact'}
            </Text>
            <Text style={[styles.contactNumber, { color: colors.secondary }]}>
              {params.number || ''}
            </Text>
          </View>
        </View>

        <View style={[styles.storagePill, { backgroundColor: 'rgba(229, 139, 109, 0.14)', borderColor: colors.border }]}>
          <Text style={[styles.storagePillText, { color: colors.accent }]}>
            {formatBytes(totalBytes)} Total
          </Text>
        </View>
      </View>

      {/* CATEGORY TABS */}
      <View style={[styles.tabsWrap, { backgroundColor: currentThemeBg, borderColor: colors.border }]}>
        <TouchableOpacity
          onPress={() => setActiveTab('photos')}
          style={[styles.tabBtn, activeTab === 'photos' && [styles.tabActive, { borderBottomColor: colors.accent }]]}
          activeOpacity={0.8}
        >
          <Text
            style={[
              styles.tabText,
              { color: activeTab === 'photos' ? colors.accent : colors.secondary },
            ]}
          >
            Photos ({photos.length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => setActiveTab('documents')}
          style={[styles.tabBtn, activeTab === 'documents' && [styles.tabActive, { borderBottomColor: colors.accent }]]}
          activeOpacity={0.8}
        >
          <Text
            style={[
              styles.tabText,
              { color: activeTab === 'documents' ? colors.accent : colors.secondary },
            ]}
          >
            Documents ({documents.length})
          </Text>
        </TouchableOpacity>
      </View>

      {/* CONTENT AREA */}
      {activeTab === 'photos' ? (
        photos.length > 0 ? (
          <FlatList
            key={`photos-grid-${NUM_COLUMNS}`}
            data={photos}
            keyExtractor={(item) => item.id}
            numColumns={NUM_COLUMNS}
            contentContainerStyle={styles.gridContent}
            renderItem={({ item }) => {
              const isSelected = selectedIds.has(item.id);
              const uri = item.localPath || item.thumbBase64;
              return (
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={() => handleItemPress(item)}
                  onLongPress={() => handleItemLongPress(item)}
                  style={[
                    styles.gridItem,
                    {
                      width: ITEM_SIZE,
                      height: ITEM_SIZE,
                      backgroundColor: currentCardBg,
                      borderWidth: isSelected ? 2.5 : 0,
                      borderColor: colors.accent,
                    },
                  ]}
                >
                  {uri ? (
                    <Image source={{ uri }} style={styles.gridImg} resizeMode="cover" />
                  ) : (
                    <View style={styles.gridEmpty}>
                      <Ionicons name="image-outline" size={24} color={colors.secondary} />
                    </View>
                  )}

                  {isSelectionMode ? (
                    <View
                      style={[
                        styles.checkOverlay,
                        {
                          backgroundColor: isSelected ? colors.accent : 'rgba(0, 0, 0, 0.4)',
                          borderColor: '#FFFFFF',
                        },
                      ]}
                    >
                      {isSelected ? <Ionicons name="checkmark" size={13} color="#FFFFFF" /> : null}
                    </View>
                  ) : null}
                </TouchableOpacity>
              );
            }}
          />
        ) : (
          <View style={styles.emptyContainer}>
            <Ionicons name="images-outline" size={48} color={colors.secondary} style={{ marginBottom: 10 }} />
            <Text style={[styles.emptyText, { color: colors.secondary }]}>No shared photos yet</Text>
          </View>
        )
      ) : documents.length > 0 ? (
        <FlatList
          key="documents-list-1"
          numColumns={1}
          data={documents}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => {
            const isSelected = selectedIds.has(item.id);
            const ext = (item.fileName.split('.').pop() || 'DOC').toUpperCase();
            return (
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => handleItemPress(item)}
                onLongPress={() => handleItemLongPress(item)}
                style={[
                  styles.docRow,
                  {
                    backgroundColor: currentCardBg,
                    borderColor: isSelected ? colors.accent : colors.border,
                    borderWidth: isSelected ? 1.5 : 1,
                  },
                ]}
              >
                <View style={[styles.docExtBadge, { backgroundColor: 'rgba(229, 139, 109, 0.15)' }]}>
                  <Text style={[styles.docExtText, { color: colors.accent }]}>{ext}</Text>
                </View>

                <View style={styles.docInfo}>
                  <Text style={[styles.docName, { color: colors.text }]} numberOfLines={1}>
                    {item.fileName}
                  </Text>
                  <Text style={[styles.docMeta, { color: colors.secondary }]}>
                    {formatBytes(item.sizeBytes)} · {item.status === 'downloaded' ? 'Downloaded' : 'Cloud'}
                  </Text>
                </View>

                {isSelectionMode ? (
                  <View
                    style={[
                      styles.docCheckCircle,
                      {
                        backgroundColor: isSelected ? colors.accent : 'transparent',
                        borderColor: isSelected ? colors.accent : colors.secondary,
                      },
                    ]}
                  >
                    {isSelected ? <Ionicons name="checkmark" size={13} color="#FFFFFF" /> : null}
                  </View>
                ) : (
                  <Ionicons name="chevron-forward" size={18} color={colors.secondary} />
                )}
              </TouchableOpacity>
            );
          }}
        />
      ) : (
        <View style={styles.emptyContainer}>
          <Ionicons name="document-text-outline" size={48} color={colors.secondary} style={{ marginBottom: 10 }} />
          <Text style={[styles.emptyText, { color: colors.secondary }]}>No shared documents yet</Text>
        </View>
      )}

      {/* FLOATING MULTI-SELECT BAR */}
      {isSelectionMode ? (
        <View style={[styles.multiActionBar, { backgroundColor: currentCardBg, borderColor: colors.border }]}>
          <TouchableOpacity onPress={handleForwardSelected} style={styles.multiActionBtn} activeOpacity={0.8}>
            <Ionicons name="arrow-redo-outline" size={20} color={colors.accent} />
            <Text style={[styles.multiActionBtnText, { color: colors.text }]}>Forward</Text>
          </TouchableOpacity>

          <TouchableOpacity onPress={handleDeleteSelected} style={styles.multiActionBtn} activeOpacity={0.8}>
            <Ionicons name="trash-outline" size={20} color="#EF4444" />
            <Text style={[styles.multiActionBtnText, { color: '#EF4444' }]}>Delete for Me</Text>
          </TouchableOpacity>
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
  headerTitle: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  headerRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  selectAllBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  selectAllText: {
    fontSize: 13,
    fontWeight: '600',
  },
  contactSummary: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
  },
  contactLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 10,
  },
  avatarCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  avatarInitials: {
    color: '#E58B6D',
    fontSize: 14,
    fontWeight: '700',
  },
  contactInfo: {
    flex: 1,
  },
  contactName: {
    fontSize: 14,
    fontWeight: '600',
  },
  contactNumber: {
    fontSize: 11,
    marginTop: 1,
    fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }),
  },
  storagePill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
  },
  storagePillText: {
    fontSize: 11,
    fontWeight: '600',
    fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }),
  },
  tabsWrap: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    paddingHorizontal: 16,
  },
  tabBtn: {
    paddingVertical: 12,
    marginRight: 24,
  },
  tabActive: {
    borderBottomWidth: 2,
  },
  tabText: {
    fontSize: 13,
    fontWeight: '600',
  },
  gridContent: {
    padding: GRID_SPACING,
  },
  gridItem: {
    margin: GRID_SPACING / 2,
    borderRadius: 8,
    overflow: 'hidden',
    position: 'relative',
  },
  gridImg: {
    width: '100%',
    height: '100%',
  },
  gridEmpty: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOverlay: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listContent: {
    padding: 14,
    gap: 8,
  },
  docRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 14,
  },
  docExtBadge: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  docExtText: {
    fontSize: 10,
    fontWeight: '700',
    fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }),
  },
  docInfo: {
    flex: 1,
    marginRight: 10,
  },
  docName: {
    fontSize: 13,
    fontWeight: '600',
  },
  docMeta: {
    fontSize: 11,
    marginTop: 2,
  },
  docCheckCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  emptyText: {
    fontSize: 13,
  },
  multiActionBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    borderTopWidth: 1,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 32 : 16,
    paddingHorizontal: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 8,
  },
  multiActionBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  multiActionBtnText: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 4,
  },
});
