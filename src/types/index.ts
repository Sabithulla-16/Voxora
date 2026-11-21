export interface UserProfile {
  id: string;
  name: string;
  phoneNumber: string;
  avatarUri?: string;
  status?: string;
  about?: string;
  avatarKind?: 'initial' | 'preset';
  avatarValue?: string;
  joinedAt: string;
}

export interface Contact {
  id: string;
  name: string;
  phoneNumber: string;
  avatarUri?: string;
  avatarInitials?: string;
  status?: string;
  about?: string;
  avatarKind?: 'initial' | 'preset';
  avatarValue?: string;
  profileUpdatedAt?: string;
  isOnline?: boolean;
}

export interface Chat {
  id: string;
  recipient: Contact;
  lastMessage: any;
  unreadCount: number;
  updatedAt: string;
}

export interface CallLog {
  id: string;
  contact: Contact;
  type: 'incoming' | 'outgoing' | 'missed';
  callMode: 'voice' | 'video';
  timestamp: string;
  durationSeconds: number;
}

export * from './conversation';
export * from './message';
export * from './call';


