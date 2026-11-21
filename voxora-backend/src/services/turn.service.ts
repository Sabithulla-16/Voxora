import { config } from '../config.js';

export interface IceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export interface IceServersResponse {
  iceServers: IceServerConfig[];
  limitedConnectivity: boolean;
}

export interface ITurnService {
  getIceServers(userNumber: string): Promise<IceServersResponse>;
  resetCache(): void;
  resetDailyCap(userNumber?: string): void;
}

export class TurnService implements ITurnService {
  private cachedIceServers: { iceServers: IceServerConfig[]; cachedAt: number } | null = null;
  private readonly CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes cache
  private accountDailyRequests = new Map<string, { count: number; dateKey: string }>();

  constructor(
    private fetchFn: typeof fetch = globalThis.fetch
  ) {}

  private getTodayKey(): string {
    return new Date().toISOString().slice(0, 10);
  }

  /**
   * Resets the in-memory credential cache (useful for testing).
   */
  resetCache(): void {
    this.cachedIceServers = null;
  }

  /**
   * Resets the daily cap for all users or a specific user (useful for testing).
   */
  resetDailyCap(userNumber?: string): void {
    if (userNumber) {
      this.accountDailyRequests.delete(userNumber);
    } else {
      this.accountDailyRequests.clear();
    }
  }

  /**
   * Checks and increments daily request cap per user account.
   * Throws Error with status 429 if daily cap exceeded.
   */
  private checkAndIncrementDailyCap(userNumber: string): void {
    const today = this.getTodayKey();
    const entry = this.accountDailyRequests.get(userNumber);

    if (entry && entry.dateKey === today) {
      if (entry.count >= config.CALL_ICE_SERVERS_DAILY_CAP) {
        const err = new Error('Daily ICE server credential request cap exceeded');
        (err as any).statusCode = 429;
        throw err;
      }
      entry.count += 1;
    } else {
      this.accountDailyRequests.set(userNumber, { count: 1, dateKey: today });
    }
  }

  /**
   * Returns fallback public STUN servers when Cloudflare TURN is unreachable or unconfigured.
   */
  private getFallbackStunServers(): IceServersResponse {
    return {
      iceServers: [
        {
          urls: [
            'stun:stun.cloudflare.com:3478',
            'stun:stun.l.google.com:19302',
          ],
        },
      ],
      limitedConnectivity: true,
    };
  }

  /**
   * Fetches ICE servers with short-lived TURN credentials.
   * Caches credentials for 10 minutes.
   * Never logs credentials, tokens, or secrets.
   */
  async getIceServers(userNumber: string): Promise<IceServersResponse> {
    // 1. Enforce per-account daily cap
    this.checkAndIncrementDailyCap(userNumber);

    // 2. Return cached credentials if fresh (within 10 minutes)
    const now = Date.now();
    if (this.cachedIceServers && now - this.cachedIceServers.cachedAt < this.CACHE_TTL_MS) {
      return {
        iceServers: this.cachedIceServers.iceServers,
        limitedConnectivity: false,
      };
    }

    // 3. Verify Cloudflare TURN credentials configuration
    const keyId = config.CF_TURN_KEY_ID || process.env.CF_TURN_KEY_ID;
    const apiToken = config.CF_TURN_API_TOKEN || process.env.CF_TURN_API_TOKEN;

    if (!keyId || !apiToken) {
      console.warn('[TURN Service] Cloudflare TURN credentials not configured; providing fallback STUN.');
      return this.getFallbackStunServers();
    }

    // 4. Request short-lived credentials from Cloudflare Realtime TURN API
    // Endpoint: POST https://rtc.live.cloudflare.com/v1/turn/keys/{key_id}/credentials/generate-ice-servers
    try {
      const endpoint = `https://rtc.live.cloudflare.com/v1/turn/keys/${keyId}/credentials/generate-ice-servers`;
      const response = await this.fetchFn(endpoint, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ttl: 7200 }), // 2 hours TTL
      });

      if (!response.ok) {
        console.warn(`[TURN Service] Cloudflare TURN API responded with status ${response.status}. Using fallback.`);
        return this.getFallbackStunServers();
      }

      const data: any = await response.json();
      if (!data || !Array.isArray(data.iceServers)) {
        console.warn('[TURN Service] Invalid response structure from Cloudflare TURN API. Using fallback.');
        return this.getFallbackStunServers();
      }

      // Cache valid credentials
      this.cachedIceServers = {
        iceServers: data.iceServers,
        cachedAt: now,
      };

      return {
        iceServers: data.iceServers,
        limitedConnectivity: false,
      };
    } catch (err: any) {
      console.warn(`[TURN Service] Error connecting to Cloudflare TURN API: ${err?.message || 'unknown error'}. Using fallback.`);
      return this.getFallbackStunServers();
    }
  }
}

export const turnService = new TurnService();
