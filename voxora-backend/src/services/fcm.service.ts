import { IDatabase } from '../db/index.js';
import { IFCMSender, fcmSender, PushWakeKind } from '../modules/notifications/fcmSender.js';

export interface IFcmService {
  sendWakeForRecipient(recipientNumber: string, kind?: PushWakeKind): Promise<boolean>;
  sendCallWake(
    recipientNumber: string,
    callId: string,
    kind?: 'incoming_call' | 'missed_call',
    extraData?: Record<string, string>
  ): Promise<boolean>;
  getSender(): IFCMSender;
  resetThrottle(recipientNumber?: string): void;
}

/**
 * FCM Service
 * Coordinates push wake-ups for offline recipients:
 * - Throttles pushes to at most one per recipient per 30 seconds.
 * - Triggers data-only wake signals via IFCMSender (no sender or message data).
 * - Cleans up invalid or unregistered tokens from the database.
 */
export class FcmService implements IFcmService {
  private lastPushTimes = new Map<string, number>();
  private readonly THROTTLE_WINDOW_MS = 1000; // 1 second debounce to prevent network flood

  constructor(
    private db: IDatabase,
    private sender: IFCMSender = fcmSender
  ) {}

  getSender(): IFCMSender {
    return this.sender;
  }

  resetThrottle(recipientNumber?: string): void {
    if (recipientNumber) {
      const clean = recipientNumber.replace(/\D/g, '');
      const clean10 = clean.length >= 10 ? clean.slice(-10) : clean;
      this.lastPushTimes.delete(clean10);
    } else {
      this.lastPushTimes.clear();
    }
  }

  async sendWakeForRecipient(recipientNumber: string, kind: PushWakeKind = 'new_message'): Promise<boolean> {
    if (!recipientNumber) return false;

    const clean = recipientNumber.replace(/\D/g, '');
    const clean10 = clean.length >= 10 ? clean.slice(-10) : clean;

    // 1. Check Throttling: at most one push per recipient per 1 second debounce
    const now = Date.now();
    const lastPush = this.lastPushTimes.get(clean10) || 0;
    if (now - lastPush < this.THROTTLE_WINDOW_MS) {
      return false; // Throttled within 1s
    }

    // Optimistically record push time immediately to prevent concurrent race conditions
    this.lastPushTimes.set(clean10, now);

    // 2. Lookup recipient's stored FCM token
    const recipientRow = await this.db.getNumber(recipientNumber);
    if (!recipientRow || !recipientRow.fcm_token) {
      console.log(`[FCM Service] No FCM push token registered for offline recipient.`);
      this.lastPushTimes.delete(recipientNumber);
      return false;
    }

    // 3. Send wake-up signal (data-only, high priority)
    const result = await this.sender.sendWake(recipientRow.fcm_token, kind);

    // 4. Handle invalid / unregistered tokens by removing from DB
    if (result.shouldDeleteToken) {
      await this.db.updateFcmToken(recipientNumber, null);
      this.lastPushTimes.delete(recipientNumber);
      return false;
    }

    if (result.success) {
      return true;
    }

    // On non-success, reset throttle so retries are permitted
    this.lastPushTimes.delete(recipientNumber);
    return false;
  }

  async sendCallWake(
    recipientNumber: string,
    callId: string,
    kind: 'incoming_call' | 'missed_call' = 'incoming_call',
    extraData: Record<string, string> = {}
  ): Promise<boolean> {
    if (!recipientNumber || !callId) return false;

    // High-priority call push: never throttled, payload carries call info
    const recipientRow = await this.db.getNumber(recipientNumber);
    if (!recipientRow || !recipientRow.fcm_token) {
      console.log(`[FCM Service] No FCM push token registered for recipient during call wake.`);
      return false;
    }

    const result = await this.sender.sendWake(recipientRow.fcm_token, kind, {
      callId,
      ...extraData,
    });

    if (result.shouldDeleteToken) {
      await this.db.updateFcmToken(recipientNumber, null);
      return false;
    }

    return result.success;
  }
}
