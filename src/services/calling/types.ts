import {
  CallState,
  CallDirection,
  CallKind,
  CallEndReason,
  CallOutcome,
  CallRecord,
  IceServerConfig,
  IceServersResponse,
  CallQualityStats,
} from '../../types/call';

export type {
  CallState,
  CallDirection,
  CallKind,
  CallEndReason,
  CallOutcome,
  CallRecord,
  IceServerConfig,
  IceServersResponse,
  CallQualityStats,
};

export interface WebRTCCallbacks {
  onLocalCandidate: (candidate: any) => void;
  onIceConnectionStateChange: (state: string) => void;
  onConnectionStateChange: (state: string) => void;
  onRemoteStream?: (stream: any) => void;
  onRemoteTrack?: (track: any) => void;
}

export interface IWebRTCClient {
  initConnection(
    iceServers: IceServerConfig[],
    callbacks: WebRTCCallbacks,
    kind?: CallKind,
    isLocalCameraOff?: boolean
  ): Promise<void>;
  createOffer(options?: { restartIce?: boolean }): Promise<any>;
  handleOffer(offer: any): Promise<any>;
  handleAnswer(answer: any): Promise<void>;
  addIceCandidate(candidate: any): Promise<void>;
  restartIce(): Promise<any>;
  setAudioEnabled(enabled: boolean): void;
  setVideoEnabled(enabled: boolean): void;
  switchCamera(): void;
  isCameraFacingUser(): boolean;
  setSpeakerphoneOn(on: boolean): Promise<void>;
  getLocalStream(): any;
  getRemoteStream(): any;
  addVideoTrack(): Promise<void>;
  removeVideoTrack(): Promise<void>;
  getStats(): Promise<CallQualityStats>;
  close(): Promise<void>;
}

export interface ActiveCallInfo {
  callId: string;
  remoteNumber: string;
  remoteName?: string;
  remoteAvatar?: string | null;
  remoteAvatarKind?: 'initial' | 'preset';
  remoteAvatarValue?: string;
  direction: CallDirection;
  kind: CallKind;
  state: CallState;
  startedAt: string;
  connectedAt?: string | null;
  durationSeconds: number;
  isMuted: boolean;
  isSpeakerOn: boolean;
  isBluetoothOn: boolean;
  isLocalCameraOff?: boolean;
  isRemoteCameraOff?: boolean;
  isFrontCamera?: boolean;
  upgradePending?: boolean;
  qualityWarning?: string | null;
  limitedConnectivity?: boolean;
}
