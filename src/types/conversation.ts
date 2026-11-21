export type MessageDeliveryStatus = 'pending' | 'sent' | 'delivered' | 'read' | 'failed';

export interface ConversationSummary {
  id: string;
  name: string; // Contact name or Voxora number if unsaved
  phoneNumber?: string;
  avatarUri?: string;
  avatarInitials?: string;
  isOnline?: boolean;
  isMuted?: boolean;
  isEncrypted?: boolean;
  lastMessage: string;
  lastMessageTime: string; // Formatted sensible time e.g. "10:42 AM", "Yesterday", "May 14"
  rawTimestamp: number; // Unix timestamp in ms for sorting
  unreadCount: number;
  isOutgoing: boolean;
  deliveryStatus?: MessageDeliveryStatus;
  avatarKind?: 'initial' | 'preset';
  avatarValue?: string;
}
