import { WebSocket } from 'ws';
import { IDatabase } from '../db/index.js';
import { QueueService } from './queue.service.js';
import { BlockService } from './block.service.js';
import { IFcmService } from './fcm.service.js';
import { ConnectionManager, WebSocketContext, normalizeNumber } from '../ws/connection-manager.js';
import { canViewPresence } from '../ws/handler.js';
import { config } from '../config.js';
import {
  CallInvite,
  CallAccept,
  CallDecline,
  CallCancel,
  CallEnd,
  CallSignal,
  CallState,
} from '../protocol/index.js';

export type CallStateStatus = 'ringing' | 'accepted' | 'ended';

export type CallEndReason =
  | 'declined'
  | 'busy'
  | 'missed'
  | 'cancelled'
  | 'failed'
  | 'ended'
  | 'unavailable'
  | 'blocked_silent'
  | 'answered_elsewhere';

export interface ActiveCall {
  callId: string;
  caller: string;
  callee: string;
  canonicalCallee: string;
  kind: 'voice' | 'video';
  state: CallStateStatus;
  createdAt: Date;
  acceptedAt?: Date;
  endedAt?: Date;
  endReason?: CallEndReason;
  isBlocked: boolean;
  calleeReachedOnInvite: boolean;
  calleeConnectedDuringRinging: boolean;
  acceptingSocket?: WebSocket;
  ringTimeoutTimer?: NodeJS.Timeout;
}

export class CallService {
  // In-memory active calls: callId -> ActiveCall
  private calls = new Map<string, ActiveCall>();

  // In-memory user active call index: normalizedNumber -> callId
  private userActiveCalls = new Map<string, string>();

  // Rate limit tracking:
  // Caller invites: normalizedCaller -> array of timestamps
  private callerInviteTimestamps = new Map<string, number[]>();
  // Callee invites: "normalizedCaller:normalizedCallee" -> array of timestamps
  private calleeInviteTimestamps = new Map<string, number[]>();
  // Call signals: callId -> array of timestamps
  private callSignalTimestamps = new Map<string, number[]>();

  // Background stale call cleanup interval
  private staleCleanupInterval: NodeJS.Timeout | null = null;

  constructor(
    private db: IDatabase,
    private queueService: QueueService,
    private blockService: BlockService,
    private fcmService: IFcmService,
    private connectionManager: ConnectionManager
  ) {
    this.startStaleCleanup();
  }

  /**
   * Starts periodic stale call cleanup every minute.
   */
  private startStaleCleanup(): void {
    this.staleCleanupInterval = setInterval(() => {
      this.cleanupStaleCalls();
    }, config.CALL_STALE_CLEANUP_INTERVAL_MS);

    this.staleCleanupInterval.unref();
  }

  /**
   * Cleans up stale calls that exceed max duration (4 hours) or linger.
   */
  public cleanupStaleCalls(): void {
    const now = Date.now();

    for (const [callId, call] of this.calls.entries()) {
      if (call.state === 'accepted' && call.acceptedAt) {
        if (now - call.acceptedAt.getTime() > config.CALL_MAX_DURATION_MS) {
          console.log(`[Call Service] Terminating stale call ${callId} exceeding max duration.`);
          this.endCall(callId, 'ended');
        }
      } else if (call.state === 'ringing') {
        // Safety: if ring timer failed to fire and call is past timeout + 5s
        if (now - call.createdAt.getTime() > config.CALL_RING_TIMEOUT_MS + 5000) {
          console.log(`[Call Service] Cleaning up expired ringing call ${callId}.`);
          this.handleRingTimeout(callId);
        }
      }
    }
  }

  /**
   * Checks if user is currently in an active call (ringing or accepted).
   */
  public isUserInCall(userNumber: string): boolean {
    const norm = normalizeNumber(userNumber);
    const existingCallId = this.userActiveCalls.get(norm);
    if (!existingCallId) return false;

    const call = this.calls.get(existingCallId);
    if (!call || call.state === 'ended') {
      this.userActiveCalls.delete(norm);
      return false;
    }
    return true;
  }

  /**
   * Marks user as active in call.
   */
  private markUserInCall(userNumber: string, callId: string): void {
    this.userActiveCalls.set(normalizeNumber(userNumber), callId);
  }

  /**
   * Removes user from active call index.
   */
  private clearUserFromCall(userNumber: string): void {
    this.userActiveCalls.delete(normalizeNumber(userNumber));
  }

  /**
   * Checks sliding-window rate limit for caller invites (max 6/min).
   */
  private checkCallerInviteRateLimit(callerNumber: string): boolean {
    const norm = normalizeNumber(callerNumber);
    const now = Date.now();
    const windowStart = now - 60000;

    let timestamps = this.callerInviteTimestamps.get(norm) || [];
    timestamps = timestamps.filter((t) => t > windowStart);

    if (timestamps.length >= config.CALL_INVITE_RATE_LIMIT_CALLER) {
      return false;
    }

    timestamps.push(now);
    this.callerInviteTimestamps.set(norm, timestamps);
    return true;
  }

  /**
   * Checks sliding-window rate limit for invites to the same callee (max 3/min).
   */
  private checkCalleeInviteRateLimit(callerNumber: string, calleeNumber: string): boolean {
    const key = `${normalizeNumber(callerNumber)}:${normalizeNumber(calleeNumber)}`;
    const now = Date.now();
    const windowStart = now - 60000;

    let timestamps = this.calleeInviteTimestamps.get(key) || [];
    timestamps = timestamps.filter((t) => t > windowStart);

    if (timestamps.length >= config.CALL_INVITE_RATE_LIMIT_CALLEE) {
      return false;
    }

    timestamps.push(now);
    this.calleeInviteTimestamps.set(key, timestamps);
    return true;
  }

  /**
   * Checks sliding-window rate limit for signals per call (max 120/min).
   */
  private checkCallSignalRateLimit(callId: string): boolean {
    const now = Date.now();
    const windowStart = now - 60000;

    let timestamps = this.callSignalTimestamps.get(callId) || [];
    timestamps = timestamps.filter((t) => t > windowStart);

    if (timestamps.length >= config.CALL_SIGNAL_RATE_LIMIT) {
      return false;
    }

    timestamps.push(now);
    this.callSignalTimestamps.set(callId, timestamps);
    return true;
  }

  /**
   * Handles client event: call.invite
   */
  async handleInvite(callerNumber: string, payload: CallInvite, socket: WebSocket): Promise<void> {
    const { callId, to, kind } = payload;

    // 1. Deduplicate call.invite on callId
    if (this.calls.has(callId)) {
      socket.send(
        JSON.stringify({
          type: 'call.failed',
          callId,
          reason: 'duplicate_call_id',
        })
      );
      return;
    }

    // 2. Caller rate limit check
    if (!this.checkCallerInviteRateLimit(callerNumber)) {
      socket.send(
        JSON.stringify({
          type: 'call.failed',
          callId,
          reason: 'rate_limit_exceeded',
        })
      );
      return;
    }

    // 3. Resolve canonical recipient number
    const recipientRow = await this.db.getNumber(to);
    const canonicalCallee = recipientRow?.number || to;

    // 4. Per-callee rate limit check
    if (!this.checkCalleeInviteRateLimit(callerNumber, canonicalCallee)) {
      socket.send(
        JSON.stringify({
          type: 'call.failed',
          callId,
          reason: 'rate_limit_exceeded',
        })
      );
      return;
    }

    // 5. Check if caller is already in an active call
    if (this.isUserInCall(callerNumber)) {
      const oldCallId = this.userActiveCalls.get(normalizeNumber(callerNumber));
      if (oldCallId) {
        this.endCall(oldCallId, 'ended');
      }
    }

    // 6. Block check: Blocked either way
    // Reply to caller as if recipient never answered (rings, then 'missed'), never reveal block.
    // The recipient is never notified.
    const isBlocked = await this.blockService.isBlocked(callerNumber, canonicalCallee);
    if (isBlocked) {
      const call: ActiveCall = {
        callId,
        caller: callerNumber,
        callee: to,
        canonicalCallee,
        kind,
        state: 'ringing',
        createdAt: new Date(),
        isBlocked: true,
        calleeReachedOnInvite: true, // caller sees ringing
        calleeConnectedDuringRinging: false,
      };

      this.calls.set(callId, call);
      this.markUserInCall(callerNumber, callId);

      // Caller receives call.ringing
      socket.send(JSON.stringify({ type: 'call.ringing', callId }));

      // Ring timeout 45 seconds -> missed
      call.ringTimeoutTimer = setTimeout(() => {
        this.handleRingTimeout(callId);
      }, config.CALL_RING_TIMEOUT_MS);
      call.ringTimeoutTimer.unref();
      return;
    }

    // 7. Check if callee is already in a call (busy)
    if (this.isUserInCall(canonicalCallee)) {
      // Callee is busy.
      // Presence privacy: 'busy' must not leak whether callee is online to someone who can't see presence.
      // Treat 'busy' as 'missed' in that case.
      const { canViewOnline } = await canViewPresence(callerNumber, canonicalCallee, this.db);
      const outcomeReason = canViewOnline ? 'busy' : 'missed';

      // Record missed call record for callee in message_queue (24h expiry)
      await this.queueService.enqueue({
        messageId: callId,
        kind: 'call_event',
        senderNumber: callerNumber,
        recipientNumber: canonicalCallee,
        ciphertext: JSON.stringify({
          callId,
          from: callerNumber,
          kind,
          outcome: 'busy',
          timestamp: new Date().toISOString(),
        }),
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      });

      // Callee is not disturbed. Caller gets busy (or missed) reason.
      socket.send(
        JSON.stringify({
          type: 'call.ended',
          callId,
          reason: outcomeReason,
        })
      );
      return;
    }

    // 8. Normal invite: Check connectivity
    const isCalleeOnline = this.connectionManager.isOnline(canonicalCallee);
    let calleeReached = false;
    const nowIso = new Date().toISOString();

    const call: ActiveCall = {
      callId,
      caller: callerNumber,
      callee: to,
      canonicalCallee,
      kind,
      state: 'ringing',
      createdAt: new Date(),
      isBlocked: false,
      calleeReachedOnInvite: false,
      calleeConnectedDuringRinging: isCalleeOnline,
    };

    this.calls.set(callId, call);
    this.markUserInCall(callerNumber, callId);
    this.markUserInCall(canonicalCallee, callId);

    const callerProfile = await this.db.getProfile(callerNumber);
    const callerDisplayName = callerProfile?.displayName || callerNumber;

    if (isCalleeOnline) {
      // Send call.incoming to all callee sockets
      this.connectionManager.sendToNumber(canonicalCallee, {
        type: 'call.incoming',
        callId,
        from: callerNumber,
        callerName: callerDisplayName,
        kind,
        createdAt: nowIso,
      });
      calleeReached = true;
    } else {
      // Send high-priority FCM wake (data-only, no caller details)
      const pushSent = await this.fcmService.sendCallWake(
        canonicalCallee,
        callId,
        'incoming_call'
      );
      if (pushSent) {
        calleeReached = true;
      }
    }

    call.calleeReachedOnInvite = calleeReached;

    if (calleeReached) {
      // Reply call.ringing to the caller once a push is sent or socket reached
      socket.send(JSON.stringify({ type: 'call.ringing', callId }));
    }

    // Start 45 second ring timeout
    call.ringTimeoutTimer = setTimeout(() => {
      this.handleRingTimeout(callId);
    }, config.CALL_RING_TIMEOUT_MS);
    call.ringTimeoutTimer.unref();
  }

  /**
   * Handles ring timeout after 45 seconds.
   */
  private async handleRingTimeout(callId: string): Promise<void> {
    const call = this.calls.get(callId);
    if (!call || call.state !== 'ringing') return;

    if (call.ringTimeoutTimer) {
      clearTimeout(call.ringTimeoutTimer);
      call.ringTimeoutTimer = undefined;
    }

    call.state = 'ended';
    call.endedAt = new Date();

    // Determine end reason: if callee was reached (socket or push) -> 'missed', else 'unavailable'
    const reason = call.calleeReachedOnInvite ? 'missed' : 'unavailable';
    call.endReason = reason;

    // Notify caller
    this.connectionManager.sendToNumber(call.caller, {
      type: 'call.ended',
      callId,
      reason,
    });

    if (!call.isBlocked) {
      // If callee was connected at all, notify them via WebSocket
      if (this.connectionManager.isOnline(call.canonicalCallee)) {
        this.connectionManager.sendToNumber(call.canonicalCallee, {
          type: 'call.ended',
          callId,
          reason,
        });
      }

      // Record 'missed': callee gets missed-call record/push ONLY IF they weren't connected
      if (!call.calleeConnectedDuringRinging) {
        const callerProfile = await this.db.getProfile(call.caller);
        const callerDisplayName = callerProfile?.displayName || call.caller;

        // Queue call_event in message_queue (24 hour expiry)
        await this.queueService.enqueue({
          messageId: callId,
          kind: 'call_event',
          senderNumber: call.caller,
          recipientNumber: call.canonicalCallee,
          ciphertext: JSON.stringify({
            callId,
            from: call.caller,
            callerName: callerDisplayName,
            kind: call.kind,
            outcome: 'missed',
            timestamp: new Date().toISOString(),
          }),
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        });

        // FCM wake-up (data-only, no caller details)
        await this.fcmService.sendCallWake(call.canonicalCallee, callId, 'missed_call');
      }
    }

    this.cleanupCallState(call);
  }

  /**
   * Handles client event: call.accept
   */
  async handleAccept(calleeNumber: string, payload: CallAccept, socket: WebSocket): Promise<void> {
    const { callId } = payload;
    const call = this.calls.get(callId);

    if (!call) {
      socket.send(JSON.stringify({ type: 'call.failed', callId, reason: 'call_not_found' }));
      return;
    }

    const normCallee = normalizeNumber(calleeNumber);
    if (normCallee !== normalizeNumber(call.canonicalCallee) && normCallee !== normalizeNumber(call.callee)) {
      socket.send(JSON.stringify({ type: 'call.failed', callId, reason: 'forbidden' }));
      return;
    }

    if (call.state !== 'ringing') {
      socket.send(JSON.stringify({ type: 'call.failed', callId, reason: 'invalid_call_state' }));
      return;
    }

    // Clear ring timer
    if (call.ringTimeoutTimer) {
      clearTimeout(call.ringTimeoutTimer);
      call.ringTimeoutTimer = undefined;
    }

    call.state = 'accepted';
    call.acceptedAt = new Date();
    call.acceptingSocket = socket;
    call.calleeConnectedDuringRinging = true;

    // Send call.accepted to caller
    this.connectionManager.sendToNumber(call.caller, {
      type: 'call.accepted',
      callId,
    });

    // Send call.accepted to the socket that accepted
    socket.send(JSON.stringify({ type: 'call.accepted', callId }));

    // Multi-socket: Cancel any other sockets of the callee with reason 'answered_elsewhere'
    // To do this, send call.cancelled to all callee sockets EXCEPT the accepting socket
    const calleeSockets = this.connectionManager.getSubscribers(call.canonicalCallee);
    // Note: getSockets is internal in ConnectionManager, so we can dispatch via sendToOtherSockets
    this.cancelOtherCalleeSockets(call.canonicalCallee, socket, callId);
  }

  /**
   * Multi-socket helper: Cancels any other socket of the callee when one answers.
   */
  private cancelOtherCalleeSockets(calleeNumber: string, acceptingSocket: WebSocket, callId: string): void {
    // We send call.cancelled { callId, reason: 'answered_elsewhere' }
    // ConnectionManager has connection sockets; we can broadcast to all matching sockets except acceptingSocket
    const data = JSON.stringify({
      type: 'call.cancelled',
      callId,
      reason: 'answered_elsewhere',
    });

    // We can access or dispatch through connectionManager
    (this.connectionManager as any).connections?.get?.(calleeNumber)?.forEach?.((ctx: WebSocketContext) => {
      if (ctx.socket !== acceptingSocket && ctx.socket.readyState === WebSocket.OPEN) {
        try {
          ctx.socket.send(data);
        } catch {
          // Ignore
        }
      }
    });

    // Also check normalized entries
    for (const [regNum, set] of (this.connectionManager as any).connections?.entries?.() || []) {
      if (normalizeNumber(regNum) === normalizeNumber(calleeNumber)) {
        for (const ctx of set) {
          if (ctx.socket !== acceptingSocket && ctx.socket.readyState === WebSocket.OPEN) {
            try {
              ctx.socket.send(data);
            } catch {
              // Ignore
            }
          }
        }
      }
    }
  }

  /**
   * Handles client event: call.decline
   */
  async handleDecline(calleeNumber: string, payload: CallDecline, socket: WebSocket): Promise<void> {
    const { callId } = payload;
    const call = this.calls.get(callId);

    if (!call) {
      socket.send(JSON.stringify({ type: 'call.failed', callId, reason: 'call_not_found' }));
      return;
    }

    const normCallee = normalizeNumber(calleeNumber);
    if (normCallee !== normalizeNumber(call.canonicalCallee) && normCallee !== normalizeNumber(call.callee)) {
      socket.send(JSON.stringify({ type: 'call.failed', callId, reason: 'forbidden' }));
      return;
    }

    if (call.state !== 'ringing') {
      socket.send(JSON.stringify({ type: 'call.failed', callId, reason: 'invalid_call_state' }));
      return;
    }

    if (call.ringTimeoutTimer) {
      clearTimeout(call.ringTimeoutTimer);
      call.ringTimeoutTimer = undefined;
    }

    call.state = 'ended';
    call.endedAt = new Date();
    call.endReason = 'declined';

    // Send call.declined to caller and callee
    this.connectionManager.sendToNumber(call.caller, {
      type: 'call.declined',
      callId,
      reason: 'declined',
    });

    this.connectionManager.sendToNumber(call.canonicalCallee, {
      type: 'call.declined',
      callId,
      reason: 'declined',
    });

    this.cleanupCallState(call);
  }

  /**
   * Handles client event: call.cancel
   * Sent by caller while in ringing state.
   */
  async handleCancel(callerNumber: string, payload: CallCancel, socket: WebSocket): Promise<void> {
    const { callId } = payload;
    const call = this.calls.get(callId);

    if (!call) {
      socket.send(JSON.stringify({ type: 'call.failed', callId, reason: 'call_not_found' }));
      return;
    }

    if (normalizeNumber(callerNumber) !== normalizeNumber(call.caller)) {
      socket.send(JSON.stringify({ type: 'call.failed', callId, reason: 'forbidden' }));
      return;
    }

    if (call.state !== 'ringing') {
      socket.send(JSON.stringify({ type: 'call.failed', callId, reason: 'invalid_call_state' }));
      return;
    }

    if (call.ringTimeoutTimer) {
      clearTimeout(call.ringTimeoutTimer);
      call.ringTimeoutTimer = undefined;
    }

    call.state = 'ended';
    call.endedAt = new Date();
    call.endReason = 'cancelled';

    // Notify caller
    this.connectionManager.sendToNumber(call.caller, {
      type: 'call.cancelled',
      callId,
      reason: 'cancelled',
    });

    if (!call.isBlocked) {
      // If callee was connected, notify via WebSocket
      if (this.connectionManager.isOnline(call.canonicalCallee)) {
        this.connectionManager.sendToNumber(call.canonicalCallee, {
          type: 'call.cancelled',
          callId,
          reason: 'cancelled',
        });
      }

      // If callee wasn't connected, queue missed_call record and send FCM push
      if (!call.calleeConnectedDuringRinging) {
        const callerProfile = await this.db.getProfile(call.caller);
        const callerDisplayName = callerProfile?.displayName || call.caller;

        await this.queueService.enqueue({
          messageId: callId,
          kind: 'call_event',
          senderNumber: call.caller,
          recipientNumber: call.canonicalCallee,
          ciphertext: JSON.stringify({
            callId,
            from: call.caller,
            callerName: callerDisplayName,
            kind: call.kind,
            outcome: 'cancelled',
            timestamp: new Date().toISOString(),
          }),
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        });

        // FCM wake-up (data-only, no caller details)
        await this.fcmService.sendCallWake(call.canonicalCallee, callId, 'missed_call');
      }
    }

    this.cleanupCallState(call);
  }

  /**
   * Handles client event: call.end
   * Sent by either caller or callee during active call.
   */
  async handleEnd(userNumber: string, payload: CallEnd, socket: WebSocket): Promise<void> {
    const { callId } = payload;
    const call = this.calls.get(callId);

    if (!call) {
      socket.send(JSON.stringify({ type: 'call.failed', callId, reason: 'call_not_found' }));
      return;
    }

    const normUser = normalizeNumber(userNumber);
    const isCaller = normUser === normalizeNumber(call.caller);
    const isCallee = normUser === normalizeNumber(call.canonicalCallee) || normUser === normalizeNumber(call.callee);

    if (!isCaller && !isCallee) {
      socket.send(JSON.stringify({ type: 'call.failed', callId, reason: 'forbidden' }));
      return;
    }

    this.endCall(callId, 'ended');
  }

  /**
   * Ends a call cleanly and notifies participants.
   */
  public endCall(callId: string, reason: CallEndReason): void {
    const call = this.calls.get(callId);
    if (!call || call.state === 'ended') return;

    if (call.ringTimeoutTimer) {
      clearTimeout(call.ringTimeoutTimer);
      call.ringTimeoutTimer = undefined;
    }

    call.state = 'ended';
    call.endedAt = new Date();
    call.endReason = reason;

    // Send call.ended to caller
    this.connectionManager.sendToNumber(call.caller, {
      type: 'call.ended',
      callId,
      reason,
    });

    // Send call.ended to callee if not blocked
    if (!call.isBlocked) {
      this.connectionManager.sendToNumber(call.canonicalCallee, {
        type: 'call.ended',
        callId,
        reason,
      });
    }

    this.cleanupCallState(call);
  }

  /**
   * Handles client event: call.signal
   * Relays WebRTC signaling (offer, answer, candidate) between call participants.
   * Never logs SDP or candidates!
   */
  async handleSignal(userNumber: string, payload: CallSignal, socket: WebSocket): Promise<void> {
    const { callId } = payload;
    const call = this.calls.get(callId);

    if (!call || call.state === 'ended') {
      socket.send(JSON.stringify({ type: 'call.failed', callId, reason: 'call_not_found' }));
      return;
    }

    const normUser = normalizeNumber(userNumber);
    const isCaller = normUser === normalizeNumber(call.caller);
    const isCallee = normUser === normalizeNumber(call.canonicalCallee) || normUser === normalizeNumber(call.callee);

    // Only participants may send signal
    if (!isCaller && !isCallee) {
      socket.send(JSON.stringify({ type: 'call.failed', callId, reason: 'forbidden' }));
      return;
    }

    // Signal rate limit check
    if (!this.checkCallSignalRateLimit(callId)) {
      socket.send(JSON.stringify({ type: 'call.failed', callId, reason: 'rate_limit_exceeded' }));
      return;
    }

    // Payload size check: max 16 KB (16,384 bytes)
    try {
      const payloadStr = typeof payload.payload === 'string' ? payload.payload : JSON.stringify(payload.payload);
      if (new TextEncoder().encode(payloadStr).length > 16384) {
        socket.send(JSON.stringify({ type: 'call.failed', callId, reason: 'signal_payload_too_large' }));
        return;
      }
    } catch {
      socket.send(JSON.stringify({ type: 'call.failed', callId, reason: 'invalid_signal_payload' }));
      return;
    }

    if (call.isBlocked) {
      // Silently ignore if blocked
      return;
    }

    const targetNumber = isCaller ? call.canonicalCallee : call.caller;
    const signalType = payload.signalType || payload.signal || (payload.payload as any)?.type || 'offer';

    // Relay to other participant (never log payload, SDP, or candidates)
    this.connectionManager.sendToNumber(targetNumber, {
      type: 'call.signal',
      callId,
      from: userNumber,
      signalType,
      signal: signalType,
      payload: payload.payload,
    });
  }

  /**
   * Handles client event: call.state (mute / video hints)
   */
  async handleState(userNumber: string, payload: CallState, socket: WebSocket): Promise<void> {
    const { callId, state } = payload;
    const call = this.calls.get(callId);

    if (!call || call.state === 'ended') {
      socket.send(JSON.stringify({ type: 'call.failed', callId, reason: 'call_not_found' }));
      return;
    }

    const normUser = normalizeNumber(userNumber);
    const isCaller = normUser === normalizeNumber(call.caller);
    const isCallee = normUser === normalizeNumber(call.canonicalCallee) || normUser === normalizeNumber(call.callee);

    if (!isCaller && !isCallee) {
      socket.send(JSON.stringify({ type: 'call.failed', callId, reason: 'forbidden' }));
      return;
    }

    const targetNumber = isCaller ? call.canonicalCallee : call.caller;
    this.connectionManager.sendToNumber(targetNumber, {
      type: 'call.state',
      callId,
      from: userNumber,
      state,
    });
  }

  /**
   * Reactive hook when a user connects via WebSocket.
   * If there is an active ringing call for them, deliver call.incoming immediately!
   */
  onUserConnected(userNumber: string): void {
    const norm = normalizeNumber(userNumber);

    for (const call of this.calls.values()) {
      if (
        call.state === 'ringing' &&
        !call.isBlocked &&
        (normalizeNumber(call.canonicalCallee) === norm || normalizeNumber(call.callee) === norm)
      ) {
        call.calleeConnectedDuringRinging = true;

        this.db.getProfile(call.caller).then((callerProfile) => {
          this.connectionManager.sendToNumber(call.canonicalCallee, {
            type: 'call.incoming',
            callId: call.callId,
            from: call.caller,
            callerName: callerProfile?.displayName || call.caller,
            kind: call.kind,
            createdAt: call.createdAt.toISOString(),
          });
        }).catch(() => {
          this.connectionManager.sendToNumber(call.canonicalCallee, {
            type: 'call.incoming',
            callId: call.callId,
            from: call.caller,
            callerName: call.caller,
            kind: call.kind,
            createdAt: call.createdAt.toISOString(),
          });
        });
      }
    }
  }

  /**
   * Reactive hook when a socket closes.
   * If the last socket for a participant drops while in a call, we handle cleanup safely.
   */
  onSocketClosed(userNumber: string, socket: WebSocket): void {
    const norm = normalizeNumber(userNumber);
    const activeCallId = this.userActiveCalls.get(norm);
    if (!activeCallId) return;

    const call = this.calls.get(activeCallId);
    if (!call || call.state === 'ended') return;

    // Check if user still has any remaining open sockets
    const sockets = this.connectionManager.getSockets(userNumber);
    let hasOtherAliveSocket = false;
    if (sockets) {
      for (const ctx of sockets) {
        if (ctx.socket !== socket && ctx.socket.readyState === WebSocket.OPEN) {
          hasOtherAliveSocket = true;
          break;
        }
      }
    }
    if (hasOtherAliveSocket) return;

    // User is completely offline now
    if (call.state === 'ringing') {
      // If caller disconnected while ringing, cancel call
      if (norm === normalizeNumber(call.caller)) {
        this.endCall(activeCallId, 'cancelled');
      }
    } else if (call.state === 'accepted') {
      // If in accepted call and one side disconnected completely, end with 'ended'
      this.endCall(activeCallId, 'ended');
    }
  }

  /**
   * Closes all active calls on server restart / shutdown.
   * Sends call.ended with reason 'failed' to connected sockets.
   */
  closeAll(reason: CallEndReason = 'failed'): void {
    if (this.staleCleanupInterval) {
      clearInterval(this.staleCleanupInterval);
      this.staleCleanupInterval = null;
    }

    for (const [callId, call] of this.calls.entries()) {
      if (call.ringTimeoutTimer) {
        clearTimeout(call.ringTimeoutTimer);
        call.ringTimeoutTimer = undefined;
      }

      call.state = 'ended';
      call.endReason = reason;

      this.connectionManager.sendToNumber(call.caller, {
        type: 'call.ended',
        callId,
        reason,
      });

      if (!call.isBlocked) {
        this.connectionManager.sendToNumber(call.canonicalCallee, {
          type: 'call.ended',
          callId,
          reason,
        });
      }
    }

    this.calls.clear();
    this.userActiveCalls.clear();
    this.callSignalTimestamps.clear();
    this.callerInviteTimestamps.clear();
    this.calleeInviteTimestamps.clear();
  }

  /**
   * Cleans up internal tracking for ended call.
   */
  private cleanupCallState(call: ActiveCall): void {
    this.clearUserFromCall(call.caller);
    this.clearUserFromCall(call.canonicalCallee);
    this.clearUserFromCall(call.callee);
    this.callSignalTimestamps.delete(call.callId);

    // Retain call object in map briefly (e.g. 10s) or delete immediately
    this.calls.delete(call.callId);
  }

  /**
   * For testing: access raw active call state
   */
  getCall(callId: string): ActiveCall | undefined {
    return this.calls.get(callId);
  }

  /**
   * For testing: clear all state
   */
  resetState(): void {
    for (const call of this.calls.values()) {
      if (call.ringTimeoutTimer) {
        clearTimeout(call.ringTimeoutTimer);
      }
    }
    this.calls.clear();
    this.userActiveCalls.clear();
    this.callSignalTimestamps.clear();
    this.callerInviteTimestamps.clear();
    this.calleeInviteTimestamps.clear();
  }
}
