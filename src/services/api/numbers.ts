import { apiClient } from './client';
import {
  SuggestNumbersResponse,
  AvailableNumbersResponse,
  ReserveNumberResponse,
  ReserveNumberRequest,
  ReleaseReservationRequest,
  NumberLookupResponse,
} from './types';

export const NumbersApi = {
  /**
   * Fetches and reserves random suggested numbers from /v1/numbers/suggest.
   */
  async suggest(count = 6): Promise<SuggestNumbersResponse> {
    return await apiClient<SuggestNumbersResponse>(`/v1/numbers/suggest?count=${count}`, {
      method: 'GET',
      skipAuth: true,
    });
  },

  /**
   * Backward-compatible alias for getAvailableNumbers.
   */
  async getAvailableNumbers(count = 6): Promise<AvailableNumbersResponse> {
    return this.suggest(count);
  },

  /**
   * Atomically claims or takes over an expired reservation for a user-typed number.
   */
  async reserve(number: string): Promise<ReserveNumberResponse> {
    return await apiClient<ReserveNumberResponse>('/v1/numbers/reserve', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ number } as ReserveNumberRequest),
      skipAuth: true,
    });
  },

  /**
   * Releases a previous number reservation when selecting another number.
   */
  async releaseReservation(number: string, reservationToken: string): Promise<{ ok: boolean }> {
    return await apiClient<{ ok: boolean }>('/v1/numbers/reservation', {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ number, reservationToken } as ReleaseReservationRequest),
      skipAuth: true,
    });
  },

  /**
   * Cryptographically verifies whether a specific Voxora number is registered.
   * Authenticated request; never uploads address book data.
   */
  async lookupNumber(number: string): Promise<NumberLookupResponse> {
    return await apiClient<NumberLookupResponse>(`/v1/numbers/${encodeURIComponent(number)}`, {
      method: 'GET',
    });
  },
};
