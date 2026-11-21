export type CallState =
  | 'idle'
  | 'outgoing_ringing'
  | 'incoming_ringing'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'ending'
  | 'ended';

export type CallDirection = 'incoming' | 'outgoing';
export type CallKind = 'voice' | 'video';

export type CallEndReason =
  | 'declined'
  | 'busy'
  | 'missed'
  | 'cancelled'
  | 'failed'
  | 'ended'
  | 'unavailable'
  | 'blocked_silent'
  | 'timeout'
  | 'media_timeout'
  | 'network_lost';

export type CallOutcome =
  | 'completed'
  | 'missed'
  | 'declined'
  | 'cancelled'
  | 'failed'
  | 'busy';

export interface CallRecord {
  id: string; // client uuid
  callId: string;
  phoneNumber: string;
  direction: CallDirection;
  kind: CallKind;
  startedAt: string;
  connectedAt?: string | null;
  endedAt?: string | null;
  outcome: CallOutcome;
  duration: number; // in seconds
}

export interface IceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export interface IceServersResponse {
  iceServers: IceServerConfig[];
  ttl?: number;
  limitedConnectivity?: boolean;
}

export interface CallQualityStats {
  iceState: string;
  connectionState: string;
  selectedCandidateType?: 'host' | 'srflx' | 'prflx' | 'relay';
  bytesReceived: number;
  bytesSent: number;
  packetsLost: number;
}
