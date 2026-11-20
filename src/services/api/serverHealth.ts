import { getBaseUrl } from './client';

export type WakeStatus = 'idle' | 'waking' | 'awake' | 'error';

export interface ServerWakeState {
  status: WakeStatus;
  isWaking: boolean;
  secondsElapsed: number;
  message: string | null;
}

type WakeListener = (state: ServerWakeState) => void;

class ServerHealthManager {
  private status: WakeStatus = 'idle';
  private secondsElapsed = 0;
  private message: string | null = null;
  private lastAwakeTimestamp = 0;
  private wakePromise: Promise<boolean> | null = null;
  private listeners = new Set<WakeListener>();
  private ticker: NodeJS.Timeout | null = null;

  public getState(): ServerWakeState {
    return {
      status: this.status,
      isWaking: this.status === 'waking',
      secondsElapsed: this.secondsElapsed,
      message: this.message,
    };
  }

  public subscribe(listener: WakeListener): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    const state = this.getState();
    this.listeners.forEach((cb) => {
      try {
        cb(state);
      } catch {
        // Suppress listener error
      }
    });
  }

  /**
   * Fires a non-blocking /health request in the background to warm up the Render free container.
   */
  public warmup(): void {
    const url = `${getBaseUrl()}/health`;
    fetch(url, { method: 'GET' })
      .then((res) => {
        if (res.ok) {
          this.status = 'awake';
          this.lastAwakeTimestamp = Date.now();
          this.message = null;
          this.notify();
        }
      })
      .catch(() => {
        // Silently ignored; background warmup only
      });
  }

  /**
   * Probes /health with a short timeout (4s).
   */
  public async probeHealth(timeoutMs = 4000): Promise<boolean> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(`${getBaseUrl()}/health`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        this.status = 'awake';
        this.lastAwakeTimestamp = Date.now();
        this.message = null;
        this.notify();
        return true;
      }
      return false;
    } catch {
      clearTimeout(timer);
      return false;
    }
  }

  /**
   * Ensures the server is awake. If sleeping/waking, polls with backoff for up to maxWaitMs (~75s).
   */
  public async ensureServerAwake(maxWaitMs = 75000): Promise<boolean> {
    // If verified awake within last 60 seconds, no need to wait
    if (this.status === 'awake' && Date.now() - this.lastAwakeTimestamp < 60000) {
      return true;
    }

    if (this.wakePromise) {
      return this.wakePromise;
    }

    this.wakePromise = (async () => {
      const startTime = Date.now();
      this.secondsElapsed = 0;

      // Quick initial probe (4s)
      const isQuickAwake = await this.probeHealth(4000);
      if (isQuickAwake) {
        this.status = 'awake';
        this.notify();
        return true;
      }

      // Enter waking state
      this.status = 'waking';
      this.message = 'Waking up the server... Free cloud containers spin down after inactivity.';
      this.notify();

      // Start elapsed ticker
      this.ticker = setInterval(() => {
        this.secondsElapsed = Math.round((Date.now() - startTime) / 1000);
        const estRemaining = Math.max(0, 60 - this.secondsElapsed);
        if (estRemaining > 0) {
          this.message = `Waking up the server... (${estRemaining}s remaining)`;
        } else {
          this.message = 'Finishing server start... Almost ready.';
        }
        this.notify();
      }, 1000);

      // Polling loop with progressive backoff (2s -> 3s -> 4s) up to maxWaitMs
      let pollDelay = 2000;
      try {
        while (Date.now() - startTime < maxWaitMs) {
          await new Promise((r) => setTimeout(r, pollDelay));
          const isHealthy = await this.probeHealth(4000);
          if (isHealthy) {
            this.status = 'awake';
            this.message = null;
            this.notify();
            return true;
          }
          pollDelay = Math.min(pollDelay + 500, 4000);
        }

        // Exceeded maxWaitMs (~75s)
        this.status = 'error';
        this.message = 'Server took longer than expected to start up. Please check connection and try again.';
        this.notify();
        return false;
      } finally {
        if (this.ticker) {
          clearInterval(this.ticker);
          this.ticker = null;
        }
        this.wakePromise = null;
      }
    })();

    return this.wakePromise;
  }
}

export const serverHealth = new ServerHealthManager();

import { useState, useEffect } from 'react';

export function useServerWakeState(): ServerWakeState {
  const [state, setState] = useState<ServerWakeState>(serverHealth.getState());

  useEffect(() => {
    return serverHealth.subscribe(setState);
  }, []);

  return state;
}
