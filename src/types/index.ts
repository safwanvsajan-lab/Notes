export type NoteCategory = 'All' | 'Personal' | 'Work' | 'Ideas' | 'Journal';

export interface NoteItem {
  id: string;
  title: string;
  body: string;
  category: Exclude<NoteCategory, 'All'>;
  pinned: boolean;
  updatedAt: number;
  createdAt: number;
}

export type StickmanPose = 'offline' | 'idle' | 'typing' | 'selfie';

export type DeliveryStatus = 'sending' | 'sent' | 'delivered' | 'read';

export type MessageKind =
  | 'text'
  | 'photo'
  | 'video'
  | 'voice'
  | 'document'
  | 'gif'
  | 'snap';

export type SnapLifecycleState = 'unopened' | 'opened' | 'expired';

export type SnapEventType = 'opened' | 'replayed' | 'saved' | 'screenshot';

export interface SnapEvent {
  id: string;
  type: SnapEventType;
  actorId: string;
  createdAt: number;
}

export type ReactionIconId = 'heart' | 'flame' | 'spark' | 'check' | 'laugh' | 'orbit';

export interface QuotedReplyMetadata {
  messageId: string;
  senderId: string;
  kind: MessageKind;
  previewText: string;
}

export interface EncryptedMediaDescriptor {
  storagePath: string;
  cipherKeyBase64: string;
  ivBase64: string;
  hmacBase64: string;
  mimeType: string;
  fileName?: string;
  byteSize: number;
  durationMs?: number;
  waveformPeaks?: number[];
  snapMediaType?: 'photo' | 'video';
}

export interface DecryptedMessageContent {
  kind: MessageKind;
  text?: string;
  media?: EncryptedMediaDescriptor;
  gifId?: string;
  replyTo?: QuotedReplyMetadata;
  sentAtClientTimestamp: number;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  recipientId: string;
  createdAt: number;
  deliveryStatus: DeliveryStatus;
  snapState?: SnapLifecycleState;
  snapEvents?: SnapEvent[];
  content: DecryptedMessageContent;
  reactions: Record<string, ReactionIconId>;
}

export interface VaultSavedItem {
  id: string;
  sourceMessageId: string;
  category: 'photos' | 'videos' | 'documents' | 'snaps';
  localEncryptedPath: string;
  vaultIvBase64: string;
  mimeType: string;
  fileName: string;
  byteSize: number;
  savedAt: number;
}

export interface CameraFilterDefinition {
  id: string;
  name: string;
  colorMatrix: number[];
  arOverlayType: 'none' | 'cyber_visor' | 'halo_crown' | 'focus_brackets';
  accentColor: string;
}
