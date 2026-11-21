import { AvatarDescriptor } from '@voxora/shared';

export interface ApiErrorPayload {
  code: string;
  message: string;
  details?: unknown;
}

export class ApiError extends Error {
  code: string;
  status: number;
  details?: unknown;

  constructor(status: number, error: ApiErrorPayload) {
    super(error.message);
    this.name = 'ApiError';
    this.status = status;
    this.code = error.code;
    this.details = error.details;
  }
}

export interface SuggestedNumberItem {
  number: string;
  reservationToken: string;
  reservedUntil: string;
}

export interface SuggestNumbersResponse {
  numbers: string[];
  items?: SuggestedNumberItem[];
  reservedUntil: string | null;
}

export type AvailableNumbersResponse = SuggestNumbersResponse;

export interface ReserveNumberRequest {
  number: string;
}

export interface ReserveNumberResponse {
  number: string;
  reservationToken: string;
  expiresAt: string;
}

export interface ReleaseReservationRequest {
  number: string;
  reservationToken: string;
}

export interface RegisterRequest {
  number: string;
  password: string;
  reservationToken: string;
  device?: {
    platform?: 'ios' | 'android' | 'web';
    deviceId?: string;
    appVersion?: string;
  };
  displayName?: string;
  about?: string;
  avatar?: AvatarDescriptor;
}

export interface RegisterResponse {
  number: string;
  accessToken: string;
  refreshToken: string;
}

export interface LoginRequest {
  number: string;
  password: string;
  device?: {
    platform?: 'ios' | 'android' | 'web';
    deviceId?: string;
    appVersion?: string;
  };
}

export interface LoginResponse {
  number: string;
  accessToken: string;
  refreshToken: string;
  profile?: {
    displayName?: string | null;
    about?: string | null;
    avatar?: any;
  } | null;
}

export interface LogoutRequest {
  refreshToken: string;
}

export interface LogoutResponse {
  success: boolean;
}

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

export interface ChangePasswordResponse {
  success: boolean;
}

export interface RefreshRequest {
  refreshToken: string;
}

export interface RefreshResponse {
  accessToken: string;
  refreshToken: string;
}

export interface PushTokenRequest {
  fcmToken: string;
}

export interface PushTokenResponse {
  success: boolean;
}

export interface ProfileResponse {
  number: string;
  displayName: string | null;
  about: string | null;
  avatar: AvatarDescriptor;
  profileUpdatedAt: string | null;
}

export interface UpdateProfileRequest {
  displayName?: string;
  about?: string;
  avatar?: AvatarDescriptor;
}

export interface NumberLookupResponse {
  exists: boolean;
  number?: string;
  profile?: {
    displayName: string | null;
    about: string | null;
    avatar: AvatarDescriptor;
  };
}
