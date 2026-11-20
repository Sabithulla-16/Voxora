import { apiClient } from './client';
import { RegisterRequest, RegisterResponse, RefreshRequest, RefreshResponse } from './types';
import { SecureSession } from '../storage/secureSession';

export const AuthApi = {
  /**
   * Registers a selected number with the device's high-entropy random secret and reservation token.
   * Saves the session into SecureStorage on success.
   */
  async register(number: string, secret: string, reservationToken: string): Promise<RegisterResponse> {
    const data = await apiClient<RegisterResponse>('/v1/auth/register', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ number, secret, reservationToken } as RegisterRequest),
      skipAuth: true,
    });

    await SecureSession.saveSession({
      number: data.number,
      deviceSecret: secret,
      accessToken: data.accessToken,
      refreshToken: data.refreshToken,
    });

    return data;
  },

  /**
   * Refreshes the access token using the stored refresh token.
   * Updates the tokens in SecureStorage on success.
   */
  async refresh(): Promise<RefreshResponse> {
    const refreshToken = await SecureSession.getRefreshToken();
    if (!refreshToken) {
      throw new Error('No refresh token available');
    }

    const data = await apiClient<RefreshResponse>('/v1/auth/refresh', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ refreshToken } as RefreshRequest),
      skipAuth: true,
    });

    await SecureSession.updateTokens(data.accessToken, data.refreshToken);
    return data;
  },
};
