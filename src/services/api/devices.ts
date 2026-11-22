import { apiClient } from './client';
import { PushTokenRequest, PushTokenResponse } from './types';
import { SecureSession } from '../storage/secureSession';

export const DevicesApi = {
  /**
   * Updates the device's FCM push token on the backend.
   * If the call fails, stores it as pending so it can be retried on next app launch.
   */
  async updatePushToken(fcmToken: string): Promise<PushTokenResponse> {
    try {
      const data = await apiClient<PushTokenResponse>('/v1/devices/push-token', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ fcmToken } as PushTokenRequest),
      });

      // Clear any pending token on successful sync
      await SecureSession.setPendingFcmToken(null);
      return data;
    } catch (err) {
      // Mark token as pending retry on next app launch
      await SecureSession.setPendingFcmToken(fcmToken);
      throw err;
    }
  },

  /**
   * Checks if an FCM token failed to sync previously and retries sending it.
   */
  async syncPendingPushToken(): Promise<void> {
    const pendingToken = await SecureSession.getPendingFcmToken();
    if (!pendingToken) return;

    try {
      await apiClient<PushTokenResponse>('/v1/devices/push-token', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ fcmToken: pendingToken } as PushTokenRequest),
      });
      await SecureSession.setPendingFcmToken(null);
    } catch {
      // Keep pending for next launch
    }
  },

  /**
   * Checks whether the backend currently stores an FCM push token for the active user.
   * Returns a boolean count/flag without exposing token details.
   */
  async checkPushToken(): Promise<{ hasToken: boolean }> {
    return await apiClient<{ hasToken: boolean }>('/v1/devices/push-token', {
      method: 'GET',
    });
  },

  /**
   * Deletes the stored FCM push token on the backend on logout.
   */
  async deletePushToken(): Promise<void> {
    try {
      await apiClient('/v1/devices/push-token', {
        method: 'DELETE',
      });
      await SecureSession.setPendingFcmToken(null);
    } catch {
      // Ignored
    }
  },
};
