import { Platform, PermissionsAndroid, Alert } from 'react-native';
import notifee, {
  AndroidForegroundServiceType,
} from 'react-native-notify-kit';
import * as Crypto from 'expo-crypto';
import { router } from 'expo-router';
import { apiClient } from '../api/client';
import { SecureSession } from '../storage/secureSession';
import { blockedRepository } from '../../database/repositories/blockedRepository';
import { contactsRepository } from '../../database/repositories/contactsRepository';
import { callsRepository } from '../../database/repositories/callsRepository';
import { messagesRepository, getConversationId } from '../../database/repositories/messagesRepository';
import { conversationsRepository } from '../../database/repositories/conversationsRepository';
import { voicePlayer } from '../audio/voicePlayer';
import { voiceRecorder } from '../audio/voiceRecorder';
import { webrtcClient } from './webrtcClient';
import { signalingClient } from './signalingClient';
import {
  ActiveCallInfo,
  CallDirection,
  CallKind,
  CallOutcome,
  IceServersResponse,
} from './types';

const RING_TIMEOUT_MS = 45000;
const MEDIA_TIMEOUT_MS = 15000;
const STATS_POLL_INTERVAL_MS = 2000;

class CallManager {
  private activeCall: ActiveCallInfo | null = null;
  private listeners = new Set<(call: ActiveCallInfo | null) => void>();

  // Timers
  private ringTimer: any = null;
  private durationTimer: any = null;
  private statsTimer: any = null;
  private mediaWatchdogTimer: any = null;
  private lastBytesReceived = 0;
  private lastMediaPacketTime = Date.now();
  private pendingLocalCandidates: any[] = [];

  public devAutoAccept = false;

  constructor() {
    this.setupSignalingListeners();
    this.setupForegroundServiceHandler();
  }

  private setupForegroundServiceHandler() {
    if (Platform.OS === 'android') {
      try {
        notifee.registerForegroundService(() => {
          return new Promise(() => {
            // Keep running until stopForegroundService is called
          });
        });
      } catch {
        // Handled silently
      }
    }
  }

  private setupSignalingListeners() {
    signalingClient.setHandler({
      onIncoming: (event) => this.handleIncomingInvite(event),
      onRinging: (event) => this.handleRemoteRinging(event),
      onAccepted: (event) => this.handleRemoteAccepted(event),
      onDeclined: (event) => this.handleRemoteDeclined(event),
      onCancelled: (event) => this.handleRemoteCancelled(event),
      onEnded: (event) => this.handleRemoteEnded(event),
      onSignal: (event) => this.handleIncomingSignal(event),
      onFailed: (event) => this.handleRemoteFailed(event),
    });
  }

  public subscribe(listener: (call: ActiveCallInfo | null) => void): () => void {
    this.listeners.add(listener);
    listener(this.activeCall);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getActiveCall(): ActiveCallInfo | null {
    return this.activeCall;
  }

  private notify() {
    const copy = this.activeCall ? { ...this.activeCall } : null;
    this.listeners.forEach((fn) => {
      try {
        fn(copy);
      } catch {}
    });
  }

  private async getCachedOrFallbackIceServers(): Promise<IceServersResponse> {
    try {
      const res = await apiClient<IceServersResponse>('/v1/calls/ice-servers', {
        timeoutMs: 10000,
      });
      if (res && Array.isArray(res.iceServers) && res.iceServers.length > 0) {
        return res;
      }
    } catch (e) {
      console.warn('[CallManager] Fetch ice-servers failed, using public STUN fallback:', e);
    }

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

  private async ensureMicrophonePermission(): Promise<boolean> {
    if (Platform.OS === 'android') {
      try {
        const granted = await PermissionsAndroid.check(
          PermissionsAndroid.PERMISSIONS.RECORD_AUDIO
        );
        if (granted) return true;

        const result = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
          {
            title: 'Microphone Permission',
            message: 'Voxora needs access to your microphone for voice calling.',
            buttonPositive: 'Allow',
            buttonNegative: 'Deny',
          }
        );
        return result === PermissionsAndroid.RESULTS.GRANTED;
      } catch {
        return false;
      }
    }
    return true;
  }

  private async stopAudioPlaybackAndRecording() {
    try {
      await voicePlayer.stop();
    } catch {}
    try {
      await voiceRecorder.cancelRecording();
    } catch {}
  }

  /**
   * Starts an outgoing voice call to remoteNumber.
   */
  public async startCall(remoteNumber: string, kind: CallKind = 'voice'): Promise<boolean> {
    if (this.activeCall && this.activeCall.state !== 'ended') {
      Alert.alert('Call in Progress', 'You are already in a call.');
      return false;
    }

    // 1. Microphone permission check
    const hasMic = await this.ensureMicrophonePermission();
    if (!hasMic) {
      Alert.alert(
        'Permission Required',
        'Microphone permission is required to make voice calls.'
      );
      return false;
    }

    // 2. Stop conflicting audio sessions
    await this.stopAudioPlaybackAndRecording();

    // 3. Check if contact is blocked
    const isBlocked = await blockedRepository.isBlocked(remoteNumber);
    const callId = Crypto.randomUUID();

    // Fetch contact details for UI
    let remoteName: string | undefined;
    let remoteAvatar: string | null = null;
    let remoteAvatarKind: 'initial' | 'preset' | undefined;
    let remoteAvatarValue: string | undefined;
    try {
      const contact = await contactsRepository.getContactByNumber(remoteNumber);
      if (contact) {
        remoteName = contact.name;
        remoteAvatar = contact.avatarUri || null;
        remoteAvatarKind = contact.avatarKind;
        remoteAvatarValue = contact.avatarValue;
      }
    } catch {}

    // Fetch ICE servers
    const iceResp = await this.getCachedOrFallbackIceServers();

    this.activeCall = {
      callId,
      remoteNumber,
      remoteName,
      remoteAvatar,
      remoteAvatarKind,
      remoteAvatarValue,
      direction: 'outgoing',
      kind,
      state: 'connecting', // Shows "Calling..." initially until callee receives and sends call.ringing!
      startedAt: new Date().toISOString(),
      durationSeconds: 0,
      isMuted: false,
      isSpeakerOn: false,
      isBluetoothOn: false,
      limitedConnectivity: iceResp.limitedConnectivity,
    };
    this.notify();

    // Navigate to active call UI
    router.push('/calls/active');

    // If blocked locally, simulate ring then missed timeout silently
    if (isBlocked) {
      this.ringTimer = setTimeout(() => {
        this.terminateCall('missed', 'Recipient is unavailable');
      }, 15000);
      return true;
    }

    // Send call invite over WebSocket FIRST so server registers the call
    signalingClient.sendInvite(callId, remoteNumber, kind);

    // 45s Ringing timeout safeguard
    this.ringTimer = setTimeout(() => {
      this.terminateCall('missed', 'Call timed out');
    }, RING_TIMEOUT_MS);

    // Initialize WebRTC client
    await webrtcClient.initConnection(iceResp.iceServers, {
      onLocalCandidate: (candidate) => {
        if (!this.activeCall || this.activeCall.callId !== callId || this.activeCall.state === 'ended') return;
        if (this.activeCall.state !== 'connecting' && this.activeCall.state !== 'connected') {
          this.pendingLocalCandidates.push(candidate);
          return;
        }
        signalingClient.sendSignal(callId, 'candidate', candidate);
      },
      onIceConnectionStateChange: (state) => this.handleIceStateChange(state),
      onConnectionStateChange: (state) => this.handleConnectionStateChange(state),
    });

    return true;
  }

  /**
   * Handles incoming invite from signaling server.
   */
  private async handleIncomingInvite(event: {
    callId: string;
    from: string;
    kind: CallKind;
    createdAt: string;
  }) {
    // 0. Deduplicate if this callId is already being processed locally
    if (this.activeCall && this.activeCall.callId === event.callId) {
      return;
    }

    // 1. Check glare condition
    if (this.activeCall && this.activeCall.state === 'outgoing_ringing') {
      if (this.activeCall.remoteNumber === event.from) {
        // Glare! Lower UUID wins
        if (event.callId < this.activeCall.callId) {
          // Remote callId is lower -> remote wins
          signalingClient.sendCancel(this.activeCall.callId);
          await webrtcClient.close();
          this.activeCall = null;
        } else {
          // Local callId is lower -> local wins; decline remote as busy
          signalingClient.sendDecline(event.callId);
          return;
        }
      }
    }

    // 2. Already in an active call -> decline as busy and record missed call
    if (this.activeCall && this.activeCall.state !== 'ended') {
      signalingClient.sendDecline(event.callId);
      await this.saveCallRecord(event.callId, event.from, 'incoming', 'voice', 'busy', 0);
      return;
    }

    // 3. Check blocked contacts -> silently ignore
    const isBlocked = await blockedRepository.isBlocked(event.from);
    if (isBlocked) {
      return;
    }

    // Stop conflicting voice recordings
    await this.stopAudioPlaybackAndRecording();

    // Fetch contact details
    let remoteName: string | undefined;
    let remoteAvatar: string | null = null;
    let remoteAvatarKind: 'initial' | 'preset' | undefined;
    let remoteAvatarValue: string | undefined;
    try {
      const contact = await contactsRepository.getContactByNumber(event.from);
      if (contact) {
        remoteName = contact.name;
        remoteAvatar = contact.avatarUri || null;
        remoteAvatarKind = contact.avatarKind;
        remoteAvatarValue = contact.avatarValue;
      }
    } catch {}

    this.activeCall = {
      callId: event.callId,
      remoteNumber: event.from,
      remoteName,
      remoteAvatar,
      remoteAvatarKind,
      remoteAvatarValue,
      direction: 'incoming',
      kind: event.kind,
      state: 'incoming_ringing',
      startedAt: event.createdAt || new Date().toISOString(),
      durationSeconds: 0,
      isMuted: false,
      isSpeakerOn: false,
      isBluetoothOn: false,
    };
    this.notify();

    // 45s Ring timeout for incoming
    this.ringTimer = setTimeout(() => {
      this.terminateCall('missed', 'Call missed');
    }, RING_TIMEOUT_MS);

    // Show incoming call screen
    router.push('/calls/incoming');

    if (this.devAutoAccept) {
      console.log('[Milestone1-Evidence] Dev auto-accepting incoming call from:', event.from);
      setTimeout(() => {
        this.acceptCall();
      }, 700);
    }
  }

  /**
   * Callee accepts the incoming call.
   */
  public async acceptCall(): Promise<void> {
    if (!this.activeCall || this.activeCall.state !== 'incoming_ringing') {
      return;
    }

    const callId = this.activeCall.callId;
    this.clearRingTimer();

    // Permission check
    const hasMic = await this.ensureMicrophonePermission();
    if (!this.activeCall || this.activeCall.callId !== callId) {
      return;
    }
    if (!hasMic) {
      this.declineCall();
      return;
    }

    this.activeCall.state = 'connecting';
    this.notify();

    // Navigate to active call screen
    router.replace('/calls/active');

    // Fetch ICE servers
    const iceResp = await this.getCachedOrFallbackIceServers();
    if (!this.activeCall || this.activeCall.callId !== callId) {
      return;
    }
    this.activeCall.limitedConnectivity = iceResp.limitedConnectivity;

    await webrtcClient.initConnection(iceResp.iceServers, {
      onLocalCandidate: (candidate) => {
        if (!this.activeCall || this.activeCall.callId !== callId || this.activeCall.state === 'ended') return;
        if (this.activeCall.state !== 'connecting' && this.activeCall.state !== 'connected') {
          this.pendingLocalCandidates.push(candidate);
          return;
        }
        signalingClient.sendSignal(callId, 'candidate', candidate);
      },
      onIceConnectionStateChange: (state) => this.handleIceStateChange(state),
      onConnectionStateChange: (state) => this.handleConnectionStateChange(state),
    });

    // Notify backend and caller
    signalingClient.sendAccept(callId);
    this.flushPendingCandidates(callId);

    // Drain any buffered signals that arrived while ringing
    const buffered = signalingClient.drainBufferedSignals(callId);
    for (const sig of buffered) {
      await this.handleIncomingSignal(sig);
    }
  }

  /**
   * Callee declines the incoming call.
   */
  public async declineCall(): Promise<void> {
    if (!this.activeCall) return;
    const callId = this.activeCall.callId;
    signalingClient.sendDecline(callId);
    await this.terminateCall('declined', 'Call declined');
  }

  /**
   * Caller cancels the outgoing call while ringing.
   */
  public async cancelCall(): Promise<void> {
    if (!this.activeCall) return;
    const callId = this.activeCall.callId;
    signalingClient.sendCancel(callId);
    await this.terminateCall('cancelled', 'Call cancelled');
  }

  /**
   * Either party hangs up the connected or connecting call.
   */
  public async endCall(): Promise<void> {
    if (!this.activeCall) return;
    const callId = this.activeCall.callId;
    signalingClient.sendEnd(callId);
    await this.terminateCall('completed', 'Call ended');
  }

  // Remote signaling events
  private flushPendingCandidates(callId: string) {
    if (this.pendingLocalCandidates.length > 0) {
      for (const cand of this.pendingLocalCandidates) {
        signalingClient.sendSignal(callId, 'candidate', cand);
      }
      this.pendingLocalCandidates = [];
    }
  }

  private handleRemoteRinging(event: { callId: string }) {
    if (this.activeCall && this.activeCall.callId === event.callId) {
      this.activeCall.state = 'outgoing_ringing';
      this.notify();
    }
  }

  private async handleRemoteAccepted(event: { callId: string }) {
    if (!this.activeCall || this.activeCall.callId !== event.callId) return;

    // ONLY the caller creates the initial offer! Callee waits for the offer and answers.
    if (this.activeCall.direction !== 'outgoing') {
      return;
    }

    // Guard against duplicate call.accepted events
    if (this.activeCall.state !== 'outgoing_ringing') {
      return;
    }

    this.clearRingTimer();
    this.activeCall.state = 'connecting';
    this.notify();

    // Caller creates offer and sends to callee
    try {
      const offer = await webrtcClient.createOffer();
      signalingClient.sendSignal(event.callId, 'offer', offer);
      this.flushPendingCandidates(event.callId);
    } catch (e) {
      console.error('[CallManager] Failed to create offer:', e);
      this.terminateCall('failed', 'Failed to initialize media');
    }

    // Drain any buffered candidates
    const buffered = signalingClient.drainBufferedSignals(event.callId);
    for (const sig of buffered) {
      await this.handleIncomingSignal(sig);
    }
  }

  private async handleRemoteDeclined(event: { callId: string; reason?: string }) {
    if (this.activeCall && this.activeCall.callId === event.callId) {
      await this.terminateCall(
        event.reason === 'busy' ? 'busy' : 'declined',
        event.reason === 'busy' ? 'User is busy' : 'Call declined'
      );
    }
  }

  private async handleRemoteCancelled(event: { callId: string; reason?: string }) {
    if (this.activeCall && this.activeCall.callId === event.callId) {
      // If we already accepted the call locally on this device, ignore 'answered_elsewhere'
      if (event.reason === 'answered_elsewhere' && this.activeCall.state !== 'incoming_ringing') {
        return;
      }
      await this.terminateCall('cancelled', 'Caller cancelled');
    }
  }

  private async handleRemoteEnded(event: { callId: string; reason?: string }) {
    if (this.activeCall && this.activeCall.callId === event.callId) {
      await this.terminateCall('completed', 'Call ended by remote');
    }
  }

  private async handleRemoteFailed(event: { callId: string; reason?: string }) {
    if (this.activeCall && this.activeCall.callId === event.callId) {
      await this.terminateCall('failed', event.reason || 'Call failed');
    }
  }

  private async handleIncomingSignal(event: {
    callId: string;
    from?: string;
    type: 'offer' | 'answer' | 'candidate';
    payload: any;
  }) {
    if (!this.activeCall || this.activeCall.callId !== event.callId) {
      return;
    }

    try {
      const sigType =
        event.type ||
        (event.payload?.candidate ? 'candidate' : event.payload?.type);
      if (sigType === 'offer') {
        const answer = await webrtcClient.handleOffer(event.payload);
        if (answer) {
          signalingClient.sendSignal(event.callId, 'answer', answer);
        }
      } else if (sigType === 'answer') {
        await webrtcClient.handleAnswer(event.payload);
      } else if (sigType === 'candidate') {
        await webrtcClient.addIceCandidate(event.payload);
      }
    } catch (err) {
      console.warn('[CallManager] Signal handling error:', err);
    }
  }

  private handleIceStateChange(state: string) {
    if (!this.activeCall || this.activeCall.state === 'ended') return;
    console.log(`[Milestone1-Evidence] ICE Connection State: ${state}, CallState: ${this.activeCall.state}`);

    if (state === 'connected' || state === 'completed') {
      if (this.activeCall.state !== 'connected') {
        this.activeCall.state = 'connected';
        if (!this.activeCall.connectedAt) {
          this.activeCall.connectedAt = new Date().toISOString();
        }
        this.startCallTimers();
        this.showOngoingNotification();
        this.notify();
      }
    } else if (state === 'disconnected') {
      this.activeCall.state = 'reconnecting';
      this.notify();
      // Try ICE restart
      webrtcClient
        .restartIce()
        .then((offer) => {
          if (this.activeCall) {
            signalingClient.sendSignal(this.activeCall.callId, 'offer', offer);
          }
        })
        .catch(() => {});
    } else if (state === 'failed') {
      this.terminateCall('failed', 'Connection lost');
    }
  }

  private handleConnectionStateChange(state: string) {
    if (!this.activeCall || this.activeCall.state === 'ended') return;
    if (state === 'connected' && this.activeCall.state !== 'connected') {
      this.activeCall.state = 'connected';
      if (!this.activeCall.connectedAt) {
        this.activeCall.connectedAt = new Date().toISOString();
      }
      this.startCallTimers();
      this.showOngoingNotification();
      this.notify();
    } else if (state === 'failed') {
      this.terminateCall('failed', 'Peer connection failed');
    }
  }

  private startCallTimers() {
    this.clearCallTimers();

    // 1. Duration counter (every second)
    this.durationTimer = setInterval(() => {
      if (this.activeCall && this.activeCall.state === 'connected') {
        this.activeCall.durationSeconds += 1;
        this.notify();
        this.updateOngoingNotification();
      }
    }, 1000);

    // 2. Stats & Media watchdog (every 2 seconds)
    this.lastMediaPacketTime = Date.now();
    this.lastBytesReceived = 0;

    this.statsTimer = setInterval(async () => {
      if (!this.activeCall || this.activeCall.state !== 'connected') return;

      const stats = await webrtcClient.getStats();
      console.log(
        `[Milestone1-Evidence] Stats -> CandidateType: ${stats.selectedCandidateType || 'host/srflx'}, BytesRecv: ${stats.bytesReceived}, BytesSent: ${stats.bytesSent}, Lost: ${stats.packetsLost}`
      );

      // Check packet activity
      if (stats.bytesReceived > this.lastBytesReceived) {
        this.lastBytesReceived = stats.bytesReceived;
        this.lastMediaPacketTime = Date.now();
        if (this.activeCall.qualityWarning) {
          this.activeCall.qualityWarning = null;
          this.notify();
        }
      } else {
        // No new bytes for a while
        const silentDurationMs = Date.now() - this.lastMediaPacketTime;
        if (silentDurationMs > 6000 && !this.activeCall.qualityWarning) {
          this.activeCall.qualityWarning = 'Poor connection';
          this.notify();
        }
        if (silentDurationMs > MEDIA_TIMEOUT_MS) {
          this.terminateCall('failed', 'Media disconnected');
        }
      }
    }, STATS_POLL_INTERVAL_MS);
  }

  private clearCallTimers() {
    if (this.durationTimer) {
      clearInterval(this.durationTimer);
      this.durationTimer = null;
    }
    if (this.statsTimer) {
      clearInterval(this.statsTimer);
      this.statsTimer = null;
    }
    if (this.mediaWatchdogTimer) {
      clearTimeout(this.mediaWatchdogTimer);
      this.mediaWatchdogTimer = null;
    }
  }

  private clearRingTimer() {
    if (this.ringTimer) {
      clearTimeout(this.ringTimer);
      this.ringTimer = null;
    }
  }

  public toggleMute() {
    if (!this.activeCall) return;
    this.activeCall.isMuted = !this.activeCall.isMuted;
    webrtcClient.setAudioEnabled(!this.activeCall.isMuted);
    this.notify();
  }

  public async toggleSpeaker() {
    if (!this.activeCall) return;
    this.activeCall.isSpeakerOn = !this.activeCall.isSpeakerOn;
    await webrtcClient.setSpeakerphoneOn(this.activeCall.isSpeakerOn);
    this.notify();
  }

  public async toggleBluetooth() {
    if (!this.activeCall) return;
    if (Platform.OS === 'android') {
      try {
        const granted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
          {
            title: 'Bluetooth Permission',
            message: 'Voxora needs permission to route audio through your Bluetooth headset.',
            buttonPositive: 'Allow',
            buttonNegative: 'Deny',
          }
        );
        if (granted === PermissionsAndroid.RESULTS.GRANTED) {
          this.activeCall.isBluetoothOn = !this.activeCall.isBluetoothOn;
          this.notify();
        }
      } catch {
        // Ignored
      }
    }
  }

  private async showOngoingNotification() {
    if (Platform.OS !== 'android' || !this.activeCall) return;

    try {
      await notifee.displayNotification({
        id: 'active_call',
        title: this.activeCall.remoteName || this.activeCall.remoteNumber,
        body: 'Ongoing voice call',
        android: {
          channelId: 'calls',
          asForegroundService: true,
          ongoing: true,
          foregroundServiceTypes: [
            AndroidForegroundServiceType.FOREGROUND_SERVICE_TYPE_MICROPHONE,
          ],
          actions: [
            {
              title: 'End',
              pressAction: { id: 'end_call' },
            },
          ],
        },
      });
    } catch {
      try {
        await notifee.displayNotification({
          id: 'active_call',
          title: this.activeCall.remoteName || this.activeCall.remoteNumber,
          body: 'Ongoing voice call',
          android: {
            channelId: 'calls',
            ongoing: true,
            actions: [
              {
                title: 'End',
                pressAction: { id: 'end_call' },
              },
            ],
          },
        });
      } catch {}
    }
  }

  private async updateOngoingNotification() {
    if (Platform.OS !== 'android' || !this.activeCall) return;

    try {
      const mins = Math.floor(this.activeCall.durationSeconds / 60);
      const secs = this.activeCall.durationSeconds % 60;
      const timeStr = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

      await notifee.displayNotification({
        id: 'active_call',
        title: this.activeCall.remoteName || this.activeCall.remoteNumber,
        body: `Call in progress (${timeStr})`,
        android: {
          channelId: 'calls',
          asForegroundService: true,
          ongoing: true,
          foregroundServiceTypes: [
            AndroidForegroundServiceType.FOREGROUND_SERVICE_TYPE_MICROPHONE,
          ],
          actions: [
            {
              title: 'End',
              pressAction: { id: 'end_call' },
            },
          ],
        },
      });
    } catch {
      try {
        const mins = Math.floor(this.activeCall.durationSeconds / 60);
        const secs = this.activeCall.durationSeconds % 60;
        const timeStr = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

        await notifee.displayNotification({
          id: 'active_call',
          title: this.activeCall.remoteName || this.activeCall.remoteNumber,
          body: `Call in progress (${timeStr})`,
          android: {
            channelId: 'calls',
            ongoing: true,
            actions: [
              {
                title: 'End',
                pressAction: { id: 'end_call' },
              },
            ],
          },
        });
      } catch {}
    }
  }

  private async dismissOngoingNotification() {
    if (Platform.OS !== 'android') return;
    try {
      await notifee.stopForegroundService();
      await notifee.cancelNotification('active_call');
    } catch {
      // Ignored
    }
  }

  private async saveCallRecord(
    callId: string,
    phoneNumber: string,
    direction: CallDirection,
    kind: CallKind,
    outcome: CallOutcome,
    duration: number,
    startedAt: string = new Date().toISOString()
  ) {
    try {
      await callsRepository.addCall({
        id: Crypto.randomUUID(),
        callId,
        phoneNumber,
        direction,
        kind,
        outcome,
        duration,
        startedAt,
        connectedAt: duration > 0 ? startedAt : null,
        endedAt: new Date().toISOString(),
      });
    } catch (e) {
      console.warn('[CallManager] Save call record failed:', e);
    }
  }

  private async insertChatCallMessage(
    remoteNumber: string,
    direction: CallDirection,
    outcome: CallOutcome,
    duration: number,
    remoteName?: string
  ) {
    try {
      const session = await SecureSession.getSession();
      const myNumber = session?.number || '';
      if (!myNumber) return;

      const conversationId = getConversationId(remoteNumber);
      const mins = Math.floor(duration / 60);
      const secs = duration % 60;
      const durationStr = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

      let body = 'Voice call';
      if (outcome === 'completed') {
        body = `Voice call (${durationStr})`;
      } else if (outcome === 'missed') {
        body = direction === 'incoming' ? 'Missed voice call' : 'Unanswered voice call';
      } else if (outcome === 'declined') {
        body = 'Declined voice call';
      } else if (outcome === 'cancelled') {
        body = 'Cancelled voice call';
      } else if (outcome === 'busy') {
        body = 'User busy';
      } else {
        body = 'Call failed';
      }

      const msg = {
        id: Crypto.randomUUID(),
        conversationId,
        senderNumber: direction === 'outgoing' ? myNumber : remoteNumber,
        type: 'call' as const,
        body,
        createdAt: new Date().toISOString(),
        status: 'delivered' as const,
      };

      await messagesRepository.addMessage(msg);
      await conversationsRepository.updateLastMessage({
        conversationId,
        phoneNumber: remoteNumber,
        name: remoteName,
        message: body,
        status: 'delivered',
      });
    } catch (e) {
      console.warn('[CallManager] Failed to insert inline call message:', e);
    }
  }

  private async terminateCall(outcome: CallOutcome, _endMessage?: string) {
    console.log('[CallManager] terminateCall called:', outcome, _endMessage);
    this.pendingLocalCandidates = [];
    this.clearRingTimer();
    this.clearCallTimers();
    await this.dismissOngoingNotification();

    if (!this.activeCall) {
      await webrtcClient.close();
      return;
    }

    const {
      callId,
      remoteNumber,
      direction,
      kind,
      state,
      startedAt,
      durationSeconds,
      remoteName,
    } = this.activeCall;

    // Send server signaling termination if not already sent
    if (state === 'outgoing_ringing') {
      signalingClient.sendCancel(callId);
    } else if (state === 'incoming_ringing') {
      signalingClient.sendDecline(callId);
    } else if (state !== 'ended') {
      signalingClient.sendEnd(callId);
    }

    // Actual outcome derivation
    let finalOutcome = outcome;
    if (this.activeCall?.connectedAt && durationSeconds > 0) {
      finalOutcome = 'completed';
    }

    if (this.activeCall) {
      this.activeCall.state = 'ended';
      this.notify();
    }

    // Save record to SQLite
    await this.saveCallRecord(
      callId,
      remoteNumber,
      direction,
      kind,
      finalOutcome,
      durationSeconds,
      startedAt
    );

    // Insert inline chat call event
    await this.insertChatCallMessage(
      remoteNumber,
      direction,
      finalOutcome,
      durationSeconds,
      remoteName
    );

    await webrtcClient.close();

    setTimeout(() => {
      if (this.activeCall?.callId === callId) {
        this.activeCall = null;
        this.notify();
      }
    }, 1800);
  }
}

export const callManager = new CallManager();
