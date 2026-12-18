import type { RoomErrorCode } from './constants.js';
import type { ActiveGameState, GameClientAction, GameId } from './games.js';
import type { AvatarConfig } from './schemas.js';

export type RoomRole = 'host' | 'co-host' | 'guest';

export type ConnectionState = 'connected' | 'reconnecting' | 'disconnected';
export type ConnectionQualityLevel = 'good' | 'fair' | 'poor';

export interface ConnectionMetrics {
  quality: ConnectionQualityLevel;
  pingMs: number;
  packetLossPct: number;
  bitrateKbps: number;
}

export interface RoomPermissions {
  allowGuestPlaybackControl: boolean;
  allowGuestGameStart: boolean;
  allowGuestScreenShare: boolean;
}

export type RoomAccessSummary =
  | 'open_invite'
  | 'password_required'
  | 'waiting_room'
  | 'password_and_waiting_room'
  | 'locked'
  | 'full';

export interface Participant {
  id: string;
  displayName: string;
  role: RoomRole;
  avatar: AvatarConfig;
  joinedAt: number;
  connectionState: ConnectionState;
  connectionMetrics: ConnectionMetrics;
  micEnabled: boolean;
  camEnabled: boolean;
  screenSharing: boolean;
  isSpeaking: boolean;
  handRaised: boolean;
}

export interface WaitingGuest {
  id: string;
  displayName: string;
  avatar: AvatarConfig;
  requestedAt: number;
}

export interface RoomPreview {
  roomId: string;
  code: string;
  title: string;
  hostName: string;
  participantCount: number;
  maxParticipants: number;
  hasPassword: boolean;
  waitingRoomEnabled: boolean;
  locked: boolean;
  isFull: boolean;
  accessSummary: RoomAccessSummary;
  createdAt: number;
}

// --- Chat, Polls & Queue ---

export interface LinkPreview {
  url: string;
  hostname: string;
}

export interface ChatReactionBucket {
  emoji: string;
  userIds: string[];
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderAvatar: AvatarConfig;
  text: string;
  createdAt: number;
  isSystem?: boolean;
  replyTo?: { id: string; senderName: string; excerpt: string };
  recipientId?: string;
  recipientName?: string;
  imageDataUrl?: string;
  gifUrl?: string;
  linkPreview?: LinkPreview;
  reactions: ChatReactionBucket[];
}

export interface RoomPollOption {
  id: string;
  label: string;
  voterIds: string[];
}

export interface RoomPoll {
  id: string;
  question: string;
  createdById: string;
  createdByName: string;
  createdAt: number;
  closed: boolean;
  options: RoomPollOption[];
}

export interface MovieQueueItem {
  id: string;
  title: string;
  kind: 'url' | 'youtube' | 'local_note';
  url?: string;
  addedById: string;
  addedByName: string;
  addedAt: number;
}

// --- Watch Together ---

export type WatchSourceKind = 'local_file' | 'direct_url' | 'youtube' | 'screen_share';

export interface WatchSource {
  kind: WatchSourceKind;
  title: string;
  url?: string;
  youtubeVideoId?: string;
  fileHash?: string;
  fileSizeBytes?: number;
  setById: string;
  setByName: string;
}

export type ParticipantSyncStatus = 'ready' | 'buffering' | 'out_of_sync' | 'mismatch';

export interface ParticipantWatchStatus {
  participantId: string;
  status: ParticipantSyncStatus;
  fileHash?: string;
  driftMs?: number;
  updatedAt: number;
}

export interface WatchState {
  source: WatchSource | null;
  isPlaying: boolean;
  anchorMediaTimeSec: number;
  anchorServerTimeMs: number;
  playbackRate: number;
  waitForEveryone: boolean;
  pausedByBuffer: boolean;
  bufferingParticipantIds: string[];
  participantStatuses: Record<string, ParticipantWatchStatus>;
}

export type ActiveActivity =
  | { type: 'hangout' }
  | { type: 'watch'; label: string }
  | { type: 'game'; gameId: GameId; label: string };

export interface RoomSnapshot {
  roomId: string;
  code: string;
  title: string;
  hasPassword: boolean;
  waitingRoomEnabled: boolean;
  locked: boolean;
  maxParticipants: number;
  accessSummary: RoomAccessSummary;
  permissions: RoomPermissions;
  participants: Participant[];
  waitingGuests: WaitingGuest[];
  activeActivity: ActiveActivity;
  chatHistory: ChatMessage[];
  polls: RoomPoll[];
  movieQueue: MovieQueueItem[];
  watchState: WatchState;
  gameState: ActiveGameState | null;
  createdAt: number;
}

export interface CreateRoomResponse {
  room: RoomSnapshot;
  participant: Participant;
  token: string;
  invitePath: string;
  inviteSignature: string;
}

export type JoinRoomResponse =
  | {
      status: 'joined';
      room: RoomSnapshot;
      participant: Participant;
      token: string;
      nameAdjustedFrom?: string;
    }
  | {
      status: 'waiting_approval';
      waitingId: string;
      waitToken: string;
      roomPreview: RoomPreview;
    };

export interface MediaTokenResponse {
  mode: 'livekit' | 'local-fallback';
  livekitUrl?: string;
  token?: string;
  iceServers: Array<{ urls: string[]; username?: string; credential?: string }>;
  reason?: string;
}

export interface ApiErrorPayload {
  code: RoomErrorCode;
  message: string;
  details?: Record<string, unknown>;
}

// --- Phase 6: Accounts, Friends, Invites, Notifications ---

export interface UserProfile {
  id: string;
  email: string;
  handle: string;
  displayName: string;
  bio: string;
  avatar: AvatarConfig;
  presenceStatus: 'online' | 'away' | 'invisible';
  effectivePresence: 'online' | 'away' | 'offline';
  createdAt: number;
}

export interface FriendItem {
  friendshipId: string;
  status: 'pending_incoming' | 'pending_outgoing' | 'accepted';
  user: Pick<UserProfile, 'id' | 'handle' | 'displayName' | 'avatar' | 'effectivePresence' | 'bio'>;
}

export interface AppNotification {
  id: string;
  kind: 'friend_request' | 'friend_accepted' | 'room_invite' | 'system';
  title: string;
  body: string;
  roomCode?: string;
  fromUserId?: string;
  read: boolean;
  createdAt: number;
}

// --- Typed Socket.IO Events ---

export interface ServerToClientEvents {
  'room:snapshot': (snapshot: RoomSnapshot) => void;
  'room:participant_joined': (participant: Participant) => void;
  'room:participant_updated': (participant: Participant) => void;
  'room:participant_left': (payload: {
    participantId: string;
    displayName: string;
    newHostId?: string;
    newHostName?: string;
  }) => void;
  'room:settings_updated': (payload: {
    title: string;
    locked: boolean;
    waitingRoomEnabled: boolean;
    accessSummary: RoomAccessSummary;
    permissions: RoomPermissions;
    waitForEveryone: boolean;
  }) => void;
  'room:waiting_queue_updated': (waitingGuests: WaitingGuest[]) => void;
  'room:activity_updated': (activity: ActiveActivity) => void;
  'room:closed': (payload: { reason: string; closedBy: string }) => void;
  'room:removed': (payload: { reason: string; banned: boolean }) => void;
  'room:force_mute': (payload: { byName: string }) => void;

  'lobby:approved': (payload: {
    room: RoomSnapshot;
    participant: Participant;
    token: string;
  }) => void;
  'lobby:rejected': (payload: { reason: string }) => void;

  // Phase 3: Chat, DMs, Reactions, Polls, Queue
  'chat:message': (message: ChatMessage) => void;
  'chat:dm': (message: ChatMessage) => void;
  'chat:reaction_updated': (payload: { messageId: string; reactions: ChatReactionBucket[] }) => void;
  'chat:typing': (payload: { participantId: string; displayName: string; isTyping: boolean }) => void;
  'reaction:floating': (payload: { id: string; emoji: string; senderName: string }) => void;
  'poll:updated': (polls: RoomPoll[]) => void;
  'queue:updated': (queue: MovieQueueItem[]) => void;

  // Phase 4: Watch Together
  'watch:state': (state: WatchState) => void;
  'watch:heartbeat': (payload: {
    isPlaying: boolean;
    anchorMediaTimeSec: number;
    anchorServerTimeMs: number;
    playbackRate: number;
    pausedByBuffer: boolean;
  }) => void;

  // Phase 5: Games
  'game:state': (state: ActiveGameState | null) => void;
  'game:secret_word': (payload: { choices?: string[]; assignedWord?: string }) => void;

  // Telemetry & notices
  'net:pong': (payload: { clientSentAt: number; serverTime: number }) => void;
  'system:notice': (payload: { message: string; level: 'info' | 'warning' }) => void;
}

export interface ClientToServerEvents {
  'room:sync_request': () => void;
  'room:leave': () => void;
  'room:close': () => void;
  'room:update_settings': (
    payload: {
      locked?: boolean;
      waitingRoomEnabled?: boolean;
      roomTitle?: string;
      allowGuestPlaybackControl?: boolean;
      allowGuestGameStart?: boolean;
      allowGuestScreenShare?: boolean;
      waitForEveryone?: boolean;
    },
    ack?: (res: { ok: boolean; error?: ApiErrorPayload }) => void,
  ) => void;
  'room:waiting_decision': (
    payload: { guestId: string; decision: 'approve' | 'reject' },
    ack?: (res: { ok: boolean; error?: ApiErrorPayload }) => void,
  ) => void;
  'room:moderate': (
    payload: {
      targetId: string;
      action: 'mute' | 'promote_cohost' | 'demote_guest' | 'kick' | 'ban';
    },
    ack?: (res: { ok: boolean; error?: ApiErrorPayload }) => void,
  ) => void;

  'participant:update_media_state': (payload: {
    micEnabled?: boolean;
    camEnabled?: boolean;
    screenSharing?: boolean;
    isSpeaking?: boolean;
  }) => void;
  'participant:raise_hand': (payload: { raised: boolean }) => void;

  // Phase 3
  'chat:send': (
    payload: {
      text: string;
      replyToId?: string;
      recipientId?: string;
      imageDataUrl?: string;
      gifUrl?: string;
    },
    ack?: (res: { ok: boolean; error?: ApiErrorPayload }) => void,
  ) => void;
  'chat:react': (payload: { messageId: string; emoji: string }) => void;
  'chat:typing': (payload: { isTyping: boolean }) => void;
  'reaction:send': (payload: { emoji: string }) => void;
  'poll:create': (
    payload: { question: string; options: string[] },
    ack?: (res: { ok: boolean; error?: ApiErrorPayload }) => void,
  ) => void;
  'poll:vote': (payload: { pollId: string; optionId: string }) => void;
  'poll:close': (payload: { pollId: string }) => void;
  'queue:add': (
    payload: { title: string; kind: 'url' | 'youtube' | 'local_note'; url?: string },
    ack?: (res: { ok: boolean; error?: ApiErrorPayload }) => void,
  ) => void;
  'queue:remove': (payload: { itemId: string }) => void;

  // Phase 4
  'watch:set_source': (
    payload: {
      kind: WatchSourceKind;
      title: string;
      url?: string;
      youtubeVideoId?: string;
      fileHash?: string;
      fileSizeBytes?: number;
    },
    ack?: (res: { ok: boolean; error?: ApiErrorPayload }) => void,
  ) => void;
  'watch:control': (
    payload: {
      action: 'play' | 'pause' | 'seek' | 'rate';
      mediaTimeSec: number;
      playbackRate?: number;
    },
    ack?: (res: { ok: boolean; error?: ApiErrorPayload }) => void,
  ) => void;
  'watch:status': (payload: {
    status: ParticipantSyncStatus;
    fileHash?: string;
    driftMs?: number;
  }) => void;
  'watch:stop': () => void;

  // Phase 5
  'game:launch': (
    payload: { gameId: GameId },
    ack?: (res: { ok: boolean; error?: ApiErrorPayload }) => void,
  ) => void;
  'game:action': (
    payload: GameClientAction,
    ack?: (res: { ok: boolean; error?: ApiErrorPayload }) => void,
  ) => void;
  'game:exit': () => void;

  'net:ping': (payload: {
    clientSentAt: number;
    pingMs?: number;
    packetLossPct?: number;
    bitrateKbps?: number;
  }) => void;
}
