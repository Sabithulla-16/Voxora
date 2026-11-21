import fs from 'fs';
import { initializeApp, cert, getApps, type App, type ServiceAccount } from 'firebase-admin/app';
import { getMessaging, type Message } from 'firebase-admin/messaging';
import { config } from '../../config.js';

export type PushWakeKind = 'new_message' | 'incoming_call' | 'missed_call';

export interface SendWakeResult {
  success: boolean;
  shouldDeleteToken?: boolean;
  error?: string;
}

export interface IFCMSender {
  sendWake(token: string, kind?: PushWakeKind, extraData?: Record<string, string>): Promise<SendWakeResult>;
}

/**
 * FCM Push Notification Sender
 *
 * Principles:
 * - Data-only, high priority wake-up signal only.
 * - Carries NO sender number, NO message text, NO conversation ID.
 * - Never logs FCM tokens or message payloads.
 * - Credentials loaded securely from FIREBASE_SERVICE_ACCOUNT (file path or base64 JSON).
 * - Falls back to a stub provider if credentials are not configured.
 */
export class FCMSender implements IFCMSender {
  private app: App | null = null;
  private hasLoggedMissingCredentials = false;

  constructor() {
    this.initializeFirebase();
  }

  private initializeFirebase() {
    const credEnv = process.env.FIREBASE_SERVICE_ACCOUNT;
    if (!credEnv) {
      if (!this.hasLoggedMissingCredentials && config.ENABLE_FCM_PUSH) {
        console.warn('[FCM] No FIREBASE_SERVICE_ACCOUNT configured; running in stub mode.');
        this.hasLoggedMissingCredentials = true;
      }
      return;
    }

    try {
      let serviceAccount: ServiceAccount;
      if (fs.existsSync(credEnv)) {
        const fileContent = fs.readFileSync(credEnv, 'utf8');
        serviceAccount = JSON.parse(fileContent);
      } else {
        // Assume base64 or raw JSON string
        try {
          const decoded = Buffer.from(credEnv, 'base64').toString('utf8');
          serviceAccount = JSON.parse(decoded);
        } catch {
          serviceAccount = JSON.parse(credEnv);
        }
      }

      if (getApps().length > 0) {
        this.app = getApps()[0];
      } else {
        this.app = initializeApp({
          credential: cert(serviceAccount),
        });
        console.log('[FCM] Firebase Admin successfully initialized.');
      }
    } catch (err: any) {
      console.error('[FCM] Failed to initialize Firebase Admin SDK:', err?.message || err);
    }
  }

  async sendWake(
    token: string,
    kind: PushWakeKind = 'new_message',
    extraData?: Record<string, string>
  ): Promise<SendWakeResult> {
    if (!token) {
      return { success: false, shouldDeleteToken: true, error: 'Empty token' };
    }

    // In stub mode or when FCM push is disabled
    if (!this.app || !config.ENABLE_FCM_PUSH) {
      return { success: true };
    }

    try {
      const data: Record<string, string> = {
        type: kind,
      };

      if (extraData?.callId) {
        data.callId = extraData.callId;
      }

      const message: Message = {
        token,
        data,
        android: {
          priority: 'high',
        },
      };

      console.log(`[FCM Sender] Dispatching data-only wake push (kind: ${kind})`);
      await getMessaging(this.app).send(message);
      console.log(`[FCM Sender] Wake push dispatched successfully.`);
      return { success: true };
    } catch (err: any) {
      const errorCode = (err as any)?.code || (err as any)?.errorInfo?.code || '';
      console.error(`[FCM Sender] Wake push failed:`, errorCode || err?.message);

      // Determine if token is invalid or unregistered
      const isUnregistered =
        errorCode === 'messaging/invalid-registration-token' ||
        errorCode === 'messaging/registration-token-not-registered' ||
        errorCode === 'messaging/invalid-argument';

      return {
        success: false,
        shouldDeleteToken: isUnregistered,
        error: errorCode || 'fcm_send_failed',
      };
    }
  }
}

export const fcmSender: IFCMSender = new FCMSender();
