import React, { useEffect, useState } from 'react';
import { View, StyleSheet, TouchableOpacity, FlatList, Alert } from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Screen, Header, AppText } from '../../src/components';
import { useTheme } from '../../src/theme';
import { callsRepository } from '../../src/database/repositories/callsRepository';
import { contactsRepository } from '../../src/database/repositories/contactsRepository';
import { callManager } from '../../src/services/calling/callManager';
import { CallRecord } from '../../src/services/calling/types';

export default function CallDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors, isDark } = useTheme();
  const [call, setCall] = useState<CallRecord | null>(null);
  const [history, setHistory] = useState<CallRecord[]>([]);
  const [contactName, setContactName] = useState<string>('');

  useEffect(() => {
    async function load() {
      if (!id) return;
      const all = await callsRepository.getCalls();
      const current = all.find((c) => c.id === id);
      if (current) {
        setCall(current);
        const contact = await contactsRepository.getContactByNumber(current.phoneNumber);
        setContactName(contact?.name || current.phoneNumber);
        const contactCalls = await callsRepository.getCallsForContact(current.phoneNumber);
        setHistory(contactCalls);
      }
    }
    load();
  }, [id]);

  const handleCallBack = async () => {
    if (!call) return;
    await callManager.startCall(call.phoneNumber, 'voice');
  };

  const handleVideoCall = async () => {
    if (!call) return;
    await callManager.startCall(call.phoneNumber, 'video');
  };

  const handleMessage = () => {
    if (!call) return;
    router.push({
      pathname: '/chats/[number]',
      params: { number: call.phoneNumber },
    } as any);
  };

  const handleClearHistory = () => {
    if (!call) return;
    Alert.alert(
      'Clear Call History',
      `Delete all call history with ${contactName}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear',
          style: 'destructive',
          onPress: async () => {
            await callsRepository.clearHistoryForContact(call.phoneNumber);
            router.back();
          },
        },
      ]
    );
  };

  const formatDateTime = (iso: string) => {
    try {
      const d = new Date(iso);
      return `${d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })} at ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    } catch {
      return '';
    }
  };

  const formatDuration = (sec: number) => {
    if (sec <= 0) return '0s';
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    if (m > 0) return `${m}m ${s}s`;
    return `${s}s`;
  };

  if (!call) {
    return (
      <Screen edges={['top', 'left', 'right']}>
        <Header title="Call Details" showBack />
        <View style={styles.center}>
          <AppText variant="body" color="secondary">Loading...</AppText>
        </View>
      </Screen>
    );
  }

  const initials = contactName
    .split(' ')
    .map((w) => w[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']}>
      <Header
        title="Call Details"
        showBack
        rightAction={
          <TouchableOpacity onPress={handleClearHistory} style={styles.headerTrash}>
            <Ionicons name="trash-outline" size={20} color="#EF4444" />
          </TouchableOpacity>
        }
      />

      <View style={styles.container}>
        {/* Contact Profile Card */}
        <View style={[styles.profileCard, { backgroundColor: isDark ? '#1C1F26' : '#EAE8E2', borderColor: colors.border }]}>
          <View style={[styles.avatarCircle, { backgroundColor: isDark ? '#262930' : '#D6D4CE' }]}>
            <AppText variant="title" weight="bold" color="accent" style={{ fontSize: 24 }}>
              {initials}
            </AppText>
          </View>
          <AppText variant="title" weight="bold" color="text" style={{ marginTop: 12 }}>
            {contactName}
          </AppText>
          <AppText variant="caption" color="secondary" style={{ marginTop: 2 }}>
            {call.phoneNumber}
          </AppText>

          {/* Action buttons */}
          <View style={styles.actionsRow}>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={handleCallBack}
              style={[styles.actionButton, { backgroundColor: colors.accent }]}
            >
              <Ionicons name="call" size={15} color="#FFFFFF" style={{ marginRight: 5 }} />
              <AppText variant="caption" weight="semibold" style={{ color: '#FFFFFF' }}>
                Voice
              </AppText>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={handleVideoCall}
              style={[styles.actionButton, { backgroundColor: colors.accent }]}
            >
              <Ionicons name="videocam" size={15} color="#FFFFFF" style={{ marginRight: 5 }} />
              <AppText variant="caption" weight="semibold" style={{ color: '#FFFFFF' }}>
                Video
              </AppText>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={handleMessage}
              style={[styles.actionButton, { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.06)' }]}
            >
              <Ionicons name="chatbubble" size={15} color={colors.text} style={{ marginRight: 5 }} />
              <AppText variant="caption" weight="semibold" color="text">
                Message
              </AppText>
            </TouchableOpacity>
          </View>
        </View>

        {/* History with Contact */}
        <AppText variant="caption" weight="semibold" color="secondary" style={styles.sectionTitle}>
          CALL HISTORY WITH THIS CONTACT
        </AppText>

        <FlatList
          data={history}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingBottom: 24 }}
          renderItem={({ item }) => {
            const isMissed = item.outcome === 'missed';
            const isVideo = item.kind === 'video';
            const iconName = isMissed
              ? 'arrow-down-outline'
              : item.direction === 'incoming'
              ? 'arrow-down-outline'
              : 'arrow-up-outline';
            const iconColor = isMissed
              ? '#EF4444'
              : item.direction === 'incoming'
              ? '#22C55E'
              : colors.accent;

            return (
              <View style={[styles.historyRow, { borderBottomColor: isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.05)' }]}>
                <View style={[styles.historyIconCircle, { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.04)' : 'rgba(0, 0, 0, 0.04)' }]}>
                  <Ionicons name={iconName as any} size={16} color={iconColor} />
                </View>

                <View style={styles.historyDetails}>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <Ionicons
                      name={isVideo ? 'videocam-outline' : 'call-outline'}
                      size={13}
                      color={colors.secondary}
                      style={{ marginRight: 4 }}
                    />
                    <AppText variant="bodySm" weight="medium" color="text">
                      {item.direction === 'incoming' ? (isVideo ? 'Incoming video' : 'Incoming voice') : (isVideo ? 'Outgoing video' : 'Outgoing voice')}
                      {isMissed ? ' (Missed)' : ''}
                    </AppText>
                  </View>
                  <AppText variant="caption" color="secondary" style={{ marginTop: 2 }}>
                    {formatDateTime(item.startedAt)}
                  </AppText>
                </View>

                <AppText variant="caption" color="secondary" style={styles.historyDuration}>
                  {formatDuration(item.duration)}
                </AppText>
              </View>
            );
          }}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTrash: {
    padding: 8,
  },
  profileCard: {
    alignItems: 'center',
    paddingVertical: 20,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 20,
  },
  avatarCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 16,
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
  },
  sectionTitle: {
    letterSpacing: 0.8,
    marginBottom: 8,
    marginLeft: 4,
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  historyIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  historyDetails: {
    flex: 1,
  },
  historyDuration: {
    marginLeft: 8,
  },
});
