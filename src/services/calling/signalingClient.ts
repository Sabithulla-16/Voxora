import { wsClient } from '../websocket/client';
import { CallKind } from './types';

export interface SignalingHandler {
  onIncoming?: (event: { callId: string; from: string; kind: CallKind; createdAt: string }) => void;
  onRinging?: (event: { callId: string }) => void;
  onAccepted?: (event: { callId: string }) => void;
  onDeclined?: (event: { callId: string; reason?: string }) => void;
  onCancelled?: (event: { callId: string; reason?: string }) => void;
  onEnded?: (event: { callId: string; reason?: string }) => void;
  onSignal?: (event: { callId: string; from: string; type: 'offer' | 'answer' | 'candidate'; payload: any }) => void;
  onFailed?: (event: { callId: string; reason?: string }) => void;
  onState?: (event: { callId: string; from: string; state: any }) => void;
}

export class SignalingClient {
  private handler: SignalingHandler | null = null;
  private unsubscribeWs: (() => void) | null = null;
  private signalBuffer = new Map<string, { callId: string; type: 'offer' | 'answer' | 'candidate'; from: string; payload: any }[]>();

  constructor() {
    this.setupListener();
  }

  private setupListener() {
    this.unsubscribeWs = wsClient.onMessage((event: any) => {
      if (!event || typeof event.type !== 'string' || !event.type.startsWith('call.')) {
        return;
      }
      console.log('[SignalingClient] WS Event:', JSON.stringify(event));

      this.handleServerEvent(event);
    });
  }

  public setHandler(handler: SignalingHandler | null) {
    this.handler = handler;
    if (handler && handler.onSignal && this.signalBuffer.size > 0) {
      for (const [, signals] of this.signalBuffer.entries()) {
        for (const sig of signals) {
          try {
            handler.onSignal(sig);
          } catch (err) {
            console.warn('[SignalingClient] Error delivering buffered signal:', err);
          }
        }
      }
      this.signalBuffer.clear();
    }
  }

  private handleServerEvent(event: any) {
    switch (event.type) {
      case 'call.incoming':
        this.handler?.onIncoming?.({
          callId: event.callId,
          from: event.from,
          kind: event.kind || 'voice',
          createdAt: event.createdAt || new Date().toISOString(),
        });
        break;

      case 'call.ringing':
        this.handler?.onRinging?.({
          callId: event.callId,
        });
        break;

      case 'call.accepted':
        this.handler?.onAccepted?.({
          callId: event.callId,
        });
        break;

      case 'call.declined':
        this.handler?.onDeclined?.({
          callId: event.callId,
          reason: event.reason,
        });
        break;

      case 'call.cancelled':
        this.handler?.onCancelled?.({
          callId: event.callId,
          reason: event.reason,
        });
        break;

      case 'call.ended':
        this.handler?.onEnded?.({
          callId: event.callId,
          reason: event.reason,
        });
        break;

      case 'call.signal': {
        const sigType =
          event.signalType ||
          event.signal ||
          (event.payload?.candidate ? 'candidate' : event.payload?.type);
        if (this.handler?.onSignal) {
          this.handler.onSignal({
            callId: event.callId,
            from: event.from,
            type: sigType,
            payload: event.payload,
          });
        } else {
          // Buffer signal if handler not ready yet
          const list = this.signalBuffer.get(event.callId) || [];
          if (list.length < 30) {
            list.push({
              callId: event.callId,
              from: event.from,
              type: sigType,
              payload: event.payload,
            });
            this.signalBuffer.set(event.callId, list);
          }
        }
        break;
      }

      case 'call.failed':
        this.handler?.onFailed?.({
          callId: event.callId,
          reason: event.reason,
        });
        break;

      case 'call.state':
        this.handler?.onState?.({
          callId: event.callId,
          from: event.from,
          state: event.state,
        });
        break;
    }
  }

  public drainBufferedSignals(callId: string): { callId: string; type: 'offer' | 'answer' | 'candidate'; from: string; payload: any }[] {
    const list = this.signalBuffer.get(callId) || [];
    this.signalBuffer.delete(callId);
    return list;
  }

  public clearBuffer(callId: string) {
    this.signalBuffer.delete(callId);
  }

  private sendPayload(payload: any): boolean {
    console.log('[SignalingClient] OUTGOING:', payload.type, payload.callId, payload.signalType || '');
    return wsClient.send(payload);
  }

  public async sendInvite(callId: string, to: string, kind: CallKind = 'voice'): Promise<boolean> {
    if (!wsClient.isAuthenticated()) {
      await wsClient.waitForAuthenticated(3000);
    }
    return this.sendPayload({
      type: 'call.invite',
      callId,
      to,
      kind,
    });
  }

  public async sendAccept(callId: string): Promise<boolean> {
    if (!wsClient.isAuthenticated()) {
      await wsClient.waitForAuthenticated(3000);
    }
    return this.sendPayload({
      type: 'call.accept',
      callId,
    });
  }

  public async sendDecline(callId: string): Promise<boolean> {
    if (!wsClient.isAuthenticated()) {
      await wsClient.waitForAuthenticated(2000);
    }
    return this.sendPayload({
      type: 'call.decline',
      callId,
    });
  }

  public async sendCancel(callId: string): Promise<boolean> {
    if (!wsClient.isAuthenticated()) {
      await wsClient.waitForAuthenticated(2000);
    }
    return this.sendPayload({
      type: 'call.cancel',
      callId,
    });
  }

  public async sendEnd(callId: string): Promise<boolean> {
    if (!wsClient.isAuthenticated()) {
      await wsClient.waitForAuthenticated(2000);
    }
    return this.sendPayload({
      type: 'call.end',
      callId,
    });
  }

  public async sendSignal(callId: string, type: 'offer' | 'answer' | 'candidate', payload: any): Promise<boolean> {
    if (!wsClient.isAuthenticated()) {
      await wsClient.waitForAuthenticated(3000);
    }
    return this.sendPayload({
      type: 'call.signal',
      callId,
      signalType: type,
      payload,
    });
  }

  public sendState(callId: string, state: any): boolean {
    return wsClient.send({
      type: 'call.state',
      callId,
      state,
    });
  }

  public cleanup() {
    if (this.unsubscribeWs) {
      this.unsubscribeWs();
      this.unsubscribeWs = null;
    }
    this.signalBuffer.clear();
    this.handler = null;
  }
}

export const signalingClient = new SignalingClient();
