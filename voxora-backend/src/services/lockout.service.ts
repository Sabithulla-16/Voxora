import { extractVoxoraDigits } from '@voxora/shared';

interface LockoutState {
  failureCount: number;
  lockedUntil: number | null;
  lastFailureAt: number;
}

/**
 * Login Lockout Policy & Rate Limiting Service
 *
 * Escalating Lockout Parameters:
 * - 1 to 4 failed attempts: Allowed without lockout (standard 401 response).
 * - 5th failed attempt: 1 minute (60 seconds) lockout.
 *   Mitigates rapid automated dictionary attacks and password guessing while allowing
 *   a legitimate user who accidentally mistyped their credentials to retry quickly.
 * - 6th failed attempt: 5 minutes (300 seconds) lockout.
 *   Rapidly escalates cost for continuing brute-force attempts.
 * - 7+ failed attempts: 15 minutes (900 seconds) lockout.
 *   Severely throttles sustained credential stuffing campaigns.
 *
 * Timing & Existence Privacy:
 * Lockout states are evaluated strictly by client IP and candidate phone number
 * before any database lookups occur. An unregistered number experiences the EXACT
 * same lockout progression and timing as a registered number, preventing account
 * enumeration through lockout status.
 */
export class LockoutService {
  private states = new Map<string, LockoutState>();
  // Default window to forget failures if no new attempts occur: 30 minutes
  private stateExpiryMs = 30 * 60 * 1000;

  private normalizeKey(type: 'num' | 'ip', value: string): string {
    if (type === 'num') {
      const digits = extractVoxoraDigits(value);
      return `num:${digits || value.trim().toLowerCase()}`;
    }
    return `ip:${value.trim().toLowerCase()}`;
  }

  private getState(key: string): LockoutState {
    const now = Date.now();
    let state = this.states.get(key);
    if (!state || now - state.lastFailureAt > this.stateExpiryMs) {
      state = { failureCount: 0, lockedUntil: null, lastFailureAt: now };
      this.states.set(key, state);
    }
    return state;
  }

  private getLockoutDuration(failureCount: number): number {
    if (failureCount < 5) return 0;
    if (failureCount === 5) return 60 * 1000; // 1 minute
    if (failureCount === 6) return 5 * 60 * 1000; // 5 minutes
    return 15 * 60 * 1000; // 15 minutes
  }

  public isLocked(number: string, ip: string): { locked: boolean; remainingSeconds: number } {
    const now = Date.now();
    const numKey = this.normalizeKey('num', number);
    const ipKey = this.normalizeKey('ip', ip);

    const numState = this.getState(numKey);
    const ipState = this.getState(ipKey);

    const numRemaining = numState.lockedUntil ? Math.max(0, Math.ceil((numState.lockedUntil - now) / 1000)) : 0;
    const ipRemaining = ipState.lockedUntil ? Math.max(0, Math.ceil((ipState.lockedUntil - now) / 1000)) : 0;

    const remainingSeconds = Math.max(numRemaining, ipRemaining);
    return {
      locked: remainingSeconds > 0,
      remainingSeconds,
    };
  }

  public recordFailure(number: string, ip: string): { locked: boolean; remainingSeconds: number } {
    const now = Date.now();
    const numKey = this.normalizeKey('num', number);
    const ipKey = this.normalizeKey('ip', ip);

    const numState = this.getState(numKey);
    const ipState = this.getState(ipKey);

    numState.failureCount += 1;
    numState.lastFailureAt = now;
    const numDuration = this.getLockoutDuration(numState.failureCount);
    if (numDuration > 0) {
      numState.lockedUntil = now + numDuration;
    }

    ipState.failureCount += 1;
    ipState.lastFailureAt = now;
    const ipDuration = this.getLockoutDuration(ipState.failureCount);
    if (ipDuration > 0) {
      ipState.lockedUntil = now + ipDuration;
    }

    return this.isLocked(number, ip);
  }

  public recordSuccess(number: string, ip: string): void {
    const numKey = this.normalizeKey('num', number);
    const ipKey = this.normalizeKey('ip', ip);

    this.states.delete(numKey);
    this.states.delete(ipKey);
  }

  public reset(): void {
    this.states.clear();
  }
}

export const lockoutService = new LockoutService();
