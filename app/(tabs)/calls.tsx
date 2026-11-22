import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  TextInput,
  StatusBar,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import Svg, { Line } from 'react-native-svg';
import { Screen, AppText } from '../../src/components';
import { Avatar } from '../../src/components/Avatar';
import { useTheme } from '../../src/theme';
import { callsRepository } from '../../src/database/repositories/callsRepository';
import { contactsRepository } from '../../src/database/repositories/contactsRepository';
import { callManager } from '../../src/services/calling/callManager';
import { CallRecord } from '../../src/services/calling/types';
import { Contact } from '../../src/types';

type FilterTab = 'all' | 'missed' | 'incoming' | 'outgoing';

function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

/**
 * Geometric Sound-Wave Brand Mark: 5 vertical frequency bars
 */
function VoxoraBrandWave({ size = 18, color }: { size?: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Line x1="4" y1="10" x2="4" y2="14" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
      <Line x1="8" y1="7" x2="8" y2="17" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
      <Line x1="12" y1="4" x2="12" y2="20" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
      <Line x1="16" y1="8" x2="16" y2="16" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
      <Line x1="20" y1="11" x2="20" y2="13" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
    </Svg>
  );
}

export default function CallsScreen() {
  const { colors, isDark } = useTheme();
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [activeTab, setActiveTab] = useState<FilterTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [contacts, setContacts] = useState<Contact[]>([]);

  const loadData = useCallback(async () => {
    try {
      const [records, contactList] = await Promise.all([
        callsRepository.getCalls(),
        contactsRepository.getContacts(),
      ]);
      setContacts(contactList);
      setCalls(records);
    } catch {}
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  useEffect(() => {
    const unsubCalls = callsRepository.subscribe(() => {
      loadData();
    });
    return unsubCalls;
  }, [loadData]);

  // Fast contact lookup by phone
  const findContact = useCallback(
    (phoneNumber: string): Contact | undefined => {
      const targetClean = normalizePhone(phoneNumber);
      return contacts.find((c) => {
        if (c.phoneNumber === phoneNumber) return true;
        const cClean = normalizePhone(c.phoneNumber);
        return cClean === targetClean && targetClean.length > 0;
      });
    },
    [contacts]
  );

  const filteredCalls = useMemo(() => {
    return calls.filter((c) => {
      // Tab filter
      if (activeTab === 'missed' && c.outcome !== 'missed') return false;
      if (activeTab === 'incoming' && c.direction !== 'incoming') return false;
      if (activeTab === 'outgoing' && c.direction !== 'outgoing') return false;

      // Query filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const contact = findContact(c.phoneNumber);
        const nameMatch = contact?.name?.toLowerCase().includes(q);
        const numberMatch = c.phoneNumber.toLowerCase().includes(q);
        if (!nameMatch && !numberMatch) return false;
      }
      return true;
    });
  }, [calls, activeTab, searchQuery, findContact]);

  const handleStartCall = async (phoneNumber: string, kind: 'voice' | 'video' = 'voice') => {
    await callManager.startCall(phoneNumber, kind);
  };

  const formatCallDate = (isoStr: string) => {
    try {
      const d = new Date(isoStr);
      const now = new Date();
      const isToday = d.toDateString() === now.toDateString();
      const timeStr = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      if (isToday) return `Today, ${timeStr}`;
      const yesterday = new Date(now);
      yesterday.setDate(yesterday.getDate() - 1);
      if (d.toDateString() === yesterday.toDateString()) {
        return `Yesterday, ${timeStr}`;
      }
      return `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${timeStr}`;
    } catch {
      return '';
    }
  };

  const formatDuration = (seconds: number) => {
    if (seconds <= 0) return '';
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    if (mins > 0) return `Duration: ${mins}m ${secs}s`;
    return `Duration: ${secs}s`;
  };

  // Theme tokens
  const accentColor = isDark ? '#E58B6D' : '#D97757';
  const surfaceColor = isDark ? '#1A1B20' : '#FFFFFF';
  const borderColor = isDark ? '#292A30' : '#E8E6E0';
  const missedRed = isDark ? '#F87171' : '#DC2626';
  const incomingGreen = isDark ? '#34D399' : '#059669';
  const bgScreenColor = isDark ? '#101114' : '#F6F5F1';

  return (
    <Screen edges={['top', 'left', 'right']} backgroundColor={bgScreenColor} style={styles.container}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

      {/* Header: Voxora Logo + Wordmark (NO top right call icon per Stitch Screen 14) */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <View style={[styles.brandIconBox, { backgroundColor: surfaceColor, borderColor }]}>
            <VoxoraBrandWave size={16} color={accentColor} />
          </View>
          <View style={styles.brandTitleRow}>
            <AppText variant="headline" weight="bold" color="text" style={styles.brandTitle}>
              Voxora
            </AppText>
            <View style={[styles.brandDot, { backgroundColor: accentColor }]} />
          </View>
        </View>
      </View>

      {/* Main Heading Area */}
      <View style={styles.headingArea}>
        <AppText variant="title" weight="bold" color="text" style={styles.pageTitle}>
          Calls
        </AppText>
        <AppText variant="bodySm" color="secondary" style={styles.pageSubtitle}>
          Your connections, all in one place.
        </AppText>

        {/* Search Input */}
        <View style={[styles.searchBox, { backgroundColor: surfaceColor, borderColor }]}>
          <Ionicons name="search" size={16} color={colors.secondary} style={{ marginRight: 8 }} />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search by name or number..."
            placeholderTextColor={colors.secondary}
            style={[styles.searchInput, { color: colors.text }]}
          />
          {searchQuery ? (
            <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Ionicons name="close-circle" size={16} color={colors.secondary} />
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      {/* Call Filter Tabs with active terracotta underline indicator */}
      <View style={[styles.tabsBar, { borderBottomColor: borderColor }]}>
        {(['all', 'missed', 'incoming', 'outgoing'] as FilterTab[]).map((tab) => {
          const isActive = activeTab === tab;
          return (
            <TouchableOpacity
              key={tab}
              activeOpacity={0.7}
              onPress={() => setActiveTab(tab)}
              style={styles.tabBtn}
            >
              <AppText
                variant="bodySm"
                weight={isActive ? 'semibold' : 'medium'}
                style={[
                  styles.tabLabel,
                  { color: isActive ? accentColor : colors.secondary },
                ]}
              >
                {tab.charAt(0).toUpperCase() + tab.slice(1)}
              </AppText>
              {isActive ? (
                <View style={[styles.tabUnderline, { backgroundColor: accentColor }]} />
              ) : (
                <View style={styles.tabUnderlinePlaceholder} />
              )}
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Calls List */}
      <FlatList
        data={filteredCalls}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <View style={[styles.emptyIconBox, { backgroundColor: surfaceColor, borderColor }]}>
              <VoxoraBrandWave size={24} color={accentColor} />
            </View>
            <AppText variant="subhead" weight="semibold" color="text" style={{ marginTop: 14 }}>
              No calls found
            </AppText>
            <AppText variant="caption" color="secondary" align="center" style={{ marginTop: 6, maxWidth: 240, lineHeight: 18 }}>
              No call history matching your query or selected filter.
            </AppText>
          </View>
        }
        renderItem={({ item }) => {
          const contact = findContact(item.phoneNumber);
          const name = contact?.name || item.phoneNumber;
          const isMissed = item.outcome === 'missed';
          const isIncoming = item.direction === 'incoming';
          const durationStr = formatDuration(item.duration);
          const timeStr = formatCallDate(item.startedAt);

          const isVideo = item.kind === 'video';
          let typeLabel = isIncoming
            ? (isVideo ? 'Incoming · Video' : 'Incoming · Voice')
            : (isVideo ? 'Outgoing · Video' : 'Outgoing · Voice');
          if (isMissed) typeLabel = isVideo ? 'Missed video call' : 'Missed voice call';

          return (
            <View style={styles.callRow}>
              {/* Left: Real Avatar */}
              <View style={styles.avatarWrap}>
                <Avatar
                  name={name}
                  imageUri={contact?.avatarUri}
                  avatarKind={contact?.avatarKind}
                  avatarValue={contact?.avatarValue}
                  size={48}
                />
              </View>

              {/* Middle: Name & Status */}
              <View style={styles.callInfo}>
                <AppText
                  variant="body"
                  weight="semibold"
                  style={[
                    styles.callerName,
                    { color: isMissed ? missedRed : colors.text },
                  ]}
                  numberOfLines={1}
                >
                  {name}
                </AppText>

                <View style={styles.statusRow}>
                  {/* Direction Arrow */}
                  {isMissed ? (
                    <Ionicons name="arrow-down" size={13} color={missedRed} style={styles.arrowIcon} />
                  ) : isIncoming ? (
                    <Ionicons name="arrow-down" size={13} color={incomingGreen} style={styles.arrowIcon} />
                  ) : (
                    <Ionicons name="arrow-up" size={13} color={colors.secondary} style={styles.arrowIcon} />
                  )}

                  <AppText
                    variant="caption"
                    weight={isMissed ? 'medium' : 'regular'}
                    style={{ color: isMissed ? missedRed : colors.secondary }}
                    numberOfLines={1}
                  >
                    {typeLabel} • {timeStr}
                  </AppText>
                </View>

                {/* Duration or Unanswered */}
                <AppText variant="caption" color="secondary" style={styles.subtext}>
                  {isMissed ? 'Unanswered' : durationStr || 'Completed'}
                </AppText>
              </View>

              {/* Right: Circular Call Back Button */}
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => handleStartCall(item.phoneNumber, isVideo ? 'video' : 'voice')}
                style={[styles.callBackBtn, { backgroundColor: surfaceColor, borderColor }]}
                accessibilityLabel={`Call back ${name}`}
              >
                <Ionicons name={isVideo ? 'videocam' : 'call'} size={16} color={accentColor} />
              </TouchableOpacity>
            </View>
          );
        }}
        ListFooterComponent={
          filteredCalls.length > 0 ? (
            <View style={styles.footerNote}>
              <Ionicons name="lock-closed" size={12} color={accentColor} style={{ marginRight: 6 }} />
              <AppText variant="caption" weight="medium" color="secondary" style={{ fontSize: 11 }}>
                Calls are protected with WebRTC end-to-end encryption
              </AppText>
            </View>
          ) : undefined
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 24,
    paddingTop: 10,
    paddingBottom: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  brandIconBox: {
    width: 32,
    height: 32,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTitleRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
  },
  brandTitle: {
    fontSize: 20,
    letterSpacing: -0.3,
  },
  brandDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  headingArea: {
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 12,
  },
  pageTitle: {
    fontSize: 26,
    letterSpacing: -0.4,
  },
  pageSubtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 12,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    padding: 0,
  },
  tabsBar: {
    flexDirection: 'row',
    paddingHorizontal: 24,
    borderBottomWidth: 1,
    gap: 24,
  },
  tabBtn: {
    paddingVertical: 10,
    position: 'relative',
    alignItems: 'center',
  },
  tabLabel: {
    fontSize: 14,
  },
  tabUnderline: {
    position: 'absolute',
    bottom: -1,
    height: 2.5,
    width: '100%',
    borderRadius: 2,
  },
  tabUnderlinePlaceholder: {
    position: 'absolute',
    bottom: -1,
    height: 2.5,
    width: '100%',
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 36,
  },
  callRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 16,
  },
  avatarWrap: {
    marginRight: 14,
  },
  callInfo: {
    flex: 1,
    justifyContent: 'center',
  },
  callerName: {
    fontSize: 15,
    marginBottom: 2,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  arrowIcon: {
    transform: [{ rotate: '45deg' }],
  },
  subtext: {
    fontSize: 11,
    marginTop: 2,
  },
  callBackBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 12,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 56,
    paddingHorizontal: 32,
  },
  emptyIconBox: {
    width: 60,
    height: 60,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerNote: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 24,
    paddingHorizontal: 20,
  },
});
