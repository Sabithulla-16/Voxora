import { apiClient } from './client';
import { NumberLookupResponse } from './types';

export const NumbersApi = {
  /**
   * Looks up a registered phone number without uploading address book data.
   * Authenticated request; never uploads address book data.
   */
  async lookupNumber(number: string): Promise<NumberLookupResponse> {
    return await apiClient<NumberLookupResponse>(`/v1/numbers/${encodeURIComponent(number)}`, {
      method: 'GET',
    });
  },
};
