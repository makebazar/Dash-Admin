export type ChatTopicKind = "topic" | "dm";

export type ChatTopicIcon =
  | "hash"
  | "clock"
  | "wrench"
  | "coffee"
  | "shield"
  | "megaphone"
  | "wallet"
  | "users"
  | "message";

export type ChatTopicColor =
  | "slate"
  | "blue"
  | "emerald"
  | "amber"
  | "rose"
  | "violet";

export type ChatMessageType = "text" | "system" | "shift_card" | "issue_card";

export interface ChatAttachment {
  type: "image" | "file" | "voice";
  url: string;
  name: string;
  mimeType: string;
  size?: number;
  durationSec?: number;
  waveform?: number[];
}

export interface ChatMessageMetadata {
  mentions?: string[];
  mentionAll?: boolean;
  ackTargetUserIds?: string[];
  shiftId?: number;
  shiftSummary?: {
    employeeName?: string;
    action?: "opened" | "closed";
    cash?: number;
    card?: number;
    total?: number;
    discrepancy?: number;
    note?: string;
  };
  forwardedFromTopicTitle?: string;
  forwardedFromSenderName?: string;
}

export interface ChatMember {
  userId: string;
  fullName: string;
  roleLabel: string;
  isOwner: boolean;
  isManager: boolean;
}

export interface ChatTopicSummary {
  id: number;
  clubId: number;
  kind: ChatTopicKind;
  slug: string | null;
  title: string;
  description: string | null;
  icon: ChatTopicIcon;
  accentColor: ChatTopicColor;
  isPinned: boolean;
  isClosed: boolean;
  allowedRoles: string[] | null;
  dmPeer: ChatMember | null;
  unreadCount: number;
  unreadMentionsCount: number;
  unreadReactionsCount: number;
  isMuted: boolean;
  lastReadMessageId: number;
  lastMessageAt: string | null;
  lastMessagePreview: {
    id: number;
    senderName: string;
    body: string;
    messageType: ChatMessageType;
    hasAttachments: boolean;
    attachmentType?: ChatAttachment["type"];
    createdAt: string;
  } | null;
}

export interface ChatReplyPreview {
  id: number;
  senderName: string;
  body: string;
  attachmentType?: ChatAttachment["type"];
  isDeleted: boolean;
}

export interface ChatReactionGroup {
  emoji: string;
  count: number;
  reactedByMe: boolean;
  userNames: string[];
}

export interface ChatAckUser {
  userId: string;
  fullName: string;
  acknowledgedAt: string;
}

export interface ChatMessageItem {
  id: number;
  topicId: number;
  clubId: number;
  senderId: string | null;
  senderName: string;
  senderRole: string;
  messageType: ChatMessageType;
  body: string;
  attachments: ChatAttachment[];
  metadata: ChatMessageMetadata;
  replyToId: number | null;
  replyPreview: ChatReplyPreview | null;
  forwardedFromId: number | null;
  isPinned: boolean;
  requiresAck: boolean;
  editedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
  reactions: ChatReactionGroup[];
  ackUsers: ChatAckUser[];
  acknowledgedByMe: boolean;
  clientStatus?: "sending" | "failed";
}

export interface ChatTopicReadReceipt {
  userId: string;
  fullName: string;
  lastReadMessageId: number;
  updatedAt: string;
}

export type ChatRealtimeEvent =
  | { type: "message:new"; topicId: number; message: ChatMessageItem }
  | { type: "message:updated"; topicId: number; message: ChatMessageItem }
  | { type: "message:deleted"; topicId: number; messageId: number }
  | { type: "reaction:updated"; topicId: number; messageId: number; reactions: ChatReactionGroup[] }
  | { type: "ack:updated"; topicId: number; messageId: number; ackUsers: ChatAckUser[] }
  | { type: "read:updated"; topicId: number; userId: string; fullName: string; lastReadMessageId: number }
  | { type: "typing"; topicId: number; userId: string; fullName: string; isTyping: boolean }
  | { type: "topic:updated"; topicId: number };
