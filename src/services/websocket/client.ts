import { AppState, AppStateStatus } from 'react-native';
import { getBaseUrl, refreshAccessToken } from '../api/client';
import { SecureSession } from '../storage/secureSession';

export type WebSocketState = 'disconnected' | 'connecting' | 'connected' | 'authenticated';
export type MessageListener = (event: any) => void;
export type StateListener = (state: WebSocketState) => void;
export type RevocationListener = (reason: 'signed_in_elsewhere' | 'session_revoked') => void;

class WebSocketClient {
  private socket: WebSocket | null = null;
  private state: WebSocketState = 'disconnected';
  private reconnectAttempts = 0;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private isPaused = false;
  private messageListeners = new Set<MessageListener>();
  private stateListeners = new Set<StateListener>();
  private revocationListeners = new Set<RevocationListener>();
  private appStateSubscription: { remove: () => void } | null = null;
  private authTimeout: NodeJS.Timeout | null = null;
  private isConnecting = false;

  constructor() {
    this.setupAppStateListener();
  }

  private setupAppStateListener() {
    this.appStateSubscription = AppState.addEventListener(
      'change',
      (nextState: AppStateStatus) => {
        if (nextState === 'background') {
          this.isPaused = true;
          this.disconnect();
        } else if (nextState === 'active') {
          this.isPaused = false;
          this.reconnectAttempts = 0;
          this.connect();
        }
      }
    );
  }

  private setState(newState: WebSocketState) {
    if (this.state !== newState) {
      this.state = newState;
      this.stateListeners.forEach((listener) => {
        try {
          listener(newState);
        } catch {
          // Ignore listener error
        }
      });
    }
  }

  public getState(): WebSocketState {
    return this.state;
  }

  public isAuthenticated(): boolean {
    return this.state === 'authenticated';
  }

  public async waitForAuthenticated(timeoutMs = 5000): Promise<boolean> {
    if (this.state === 'authenticated') return true;
    return new Promise((resolve) => {
      let resolved = false;
      const cleanup = () => {
        if (!resolved) {
          resolved = true;
          this.stateListeners.delete(listener);
          clearTimeout(timer);
        }
      };
      const listener: StateListener = (state) => {
        if (state === 'authenticated') {
          cleanup();
          resolve(true);
        }
      };
      const timer = setTimeout(() => {
        cleanup();
        resolve(this.state === 'authenticated');
      }, timeoutMs);
      this.stateListeners.add(listener);
      if (this.state === 'disconnected') {
        this.connect();
      }
    });
  }

  /**
   * Connects to Voxora WebSocket server (/v1/ws).
   */
  public async connect(): Promise<void> {
    if (this.isPaused) return;
    if (this.isConnecting) return;
    if (this.socket && (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING)) {
      return;
    }

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    this.isConnecting = true;
    try {
      const token = await SecureSession.getAccessToken();
      if (!token) {
        // User is not logged in yet
        this.setState('disconnected');
        return;
      }

      const baseUrl = getBaseUrl();
      const wsUrl = baseUrl.replace(/^http/, 'ws') + '/v1/ws';

      this.setState('connecting');
      console.log('[WebSocketClient] Connecting to:', wsUrl);

      this.socket = new WebSocket(wsUrl);

      this.socket.onopen = async () => {
        this.setState('connected');
        console.log('[WebSocketClient] Connected to server, authenticating...');
        // Authenticate within 5s window
        const currentToken = await SecureSession.getAccessToken();
        if (currentToken && this.socket?.readyState === WebSocket.OPEN) {
          this.sendRaw({
            type: 'connection.authenticate',
            accessToken: currentToken,
          });

          // 5-second auth watchdog
          this.authTimeout = setTimeout(() => {
            if (this.state !== 'authenticated') {
              console.warn('[WebSocketClient] Auth timeout watchdog fired');
              this.socket?.close(4001, 'Auth confirmation timeout');
            }
          }, 5000);
        }
      };

      this.socket.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          this.handleIncomingMessage(data);
        } catch {
          // Ignore unparseable raw frame
        }
      };

      this.socket.onerror = () => {
        // Handled in onclose
      };

      this.socket.onclose = async (event) => {
        console.log('[WebSocketClient] onclose event:', event.code, event.reason);
        if (this.authTimeout) {
          clearTimeout(this.authTimeout);
          this.authTimeout = null;
        }

        this.socket = null;
        this.setState('disconnected');

        // Check for session revocation / signed in on another device (4003 or 4002)
        if (event.code === 4003 || event.code === 4002) {
          if (!this.isPaused) {
            const reason = event.code === 4003 ? 'signed_in_elsewhere' : 'session_revoked';
            console.warn(`[WebSocketClient] Closed with code ${event.code} (${reason})`);
            this.notifyRevoked(reason);
          }
          return;
        }

        if (this.isPaused) return;

        // If closed due to token expiry (code 4001), refresh token and retry
        if (event.code === 4001) {
          const newToken = await refreshAccessToken();
          if (newToken) {
            this.reconnectAttempts = 0;
            this.connect();
            return;
          }
        }

        // If closed due to server restart (code 1012), schedule prompt reconnect
        if (event.code === 1012) {
          console.log('[WebSocketClient] Server restarting (1012). Reconnecting...');
          this.scheduleReconnect(2500);
          return;
        }

        this.scheduleReconnect();
      };
    } catch {
      this.setState('disconnected');
      this.scheduleReconnect();
    } finally {
      this.isConnecting = false;
    }
  }

  private notifyRevoked(reason: 'signed_in_elsewhere' | 'session_revoked') {
    this.revocationListeners.forEach((listener) => {
      try {
        listener(reason);
      } catch {
        // Ignore listener error
      }
    });
  }

  private handleIncomingMessage(data: any) {
    if (data.type === 'connection.authenticated') {
      if (this.authTimeout) {
        clearTimeout(this.authTimeout);
        this.authTimeout = null;
      }
      this.setState('authenticated');
      this.reconnectAttempts = 0;
      console.log('[WebSocketClient] Authenticated successfully; syncing queue');

      // Automatically sync offline queue on authentication
      this.sendRaw({ type: 'queue.sync' });

      // Ensure device push token is synced for current authenticated user
      import('../notifications/notificationService')
        .then(({ notificationService }) => {
          notificationService.registerForPushNotifications().catch(() => {});
        })
        .catch(() => {});
    }

    // Broadcast event to all registered listeners
    this.messageListeners.forEach((listener) => {
      try {
        listener(data);
      } catch {
        // Prevent listener error from interrupting dispatcher
      }
    });
  }

  private scheduleReconnect(customDelay?: number) {
    if (this.isPaused || this.reconnectTimer) return;

    const baseDelay = customDelay ?? Math.min(1000 * Math.pow(1.5, this.reconnectAttempts), 60000);
    const jitter = Math.floor(Math.random() * 500);
    const delay = baseDelay + jitter;

    this.reconnectAttempts++;

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  public disconnect(): void {
    if (this.authTimeout) {
      clearTimeout(this.authTimeout);
      this.authTimeout = null;
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.socket) {
      try {
        this.socket.close(1000, 'Normal closure');
      } catch {
        // Ignore
      }
      this.socket = null;
    }
    this.setState('disconnected');
  }

  /**
   * Resets all WebSocket state, aborts connections, and clears listeners.
   */
  public reset(): void {
    this.disconnect();
    this.reconnectAttempts = 0;
    this.messageListeners.clear();
    this.stateListeners.clear();
  }

  /**
   * Sends a payload if authenticated. Returns true if queued/sent, false if offline.
   */
  public send(payload: any): boolean {
    if (this.state !== 'authenticated' || !this.socket || this.socket.readyState !== WebSocket.OPEN) {
      return false;
    }
    return this.sendRaw(payload);
  }

  private sendRaw(payload: any): boolean {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      return false;
    }
    try {
      this.socket.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  public onMessage(listener: MessageListener): () => void {
    this.messageListeners.add(listener);
    return () => {
      this.messageListeners.delete(listener);
    };
  }

  public onStateChange(listener: StateListener): () => void {
    this.stateListeners.add(listener);
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  public onRevoked(listener: RevocationListener): () => void {
    this.revocationListeners.add(listener);
    return () => {
      this.revocationListeners.delete(listener);
    };
  }
}

export const wsClient = new WebSocketClient();
