import { wsClient } from '../websocket/client';
import { settingsRepository } from '../../database/repositories/settingsRepository';

export interface PresenceInfo {
  online: boolean;
  lastSeen: string | null;
  isTyping: boolean;
}

export function formatLastSeen(isoString: string | null): string {
  if (!isoString) return '';
  try {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return '';

    const now = new Date();
    const timeStr = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

    const isToday =
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate();

    if (isToday) {
      return `last seen today at ${timeStr}`;
    }

    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    const isYesterday =
      d.getFullYear() === yesterday.getFullYear() &&
      d.getMonth() === yesterday.getMonth() &&
      d.getDate() === yesterday.getDate();

    if (isYesterday) {
      return `last seen yesterday at ${timeStr}`;
    }

    const dateStr = d.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: d.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
    });

    return `last seen ${dateStr} at ${timeStr}`;
  } catch {
    return '';
  }
}

function normalize(num: string): string {
  const clean = num.replace(/\D/g, '');
  return clean.length >= 10 ? clean.slice(-10) : clean;
}

class PresenceService {
  // Map normalized number -> PresenceInfo
  private presenceMap = new Map<string, PresenceInfo>();
  // Active subscriptions count: normalized number -> count of active component subscribers
  private activeSubscriptions = new Map<string, number>();
  // Original formatted numbers map: normalized -> original representation
  private originalNumbers = new Map<string, string>();
  // Listeners per normalized number
  private listeners = new Map<string, Set<(info: PresenceInfo) => void>>();
  // Listeners for any typing change: (number: string, isTyping: boolean) => void
  private typingListeners = new Set<(number: string, isTyping: boolean) => void>();

  // Timers for auto-clearing incoming typing indicator (~6s)
  private typingTimeouts = new Map<string, NodeJS.Timeout>();

  // Outgoing typing throttle (~3s)
  private lastTypingSentTime = new Map<string, number>();
  private typingIdleTimers = new Map<string, NodeJS.Timeout>();
  private isLocallyTyping = new Map<string, boolean>();
  private typingIndicatorsEnabled: boolean = true;

  constructor() {
    this.setupWsListeners();
    this.initPrivacyCache();
  }

  private initPrivacyCache() {
    settingsRepository.getPrivacySettings().then((s) => {
      this.typingIndicatorsEnabled = s.typingIndicators;
    }).catch(() => {});

    settingsRepository.subscribe(() => {
      settingsRepository.getPrivacySettings().then((s) => {
        this.typingIndicatorsEnabled = s.typingIndicators;
      }).catch(() => {});
    });
  }

  private setupWsListeners() {
    wsClient.onMessage((data) => {
      if (!data || typeof data !== 'object') return;

      // Handle presence.state
      if (data.type === 'presence.state' && typeof data.number === 'string') {
        const norm = normalize(data.number);
        const current = this.getPresence(data.number);
        const online = data.online === true;
        const lastSeen = typeof data.lastSeen === 'string' ? data.lastSeen : current.lastSeen;

        const updated: PresenceInfo = {
          online,
          lastSeen: online ? null : lastSeen,
          isTyping: current.isTyping,
        };

        this.presenceMap.set(norm, updated);
        this.notify(norm);
        return;
      }

      // Handle presence.online
      if (data.type === 'presence.online' && typeof data.number === 'string') {
        const norm = normalize(data.number);
        const current = this.getPresence(data.number);
        const updated: PresenceInfo = {
          ...current,
          online: true,
          lastSeen: null,
        };
        this.presenceMap.set(norm, updated);
        this.notify(norm);
        return;
      }

      // Handle presence.offline
      if (data.type === 'presence.offline' && typeof data.number === 'string') {
        const norm = normalize(data.number);
        const current = this.getPresence(data.number);
        const updated: PresenceInfo = {
          ...current,
          online: false,
          lastSeen: typeof data.lastSeen === 'string' ? data.lastSeen : current.lastSeen,
        };
        this.presenceMap.set(norm, updated);
        this.notify(norm);
        return;
      }

      // Handle incoming typing.start
      if (data.type === 'typing.start' && typeof data.from === 'string') {
        const norm = normalize(data.from);
        this.setIncomingTyping(data.from, norm, true);
        return;
      }

      // Handle incoming typing.stop
      if (data.type === 'typing.stop' && typeof data.from === 'string') {
        const norm = normalize(data.from);
        this.setIncomingTyping(data.from, norm, false);
        return;
      }
    });

    // Re-subscribe to all active subscriptions on reconnect
    wsClient.onStateChange((state) => {
      if (state === 'authenticated') {
        for (const [norm, count] of this.activeSubscriptions.entries()) {
          if (count > 0) {
            const original = this.originalNumbers.get(norm) || norm;
            wsClient.send({
              type: 'presence.subscribe',
              number: original,
            });
          }
        }
      }
    });
  }

  private setIncomingTyping(originalNum: string, norm: string, isTyping: boolean) {
    const existingTimeout = this.typingTimeouts.get(norm);
    if (existingTimeout) {
      clearTimeout(existingTimeout);
      this.typingTimeouts.delete(norm);
    }

    const current = this.getPresence(norm);
    const updated: PresenceInfo = {
      ...current,
      isTyping,
    };
    this.presenceMap.set(norm, updated);
    this.notify(norm);

    // Notify dashboard typing listeners
    this.typingListeners.forEach((listener) => {
      try {
        listener(originalNum, isTyping);
      } catch {
        // ignore
      }
    });

    // Auto-clear typing indicator after ~6s without refresh
    if (isTyping) {
      const timer = setTimeout(() => {
        this.setIncomingTyping(originalNum, norm, false);
      }, 6000);
      this.typingTimeouts.set(norm, timer);
    }
  }

  public getPresence(number: string): PresenceInfo {
    const norm = normalize(number);
    return (
      this.presenceMap.get(norm) ?? {
        online: false,
        lastSeen: null,
        isTyping: false,
      }
    );
  }

  /**
   * Subscribes to presence updates for a target number.
   * Decrements/unsubscribes when cleanup callback is called.
   */
  public subscribePresence(targetNumber: string, onUpdate?: (info: PresenceInfo) => void): () => void {
    const norm = normalize(targetNumber);
    this.originalNumbers.set(norm, targetNumber);

    const currentCount = this.activeSubscriptions.get(norm) || 0;
    this.activeSubscriptions.set(norm, currentCount + 1);

    if (currentCount === 0) {
      wsClient.send({
        type: 'presence.subscribe',
        number: targetNumber,
      });
    }

    let removeListener: (() => void) | null = null;
    if (onUpdate) {
      removeListener = this.addListener(norm, onUpdate);
      onUpdate(this.getPresence(norm));
    }

    return () => {
      if (removeListener) removeListener();
      const count = (this.activeSubscriptions.get(norm) || 1) - 1;
      if (count <= 0) {
        this.activeSubscriptions.delete(norm);
        wsClient.send({
          type: 'presence.unsubscribe',
          number: targetNumber,
        });
      } else {
        this.activeSubscriptions.set(norm, count);
      }
    };
  }

  private addListener(norm: string, callback: (info: PresenceInfo) => void): () => void {
    let set = this.listeners.get(norm);
    if (!set) {
      set = new Set();
      this.listeners.set(norm, set);
    }
    set.add(callback);

    return () => {
      const s = this.listeners.get(norm);
      if (s) {
        s.delete(callback);
        if (s.size === 0) {
          this.listeners.delete(norm);
        }
      }
    };
  }

  private notify(norm: string) {
    const info = this.getPresence(norm);
    const set = this.listeners.get(norm);
    if (set) {
      set.forEach((cb) => {
        try {
          cb(info);
        } catch {
          // ignore
        }
      });
    }
  }

  public onAnyTypingChange(listener: (number: string, isTyping: boolean) => void): () => void {
    this.typingListeners.add(listener);
    return () => {
      this.typingListeners.delete(listener);
    };
  }

  // -------------------------------------------------------------
  // Outgoing Typing Throttling & Dispatch
  // -------------------------------------------------------------

  /**
   * Called by composer when user enters keystroke:
   * Throttles typing.start to at most once every ~3 seconds.
   * Auto-schedules typing.stop after 5s idle.
   */
  public handleUserKeystroke(targetNumber: string): void {
    if (!this.typingIndicatorsEnabled) {
      return;
    }

    const norm = normalize(targetNumber);
    const now = Date.now();
    const lastSent = this.lastTypingSentTime.get(norm) || 0;

    // Send typing.start if not sent in the last 3000ms
    if (now - lastSent >= 3000 || !this.isLocallyTyping.get(norm)) {
      this.lastTypingSentTime.set(norm, now);
      this.isLocallyTyping.set(norm, true);
      wsClient.send({
        type: 'typing.start',
        to: targetNumber,
      });
    }

    // Reset idle timer: 5s idle sends typing.stop
    const existingIdle = this.typingIdleTimers.get(norm);
    if (existingIdle) clearTimeout(existingIdle);

    const idleTimer = setTimeout(() => {
      this.sendTypingStop(targetNumber);
    }, 5000);
    this.typingIdleTimers.set(norm, idleTimer);
  }

  /**
   * Called on send, input clear, blur, or 5s idle:
   * Sends typing.stop and resets local typing state.
   */
  public sendTypingStop(targetNumber: string): void {
    const norm = normalize(targetNumber);
    const existingIdle = this.typingIdleTimers.get(norm);
    if (existingIdle) {
      clearTimeout(existingIdle);
      this.typingIdleTimers.delete(norm);
    }

    if (this.isLocallyTyping.get(norm)) {
      this.isLocallyTyping.set(norm, false);
      this.lastTypingSentTime.delete(norm);
      wsClient.send({
        type: 'typing.stop',
        to: targetNumber,
      });
    }
  }

  /**
   * Clears all in-memory presence maps, timers, and component subscriptions.
   */
  public reset(): void {
    this.typingTimeouts.forEach((timer) => clearTimeout(timer));
    this.typingTimeouts.clear();

    this.typingIdleTimers.forEach((timer) => clearTimeout(timer));
    this.typingIdleTimers.clear();

    this.presenceMap.clear();
    this.activeSubscriptions.clear();
    this.originalNumbers.clear();
    this.listeners.clear();
    this.typingListeners.clear();
    this.lastTypingSentTime.clear();
    this.isLocallyTyping.clear();
  }
}

export const presenceService = new PresenceService();
