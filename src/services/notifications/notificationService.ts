import { Platform } from 'react-native';
import notifee, {
  AndroidImportance,
  AndroidStyle,
  AndroidMessagingStyleMessage,
  EventType,
  Event,
  Notification,
  AndroidCategory,
} from 'react-native-notify-kit';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import * as Crypto from 'expo-crypto';
import { DevicesApi } from '../api/devices';
import { getDatabase } from '../../database/db';
import {
  settingsRepository,
  NotificationSettings,
} from '../../database/repositories/settingsRepository';
import { blockedRepository } from '../../database/repositories/blockedRepository';
import { contactsRepository } from '../../database/repositories/contactsRepository';
import {
  messagesRepository,
  getConversationId,
} from '../../database/repositories/messagesRepository';
import { conversationsRepository } from '../../database/repositories/conversationsRepository';
import { SecureSession } from '../storage/secureSession';
import { accountScope } from '../accounts/accountScope';
import { getBaseUrl, refreshAccessToken, apiClient } from '../api/client';
import { encryptPayload } from '../crypto/messageCrypto';
import { wsClient } from '../websocket/client';
import { Message } from '../../types/message';

export const BACKGROUND_NOTIFICATION_TASK = 'VOXORA_BACKGROUND_NOTIFICATION_TASK';

export const NOTIFICATION_SMALL_ICON = 'ic_notification';
export const NOTIFICATION_ACCENT_COLOR = '#D97757';
export const NOTIFICATION_LARGE_ICON = 'icon';

export interface HeadlessReplyTiming {
  headlessStartMs: number;
  dbOpenMs: number;
  tokenRefreshMs: number;
  wsConnectMs: number;
  messageAcceptedMs: number;
  totalMs: number;
}

class NotificationService {
  private isInitialized = false;
  private tokenSubscription: { remove: () => void } | null = null;
  private foregroundEventSubscription: (() => void) | null = null;
  private navigationRouter: any = null;

  /**
   * Registers headless background notification event listener.
   * MUST be called at the root evaluation scope (in index.ts) before UI renders.
   */
  public registerBackgroundHandler(): void {
    if (Platform.OS === 'web') return;

    notifee.onBackgroundEvent(async ({ type, detail }) => {
      await this.handleEvent(type, detail, true);
    });
  }

  /**
   * Initializes notification channels, push token listeners, tap handlers, and background tasks.
   */
  public async initNotifications(router?: any): Promise<() => void> {
    if (router) {
      this.navigationRouter = router;
    }

    if (Platform.OS === 'web') {
      return () => {};
    }

    if (this.isInitialized) {
      return () => {};
    }
    this.isInitialized = true;

    // 1. Setup Android channels
    await this.initChannels();

    // 2. Setup foreground response listener
    this.setupForegroundListener();

    // 3. Setup FCM token refresh listener
    this.setupTokenRefreshListener();

    // 4. Register / refresh device push token with backend
    try {
      await this.registerForPushNotifications();
      await DevicesApi.syncPendingPushToken();
    } catch {
      // Handled silently
    }

    // 5. Register background task with TaskManager for FCM wake-ups
    try {
      const isRegistered = await TaskManager.isTaskRegisteredAsync(BACKGROUND_NOTIFICATION_TASK);
      if (!isRegistered) {
        await Notifications.registerTaskAsync(BACKGROUND_NOTIFICATION_TASK);
      }
    } catch {
      // Handled silently
    }

    // 6. Check if app was opened from cold start by tapping a notification
    await this.checkInitialNotification();

    return () => {
      this.cleanup();
    };
  }

  /**
   * Creates Android Notification Channels for Messages and Calls.
   */
  public async initChannels(): Promise<void> {
    if (Platform.OS !== 'android') return;

    try {
      await notifee.createChannel({
        id: 'messages',
        name: 'Messages',
        importance: AndroidImportance.HIGH,
        sound: 'voxora_notification',
        vibration: true,
        lights: true,
        lightColor: '#D97757',
      });

      await notifee.createChannel({
        id: 'messages_v2',
        name: 'Messages',
        importance: AndroidImportance.HIGH,
        sound: 'voxora_notification',
        vibration: true,
        lights: true,
        lightColor: '#D97757',
      });

      await notifee.createChannel({
        id: 'calls',
        name: 'Calls',
        importance: AndroidImportance.HIGH,
        sound: 'default',
        vibration: true,
        vibrationPattern: [0, 1000, 800, 1000, 800, 1000],
        lights: true,
        lightColor: '#D97757',
      });
    } catch {
      // Handled silently
    }
  }

  /**
   * Retrieves or creates a versioned channel for Messages respecting Sound and Vibration toggles.
   * On Android 8+, sound and vibration cannot be modified on existing channel IDs,
   * so channel versioning (messages_s1/0_v1/0) is required for settings to take immediate effect.
   */
  public async getOrCreateMessageChannel(sound: boolean, vibrate: boolean): Promise<string> {
    if (Platform.OS !== 'android') return 'messages_v2';

    const channelId = `messages_v2_s${sound ? '1' : '0'}_v${vibrate ? '1' : '0'}`;
    const name = sound
      ? vibrate
        ? 'Messages (Sound & Vibrate)'
        : 'Messages (Sound Only)'
      : vibrate
      ? 'Messages (Vibrate Only)'
      : 'Messages (Silent)';

    try {
      await notifee.createChannel({
        id: channelId,
        name,
        importance: sound ? AndroidImportance.HIGH : (vibrate ? AndroidImportance.DEFAULT : AndroidImportance.LOW),
        vibration: vibrate,
        sound: sound ? 'voxora_notification' : undefined,
        lights: true,
        lightColor: '#D97757',
      });
    } catch {
      // Handled silently
    }

    return channelId;
  }

  /**
   * Requests notification permissions and registers the FCM device push token with the backend.
   */
  public async registerForPushNotifications(): Promise<string | null> {
    if (Platform.OS === 'web') return null;

    try {
      await this.initChannels();

      const { status: existingStatus } = await Notifications.getPermissionsAsync();
      let finalStatus = existingStatus;

      if (existingStatus !== 'granted') {
        const { status } = await Notifications.requestPermissionsAsync();
        finalStatus = status;
      }

      if (finalStatus !== 'granted') {
        console.warn('[NotificationService] Notification permission not granted:', finalStatus);
        return null;
      }

      const tokenData = await Notifications.getDevicePushTokenAsync();
      const token = tokenData?.data;

      if (token) {
        await DevicesApi.updatePushToken(token);
        return token;
      }
      return null;
    } catch (err) {
      console.error('[NotificationService] Failed to register push token:', err);
      return null;
    }
  }

  /**
   * Listens for FCM push token refresh events and syncs the new token to backend.
   */
  private setupTokenRefreshListener() {
    try {
      this.tokenSubscription = Notifications.addPushTokenListener(async (tokenData) => {
        if (tokenData?.data) {
          try {
            await DevicesApi.updatePushToken(tokenData.data);
          } catch {
            // DevicesApi stores it in SecureSession for pending retry
          }
        }
      });
    } catch {
      // Handled silently
    }
  }

  /**
   * Listens for user interactions on notifications while the app is in the foreground.
   */
  private setupForegroundListener() {
    try {
      this.foregroundEventSubscription = notifee.onForegroundEvent(({ type, detail }) => {
        this.handleEvent(type, detail, false);
      });
    } catch {
      // Handled silently
    }
  }

  /**
   * Checks if app was launched from a notification press on a cold start.
   */
  private async checkInitialNotification() {
    try {
      const initial = await notifee.getInitialNotification();
      if (initial?.notification) {
        this.handleNotificationTap(initial.notification);
      }
    } catch {
      // Handled silently
    }
  }

  /**
   * Handles user tapping on a notification to open the conversation.
   * Resolves against the active account; ignores taps from another account.
   */
  private async handleNotificationTap(notification: Notification) {
    let activeScope = accountScope.getActiveScope();
    if (!activeScope) {
      const session = await SecureSession.getSession();
      if (session) {
        const scope = accountScope.getScopeForNumber(session.number);
        accountScope.setActiveScope(scope);
        activeScope = accountScope.getActiveScope();
      }
    }
    if (!activeScope) {
      console.log('[NotificationService] Tap ignored: no active account session');
      return;
    }
    const notifAccountId = notification?.data?.accountId;
    if (notifAccountId && notifAccountId !== activeScope.accountId) {
      console.log('[NotificationService] Tap ignored: notification belongs to different account');
      return;
    }

    const notifType = notification?.data?.type;
    if (notifType === 'incoming_call' && this.navigationRouter) {
      try {
        this.navigationRouter.push('/calls/incoming');
      } catch {}
      return;
    }

    if (notifType === 'missed_call' && this.navigationRouter) {
      try {
        const callId = notification?.data?.callId;
        if (callId) {
          this.navigationRouter.push({
            pathname: '/calls/[id]',
            params: { id: String(callId) },
          });
        }
      } catch {}
      return;
    }

    const phoneNumber = notification?.data?.phoneNumber;

    if (phoneNumber && this.navigationRouter) {
      try {
        this.navigationRouter.push({
          pathname: '/chats/[number]',
          params: { number: String(phoneNumber), fromNotification: '1' },
        });
      } catch {
        // Fallback
      }
    }
  }

  /**
   * Centralized event handler for both foreground and background notification interactions.
   */
  public async handleEvent(type: EventType, detail: any, isHeadless: boolean): Promise<void> {
    let activeScope = accountScope.getActiveScope();
    if (!activeScope) {
      const session = await SecureSession.getSession();
      if (session) {
        const scope = accountScope.getScopeForNumber(session.number);
        accountScope.setActiveScope(scope);
        activeScope = accountScope.getActiveScope();
      }
    }
    if (!activeScope) {
      console.log('[NotificationService] Event ignored: no active account session');
      return;
    }
    const notifAccountId = detail?.notification?.data?.accountId;
    if (notifAccountId && notifAccountId !== activeScope.accountId) {
      console.log('[NotificationService] Event ignored: notification belongs to different account');
      return;
    }

    const pressActionId = detail?.pressAction?.id;
    const notificationId = detail?.notification?.id;
    const conversationId = detail?.notification?.data?.conversationId;
    const phoneNumber = detail?.notification?.data?.phoneNumber;

    if (type === EventType.PRESS) {
      // User tapped the notification itself
      if (detail?.notification) {
        await this.handleNotificationTap(detail.notification);
      }
      if (notificationId) {
        await notifee.cancelNotification(notificationId);
      }
      return;
    }

    if (type === EventType.ACTION_PRESS) {
      if (pressActionId === 'end_call') {
        const { callManager } = await import('../calling/callManager');
        await callManager.endCall();
        return;
      }

      if (pressActionId === 'decline_call') {
        const notifCallId = detail?.notification?.data?.callId;
        if (notifCallId) {
          try {
            await apiClient(`/v1/calls/${notifCallId}/end`, {
              method: 'POST',
              body: JSON.stringify({ reason: 'declined' }),
              headers: { 'Content-Type': 'application/json' },
            });
          } catch {}
          try {
            const { signalingClient } = await import('../calling/signalingClient');
            signalingClient.sendDecline(String(notifCallId));
          } catch {}
        }
        const { callManager } = await import('../calling/callManager');
        await callManager.declineCall(notifCallId ? String(notifCallId) : undefined);
        if (notificationId) {
          try { await notifee.cancelNotification(notificationId); } catch {}
        }
        return;
      }

      if (pressActionId === 'accept_call') {
        const notifCallId = detail?.notification?.data?.callId;
        const { callManager } = await import('../calling/callManager');
        if (callManager.getActiveCall()) {
          await callManager.acceptCall();
        } else if (notifCallId) {
          callManager.setPendingAnswer(String(notifCallId));
        }
        if (notificationId) {
          try { await notifee.cancelNotification(notificationId); } catch {}
        }
        return;
      }

      if (pressActionId === 'call_back') {
        if (phoneNumber) {
          const { callManager } = await import('../calling/callManager');
          await callManager.startCall(phoneNumber, 'voice');
        }
        if (notificationId) {
          try { await notifee.cancelNotification(notificationId); } catch {}
        }
        return;
      }

      if (pressActionId === 'mark_as_read') {
        // Mark as read action: dismiss notification and mark read locally and on server
        if (notificationId) {
          try { await notifee.cancelNotification(notificationId); } catch {}
        }
        if (conversationId) {
          try { await notifee.cancelNotification(`conv-${conversationId}`); } catch {}
          await conversationsRepository.markAsRead(conversationId);

          try {
            const db = await getDatabase();
            const rows = await db.getAllAsync<{ id: string }>(
              `SELECT id FROM messages WHERE conversationId = ? AND senderNumber != 'me' AND status != 'read'`,
              conversationId
            );
            await db.runAsync(
              `UPDATE messages SET status = 'read' WHERE conversationId = ? AND senderNumber != 'me'`,
              conversationId
            );

            if (rows.length > 0 && phoneNumber) {
              const messageIds = rows.map((r) => r.id);
              await this.sendReadReceipts(String(phoneNumber), messageIds);
            }
          } catch {
            // Handled silently
          }
        }
      } else if (pressActionId === 'reply') {
        // Inline reply action
        const replyText = detail?.input?.trim();
        if (replyText && conversationId && phoneNumber) {
          await this.handleHeadlessReply({
            conversationId,
            recipientNumber: String(phoneNumber),
            replyText,
            notificationId,
          });
        }
      } else if (pressActionId === 'retry_failed_send') {
        // User tapped retry on a failed message
        if (phoneNumber && this.navigationRouter) {
          try {
            this.navigationRouter.push({
              pathname: '/chats/[number]',
              params: { number: String(phoneNumber) },
            });
          } catch {
            // Handled
          }
        }
      }
    }
  }

  /**
   * Displays a local WhatsApp-style MessagingStyle notification for an incoming message.
   * Respects preview modes, contact avatar, blocked list, and suppresses if chat is active.
   */
  public async showIncomingMessageNotification(params: {
    conversationId: string;
    senderNumber: string;
    body: string;
    messageType?: string;
  }): Promise<void> {
    const { conversationId, senderNumber, body, messageType } = params;

    // 1. Suppress notification if user is currently inside the active chat with this conversation
    try {
      const { wsTransport } = await import('../messaging/wsTransport');
      if (wsTransport.isConversationActive(conversationId, senderNumber)) {
        return;
      }
    } catch {
      // Ignored
    }

    // 2. Check if sender is blocked (blocked contacts get no notification)
    const isBlocked = await blockedRepository.isBlocked(senderNumber);
    if (isBlocked) {
      return;
    }

    // 3. Check user Notification Settings
    const settings = await settingsRepository.getNotificationSettings();
    if (!settings.enabled) {
      return;
    }

    // 4. Resolve sender contact name & avatar
    const contact = await contactsRepository.getContactByNumber(senderNumber);
    const senderName = contact?.name || senderNumber;
    const avatarUri = contact?.avatarUri || undefined;

    // Clean any leading emojis so notification is pristine and professional
    const cleanBody = (body || '')
      .replace(/^📷\s*/, '')
      .replace(/^📄\s*/, '')
      .replace(/^🎤\s*/, '')
      .trim();

    const isImage = messageType === 'image' || cleanBody.startsWith('Photo') || body?.startsWith('📷');
    const isDoc = messageType === 'document' || (!isImage && messageType === 'media') || cleanBody.startsWith('Document') || body?.startsWith('📄');
    const isVoice = messageType === 'voice' || cleanBody.toLowerCase().includes('voice message') || body?.startsWith('🎤');

    let defaultLabel = cleanBody && cleanBody.length > 0 ? cleanBody : 'New message';
    if (isVoice) {
      defaultLabel = cleanBody && cleanBody.toLowerCase().includes('voice message') ? cleanBody : 'Voice message';
    } else if (isImage) {
      defaultLabel = cleanBody && cleanBody !== 'Photo' ? (cleanBody.startsWith('Photo:') ? cleanBody : `Photo: ${cleanBody}`) : 'Photo';
    } else if (isDoc) {
      defaultLabel = cleanBody && cleanBody !== 'Document' ? (cleanBody.startsWith('Document:') ? cleanBody : `Document: ${cleanBody}`) : 'Document';
    }

    let displayText = defaultLabel;

    if (settings.previewMode === 'hide_all') {
      displayText = 'New message';
    } else if (settings.previewMode === 'sender_only') {
      displayText = isVoice ? 'Voice message' : isImage ? 'Photo' : isDoc ? 'Document' : 'Message';
    } else {
      displayText = defaultLabel;
    }

    const person: { name: string; icon?: string } = { name: senderName };
    if (avatarUri && typeof avatarUri === 'string' && avatarUri.trim().length > 0) {
      person.icon = avatarUri;
    }

    const messagesFormatted: AndroidMessagingStyleMessage[] = [
      {
        text: displayText,
        timestamp: Date.now(),
        person,
      },
    ];

    let displayTitle = senderName;
    if (settings.previewMode === 'hide_all') {
      displayTitle = 'Voxora';
    }

    const notificationId = `conv-${conversationId}`;
    // Cancel previous notification so historical messages don't accumulate in the tray
    try {
      await notifee.cancelNotification(notificationId);
    } catch {}

    const channelId = await this.getOrCreateMessageChannel(settings.sound, settings.vibrate);

    const notificationPayload: any = {
      id: notificationId,
      title: displayTitle,
      body: displayText,
      android: {
        channelId,
        sound: settings.sound ? 'voxora_notification' : undefined,
        smallIcon: NOTIFICATION_SMALL_ICON,
        color: NOTIFICATION_ACCENT_COLOR,
        pressAction: {
          id: 'default',
        },
        style: {
          type: AndroidStyle.MESSAGING,
          person: {
            name: 'Me',
          },
          messages: messagesFormatted,
        },
        actions: [
          {
            title: 'Reply',
            pressAction: {
              id: 'reply',
            },
            input: {
              allowFreeFormInput: true,
              placeholder: 'Reply...',
            },
          },
          {
            title: 'Mark as read',
            pressAction: {
              id: 'mark_as_read',
            },
          },
        ],
      },
      data: {
        conversationId,
        phoneNumber: senderNumber,
        accountId: accountScope.getActiveScope()?.accountId || '',
      },
    };

    await notifee.displayNotification(notificationPayload);
  }

  /**
   * Dismisses active notifications for a specific conversation when opened.
   */
  public async clearConversationNotifications(conversationId: string): Promise<void> {
    if (Platform.OS === 'web') return;
    try {
      await notifee.cancelNotification(`conv-${conversationId}`);
    } catch {
      // Handled silently
    }
  }

  /**
   * Cancels all notifications on the device (used when clearing messages or logging out).
   */
  public async cancelAllNotifications(): Promise<void> {
    if (Platform.OS === 'web') return;
    try {
      await notifee.cancelAllNotifications();
    } catch {
      // Handled silently
    }
  }

  /**
   * Sends message.read receipts either via active wsClient or dedicated background WebSocket.
   */
  public async sendReadReceipts(senderNumber: string, messageIds: string[]): Promise<void> {
    if (messageIds.length === 0) return;

    // Check user Privacy Settings: if readReceipts is disabled, do not transmit message.read
    const privacy = await settingsRepository.getPrivacySettings();
    if (!privacy.readReceipts) return;

    if (wsClient.isAuthenticated()) {
      for (const id of messageIds) {
        wsClient.send({
          type: 'message.read',
          messageId: id,
          from: senderNumber,
        });
      }
      return;
    }

    let token = await SecureSession.getAccessToken();
    if (!token) {
      try {
        token = await refreshAccessToken();
      } catch {}
    }
    if (!token) return;

    const baseUrl = getBaseUrl();
    const wsUrl = baseUrl.replace(/^http/, 'ws') + '/v1/ws';

    return new Promise<void>((resolve) => {
      let isDone = false;
      let socket: WebSocket | null = null;
      const timer = setTimeout(() => {
        if (!isDone) {
          isDone = true;
          try { socket?.close(); } catch {}
          resolve();
        }
      }, 5000);

      try {
        socket = new WebSocket(wsUrl);
        socket.onopen = () => {
          socket?.send(
            JSON.stringify({
              type: 'connection.authenticate',
              accessToken: token,
            })
          );
        };
        socket.onmessage = async (event) => {
          try {
            const data = JSON.parse(event.data);
            if (data.type === 'connection.authenticated') {
              for (const id of messageIds) {
                socket?.send(
                  JSON.stringify({
                    type: 'message.read',
                    messageId: id,
                    from: senderNumber,
                  })
                );
              }
              setTimeout(() => {
                if (!isDone) {
                  clearTimeout(timer);
                  isDone = true;
                  try { socket?.close(); } catch {}
                  resolve();
                }
              }, 300);
            }
          } catch {
            if (!isDone) {
              clearTimeout(timer);
              isDone = true;
              resolve();
            }
          }
        };
        socket.onerror = () => {
          if (!isDone) {
            clearTimeout(timer);
            isDone = true;
            resolve();
          }
        };
        socket.onclose = () => {
          if (!isDone) {
            clearTimeout(timer);
            isDone = true;
            resolve();
          }
        };
      } catch {
        clearTimeout(timer);
        resolve();
      }
    });
  }

  /**
   * Handles inline text reply from killed or background state with strict timing measurements and 15s timeout.
   */
  public async handleHeadlessReply(params: {
    conversationId: string;
    recipientNumber: string;
    replyText: string;
    notificationId?: string;
  }): Promise<void> {
    const { conversationId, recipientNumber, replyText, notificationId } = params;
    const startTime = Date.now();
    const timing: HeadlessReplyTiming = {
      headlessStartMs: 0,
      dbOpenMs: 0,
      tokenRefreshMs: 0,
      wsConnectMs: 0,
      messageAcceptedMs: 0,
      totalMs: 0,
    };

    timing.headlessStartMs = Date.now() - startTime;
    const messageId = Crypto.randomUUID();
    const nowIso = new Date().toISOString();

    // Stage 1: DB Open & Save as Pending
    let db: any = null;
    try {
      const t0 = Date.now();
      db = await getDatabase();
      timing.dbOpenMs = Date.now() - t0;

      await db.runAsync(
        `INSERT INTO messages (id, conversationId, senderNumber, body, type, status, createdAt)
         VALUES (?, ?, 'me', ?, 'text', 'pending', ?)`,
        messageId,
        conversationId,
        replyText,
        nowIso
      );

      await db.runAsync(
        `INSERT OR REPLACE INTO pending_messages (messageId, conversationId, recipientNumber, body, createdAt, retryCount)
         VALUES (?, ?, ?, ?, ?, 0)`,
        messageId,
        conversationId,
        recipientNumber,
        replyText,
        nowIso
      );

      await db.runAsync(
        `UPDATE conversations SET lastMessage = ?, lastMessageTime = ?, rawTimestamp = ?, deliveryStatus = 'pending', isOutgoing = 1
         WHERE id = ?`,
        replyText,
        'Just now',
        Date.now(),
        conversationId
      );
    } catch {
      // If DB fails, cannot proceed
      return;
    }

    // Stage 2: Token retrieval / refresh
    let token: string | null = null;
    try {
      const t0 = Date.now();
      token = await SecureSession.getAccessToken();
      if (!token) {
        token = await refreshAccessToken();
      }
      timing.tokenRefreshMs = Date.now() - t0;
    } catch {
      // Handled below
    }

    if (!token) {
      await this.markHeadlessReplyFailed(messageId, conversationId, recipientNumber, notificationId);
      timing.totalMs = Date.now() - startTime;
      return;
    }

    // Stage 3 & 4: Dedicated WebSocket connect & message.accepted with hard 15s timeout
    const timeoutLimitMs = 15000;
    const baseUrl = getBaseUrl();
    const wsUrl = baseUrl.replace(/^http/, 'ws') + '/v1/ws';

    try {
      await new Promise<void>((resolve, reject) => {
        let isDone = false;
        let socket: WebSocket | null = null;

        const timer = setTimeout(() => {
          if (isDone) return;
          isDone = true;
          if (socket) {
            try { socket.close(); } catch {}
          }
          reject(new Error('Killed-state reply timed out (exceeded 15s limit)'));
        }, timeoutLimitMs);

        try {
          const wsStart = Date.now();
          socket = new WebSocket(wsUrl);

          socket.onopen = () => {
            socket?.send(
              JSON.stringify({
                type: 'connection.authenticate',
                accessToken: token,
              })
            );
          };

          socket.onmessage = async (event) => {
            try {
              const data = JSON.parse(event.data);
              if (data.type === 'connection.authenticated') {
                timing.wsConnectMs = Date.now() - wsStart;

                // Send message.read receipts for unread incoming messages so sender gets blue ticks
                try {
                  const unreadRows = (await db.getAllAsync(
                    `SELECT id FROM messages WHERE conversationId = ? AND senderNumber != 'me' AND status != 'read'`,
                    conversationId
                  )) as { id: string }[];
                  for (const r of unreadRows) {
                    socket?.send(
                      JSON.stringify({
                        type: 'message.read',
                        messageId: r.id,
                        from: recipientNumber,
                      })
                    );
                  }
                  await db.runAsync(
                    `UPDATE messages SET status = 'read' WHERE conversationId = ? AND senderNumber != 'me'`,
                    conversationId
                  );
                  await conversationsRepository.markAsRead(conversationId);
                } catch {
                  // Silently handled
                }

                const ciphertext = await encryptPayload({ text: replyText, type: 'text' });
                const sendStart = Date.now();

                socket?.send(
                  JSON.stringify({
                    type: 'message.send',
                    messageId,
                    to: recipientNumber,
                    ciphertext,
                  })
                );

                (socket as any)._sendStart = sendStart;
              } else if (data.type === 'message.accepted' && data.messageId === messageId) {
                const sendStart = (socket as any)._sendStart || Date.now();
                timing.messageAcceptedMs = Date.now() - sendStart;
                clearTimeout(timer);
                isDone = true;
                try { socket?.close(); } catch {}
                resolve();
              }
            } catch (e) {
              // Handled
            }
          };

          socket.onerror = (err) => {
            if (!isDone) {
              clearTimeout(timer);
              isDone = true;
              reject(err);
            }
          };

          socket.onclose = () => {
            if (!isDone) {
              clearTimeout(timer);
              isDone = true;
              reject(new Error('WebSocket closed before message.accepted'));
            }
          };
        } catch (err) {
          clearTimeout(timer);
          isDone = true;
          reject(err);
        }
      });

      // Succeeded!
      timing.totalMs = Date.now() - startTime;

      // Update SQLite status to 'sent'
      await db.runAsync('UPDATE messages SET status = ? WHERE id = ?', 'sent', messageId);
      await db.runAsync('DELETE FROM pending_messages WHERE messageId = ?', messageId);
      await db.runAsync('UPDATE conversations SET deliveryStatus = ? WHERE id = ?', 'sent', conversationId);

      // Update the notification in-place to show the sent reply in the MessagingStyle thread
      await this.showIncomingMessageNotification({
        conversationId,
        senderNumber: recipientNumber,
        body: replyText,
      });
    } catch {
      // Failed or timed out
      timing.totalMs = Date.now() - startTime;

      await this.markHeadlessReplyFailed(messageId, conversationId, recipientNumber, notificationId);
    }
  }

  /**
   * Marks a failed headless reply in SQLite and updates notification to show "Couldn't send. Tap to retry".
   */
  private async markHeadlessReplyFailed(
    messageId: string,
    conversationId: string,
    recipientNumber: string,
    notificationId?: string
  ): Promise<void> {
    try {
      const db = await getDatabase();
      await db.runAsync('UPDATE messages SET status = ? WHERE id = ?', 'failed', messageId);
      await db.runAsync('UPDATE conversations SET deliveryStatus = ? WHERE id = ?', 'failed', conversationId);

      const contact = await contactsRepository.getContactByNumber(recipientNumber);
      const displayName = contact?.name || recipientNumber;

      await notifee.displayNotification({
        id: notificationId || `conv-${conversationId}`,
        title: displayName,
        body: "Couldn't send. Tap to retry",
        android: {
          channelId: 'messages_v2',
          smallIcon: NOTIFICATION_SMALL_ICON,
          color: NOTIFICATION_ACCENT_COLOR,
          pressAction: {
            id: 'default',
          },
          actions: [
            {
              title: 'Retry',
              pressAction: {
                id: 'retry_failed_send',
              },
            },
          ],
        },
        data: {
          conversationId,
          phoneNumber: recipientNumber,
        },
      });
    } catch {
      // Handled silently
    }
  }

  /**
   * Displays a Missed Call notification on the high-importance 'calls' channel.
   * Tapping opens Call Details (/calls/[id]). Respects preview mode and blocked contacts.
   */
  public async showMissedCallNotification(params: {
    callId: string;
    callerNumber: string;
    kind: 'voice' | 'video';
  }): Promise<void> {
    const { callId, callerNumber, kind } = params;
    if (!callerNumber) return;

    // 1. Blocked callers never generate notifications
    const isBlocked = await blockedRepository.isBlocked(callerNumber);
    if (isBlocked) return;

    // 2. Notification settings check
    const settings = await settingsRepository.getNotificationSettings();
    if (!settings.enabled) return;

    const contact = await contactsRepository.getContactByNumber(callerNumber);
    const callerName = contact?.name || callerNumber;
    const isVideo = kind === 'video';

    let displayTitle = callerName;
    let displayBody = isVideo ? 'Missed video call' : 'Missed voice call';

    if (settings.previewMode === 'hide_all') {
      displayTitle = 'Voxora';
      displayBody = 'Missed call';
    } else if (settings.previewMode === 'sender_only') {
      displayTitle = callerName;
      displayBody = 'Missed call';
    }

    try {
      await notifee.displayNotification({
        id: `missed_call_${callId}`,
        title: displayTitle,
        body: displayBody,
        android: {
          channelId: 'calls',
          importance: AndroidImportance.HIGH,
          smallIcon: NOTIFICATION_SMALL_ICON,
          color: NOTIFICATION_ACCENT_COLOR,
          largeIcon: NOTIFICATION_LARGE_ICON,
          pressAction: {
            id: 'default',
          },
        },
        data: {
          type: 'missed_call',
          callId,
          phoneNumber: callerNumber,
          kind,
        },
      });
    } catch (err) {
      console.warn('[NotificationService] Failed to display missed call notification:', err);
    }
  }

  /**
   * Headless background wake task.
   * Triggered when an FCM data wake push arrives in background or killed state.
   */
  public async handleBackgroundWake(payload?: any): Promise<void> {
    console.log('[NotificationService] Headless background wake triggered by FCM data push', payload);
    const session = await SecureSession.getSession();
    if (!session) {
      console.log('[NotificationService] Background wake ignored: no active/stored session');
      return;
    }

    // Handle high-priority incoming call wake push while app is closed/backgrounded
    if (payload?.type === 'incoming_call') {
      const callId = payload.callId;
      if (!callId) return;

      // 1. Deduplication: check if call is already ringing in CallManager
      try {
        const { callManager } = await import('../calling/callManager');
        const active = callManager.getActiveCall();
        if (active && active.callId === callId) {
          console.log('[NotificationService] Incoming call already ringing/active locally, skipping duplicate wake');
          return;
        }
      } catch {}

      // 2. Fetch call details fast from server via GET /v1/calls/:callId
      let callerNumber = payload.from || payload.callerNumber || '';
      let isVideo = payload.kind === 'video';
      let callerName = payload.callerName;

      try {
        const res = await apiClient<any>(`/v1/calls/${callId}`, { method: 'GET' });
        if (res) {
          if (res.state === 'ended') {
            console.log('[NotificationService] Call already ended or cancelled on server; ignoring wake');
            return;
          }
          if (res.from) callerNumber = res.from;
          if (res.kind) isVideo = res.kind === 'video';
          if (res.callerName) callerName = res.callerName;
        }
      } catch (err) {
        console.warn('[NotificationService] Could not reach GET /v1/calls/:callId; falling back to payload metadata', err);
      }

      // 3. Blocked contact check
      if (callerNumber) {
        const isBlocked = await blockedRepository.isBlocked(callerNumber);
        if (isBlocked) {
          console.log('[NotificationService] Caller is blocked, ignoring call wake');
          return;
        }
      }

      // 4. Resolve caller name from local contacts or directory
      if (callerNumber) {
        try {
          const contact = await contactsRepository.getContactByNumber(callerNumber);
          if (contact?.name) {
            callerName = contact.name;
          }
        } catch {}

        if (!callerName) {
          try {
            const { NumbersApi } = await import('../api/numbers');
            const lookup = await NumbersApi.lookupNumber(callerNumber);
            if (lookup?.profile?.displayName) {
              callerName = lookup.profile.displayName;
            }
          } catch {}
        }
      }

      const displayTitle = callerName || callerNumber || (isVideo ? 'Incoming Video Call' : 'Incoming Voice Call');
      const displayBody = isVideo ? 'Incoming video call' : 'Incoming voice call';

      // 5. Connect WebSocket quickly
      try {
        wsClient.connect();
      } catch {}

      // 6. Display high-priority full-screen intent ringing notification
      try {
        await notifee.displayNotification({
          id: `call_${callId}`,
          title: displayTitle,
          body: displayBody,
          android: {
            channelId: 'calls',
            category: AndroidCategory.CALL,
            importance: AndroidImportance.HIGH,
            smallIcon: NOTIFICATION_SMALL_ICON,
            color: NOTIFICATION_ACCENT_COLOR,
            largeIcon: NOTIFICATION_LARGE_ICON,
            fullScreenAction: {
              id: 'full_screen_call',
              launchActivity: 'default',
            },
            pressAction: {
              id: 'default',
              launchActivity: 'default',
            },
            actions: [
              {
                title: 'Decline',
                pressAction: { id: 'decline_call' },
              },
              {
                title: isVideo ? 'Accept Video' : 'Accept',
                pressAction: { id: 'accept_call', launchActivity: 'default' },
              },
            ],
          },
          data: {
            callId,
            phoneNumber: callerNumber,
            type: 'incoming_call',
            kind: isVideo ? 'video' : 'voice',
          },
        });
      } catch (err) {
        console.warn('[NotificationService] Failed to display background call wake notification:', err);
      }

      // 45s safety timer to stop ringing and clean up if unanswered
      setTimeout(async () => {
        try {
          const { callManager } = await import('../calling/callManager');
          const active = callManager.getActiveCall();
          if (!active || active.callId !== callId) {
            await notifee.cancelNotification(`call_${callId}`);
          }
        } catch {}
      }, 46000);
    }

    const hardTimeoutMs = 20000;

    const timeoutPromise = new Promise<void>((resolve) => {
      setTimeout(resolve, hardTimeoutMs);
    });

    const syncPromise = (async () => {
      await this.runHeadlessQueueSync(18000);
    })();

    await Promise.race([syncPromise, timeoutPromise]);
    console.log('[NotificationService] Headless background wake completed');
  }

  /**
   * Connects dedicated background WebSocket to sync queue and persists messages to SQLite.
   */
  private async runHeadlessQueueSync(maxWaitMs: number): Promise<void> {
    const token = await SecureSession.getAccessToken();
    if (!token) {
      console.log('[NotificationService] No access token for headless queue sync');
      return;
    }

    const baseUrl = getBaseUrl();
    const wsUrl = baseUrl.replace(/^http/, 'ws') + '/v1/ws';

    return new Promise<void>((resolve) => {
      let isDone = false;
      let socket: WebSocket | null = null;

      const finish = () => {
        if (isDone) return;
        isDone = true;
        if (socket) {
          try {
            socket.close();
          } catch {
            // Handled
          }
          socket = null;
        }
        resolve();
      };

      const watchdog = setTimeout(finish, maxWaitMs);

      try {
        socket = new WebSocket(wsUrl);

        socket.onopen = () => {
          socket?.send(
            JSON.stringify({
              type: 'connection.authenticate',
              accessToken: token,
            })
          );
        };

        socket.onmessage = async (event) => {
          try {
            const data = JSON.parse(event.data);
            if (data.type === 'connection.authenticated') {
              console.log('[NotificationService] Headless WS authenticated; requesting queue.sync');
              socket?.send(JSON.stringify({ type: 'queue.sync' }));
            } else if (data.type === 'queue.items') {
              const items = data.items || [];
              console.log(`[NotificationService] Headless sync received ${items.length} queue items`);
              if (items.length > 0) {
                // 1. Process items and persist into SQLite (generates local notification)
                const { wsTransport } = await import('../messaging/wsTransport');
                await (wsTransport as any).handleQueueItems(items);

                // 2. Dispatch delivery receipts immediately over this active socket so sender sees double ticks
                for (const item of items) {
                  if (item.kind === 'message' && item.messageId) {
                    const sender = item.from || item.sender;
                    if (sender) {
                      socket?.send(
                        JSON.stringify({
                          type: 'message.delivered',
                          messageId: item.messageId,
                          from: sender,
                        })
                      );
                    }
                  }
                }

                // 3. Acknowledge queue items so server clears them
                const ids = items.map((i: any) => i.messageId).filter(Boolean);
                if (ids.length > 0) {
                  socket?.send(JSON.stringify({ type: 'queue.acknowledge', ids }));
                }

                // Allow 300ms for delivery receipts and acks to flush before socket terminates
                await new Promise((r) => setTimeout(r, 300));
              }
              clearTimeout(watchdog);
              finish();
            }
          } catch (err) {
            console.error('[NotificationService] Error in headless message handler:', err);
          }
        };

        socket.onerror = (err) => {
          console.error('[NotificationService] Headless WS error:', err);
          clearTimeout(watchdog);
          finish();
        };

        socket.onclose = () => {
          clearTimeout(watchdog);
          finish();
        };
      } catch (err) {
        console.error('[NotificationService] Failed to establish headless WS:', err);
        clearTimeout(watchdog);
        finish();
      }
    });
  }

  private cleanup() {
    if (this.tokenSubscription) {
      this.tokenSubscription.remove();
      this.tokenSubscription = null;
    }
    if (this.foregroundEventSubscription) {
      this.foregroundEventSubscription();
      this.foregroundEventSubscription = null;
    }
    this.isInitialized = false;
  }
}

export const notificationService = new NotificationService();

// Register headless background task with TaskManager for FCM data wake-ups
try {
  TaskManager.defineTask(BACKGROUND_NOTIFICATION_TASK, async ({ data, error }) => {
    if (error) {
      return;
    }
    try {
      const payload = (data as any)?.notification?.data || (data as any)?.data || data;
      await notificationService.handleBackgroundWake(payload);
    } catch {
      // Handled silently
    }
  });
} catch {
  // Handled silently
}
