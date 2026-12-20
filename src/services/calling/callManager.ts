import { Platform, PermissionsAndroid, Alert, Linking, AppState, AppStateStatus } from 'react-native';
import notifee, {
  AndroidForegroundServiceType,
} from 'react-native-notify-kit';
import * as Crypto from 'expo-crypto';
import { router } from 'expo-router';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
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
import {
  NOTIFICATION_SMALL_ICON,
  NOTIFICATION_ACCENT_COLOR,
  NOTIFICATION_LARGE_ICON,
} from '../notifications/notificationService';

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
  private wasCameraOnBeforeBackground = false;
  private terminatedCallIds = new Set<string>();
  private pendingAnswerCallId?: string;

  public devAutoAccept = false;

  public setPendingAnswer(callId: string) {
    this.pendingAnswerCallId = callId;
    if (this.activeCall && this.activeCall.callId === callId && this.activeCall.state === 'incoming_ringing') {
      this.pendingAnswerCallId = undefined;
      this.acceptCall();
    }
  }

  constructor() {
    this.setupSignalingListeners();
    this.setupForegroundServiceHandler();
    this.setupAppStateListener();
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

  private setupAppStateListener() {
    AppState.addEventListener('change', (nextAppState: AppStateStatus) => {
      if (!this.activeCall || this.activeCall.state === 'ended') return;
      if (this.activeCall.kind !== 'video') return;

      if (nextAppState === 'background' || nextAppState === 'inactive') {
        if (!this.activeCall.isLocalCameraOff) {
          this.wasCameraOnBeforeBackground = true;
          webrtcClient.setVideoEnabled(false);
          this.activeCall.isLocalCameraOff = true;
          this.notify();
          signalingClient.sendState(this.activeCall.callId, {
            type: 'camera_toggle',
            isCameraOff: true,
          });
        }
      } else if (nextAppState === 'active') {
        if (this.wasCameraOnBeforeBackground) {
          this.wasCameraOnBeforeBackground = false;
          webrtcClient.setVideoEnabled(true);
          this.activeCall.isLocalCameraOff = false;
          this.notify();
          signalingClient.sendState(this.activeCall.callId, {
            type: 'camera_toggle',
            isCameraOff: false,
          });
        }
      }
    });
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
      onState: (event) => this.handleRemoteState(event),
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
            message: 'Voxora needs access to your microphone for calls.',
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

  public async ensureCameraPermission(): Promise<boolean> {
    if (Platform.OS === 'android') {
      try {
        const granted = await PermissionsAndroid.check(
          PermissionsAndroid.PERMISSIONS.CAMERA
        );
        if (granted) return true;

        const result = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.CAMERA,
          {
            title: 'Camera Permission',
            message: 'Voxora needs access to your camera for video calls.',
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
   * Starts an outgoing call (voice or video) to remoteNumber.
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
        'Microphone permission is required to make calls.'
      );
      return false;
    }

    // 2. Camera permission check for video call
    let isLocalCameraOff = false;
    if (kind === 'video') {
      const hasCam = await this.ensureCameraPermission();
      if (!hasCam) {
        Alert.alert(
          'Camera Permission Denied',
          'Voxora needs camera access for video calls. Would you like to call with voice only?',
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Call with Voice Only',
              onPress: () => {
                this.startCall(remoteNumber, 'voice');
              },
            },
            {
              text: 'Open Settings',
              onPress: () => {
                Linking.openSettings();
              },
            },
          ]
        );
        return false;
      }
    }

    // 3. Stop conflicting audio sessions
    await this.stopAudioPlaybackAndRecording();

    // 4. Check if contact is blocked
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
      state: 'connecting',
      startedAt: new Date().toISOString(),
      durationSeconds: 0,
      isMuted: false,
      isSpeakerOn: kind === 'video', // Loudspeaker default for video
      isBluetoothOn: false,
      isLocalCameraOff,
      isRemoteCameraOff: false,
      isFrontCamera: true,
      limitedConnectivity: iceResp.limitedConnectivity,
    };
    this.notify();

    // Keep screen awake for video calls
    if (kind === 'video') {
      activateKeepAwakeAsync('active_video_call').catch(() => {});
      router.push('/calls/video');
    } else {
      router.push('/calls/active');
    }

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
    await webrtcClient.initConnection(
      iceResp.iceServers,
      {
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
        onRemoteStream: () => {
          this.notify();
        },
      },
      kind,
      isLocalCameraOff
    );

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

    // 2. Already in an active call -> decline as busy and record missed call quietly
    if (this.activeCall && this.activeCall.state !== 'ended') {
      signalingClient.sendDecline(event.callId);
      await this.saveCallRecord(event.callId, event.from, 'incoming', event.kind || 'voice', 'missed', 0);
      try {
        const { notificationService } = await import('../notifications/notificationService');
        await notificationService.showMissedCallNotification({
          callId: event.callId,
          callerNumber: event.from,
          kind: event.kind || 'voice',
        });
      } catch {}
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

    // If caller is not in local contacts, resolve what they saved while creating account
    if (!remoteName || remoteName === event.from) {
      if ((event as any).callerName && (event as any).callerName !== event.from) {
        remoteName = (event as any).callerName;
      } else {
        try {
          const { NumbersApi } = await import('../api/numbers');
          const lookup = await NumbersApi.lookupNumber(event.from);
          if (lookup?.profile?.displayName) {
            remoteName = lookup.profile.displayName;
            if (!remoteAvatar && lookup.profile.avatar) {
              remoteAvatarKind = lookup.profile.avatar.kind === 'photo' ? 'initial' : lookup.profile.avatar.kind;
              remoteAvatarValue = lookup.profile.avatar.value;
            }
          }
        } catch {}
      }
    }

    this.activeCall = {
      callId: event.callId,
      remoteNumber: event.from,
      remoteName,
      remoteAvatar,
      remoteAvatarKind,
      remoteAvatarValue,
      direction: 'incoming',
      kind: event.kind || 'voice',
      state: 'incoming_ringing',
      startedAt: event.createdAt || new Date().toISOString(),
      durationSeconds: 0,
      isMuted: false,
      isSpeakerOn: event.kind === 'video',
      isBluetoothOn: false,
      isLocalCameraOff: false,
      isRemoteCameraOff: false,
      isFrontCamera: true,
    };
    this.notify();

    // 45s Ring timeout for incoming
    this.ringTimer = setTimeout(() => {
      this.terminateCall('missed', 'Call missed');
    }, RING_TIMEOUT_MS);

    // Show incoming call screen
    router.push('/calls/incoming');

    // If app is not active (in background), also display high-priority heads-up notification with caller name
    if (AppState.currentState !== 'active') {
      try {
        const notifee = (await import('react-native-notify-kit')).default;
        const { AndroidCategory, AndroidImportance } = await import('react-native-notify-kit');
        const isVideo = event.kind === 'video';
        await notifee.displayNotification({
          id: `call_${event.callId}`,
          title: remoteName || event.from,
          body: isVideo ? 'Incoming video call' : 'Incoming voice call',
          android: {
            channelId: 'calls',
            category: AndroidCategory.CALL,
            importance: AndroidImportance.HIGH,
            fullScreenAction: {
              id: 'full_screen_call',
              launchActivity: 'default',
            },
            pressAction: {
              id: 'default',
              launchActivity: 'default',
            },
            actions: [
              {
                title: 'Decline',
                pressAction: { id: 'decline_call' },
              },
              {
                title: isVideo ? 'Accept Video' : 'Accept',
                pressAction: { id: 'accept_call', launchActivity: 'default' },
              },
            ],
          },
          data: {
            callId: event.callId,
            phoneNumber: event.from,
            type: 'incoming_call',
            kind: event.kind || 'voice',
          },
        });
      } catch {}
    }

    if (this.pendingAnswerCallId && this.pendingAnswerCallId === event.callId) {
      this.pendingAnswerCallId = undefined;
      setTimeout(() => {
        this.acceptCall();
      }, 300);
    }

    if (this.devAutoAccept) {
      console.log('[AutoAccept] Auto-accepting incoming call from:', event.from);
      setTimeout(() => {
        this.acceptCall();
      }, 700);
    }
  }

  /**
   * Callee accepts the incoming call.
   */
  public async acceptCall(options?: { answerWithVoiceOnly?: boolean }): Promise<void> {
    if (!this.activeCall || this.activeCall.state !== 'incoming_ringing') {
      return;
    }

    const callId = this.activeCall.callId;
    const isVideo = this.activeCall.kind === 'video';
    const answerVoiceOnly = !!options?.answerWithVoiceOnly;

    this.clearRingTimer();
    try { await notifee.cancelNotification(`call_${callId}`); } catch {}

    // Microphone permission check
    const hasMic = await this.ensureMicrophonePermission();
    if (!this.activeCall || this.activeCall.callId !== callId) return;
    if (!hasMic) {
      this.declineCall();
      return;
    }

    // Camera permission check if video call and not answering voice-only
    let localCamOff = false;
    if (isVideo) {
      if (answerVoiceOnly) {
        localCamOff = true;
      } else {
        const hasCam = await this.ensureCameraPermission();
        if (!this.activeCall || this.activeCall.callId !== callId) return;
        if (!hasCam) {
          console.log('[CallManager] Camera permission not granted, falling back to voice-only for this video call');
          localCamOff = true;
        }
      }
    }

    this.activeCall.state = 'connecting';
    this.activeCall.isLocalCameraOff = localCamOff;
    this.notify();

    // Navigate to appropriate screen
    if (isVideo) {
      activateKeepAwakeAsync('active_video_call').catch(() => {});
      router.replace('/calls/video');
    } else {
      router.replace('/calls/active');
    }

    // Fetch ICE servers
    const iceResp = await this.getCachedOrFallbackIceServers();
    if (!this.activeCall || this.activeCall.callId !== callId) {
      return;
    }
    this.activeCall.limitedConnectivity = iceResp.limitedConnectivity;

    await webrtcClient.initConnection(
      iceResp.iceServers,
      {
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
        onRemoteStream: () => {
          this.notify();
        },
      },
      this.activeCall.kind,
      localCamOff
    );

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
  public async declineCall(targetCallId?: string): Promise<void> {
    const callId = targetCallId || this.activeCall?.callId;
    if (!callId) return;
    signalingClient.sendDecline(callId);
    try {
      await notifee.cancelNotification(`call_${callId}`);
    } catch {}
    if (this.activeCall && this.activeCall.callId === callId) {
      await this.terminateCall('declined', 'Call declined');
    }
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

    if (this.activeCall.direction !== 'outgoing') {
      return;
    }

    if (this.activeCall.state !== 'outgoing_ringing') {
      return;
    }

    this.activeCall.state = 'connecting';
    this.clearRingTimer();
    notifee.cancelNotification(`call_${this.activeCall.callId}`).catch(() => {});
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

  private async handleRemoteState(event: {
    callId: string;
    from: string;
    state: any;
  }) {
    if (!this.activeCall || this.activeCall.callId !== event.callId) return;

    const state = event.state;
    if (!state) return;

    if (state.type === 'camera_toggle') {
      this.activeCall.isRemoteCameraOff = !!state.isCameraOff;
      this.notify();
    } else if (state.type === 'upgrade_request') {
      // Voice to Video upgrade requested by remote
      Alert.alert(
        'Switch to Video Call',
        `${this.activeCall.remoteName || this.activeCall.remoteNumber} wants to switch to a video call.`,
        [
          {
            text: 'Decline',
            style: 'cancel',
            onPress: () => {
              signalingClient.sendState(this.activeCall!.callId, {
                type: 'upgrade_response',
                accepted: false,
              });
            },
          },
          {
            text: 'Accept',
            onPress: async () => {
              const hasCam = await this.ensureCameraPermission();
              if (!hasCam) {
                signalingClient.sendState(this.activeCall!.callId, {
                  type: 'upgrade_response',
                  accepted: false,
                });
                return;
              }
              signalingClient.sendState(this.activeCall!.callId, {
                type: 'upgrade_response',
                accepted: true,
              });
              await this.performUpgradeToVideo(false);
            },
          },
        ]
      );
    } else if (state.type === 'upgrade_response') {
      if (this.activeCall) {
        this.activeCall.upgradePending = false;
        this.notify();
      }
      if (state.accepted) {
        await this.performUpgradeToVideo(true);
      } else {
        Alert.alert('Upgrade Declined', 'Remote party declined switching to video.');
      }
    }
  }

  public async requestUpgradeToVideo(): Promise<void> {
    if (!this.activeCall || this.activeCall.state !== 'connected' || this.activeCall.kind === 'video') {
      return;
    }

    const hasCam = await this.ensureCameraPermission();
    if (!hasCam) {
      Alert.alert('Permission Required', 'Camera permission is required to switch to video.');
      return;
    }

    this.activeCall.upgradePending = true;
    this.notify();

    signalingClient.sendState(this.activeCall.callId, {
      type: 'upgrade_request',
      kind: 'video',
    });
  }

  private async performUpgradeToVideo(isInitiator: boolean): Promise<void> {
    if (!this.activeCall) return;

    try {
      await webrtcClient.addVideoTrack();
      this.activeCall.kind = 'video';
      this.activeCall.isSpeakerOn = true;
      this.activeCall.isLocalCameraOff = false;
      this.activeCall.isFrontCamera = true;
      this.activeCall.upgradePending = false;
      await webrtcClient.setSpeakerphoneOn(true);

      if (isInitiator) {
        const offer = await webrtcClient.createOffer();
        signalingClient.sendSignal(this.activeCall.callId, 'offer', offer);
      }

      activateKeepAwakeAsync('active_video_call').catch(() => {});
      router.replace('/calls/video');
      this.notify();
    } catch (e) {
      console.warn('[CallManager] Failed to upgrade to video:', e);
    }
  }

  private handleIceStateChange(state: string) {
    if (!this.activeCall || this.activeCall.state === 'ended') return;
    console.log(`[CallManager] ICE Connection State: ${state}, CallState: ${this.activeCall.state}`);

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
        `[CallManager] Stats -> CandidateType: ${stats.selectedCandidateType || 'host/srflx'}, BytesRecv: ${stats.bytesReceived}, BytesSent: ${stats.bytesSent}, Lost: ${stats.packetsLost}`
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

  public toggleCamera() {
    if (!this.activeCall || this.activeCall.kind !== 'video') return;
    this.activeCall.isLocalCameraOff = !this.activeCall.isLocalCameraOff;
    webrtcClient.setVideoEnabled(!this.activeCall.isLocalCameraOff);
    this.notify();
    signalingClient.sendState(this.activeCall.callId, {
      type: 'camera_toggle',
      isCameraOff: this.activeCall.isLocalCameraOff,
    });
  }

  public flipCamera() {
    if (!this.activeCall || this.activeCall.kind !== 'video') return;
    webrtcClient.switchCamera();
    this.activeCall.isFrontCamera = webrtcClient.isCameraFacingUser();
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

    const isVideo = this.activeCall.kind === 'video';
    const fgTypes = isVideo
      ? [
          AndroidForegroundServiceType.FOREGROUND_SERVICE_TYPE_MICROPHONE,
          AndroidForegroundServiceType.FOREGROUND_SERVICE_TYPE_CAMERA,
        ]
      : [AndroidForegroundServiceType.FOREGROUND_SERVICE_TYPE_MICROPHONE];

    try {
      await notifee.displayNotification({
        id: 'active_call',
        title: this.activeCall.remoteName || this.activeCall.remoteNumber,
        body: isVideo ? 'Ongoing video call' : 'Ongoing voice call',
        android: {
          channelId: 'calls',
          asForegroundService: true,
          ongoing: true,
          smallIcon: NOTIFICATION_SMALL_ICON,
          color: NOTIFICATION_ACCENT_COLOR,
          largeIcon: NOTIFICATION_LARGE_ICON,
          foregroundServiceTypes: fgTypes,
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
          body: isVideo ? 'Ongoing video call' : 'Ongoing voice call',
          android: {
            channelId: 'calls',
            ongoing: true,
            smallIcon: NOTIFICATION_SMALL_ICON,
            color: NOTIFICATION_ACCENT_COLOR,
            largeIcon: NOTIFICATION_LARGE_ICON,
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

    const isVideo = this.activeCall.kind === 'video';
    const fgTypes = isVideo
      ? [
          AndroidForegroundServiceType.FOREGROUND_SERVICE_TYPE_MICROPHONE,
          AndroidForegroundServiceType.FOREGROUND_SERVICE_TYPE_CAMERA,
        ]
      : [AndroidForegroundServiceType.FOREGROUND_SERVICE_TYPE_MICROPHONE];

    try {
      const mins = Math.floor(this.activeCall.durationSeconds / 60);
      const secs = this.activeCall.durationSeconds % 60;
      const timeStr = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

      await notifee.displayNotification({
        id: 'active_call',
        title: this.activeCall.remoteName || this.activeCall.remoteNumber,
        body: `${isVideo ? 'Video' : 'Voice'} call in progress (${timeStr})`,
        android: {
          channelId: 'calls',
          asForegroundService: true,
          ongoing: true,
          smallIcon: NOTIFICATION_SMALL_ICON,
          color: NOTIFICATION_ACCENT_COLOR,
          largeIcon: NOTIFICATION_LARGE_ICON,
          foregroundServiceTypes: fgTypes,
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
          body: `${isVideo ? 'Video' : 'Voice'} call in progress (${timeStr})`,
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
    callId: string,
    remoteNumber: string,
    direction: CallDirection,
    kind: CallKind,
    outcome: CallOutcome,
    duration: number,
    remoteName?: string
  ) {
    try {
      // If the call was attended (completed), ONLY the caller records the chat message
      // (As requested: "See when I make a call and other side they attended then in the chat it is showing multiple times only from the caller side the message needs to send...")
      if (outcome === 'completed' && direction !== 'outgoing') {
        return;
      }

      const session = await SecureSession.getSession();
      const myNumber = session?.number || '';
      if (!myNumber) return;

      const conversationId = getConversationId(remoteNumber);
      const mins = Math.floor(duration / 60);
      const secs = duration % 60;
      const durationStr = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
      const prefix = kind === 'video' ? 'Video call' : 'Voice call';

      let body = prefix;
      if (outcome === 'completed') {
        body = `${prefix} (${durationStr})`;
      } else if (outcome === 'missed') {
        body = direction === 'incoming' ? `Missed ${kind} call` : `Unanswered ${kind} call`;
      } else if (outcome === 'declined') {
        body = `Declined ${kind} call`;
      } else if (outcome === 'cancelled') {
        body = `Cancelled ${kind} call`;
      } else if (outcome === 'busy') {
        body = 'User busy';
      } else {
        body = 'Call failed';
      }

      const msgId = `call_msg_${callId}`;
      const existing = await messagesRepository.getMessageById(msgId);
      if (existing) {
        return;
      }

      const msg = {
        id: msgId,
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
    deactivateKeepAwake('active_video_call').catch(() => {});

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

    // Deduplication guard: ensure terminateCall runs exactly once per callId
    if (this.terminatedCallIds.has(callId) || state === 'ended') {
      return;
    }
    this.terminatedCallIds.add(callId);

    try {
      await notifee.cancelNotification(`call_${callId}`);
    } catch {}

    // Send server signaling termination if not already sent
    if (state === 'outgoing_ringing') {
      signalingClient.sendCancel(callId);
    } else if (state === 'incoming_ringing') {
      signalingClient.sendDecline(callId);
    } else {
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

    // If incoming call was missed, show missed call notification
    if (finalOutcome === 'missed' && direction === 'incoming') {
      try {
        const { notificationService } = await import('../notifications/notificationService');
        await notificationService.showMissedCallNotification({
          callId,
          callerNumber: remoteNumber,
          kind: kind || 'voice',
        });
      } catch {}
    }

    // Insert inline chat call event
    await this.insertChatCallMessage(
      callId,
      remoteNumber,
      direction,
      kind,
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
