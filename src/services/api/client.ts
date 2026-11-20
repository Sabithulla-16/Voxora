import { Platform } from 'react-native';
import { ApiError, ApiErrorPayload } from './types';
import { SecureSession } from '../storage/secureSession';
import { serverHealth } from './serverHealth';

const DEFAULT_TIMEOUT_MS = 10000;

export function getBaseUrl(): string {
  if (process.env.EXPO_PUBLIC_API_URL) {
    return process.env.EXPO_PUBLIC_API_URL.replace(/\/+$/, '');
  }
  if (__DEV__) {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location.hostname === 'localhost') {
      return 'http://localhost:3000';
    }
    // Default to LAN IP for dev builds on local Wi-Fi
    return 'http://192.168.1.39:3000';
  }
  // Release builds block cleartext HTTP on Android/iOS; default to HTTPS Render domain
  return 'https://voxora-backend-cblo.onrender.com';
}

interface RequestOptions extends RequestInit {
  timeoutMs?: number;
  skipAuth?: boolean;
  isRetry?: boolean;
}

// Global promise lock so concurrent 401s only trigger one refresh
let refreshPromise: Promise<string | null> | null = null;

async function executeRefreshToken(): Promise<string | null> {
  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = (async () => {
    try {
      const refreshToken = await SecureSession.getRefreshToken();
      if (!refreshToken) {
        await SecureSession.clearSession();
        return null;
      }

      const baseUrl = getBaseUrl();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);

      const response = await fetch(`${baseUrl}/v1/auth/refresh`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ refreshToken }),
        signal: controller.signal,
      });

      clearTimeout(timer);

      if (!response.ok) {
        // Token is revoked or invalid -> log out locally
        await SecureSession.clearSession();
        return null;
      }

      const data = await response.json();
      await SecureSession.updateTokens(data.accessToken, data.refreshToken);
      return data.accessToken;
    } catch {
      // If network fails or timeout, don't necessarily wipe offline session
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export async function refreshAccessToken(): Promise<string | null> {
  return executeRefreshToken();
}

export async function apiClient<T>(endpoint: string, options: RequestOptions = {}): Promise<T> {
  const { timeoutMs = DEFAULT_TIMEOUT_MS, skipAuth = false, isRetry = false, ...fetchOptions } = options;
  const baseUrl = getBaseUrl();
  const url = `${baseUrl}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;

  const headers = new Headers(fetchOptions.headers || {});
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }

  // Ensure JSON Content-Type is sent if a body is present and not already specified
  if (fetchOptions.body && !headers.has('Content-Type')) {
    if (typeof fetchOptions.body === 'string') {
      headers.set('Content-Type', 'application/json');
    }
  }

  // Inject Authorization Bearer token if not skipped
  if (!skipAuth && !headers.has('Authorization')) {
    const token = await SecureSession.getAccessToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetch(url, {
      ...fetchOptions,
      headers,
      signal: controller.signal,
    });

    clearTimeout(timer);

    // Handle 401 Unauthorized with Automatic Refresh and One-Time Retry
    if (response.status === 401 && !skipAuth && !isRetry) {
      const newAccessToken = await executeRefreshToken();
      if (newAccessToken) {
        // Retry the original request once with the new access token
        const retryHeaders = new Headers(headers);
        retryHeaders.set('Authorization', `Bearer ${newAccessToken}`);
        return await apiClient<T>(endpoint, {
          ...options,
          headers: retryHeaders,
          isRetry: true,
        });
      } else {
        // Refresh failed -> logged out locally
        throw new ApiError(401, {
          code: 'UNAUTHORIZED',
          message: 'Session expired. Please sign in again.',
        });
      }
    }

    if (!response.ok) {
      let errorPayload: ApiErrorPayload;
      try {
        const body = await response.json();
        if (body.code && typeof body.code === 'string') {
          errorPayload = {
            code: body.code,
            message: body.message || body.error || 'An error occurred',
            details: body.details,
          };
        } else if (body.error && typeof body.error === 'object' && body.error.code) {
          errorPayload = {
            code: body.error.code,
            message: body.error.message || 'An error occurred',
            details: body.error.details,
          };
        } else if (body.error && typeof body.error === 'string') {
          errorPayload = {
            code: body.error.toUpperCase().replace(/\s+/g, '_'),
            message: body.message || body.error,
            details: body.details,
          };
        } else {
          errorPayload = {
            code: `HTTP_${response.status}`,
            message: body.message || response.statusText || 'Request failed',
            details: body,
          };
        }
      } catch {
        errorPayload = {
          code: `HTTP_${response.status}`,
          message: response.statusText || `Request failed with status ${response.status}`,
        };
      }

      throw new ApiError(response.status, errorPayload);
    }

    return (await response.json()) as T;
  } catch (err: unknown) {
    clearTimeout(timer);

    if (err instanceof ApiError) {
      throw err;
    }

    const isTimeout = (err as Error)?.name === 'AbortError';
    const isNetwork = !isTimeout;

    // Cold-start tolerance: Render's free tier can take 30-60s to wake from sleep.
    // If the request timed out or failed to connect, trigger wake-up polling and retry once.
    if (!isRetry && endpoint !== '/health' && endpoint !== '/health/deep') {
      try {
        const wokeUp = await serverHealth.ensureServerAwake(75000);
        if (wokeUp) {
          return await apiClient<T>(endpoint, {
            ...options,
            isRetry: true,
          });
        }
      } catch {
        // Fall through to throw original descriptive error
      }
    }

    if (isTimeout) {
      throw new ApiError(408, {
        code: 'TIMEOUT',
        message: 'The server is currently waking up or unreachable. Please try again in a moment.',
      });
    }

    throw new ApiError(0, {
      code: 'NETWORK_ERROR',
      message: (err as Error)?.message || 'Network connection failed.',
    });
  }
}
