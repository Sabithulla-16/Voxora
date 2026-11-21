import { apiClient } from './client';

export interface PrivacySettingsPayload {
  discoverable?: boolean;
  last_seen_visibility?: 'everyone' | 'nobody';
  online_visibility?: 'everyone' | 'same_as_last_seen';
  typing_enabled?: boolean;
  profile_visibility?: 'everyone' | 'nobody';
}

export const PrivacyApi = {
  async getPrivacy(): Promise<PrivacySettingsPayload> {
    return apiClient<PrivacySettingsPayload>('/v1/privacy', {
      method: 'GET',
    });
  },

  async updatePrivacy(payload: PrivacySettingsPayload): Promise<PrivacySettingsPayload> {
    return apiClient<PrivacySettingsPayload>('/v1/privacy', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
  },
};
