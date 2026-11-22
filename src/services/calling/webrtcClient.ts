import {
  RTCPeerConnection,
  RTCIceCandidate,
  RTCSessionDescription,
  mediaDevices,
  MediaStream,
} from 'react-native-webrtc';
import { setAudioModeAsync } from 'expo-audio';
import { settingsRepository } from '../../database/repositories/settingsRepository';
import {
  IWebRTCClient,
  IceServerConfig,
  WebRTCCallbacks,
  CallQualityStats,
  CallKind,
} from './types';

export class WebRTCClient implements IWebRTCClient {
  private pc: RTCPeerConnection | null = null;
  private localStream: MediaStream | null = null;
  private remoteStream: MediaStream | null = null;
  private callbacks: WebRTCCallbacks | null = null;
  private queuedCandidates: any[] = [];
  private remoteDescriptionSet = false;
  private isClosed = false;
  private isFrontCamera = true;
  private currentKind: CallKind = 'voice';

  async initConnection(
    iceServers: IceServerConfig[],
    callbacks: WebRTCCallbacks,
    kind: CallKind = 'voice',
    isLocalCameraOff = false
  ): Promise<void> {
    await this.close();
    this.isClosed = false;
    this.callbacks = callbacks;
    this.queuedCandidates = [];
    this.remoteDescriptionSet = false;
    this.currentKind = kind;
    this.isFrontCamera = true;
    this.remoteStream = new MediaStream();

    const callingSettings = await settingsRepository.getCallingSettings().catch(() => null);
    const alwaysRelay = callingSettings?.alwaysRelayCalls;
    const useLessData = callingSettings?.useLessDataForCalls;

    // Standard WebRTC configuration
    const configuration: any = {
      iceServers: iceServers.map((s) => ({
        urls: s.urls,
        username: s.username,
        credential: s.credential,
      })),
      iceCandidatePoolSize: 2,
      bundlePolicy: 'max-bundle' as const,
    };

    if (alwaysRelay) {
      configuration.iceTransportPolicy = 'relay';
    }

    this.pc = new RTCPeerConnection(configuration);

    // 1. Acquire media stream (audio + optional video)
    try {
      if (kind === 'video') {
        const videoConstraints = useLessData
          ? {
              facingMode: 'user',
              width: { ideal: 480 },
              height: { ideal: 360 },
              frameRate: { ideal: 18, max: 18 },
            }
          : {
              facingMode: 'user',
              width: { ideal: 640 },
              height: { ideal: 480 },
              frameRate: { ideal: 24, max: 24 },
            };

        this.localStream = await mediaDevices.getUserMedia({
          audio: true,
          video: videoConstraints,
        });

        if (isLocalCameraOff) {
          this.setVideoEnabled(false);
        }
      } else {
        this.localStream = await mediaDevices.getUserMedia({
          audio: true,
          video: false,
        });
      }

      // Add local tracks to peer connection
      const tracks = this.localStream.getTracks();
      for (const track of tracks) {
        this.pc.addTrack(track, this.localStream);
      }

      // Cap video bitrate
      if (kind === 'video') {
        this.applyVideoBitrateCap();
      }
    } catch (err) {
      console.error('[WebRTCClient] Failed to get user media:', err);
      throw err;
    }

    // 2. Setup ICE Candidate handling (Trickle ICE)
    this.pc.onicecandidate = (event: any) => {
      if (this.isClosed) return;
      if (event.candidate && this.callbacks?.onLocalCandidate) {
        this.callbacks.onLocalCandidate(event.candidate.toJSON());
      }
    };

    // 3. ICE Connection State changes
    this.pc.oniceconnectionstatechange = () => {
      if (this.isClosed || !this.pc) return;
      const state = this.pc.iceConnectionState;
      if (this.callbacks?.onIceConnectionStateChange) {
        this.callbacks.onIceConnectionStateChange(state);
      }
    };

    // 4. Peer Connection State changes
    this.pc.onconnectionstatechange = () => {
      if (this.isClosed || !this.pc) return;
      const state = this.pc.connectionState;
      if (this.callbacks?.onConnectionStateChange) {
        this.callbacks.onConnectionStateChange(state);
      }
    };

    // 5. Remote track / stream received
    this.pc.ontrack = (event: any) => {
      if (this.isClosed) return;

      if (event.streams && event.streams[0]) {
        this.remoteStream = event.streams[0];
      } else if (event.track) {
        if (!this.remoteStream) {
          this.remoteStream = new MediaStream();
        }
        this.remoteStream.addTrack(event.track);
      }

      if (this.callbacks?.onRemoteStream && this.remoteStream) {
        this.callbacks.onRemoteStream(this.remoteStream);
      }
      if (event.track && this.callbacks?.onRemoteTrack) {
        this.callbacks.onRemoteTrack(event.track);
      }
    };

    // 6. Initialize Audio Route
    // Video calls default to Speakerphone (loudspeaker ON)
    // Voice calls default to Earpiece (loudspeaker OFF)
    const isVideoCall = kind === 'video';
    try {
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
        interruptionMode: 'doNotMix',
        shouldRouteThroughEarpiece: !isVideoCall,
      });
    } catch (e) {
      console.warn('[WebRTCClient] Initial audio mode setting failed:', e);
    }
  }

  private hasVideoTrack(): boolean {
    if (!this.localStream) return false;
    return this.localStream.getVideoTracks().length > 0;
  }

  private async applyVideoBitrateCap() {
    if (!this.pc) return;
    try {
      const callingSettings = await settingsRepository.getCallingSettings().catch(() => null);
      const maxBitrate = callingSettings?.useLessDataForCalls ? 350000 : 700000;
      const maxFramerate = callingSettings?.useLessDataForCalls ? 18 : 24;

      const senders = this.pc.getSenders();
      for (const sender of senders) {
        if (sender.track?.kind === 'video' && typeof sender.getParameters === 'function') {
          const params = sender.getParameters();
          if (params && params.encodings && params.encodings.length > 0) {
            params.encodings[0].maxBitrate = maxBitrate;
            params.encodings[0].maxFramerate = maxFramerate;
            if (typeof sender.setParameters === 'function') {
              await sender.setParameters(params);
            }
          }
        }
      }
    } catch (e) {
      console.warn('[WebRTCClient] Failed to apply video bitrate cap:', e);
    }
  }

  async createOffer(options?: { restartIce?: boolean }): Promise<any> {
    if (!this.pc) throw new Error('PeerConnection not initialized');

    const offer = await this.pc.createOffer({
      iceRestart: !!options?.restartIce,
      offerToReceiveAudio: true,
      offerToReceiveVideo: this.currentKind === 'video' || this.hasVideoTrack(),
    });

    await this.pc.setLocalDescription(offer);
    await this.applyVideoBitrateCap();
    return offer;
  }

  async handleOffer(offer: any): Promise<any> {
    if (!this.pc) throw new Error('PeerConnection not initialized');
    if (this.pc.signalingState !== 'stable') {
      console.log('[WebRTCClient] PeerConnection not stable for offer:', this.pc.signalingState);
      return null;
    }

    await this.pc.setRemoteDescription(new RTCSessionDescription(offer));
    this.remoteDescriptionSet = true;
    await this.drainQueuedCandidates();

    const answer = await this.pc.createAnswer();
    await this.pc.setLocalDescription(answer);
    await this.applyVideoBitrateCap();
    return answer;
  }

  async handleAnswer(answer: any): Promise<void> {
    if (!this.pc) throw new Error('PeerConnection not initialized');
    if (this.pc.signalingState === 'stable') {
      return;
    }

    await this.pc.setRemoteDescription(new RTCSessionDescription(answer));
    this.remoteDescriptionSet = true;
    await this.drainQueuedCandidates();
    await this.applyVideoBitrateCap();
  }

  async addIceCandidate(candidateInit: any): Promise<void> {
    if (this.isClosed) return;

    if (!this.remoteDescriptionSet || !this.pc || !this.pc.remoteDescription) {
      this.queuedCandidates.push(candidateInit);
      return;
    }

    try {
      await this.pc.addIceCandidate(new RTCIceCandidate(candidateInit));
    } catch {
      // Ignored candidate addition error
    }
  }

  private async drainQueuedCandidates(): Promise<void> {
    if (!this.pc || !this.remoteDescriptionSet) return;

    const candidates = [...this.queuedCandidates];
    this.queuedCandidates = [];

    for (const cand of candidates) {
      try {
        await this.pc.addIceCandidate(new RTCIceCandidate(cand));
      } catch {
        // Ignored candidate addition error
      }
    }
  }

  async restartIce(): Promise<any> {
    return this.createOffer({ restartIce: true });
  }

  setAudioEnabled(enabled: boolean): void {
    if (!this.localStream) return;
    const tracks = this.localStream.getAudioTracks();
    for (const track of tracks) {
      track.enabled = enabled;
    }
  }

  setVideoEnabled(enabled: boolean): void {
    if (!this.localStream) return;
    const tracks = this.localStream.getVideoTracks();
    for (const track of tracks) {
      track.enabled = enabled;
    }
  }

  switchCamera(): void {
    if (!this.localStream) return;
    const tracks = this.localStream.getVideoTracks();
    for (const track of tracks) {
      if (typeof (track as any)._switchCamera === 'function') {
        (track as any)._switchCamera();
      }
    }
    this.isFrontCamera = !this.isFrontCamera;
  }

  isCameraFacingUser(): boolean {
    return this.isFrontCamera;
  }

  async setSpeakerphoneOn(on: boolean): Promise<void> {
    try {
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
        interruptionMode: 'doNotMix',
        shouldRouteThroughEarpiece: !on,
      });
    } catch (e) {
      console.warn('[WebRTCClient] Toggle speakerphone error:', e);
    }
  }

  getLocalStream(): MediaStream | null {
    return this.localStream;
  }

  getRemoteStream(): MediaStream | null {
    return this.remoteStream;
  }

  async addVideoTrack(): Promise<void> {
    if (!this.pc) return;
    try {
      const videoStream = await mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 24, max: 24 },
        },
      });

      const videoTrack = videoStream.getVideoTracks()[0];
      if (videoTrack) {
        if (this.localStream) {
          this.localStream.addTrack(videoTrack);
        } else {
          this.localStream = videoStream;
        }
        this.pc.addTrack(videoTrack, this.localStream);
        this.currentKind = 'video';
        this.isFrontCamera = true;
        await this.applyVideoBitrateCap();
      }
    } catch (e) {
      console.error('[WebRTCClient] addVideoTrack error:', e);
      throw e;
    }
  }

  async removeVideoTrack(): Promise<void> {
    if (!this.localStream) return;
    try {
      const videoTracks = this.localStream.getVideoTracks();
      for (const track of videoTracks) {
        track.stop();
        this.localStream.removeTrack(track);
        if (this.pc) {
          const senders = this.pc.getSenders();
          const sender = senders.find((s) => s.track === track);
          if (sender) {
            this.pc.removeTrack(sender);
          }
        }
      }
    } catch (e) {
      console.warn('[WebRTCClient] removeVideoTrack error:', e);
    }
  }

  async getStats(): Promise<CallQualityStats> {
    const defaultStats: CallQualityStats = {
      iceState: this.pc?.iceConnectionState || 'new',
      connectionState: this.pc?.connectionState || 'new',
      bytesReceived: 0,
      bytesSent: 0,
      packetsLost: 0,
    };

    if (!this.pc) return defaultStats;

    try {
      const stats = await this.pc.getStats();
      let selectedCandidateType: 'host' | 'srflx' | 'prflx' | 'relay' | undefined;
      let bytesReceived = 0;
      let bytesSent = 0;
      let packetsLost = 0;

      // Stats iteration compatible with Map and Object formats
      const reports: any[] = [];
      if (typeof stats?.forEach === 'function') {
        stats.forEach((report: any) => reports.push(report));
      } else if (stats && typeof stats === 'object') {
        for (const key of Object.keys(stats)) {
          reports.push((stats as any)[key]);
        }
      }

      // Find active candidate pair
      let activeLocalCandidateId: string | undefined;
      for (const report of reports) {
        if (
          report.type === 'candidate-pair' &&
          (report.state === 'succeeded' || report.selected || report.nominated)
        ) {
          activeLocalCandidateId = report.localCandidateId;
          bytesReceived = report.bytesReceived || bytesReceived;
          bytesSent = report.bytesSent || bytesSent;
        }

        if (report.type === 'inbound-rtp') {
          packetsLost += report.packetsLost || 0;
          bytesReceived += report.bytesReceived || 0;
        }

        if (report.type === 'outbound-rtp') {
          bytesSent += report.bytesSent || 0;
        }
      }

      if (activeLocalCandidateId) {
        for (const report of reports) {
          if (report.id === activeLocalCandidateId && report.candidateType) {
            const cType = report.candidateType.toLowerCase();
            if (['host', 'srflx', 'prflx', 'relay'].includes(cType)) {
              selectedCandidateType = cType as any;
            }
          }
        }
      }

      return {
        iceState: this.pc.iceConnectionState,
        connectionState: this.pc.connectionState,
        selectedCandidateType,
        bytesReceived,
        bytesSent,
        packetsLost,
      };
    } catch {
      return defaultStats;
    }
  }

  async close(): Promise<void> {
    this.isClosed = true;
    this.callbacks = null;

    // 1. Unbind peer connection listeners before close
    if (this.pc) {
      try {
        this.pc.onicecandidate = null;
        this.pc.oniceconnectionstatechange = null;
        this.pc.onconnectionstatechange = null;
        this.pc.ontrack = null;
      } catch {}
    }

    // 2. Stop local media tracks
    if (this.localStream) {
      try {
        const tracks = this.localStream.getTracks();
        for (const track of tracks) {
          track.stop();
          if (typeof (track as any).release === 'function') {
            (track as any).release();
          }
        }
      } catch {
        // Ignore track stopping error
      }
      this.localStream = null;
    }

    this.remoteStream = null;

    // 3. Close peer connection
    if (this.pc) {
      try {
        this.pc.close();
      } catch {
        // Ignore pc close error
      }
      this.pc = null;
    }

    this.queuedCandidates = [];
    this.remoteDescriptionSet = false;

    // 4. Reset audio mode
    try {
      await setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
        interruptionMode: 'mixWithOthers',
        shouldRouteThroughEarpiece: false,
      });
    } catch {
      // Ignore reset audio mode error
    }
  }
}

export const webrtcClient = new WebRTCClient();
