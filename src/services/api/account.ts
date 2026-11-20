import { apiClient } from './client';
import { SecureSession } from '../storage/secureSession';

export interface AccountDetails {
  number: string;
  registeredAt: string;
  discoverable: boolean;
}

export const AccountApi = {
  async getAccount(): Promise<AccountDetails> {
    return apiClient<AccountDetails>('/v1/accounts/me', {
      method: 'GET',
    });
  },

  async deleteAccount(): Promise<{ ok: boolean }> {
    return apiClient<{ ok: boolean }>('/v1/accounts/me', {
      method: 'DELETE',
    });
  },

  async logout(): Promise<{ ok: boolean }> {
    const refreshToken = await SecureSession.getRefreshToken().catch(() => null);
    const session = await SecureSession.getSession().catch(() => null);
    try {
      return await apiClient<{ ok: boolean }>('/v1/auth/logout', {
        method: 'POST',
        body: JSON.stringify({
          refreshToken: refreshToken || undefined,
          number: session?.number || undefined,
        }),
      });
    } catch {
      return { ok: true };
    }
  },
};
