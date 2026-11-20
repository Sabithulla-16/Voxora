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
  secret: string;
  reservationToken: string;
}

export interface RegisterResponse {
  number: string;
  accessToken: string;
  refreshToken: string;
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

export interface NumberLookupResponse {
  exists: boolean;
}
