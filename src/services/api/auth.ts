import { apiClient } from './client';
import {
  RegisterRequest,
  RegisterResponse,
  LoginRequest,
  LoginResponse,
  LogoutRequest,
  LogoutResponse,
  ChangePasswordRequest,
  ChangePasswordResponse,
  RefreshRequest,
  RefreshResponse,
  ProfileResponse,
  UpdateProfileRequest,
} from './types';
import { SecureSession, SecureStorage } from '../storage/secureSession';

const PENDING_LOGOUTS_KEY = 'vox_pending_logouts';

export const AuthApi = {
  /**
   * Registers a selected number with a strong password and reservation token.
   */
  async register(params: RegisterRequest): Promise<RegisterResponse> {
    const data = await apiClient<RegisterResponse>('/v1/auth/register', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(params),
      skipAuth: true,
    });

    await SecureSession.saveSession({
      number: data.number,
      accessToken: data.accessToken,
      refreshToken: data.refreshToken,
    });

    return data;
  },

  /**
   * Signs in with number + password.
   */
  async login(params: LoginRequest): Promise<LoginResponse> {
    const data = await apiClient<LoginResponse>('/v1/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(params),
      skipAuth: true,
    });

    await SecureSession.saveSession({
      number: data.number,
      accessToken: data.accessToken,
      refreshToken: data.refreshToken,
    });

    return data;
  },

  /**
   * Logs out on server: revokes refresh token and removes FCM token in same call.
   */
  async logout(refreshToken?: string): Promise<LogoutResponse> {
    const token = refreshToken || (await SecureSession.getRefreshToken());
    if (!token) {
      return { success: true };
    }

    return await apiClient<LogoutResponse>('/v1/auth/logout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ refreshToken: token } as LogoutRequest),
      skipAuth: true,
    });
  },

  /**
   * Updates account password. Verifies current password and revokes all other sessions.
   */
  async changePassword(params: ChangePasswordRequest): Promise<ChangePasswordResponse> {
    return await apiClient<ChangePasswordResponse>('/v1/auth/password', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(params),
    });
  },

  /**
   * Refreshes the access token using the stored refresh token.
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

  /**
   * Fetches the authenticated user's public profile from the server.
   */
  async getProfile(): Promise<ProfileResponse> {
    return await apiClient<ProfileResponse>('/v1/profile/me', {
      method: 'GET',
    });
  },

  /**
   * Updates the authenticated user's public profile on the server.
   */
  async updateProfile(params: UpdateProfileRequest): Promise<ProfileResponse> {
    return await apiClient<ProfileResponse>('/v1/profile', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(params),
    });
  },

  /**
   * Queues a failed logout token for retry when connectivity resumes.
   */
  async queueOfflineLogout(refreshToken: string): Promise<void> {
    try {
      const raw = await SecureStorage.getItem(PENDING_LOGOUTS_KEY);
      const list: string[] = raw ? JSON.parse(raw) : [];
      if (!list.includes(refreshToken)) {
        list.push(refreshToken);
        await SecureStorage.setItem(PENDING_LOGOUTS_KEY, JSON.stringify(list));
      }
    } catch {
      // Ignore storage errors
    }
  },

  /**
   * Flushes all queued offline logout requests to the backend.
   */
  async syncPendingLogouts(): Promise<void> {
    try {
      const raw = await SecureStorage.getItem(PENDING_LOGOUTS_KEY);
      if (!raw) return;
      const list: string[] = JSON.parse(raw);
      if (!Array.isArray(list) || list.length === 0) return;

      const remaining: string[] = [];
      for (const token of list) {
        try {
          await apiClient<LogoutResponse>('/v1/auth/logout', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ refreshToken: token }),
            skipAuth: true,
          });
        } catch (err: any) {
          // If network failed, keep for next try; if 400/404 token already invalid/expired, drop it
          if (err?.status >= 500 || err?.code === 'NETWORK_ERROR' || err?.code === 'TIMEOUT') {
            remaining.push(token);
          }
        }
      }

      if (remaining.length > 0) {
        await SecureStorage.setItem(PENDING_LOGOUTS_KEY, JSON.stringify(remaining));
      } else {
        await SecureStorage.removeItem(PENDING_LOGOUTS_KEY);
      }
    } catch {
      // Ignore
    }
  },
};
