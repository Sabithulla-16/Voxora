import {
  RTCPeerConnection,
  RTCIceCandidate,
  RTCSessionDescription,
  mediaDevices,
  MediaStream,
} from 'react-native-webrtc';
import { setAudioModeAsync } from 'expo-audio';
import {
  IWebRTCClient,
  IceServerConfig,
  WebRTCCallbacks,
  CallQualityStats,
} from './types';

export class WebRTCClient implements IWebRTCClient {
  private pc: RTCPeerConnection | null = null;
  private localStream: MediaStream | null = null;
  private callbacks: WebRTCCallbacks | null = null;
  private queuedCandidates: any[] = [];
  private remoteDescriptionSet = false;
  private isClosed = false;

  async initConnection(
    iceServers: IceServerConfig[],
    callbacks: WebRTCCallbacks
  ): Promise<void> {
    this.close();
    this.isClosed = false;
    this.callbacks = callbacks;
    this.queuedCandidates = [];
    this.remoteDescriptionSet = false;

    // Standard WebRTC configuration
    const configuration = {
      iceServers: iceServers.map((s) => ({
        urls: s.urls,
        username: s.username,
        credential: s.credential,
      })),
      iceCandidatePoolSize: 2,
      bundlePolicy: 'max-bundle' as const,
    };

    this.pc = new RTCPeerConnection(configuration);

    // 1. Acquire local microphone stream
    try {
      this.localStream = await mediaDevices.getUserMedia({
        audio: true,
        video: false,
      });

      // Add local audio tracks to peer connection
      const tracks = this.localStream.getAudioTracks();
      for (const track of tracks) {
        this.pc.addTrack(track, this.localStream);
      }
    } catch (err) {
      console.error('[WebRTCClient] Failed to get user audio media:', err);
      throw err;
    }

    // 2. Setup ICE Candidate handling (Trickle ICE)
    this.pc.onicecandidate = (event: any) => {
      if (this.isClosed) return;
      if (event.candidate && this.callbacks?.onLocalCandidate) {
        // Redact any candidate logging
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

    // 5. Remote track received
    this.pc.ontrack = (event: any) => {
      if (this.isClosed) return;
      if (event.track && this.callbacks?.onRemoteTrack) {
        this.callbacks.onRemoteTrack(event.track);
      }
    };

    // Initialize audio mode to earpiece by default with exclusive focus
    try {
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
        interruptionMode: 'doNotMix',
        shouldRouteThroughEarpiece: true,
      });
    } catch (e) {
      console.warn('[WebRTCClient] Initial audio mode setting failed:', e);
    }
  }

  async createOffer(): Promise<any> {
    if (!this.pc) throw new Error('PeerConnection not initialized');

    const offer = await this.pc.createOffer({
      offerToReceiveAudio: true,
      offerToReceiveVideo: false,
    });

    await this.pc.setLocalDescription(offer);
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
    if (!this.pc) throw new Error('PeerConnection not initialized');

    const offer = await this.pc.createOffer({
      iceRestart: true,
      offerToReceiveAudio: true,
      offerToReceiveVideo: false,
    });

    await this.pc.setLocalDescription(offer);
    return offer;
  }

  setAudioEnabled(enabled: boolean): void {
    if (!this.localStream) return;
    const tracks = this.localStream.getAudioTracks();
    for (const track of tracks) {
      track.enabled = enabled;
    }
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

        if (report.type === 'inbound-rtp' && report.kind === 'audio') {
          packetsLost = report.packetsLost || packetsLost;
          bytesReceived = report.bytesReceived || bytesReceived;
        }

        if (report.type === 'outbound-rtp' && report.kind === 'audio') {
          bytesSent = report.bytesSent || bytesSent;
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
          track.release();
        }
      } catch {
        // Ignore track stopping error
      }
      this.localStream = null;
    }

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
