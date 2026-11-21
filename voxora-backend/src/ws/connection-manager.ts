import { WebSocket } from 'ws';
import { config } from '../config.js';

export interface WebSocketContext {
  socket: WebSocket;
  userNumber: string;
  isAlive: boolean;
  messageTimestamps: number[];
  typingTimestamps: number[];
  subscriptions: Set<string>;
  tokenExpTimeout?: NodeJS.Timeout;
}

export function normalizeNumber(num: string): string {
  const clean = num.replace(/\D/g, '');
  return clean.length >= 10 ? clean.slice(-10) : clean;
}

export type ConnectionEventHandler = (userNumber: string) => void | Promise<void>;

export class ConnectionManager {
  // Map: userNumber -> Set of active WebSocketContexts
  private connections = new Map<string, Set<WebSocketContext>>();
  // Map: normalized targetNumber -> Set of subscribed WebSocketContexts
  private subscribers = new Map<string, Set<WebSocketContext>>();
  private heartbeatInterval: NodeJS.Timeout | null = null;

  public onUserOnline?: ConnectionEventHandler;
  public onUserOffline?: ConnectionEventHandler;

  constructor() {
    this.startHeartbeat();
  }

  /**
   * Registers an authenticated WebSocket connection.
   */
  register(userNumber: string, ctx: WebSocketContext): void {
    const wasOnline = this.isOnline(userNumber);

    let set = this.connections.get(userNumber);
    if (!set) {
      set = new Set();
      this.connections.set(userNumber, set);
    }
    set.add(ctx);

    if (!wasOnline) {
      try {
        this.onUserOnline?.(userNumber);
      } catch (err) {
        console.error('[ConnectionManager] Error in onUserOnline:', err);
      }
    }
  }

  /**
   * Unregisters a disconnected or closed WebSocket connection.
   */
  unregister(userNumber: string, ctx: WebSocketContext): void {
    if (ctx.tokenExpTimeout) {
      clearTimeout(ctx.tokenExpTimeout);
    }

    // Clean up subscriptions held by this context
    for (const targetKey of ctx.subscriptions) {
      const subSet = this.subscribers.get(targetKey);
      if (subSet) {
        subSet.delete(ctx);
        if (subSet.size === 0) {
          this.subscribers.delete(targetKey);
        }
      }
    }
    ctx.subscriptions.clear();

    const set = this.connections.get(userNumber);
    if (set) {
      set.delete(ctx);
      if (set.size === 0) {
        this.connections.delete(userNumber);
        // User's last socket has disconnected
        try {
          this.onUserOffline?.(userNumber);
        } catch (err) {
          console.error('[ConnectionManager] Error in onUserOffline:', err);
        }
      }
    }
  }

  /**
   * Subscribes a connection to presence updates of targetNumber.
   * Capped at WS_MAX_PRESENCE_SUBSCRIPTIONS (20).
   */
  subscribe(ctx: WebSocketContext, targetNumber: string): { success: boolean; reason?: string } {
    const norm = normalizeNumber(targetNumber);
    if (ctx.subscriptions.has(norm)) {
      return { success: true };
    }

    if (ctx.subscriptions.size >= config.WS_MAX_PRESENCE_SUBSCRIPTIONS) {
      return { success: false, reason: 'MAX_SUBSCRIPTIONS_EXCEEDED' };
    }

    ctx.subscriptions.add(norm);

    let subSet = this.subscribers.get(norm);
    if (!subSet) {
      subSet = new Set();
      this.subscribers.set(norm, subSet);
    }
    subSet.add(ctx);

    return { success: true };
  }

  /**
   * Unsubscribes a connection from presence updates of targetNumber.
   */
  unsubscribe(ctx: WebSocketContext, targetNumber: string): void {
    const norm = normalizeNumber(targetNumber);
    ctx.subscriptions.delete(norm);

    const subSet = this.subscribers.get(norm);
    if (subSet) {
      subSet.delete(ctx);
      if (subSet.size === 0) {
        this.subscribers.delete(norm);
      }
    }
  }

  /**
   * Retrieves all active contexts subscribed to targetNumber.
   */
  getSubscribers(targetNumber: string): WebSocketContext[] {
    const norm = normalizeNumber(targetNumber);
    const set = this.subscribers.get(norm);
    if (!set) return [];
    return Array.from(set).filter((ctx) => ctx.socket.readyState === WebSocket.OPEN);
  }

  private getSockets(userNumber: string): Set<WebSocketContext> | undefined {
    const direct = this.connections.get(userNumber);
    if (direct && direct.size > 0) return direct;

    const clean = userNumber.replace(/\D/g, '');
    const clean10 = clean.length >= 10 ? clean.slice(-10) : clean;

    for (const [registeredNumber, set] of this.connections.entries()) {
      const regClean = registeredNumber.replace(/\D/g, '');
      const reg10 = regClean.length >= 10 ? regClean.slice(-10) : regClean;
      if (regClean === clean || (clean10.length === 10 && reg10 === clean10)) {
        return set;
      }
    }
    return undefined;
  }

  /**
   * Closes all active WebSocket connections for a user.
   * Default code 4003: "Signed in on another device".
   */
  closeSocketsForUser(userNumber: string, code = 4003, reason = 'Signed in on another device'): void {
    const set = this.getSockets(userNumber);
    if (!set || set.size === 0) return;

    for (const ctx of Array.from(set)) {
      if (ctx.tokenExpTimeout) {
        clearTimeout(ctx.tokenExpTimeout);
      }
      try {
        ctx.socket.close(code, reason);
      } catch {
        // Socket may already be closed
      }
      this.unregister(userNumber, ctx);
    }
  }

  /**
   * Returns true if the user currently has at least one active connection
   * that is alive and socket is open.
   */
  isOnline(userNumber: string): boolean {
    const set = this.getSockets(userNumber);
    if (!set || set.size === 0) return false;
    for (const ctx of set) {
      if (ctx.isAlive && ctx.socket.readyState === WebSocket.OPEN) {
        return true;
      }
    }
    return false;
  }

  /**
   * Sends a payload to all active sockets for a given user.
   * Returns true if sent to at least one socket.
   */
  sendToNumber(userNumber: string, payload: unknown): boolean {
    const set = this.getSockets(userNumber);
    if (!set || set.size === 0) return false;

    const data = JSON.stringify(payload);
    let sent = false;

    for (const ctx of set) {
      if (ctx.socket.readyState === WebSocket.OPEN) {
        try {
          ctx.socket.send(data);
          sent = true;
        } catch {
          // Socket write failed, will be pruned on next heartbeat
        }
      }
    }

    return sent;
  }

  /**
   * Verifies sliding-window rate limit for a socket connection (e.g. 30 messages / 10s).
   * Returns false if rate limit exceeded.
   */
  checkRateLimit(ctx: WebSocketContext): boolean {
    const now = Date.now();
    const windowStart = now - config.WS_RATE_LIMIT_WINDOW_MS;

    // Prune old timestamps
    ctx.messageTimestamps = ctx.messageTimestamps.filter((t) => t > windowStart);

    if (ctx.messageTimestamps.length >= config.WS_RATE_LIMIT_MAX) {
      return false;
    }

    ctx.messageTimestamps.push(now);
    return true;
  }

  /**
   * Verifies sliding-window rate limit for typing events (e.g. 15 events / 5s).
   * Typing events do not count against message rate limit.
   */
  checkTypingRateLimit(ctx: WebSocketContext): boolean {
    const now = Date.now();
    const windowStart = now - config.WS_TYPING_RATE_LIMIT_WINDOW_MS;

    ctx.typingTimestamps = ctx.typingTimestamps.filter((t) => t > windowStart);

    if (ctx.typingTimestamps.length >= config.WS_TYPING_RATE_LIMIT_MAX) {
      return false;
    }

    ctx.typingTimestamps.push(now);
    return true;
  }

  /**
   * Starts periodic heartbeat check every 30 seconds.
   * Dead sockets that failed to reply with pong are dropped.
   */
  private startHeartbeat(): void {
    this.heartbeatInterval = setInterval(() => {
      for (const [userNumber, set] of this.connections.entries()) {
        for (const ctx of set) {
          if (!ctx.isAlive) {
            try {
              ctx.socket.terminate();
            } catch {
              // Ignore termination error
            }
            this.unregister(userNumber, ctx);
            continue;
          }

          ctx.isAlive = false;
          try {
            ctx.socket.ping();
          } catch {
            this.unregister(userNumber, ctx);
          }
        }
      }
    }, config.WS_HEARTBEAT_INTERVAL_MS);

    this.heartbeatInterval.unref();
  }

  /**
   * Closes all connections and stops heartbeat (used in graceful shutdown and test teardown).
   * Code 1012: Service Restarting (signals clients to reconnect with backoff).
   */
  closeAll(code = 1012, reason = 'Server restarting'): void {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }

    for (const [userNumber, set] of this.connections.entries()) {
      for (const ctx of set) {
        if (ctx.tokenExpTimeout) clearTimeout(ctx.tokenExpTimeout);
        try {
          ctx.socket.close(code, reason);
        } catch {
          // Ignore
        }
      }
    }
    this.connections.clear();
    this.subscribers.clear();
  }
}

export const connectionManager = new ConnectionManager();
