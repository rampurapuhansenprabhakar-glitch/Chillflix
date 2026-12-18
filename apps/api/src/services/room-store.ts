import { nanoid } from 'nanoid';
import {
  AVATAR_COLORS,
  MAX_CHAT_HISTORY,
  MAX_PARTICIPANTS,
  ROOM_ERROR_CODES,
  computeExpectedMediaTimeSec,
  formatRoomCode,
  normalizeRoomCode,
  type ActiveActivity,
  type ActiveGameState,
  type ApiErrorPayload,
  type AvatarConfig,
  type ChatMessage,
  type ConnectionMetrics,
  type ConnectionQualityLevel,
  type CreateRoomInput,
  type CreateRoomResponse,
  type GameClientAction,
  type GameId,
  type JoinRoomInput,
  type JoinRoomResponse,
  type MovieQueueItem,
  type Participant,
  type ParticipantSyncStatus,
  type RoomAccessSummary,
  type RoomPermissions,
  type RoomPoll,
  type RoomPreview,
  type RoomSnapshot,
  type UpdateRoomSettingsInput,
  type WaitingGuest,
  type WatchSource,
  type WatchState,
} from '@adda/shared';
import type { AppConfig } from '../config.js';
import { getGamePlugin } from '../games/registry.js';
import type { SecretEmit } from '../games/plugin.js';
import {
  generateRawRoomCode,
  hashPassword,
  issueRoomToken,
  signInviteLink,
  verifyPassword,
} from '../security/crypto.js';
import { extractLinkPreview, sanitizeChatText } from '../security/sanitize.js';

export class RoomServiceError extends Error {
  readonly code: ApiErrorPayload['code'];
  readonly statusCode: number;
  readonly details?: Record<string, unknown>;

  constructor(
    statusCode: number,
    code: ApiErrorPayload['code'],
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }

  toPayload(): ApiErrorPayload {
    return {
      code: this.code,
      message: this.message,
      details: this.details,
    };
  }
}

interface InternalRoom {
  roomId: string;
  rawCode: string;
  code: string;
  title: string;
  passwordHash?: string;
  waitingRoomEnabled: boolean;
  locked: boolean;
  permissions: RoomPermissions;
  participants: Map<string, Participant>;
  waitingGuests: Map<string, WaitingGuest>;
  bannedNames: Set<string>;
  chatHistory: ChatMessage[];
  polls: RoomPoll[];
  movieQueue: MovieQueueItem[];
  watchState: WatchState;
  gamePluginId: GameId | null;
  gameInternalState: unknown;
  activeActivity: ActiveActivity;
  createdAt: number;
}

export interface RoomManagerOptions {
  disconnectGraceMs?: number;
  emptyRoomTtlMs?: number;
}

export function classifyConnectionQuality(
  pingMs: number,
  packetLossPct: number,
): ConnectionQualityLevel {
  if (pingMs <= 120 && packetLossPct < 2) return 'good';
  if (pingMs <= 280 && packetLossPct < 6) return 'fair';
  return 'poor';
}

export function computeAccessSummary(room: InternalRoom): RoomAccessSummary {
  if (room.participants.size >= MAX_PARTICIPANTS) return 'full';
  if (room.locked) return 'locked';
  if (room.passwordHash && room.waitingRoomEnabled) return 'password_and_waiting_room';
  if (room.passwordHash) return 'password_required';
  if (room.waitingRoomEnabled) return 'waiting_room';
  return 'open_invite';
}

function defaultAvatar(seedIndex: number, provided?: AvatarConfig): AvatarConfig {
  if (provided) return provided;
  const color = AVATAR_COLORS[seedIndex % AVATAR_COLORS.length] ?? AVATAR_COLORS[0];
  return { type: 'initials', color };
}

function initialMetrics(): ConnectionMetrics {
  return {
    quality: 'good',
    pingMs: 24,
    packetLossPct: 0,
    bitrateKbps: 0,
  };
}

function initialWatchState(): WatchState {
  return {
    source: null,
    isPlaying: false,
    anchorMediaTimeSec: 0,
    anchorServerTimeMs: Date.now(),
    playbackRate: 1,
    waitForEveryone: true,
    pausedByBuffer: false,
    bufferingParticipantIds: [],
    participantStatuses: {},
  };
}

/**
 * Authoritative room, chat, sync, and game state manager.
 */
export class RoomManager {
  private readonly roomsById = new Map<string, InternalRoom>();
  private readonly roomIdByRawCode = new Map<string, string>();
  private readonly closedRoomReasons = new Map<string, string>();
  private readonly disconnectTimers = new Map<string, NodeJS.Timeout>();
  private readonly cleanupTimers = new Map<string, NodeJS.Timeout>();
  private readonly disconnectGraceMs: number;
  private readonly emptyRoomTtlMs: number;

  constructor(
    private readonly config: AppConfig,
    options: RoomManagerOptions = {},
  ) {
    this.disconnectGraceMs = options.disconnectGraceMs ?? 15_000;
    this.emptyRoomTtlMs = options.emptyRoomTtlMs ?? 60_000;
  }

  get activeRoomCount(): number {
    return this.roomsById.size;
  }

  listActiveWatchRooms(): Array<{ roomId: string; watchState: WatchState }> {
    const active: Array<{ roomId: string; watchState: WatchState }> = [];
    for (const room of this.roomsById.values()) {
      if (room.watchState.source && room.watchState.source.kind !== 'screen_share') {
        active.push({ roomId: room.roomId, watchState: room.watchState });
      }
    }
    return active;
  }

  dispose(): void {
    for (const t of this.disconnectTimers.values()) clearTimeout(t);
    for (const t of this.cleanupTimers.values()) clearTimeout(t);
    this.disconnectTimers.clear();
    this.cleanupTimers.clear();
  }

  private resolveRoom(codeOrId: string): InternalRoom {
    const trimmed = codeOrId.trim();
    const byId = this.roomsById.get(trimmed);
    if (byId) return byId;

    const raw = normalizeRoomCode(trimmed);
    const resolvedId = this.roomIdByRawCode.get(raw);
    if (resolvedId) {
      const room = this.roomsById.get(resolvedId);
      if (room) return room;
    }

    const closedReason =
      this.closedRoomReasons.get(trimmed) ?? this.closedRoomReasons.get(raw);
    if (closedReason) {
      throw new RoomServiceError(410, ROOM_ERROR_CODES.ROOM_CLOSED, closedReason);
    }

    throw new RoomServiceError(
      404,
      ROOM_ERROR_CODES.ROOM_NOT_FOUND,
      'We could not find an active room with that code or invite link.',
    );
  }

  private generateUniqueRawCode(): string {
    for (let attempt = 0; attempt < 25; attempt += 1) {
      const raw = generateRawRoomCode();
      if (!this.roomIdByRawCode.has(raw)) {
        return raw;
      }
    }
    throw new Error('Failed to allocate unique room code');
  }

  private makeUniqueDisplayName(room: InternalRoom, desired: string): {
    finalName: string;
    adjustedFrom?: string;
  } {
    const base = desired.trim();
    const existing = new Set<string>();
    for (const p of room.participants.values()) existing.add(p.displayName.toLowerCase());
    for (const w of room.waitingGuests.values()) existing.add(w.displayName.toLowerCase());

    if (!existing.has(base.toLowerCase())) {
      return { finalName: base };
    }

    let suffix = 2;
    while (existing.has(`${base} (${suffix})`.toLowerCase())) {
      suffix += 1;
    }
    return {
      finalName: `${base} (${suffix})`,
      adjustedFrom: base,
    };
  }

  private toPreview(room: InternalRoom): RoomPreview {
    const host = Array.from(room.participants.values()).find((p) => p.role === 'host');
    return {
      roomId: room.roomId,
      code: room.code,
      title: room.title,
      hostName: host?.displayName ?? 'Host',
      participantCount: room.participants.size,
      maxParticipants: MAX_PARTICIPANTS,
      hasPassword: Boolean(room.passwordHash),
      waitingRoomEnabled: room.waitingRoomEnabled,
      locked: room.locked,
      isFull: room.participants.size >= MAX_PARTICIPANTS,
      accessSummary: computeAccessSummary(room),
      createdAt: room.createdAt,
    };
  }

  private getPublicGameState(room: InternalRoom, viewerId?: string): ActiveGameState | null {
    if (!room.gamePluginId || !room.gameInternalState) return null;
    const plugin = getGamePlugin(room.gamePluginId);
    return plugin.toPublicState(room.gameInternalState, viewerId);
  }

  toSnapshot(room: InternalRoom, viewerId?: string): RoomSnapshot {
    return {
      roomId: room.roomId,
      code: room.code,
      title: room.title,
      hasPassword: Boolean(room.passwordHash),
      waitingRoomEnabled: room.waitingRoomEnabled,
      locked: room.locked,
      maxParticipants: MAX_PARTICIPANTS,
      accessSummary: computeAccessSummary(room),
      permissions: { ...room.permissions },
      participants: Array.from(room.participants.values()),
      waitingGuests: Array.from(room.waitingGuests.values()),
      activeActivity: { ...room.activeActivity },
      chatHistory: [...room.chatHistory],
      polls: room.polls.map((p) => ({ ...p, options: p.options.map((o) => ({ ...o })) })),
      movieQueue: [...room.movieQueue],
      watchState: {
        ...room.watchState,
        participantStatuses: { ...room.watchState.participantStatuses },
      },
      gameState: this.getPublicGameState(room, viewerId),
      createdAt: room.createdAt,
    };
  }

  private appendChatMessage(room: InternalRoom, msg: ChatMessage): ChatMessage {
    room.chatHistory.push(msg);
    if (room.chatHistory.length > MAX_CHAT_HISTORY) {
      room.chatHistory.splice(0, room.chatHistory.length - MAX_CHAT_HISTORY);
    }
    return msg;
  }

  private cancelRoomCleanup(roomId: string): void {
    const timer = this.cleanupTimers.get(roomId);
    if (timer) {
      clearTimeout(timer);
      this.cleanupTimers.delete(roomId);
    }
  }

  private scheduleRoomCleanupIfEmpty(room: InternalRoom): void {
    if (room.participants.size > 0 || room.waitingGuests.size > 0) return;
    this.cancelRoomCleanup(room.roomId);
    const timer = setTimeout(() => {
      const current = this.roomsById.get(room.roomId);
      if (current && current.participants.size === 0 && current.waitingGuests.size === 0) {
        this.roomsById.delete(current.roomId);
        this.roomIdByRawCode.delete(current.rawCode);
      }
      this.cleanupTimers.delete(room.roomId);
    }, this.emptyRoomTtlMs);
    this.cleanupTimers.set(room.roomId, timer);
  }

  async createRoom(input: CreateRoomInput): Promise<CreateRoomResponse> {
    const roomId = nanoid(21);
    const rawCode = this.generateUniqueRawCode();
    const code = formatRoomCode(rawCode);
    const hostId = `p_${nanoid(14)}`;
    const now = Date.now();

    const host: Participant = {
      id: hostId,
      displayName: input.hostName.trim(),
      role: 'host',
      avatar: defaultAvatar(0, input.avatar),
      joinedAt: now,
      connectionState: 'connected',
      connectionMetrics: initialMetrics(),
      micEnabled: false,
      camEnabled: false,
      screenSharing: false,
      isSpeaking: false,
      handRaised: false,
    };

    const room: InternalRoom = {
      roomId,
      rawCode,
      code,
      title: input.roomTitle?.trim() || `${host.displayName}'s Adda`,
      passwordHash: input.password ? hashPassword(input.password) : undefined,
      waitingRoomEnabled: input.waitingRoomEnabled ?? false,
      locked: false,
      permissions: {
        allowGuestPlaybackControl: false,
        allowGuestGameStart: true,
        allowGuestScreenShare: true,
      },
      participants: new Map([[host.id, host]]),
      waitingGuests: new Map(),
      bannedNames: new Set(),
      chatHistory: [
        {
          id: `sys_${nanoid(10)}`,
          senderId: 'system',
          senderName: 'ADDA',
          senderAvatar: { type: 'initials', color: AVATAR_COLORS[2] },
          text: `${host.displayName} opened the room.`,
          createdAt: now,
          isSystem: true,
          reactions: [],
        },
      ],
      polls: [],
      movieQueue: [],
      watchState: initialWatchState(),
      gamePluginId: null,
      gameInternalState: null,
      activeActivity: { type: 'hangout' },
      createdAt: now,
    };

    this.roomsById.set(roomId, room);
    this.roomIdByRawCode.set(rawCode, roomId);

    const token = await issueRoomToken(
      {
        purpose: 'room',
        roomId,
        participantId: host.id,
        displayName: host.displayName,
        role: 'host',
      },
      this.config.JWT_SECRET,
      this.config.ROOM_TOKEN_TTL_SECONDS,
    );

    const inviteSignature = signInviteLink(roomId, code, this.config.INVITE_HMAC_SECRET);

    return {
      room: this.toSnapshot(room, host.id),
      participant: host,
      token,
      invitePath: `/room/${code}?sig=${encodeURIComponent(inviteSignature)}`,
      inviteSignature,
    };
  }

  getPreview(codeOrId: string): RoomPreview {
    const room = this.resolveRoom(codeOrId);
    return this.toPreview(room);
  }

  getSnapshotForParticipant(roomId: string, participantId: string): RoomSnapshot {
    const room = this.resolveRoom(roomId);
    if (!room.participants.has(participantId)) {
      throw new RoomServiceError(
        403,
        ROOM_ERROR_CODES.UNAUTHORIZED,
        'You are not an active member of this room.',
      );
    }
    return this.toSnapshot(room, participantId);
  }

  getParticipant(roomId: string, participantId: string): Participant | undefined {
    return this.roomsById.get(roomId)?.participants.get(participantId);
  }

  getRoomPermissions(roomId: string): RoomPermissions | undefined {
    return this.roomsById.get(roomId)?.permissions;
  }

  getWaitingGuests(roomId: string): WaitingGuest[] {
    const room = this.roomsById.get(roomId);
    if (!room) return [];
    return Array.from(room.waitingGuests.values());
  }

  async joinRoom(codeOrId: string, input: JoinRoomInput): Promise<JoinRoomResponse> {
    const room = this.resolveRoom(codeOrId);
    this.cancelRoomCleanup(room.roomId);

    if (room.bannedNames.has(input.displayName.trim().toLowerCase())) {
      throw new RoomServiceError(
        403,
        ROOM_ERROR_CODES.BANNED,
        'You have been banned from rejoining this room.',
      );
    }

    if (room.locked) {
      throw new RoomServiceError(
        403,
        ROOM_ERROR_CODES.ROOM_LOCKED,
        'This room is currently locked by the host.',
      );
    }

    if (room.participants.size >= MAX_PARTICIPANTS) {
      throw new RoomServiceError(
        409,
        ROOM_ERROR_CODES.ROOM_FULL,
        `This room is at capacity (${MAX_PARTICIPANTS}/${MAX_PARTICIPANTS} participants).`,
        { maxParticipants: MAX_PARTICIPANTS },
      );
    }

    if (room.passwordHash) {
      if (!input.password || !verifyPassword(input.password, room.passwordHash)) {
        throw new RoomServiceError(
          401,
          ROOM_ERROR_CODES.INVALID_PASSWORD,
          'Incorrect room password. Please check with the host and try again.',
        );
      }
    }

    const { finalName, adjustedFrom } = this.makeUniqueDisplayName(room, input.displayName);

    if (room.waitingRoomEnabled) {
      const waitingId = `w_${nanoid(14)}`;
      const waitingGuest: WaitingGuest = {
        id: waitingId,
        displayName: finalName,
        avatar: defaultAvatar(room.participants.size + room.waitingGuests.size, input.avatar),
        requestedAt: Date.now(),
      };
      room.waitingGuests.set(waitingId, waitingGuest);

      const waitToken = await issueRoomToken(
        {
          purpose: 'waiting',
          roomId: room.roomId,
          participantId: waitingId,
          displayName: waitingGuest.displayName,
        },
        this.config.JWT_SECRET,
        this.config.ROOM_TOKEN_TTL_SECONDS,
      );

      return {
        status: 'waiting_approval',
        waitingId,
        waitToken,
        roomPreview: this.toPreview(room),
      };
    }

    const participantId = `p_${nanoid(14)}`;
    const participant: Participant = {
      id: participantId,
      displayName: finalName,
      role: 'guest',
      avatar: defaultAvatar(room.participants.size, input.avatar),
      joinedAt: Date.now(),
      connectionState: 'connected',
      connectionMetrics: initialMetrics(),
      micEnabled: false,
      camEnabled: false,
      screenSharing: false,
      isSpeaking: false,
      handRaised: false,
    };

    room.participants.set(participantId, participant);
    this.appendChatMessage(room, {
      id: `sys_${nanoid(10)}`,
      senderId: 'system',
      senderName: 'ADDA',
      senderAvatar: { type: 'initials', color: AVATAR_COLORS[2] },
      text: `${participant.displayName} joined the room.`,
      createdAt: Date.now(),
      isSystem: true,
      reactions: [],
    });

    const token = await issueRoomToken(
      {
        purpose: 'room',
        roomId: room.roomId,
        participantId,
        displayName: participant.displayName,
        role: 'guest',
      },
      this.config.JWT_SECRET,
      this.config.ROOM_TOKEN_TTL_SECONDS,
    );

    return {
      status: 'joined',
      room: this.toSnapshot(room, participant.id),
      participant,
      token,
      nameAdjustedFrom: adjustedFrom,
    };
  }

  async resolveWaitingGuest(
    roomId: string,
    actorId: string,
    guestId: string,
    decision: 'approve' | 'reject',
  ): Promise<{
    decision: 'approve' | 'reject';
    snapshot: RoomSnapshot;
    participant?: Participant;
    token?: string;
    waitingGuests: WaitingGuest[];
  }> {
    const room = this.resolveRoom(roomId);
    const actor = room.participants.get(actorId);
    if (!actor || (actor.role !== 'host' && actor.role !== 'co-host')) {
      throw new RoomServiceError(
        403,
        ROOM_ERROR_CODES.FORBIDDEN,
        'Only the host or co-host can admit or decline guests.',
      );
    }

    const guest = room.waitingGuests.get(guestId);
    if (!guest) {
      throw new RoomServiceError(
        404,
        ROOM_ERROR_CODES.VALIDATION_ERROR,
        'That guest is no longer in the waiting room.',
      );
    }

    if (decision === 'reject') {
      room.waitingGuests.delete(guestId);
      return {
        decision: 'reject',
        snapshot: this.toSnapshot(room),
        waitingGuests: Array.from(room.waitingGuests.values()),
      };
    }

    if (room.participants.size >= MAX_PARTICIPANTS) {
      throw new RoomServiceError(
        409,
        ROOM_ERROR_CODES.ROOM_FULL,
        `Room is full (${MAX_PARTICIPANTS}/${MAX_PARTICIPANTS}). Remove a participant before admitting another guest.`,
      );
    }

    room.waitingGuests.delete(guestId);
    const participantId = `p_${nanoid(14)}`;
    const participant: Participant = {
      id: participantId,
      displayName: guest.displayName,
      role: 'guest',
      avatar: guest.avatar,
      joinedAt: Date.now(),
      connectionState: 'connected',
      connectionMetrics: initialMetrics(),
      micEnabled: false,
      camEnabled: false,
      screenSharing: false,
      isSpeaking: false,
      handRaised: false,
    };

    room.participants.set(participantId, participant);
    this.appendChatMessage(room, {
      id: `sys_${nanoid(10)}`,
      senderId: 'system',
      senderName: 'ADDA',
      senderAvatar: { type: 'initials', color: AVATAR_COLORS[2] },
      text: `${participant.displayName} joined the room.`,
      createdAt: Date.now(),
      isSystem: true,
      reactions: [],
    });

    const token = await issueRoomToken(
      {
        purpose: 'room',
        roomId: room.roomId,
        participantId,
        displayName: participant.displayName,
        role: 'guest',
      },
      this.config.JWT_SECRET,
      this.config.ROOM_TOKEN_TTL_SECONDS,
    );

    return {
      decision: 'approve',
      snapshot: this.toSnapshot(room, participant.id),
      participant,
      token,
      waitingGuests: Array.from(room.waitingGuests.values()),
    };
  }

  updateSettings(
    roomId: string,
    actorId: string,
    patch: UpdateRoomSettingsInput,
  ): RoomSnapshot {
    const room = this.resolveRoom(roomId);
    const actor = room.participants.get(actorId);
    if (!actor || (actor.role !== 'host' && actor.role !== 'co-host')) {
      throw new RoomServiceError(
        403,
        ROOM_ERROR_CODES.FORBIDDEN,
        'Only the host or co-host can change room settings.',
      );
    }

    if (typeof patch.locked === 'boolean') room.locked = patch.locked;
    if (typeof patch.waitingRoomEnabled === 'boolean') {
      room.waitingRoomEnabled = patch.waitingRoomEnabled;
    }
    if (typeof patch.roomTitle === 'string') room.title = patch.roomTitle.trim();
    if (typeof patch.allowGuestPlaybackControl === 'boolean') {
      room.permissions.allowGuestPlaybackControl = patch.allowGuestPlaybackControl;
    }
    if (typeof patch.allowGuestGameStart === 'boolean') {
      room.permissions.allowGuestGameStart = patch.allowGuestGameStart;
    }
    if (typeof patch.allowGuestScreenShare === 'boolean') {
      room.permissions.allowGuestScreenShare = patch.allowGuestScreenShare;
    }
    if (typeof patch.waitForEveryone === 'boolean') {
      room.watchState.waitForEveryone = patch.waitForEveryone;
    }

    return this.toSnapshot(room);
  }

  moderateParticipant(
    roomId: string,
    actorId: string,
    targetId: string,
    action: 'mute' | 'promote_cohost' | 'demote_guest' | 'kick' | 'ban',
  ): {
    target?: Participant;
    removed?: boolean;
    banned?: boolean;
    forceMutedBy?: string;
    newHost?: Participant;
    snapshot: RoomSnapshot;
  } {
    const room = this.resolveRoom(roomId);
    const actor = room.participants.get(actorId);
    const target = room.participants.get(targetId);

    if (!actor || (actor.role !== 'host' && actor.role !== 'co-host')) {
      throw new RoomServiceError(403, ROOM_ERROR_CODES.FORBIDDEN, 'Host or co-host role required.');
    }
    if (!target) {
      throw new RoomServiceError(404, ROOM_ERROR_CODES.VALIDATION_ERROR, 'Participant not found.');
    }
    if (target.role === 'host') {
      throw new RoomServiceError(403, ROOM_ERROR_CODES.FORBIDDEN, 'Cannot moderate the room host.');
    }

    if (action === 'mute') {
      target.micEnabled = false;
      target.isSpeaking = false;
      return {
        target: { ...target },
        forceMutedBy: actor.displayName,
        snapshot: this.toSnapshot(room),
      };
    }

    if (action === 'promote_cohost' || action === 'demote_guest') {
      if (actor.role !== 'host') {
        throw new RoomServiceError(403, ROOM_ERROR_CODES.FORBIDDEN, 'Only the host can change roles.');
      }
      target.role = action === 'promote_cohost' ? 'co-host' : 'guest';
      return {
        target: { ...target },
        snapshot: this.toSnapshot(room),
      };
    }

    // kick or ban
    if (action === 'ban') {
      room.bannedNames.add(target.displayName.toLowerCase());
    }
    const left = this.leaveRoom(roomId, targetId);
    return {
      target,
      removed: true,
      banned: action === 'ban',
      newHost: left?.newHost,
      snapshot: this.toSnapshot(room),
    };
  }

  // --- Phase 3: Chat, DMs, Polls, Queue ---

  sendChatMessage(
    roomId: string,
    senderId: string,
    input: {
      text: string;
      replyToId?: string;
      recipientId?: string;
      imageDataUrl?: string;
      gifUrl?: string;
    },
  ): { message: ChatMessage; isDm: boolean } {
    const room = this.resolveRoom(roomId);
    const sender = room.participants.get(senderId);
    if (!sender) {
      throw new RoomServiceError(403, ROOM_ERROR_CODES.UNAUTHORIZED, 'Not in room.');
    }

    const cleanText = sanitizeChatText(input.text);
    if (!cleanText && !input.imageDataUrl && !input.gifUrl) {
      throw new RoomServiceError(400, ROOM_ERROR_CODES.VALIDATION_ERROR, 'Message cannot be empty.');
    }

    let replyTo: ChatMessage['replyTo'];
    if (input.replyToId) {
      const ref = room.chatHistory.find((m) => m.id === input.replyToId);
      if (ref) {
        replyTo = {
          id: ref.id,
          senderName: ref.senderName,
          excerpt: ref.text.slice(0, 72) || (ref.gifUrl ? '[GIF]' : '[Image]'),
        };
      }
    }

    const recipient = input.recipientId ? room.participants.get(input.recipientId) : undefined;
    if (input.recipientId && !recipient) {
      throw new RoomServiceError(404, ROOM_ERROR_CODES.VALIDATION_ERROR, 'Recipient is no longer in the room.');
    }

    const message: ChatMessage = {
      id: `msg_${nanoid(12)}`,
      senderId: sender.id,
      senderName: sender.displayName,
      senderAvatar: sender.avatar,
      text: cleanText,
      createdAt: Date.now(),
      replyTo,
      recipientId: recipient?.id,
      recipientName: recipient?.displayName,
      imageDataUrl: input.imageDataUrl,
      gifUrl: input.gifUrl,
      linkPreview: cleanText ? extractLinkPreview(cleanText) : undefined,
      reactions: [],
    };

    if (!recipient) {
      this.appendChatMessage(room, message);
    }

    return { message, isDm: Boolean(recipient) };
  }

  toggleMessageReaction(
    roomId: string,
    participantId: string,
    messageId: string,
    emoji: string,
  ): ChatMessage['reactions'] | null {
    const room = this.roomsById.get(roomId);
    if (!room || !room.participants.has(participantId)) return null;
    const msg = room.chatHistory.find((m) => m.id === messageId);
    if (!msg) return null;

    let bucket = msg.reactions.find((r) => r.emoji === emoji);
    if (!bucket) {
      bucket = { emoji, userIds: [participantId] };
      msg.reactions.push(bucket);
    } else if (bucket.userIds.includes(participantId)) {
      bucket.userIds = bucket.userIds.filter((id) => id !== participantId);
      if (bucket.userIds.length === 0) {
        msg.reactions = msg.reactions.filter((r) => r.emoji !== emoji);
      }
    } else {
      bucket.userIds.push(participantId);
    }
    return msg.reactions;
  }

  createPoll(
    roomId: string,
    actorId: string,
    question: string,
    options: string[],
  ): RoomPoll[] {
    const room = this.resolveRoom(roomId);
    const actor = room.participants.get(actorId);
    if (!actor) {
      throw new RoomServiceError(403, ROOM_ERROR_CODES.UNAUTHORIZED, 'Not in room.');
    }

    const poll: RoomPoll = {
      id: `poll_${nanoid(8)}`,
      question: sanitizeChatText(question),
      createdById: actor.id,
      createdByName: actor.displayName,
      createdAt: Date.now(),
      closed: false,
      options: options.map((opt, idx) => ({
        id: `opt_${idx}_${nanoid(4)}`,
        label: sanitizeChatText(opt),
        voterIds: [],
      })),
    };
    room.polls.unshift(poll);
    room.polls = room.polls.slice(0, 10);
    return room.polls;
  }

  votePoll(roomId: string, actorId: string, pollId: string, optionId: string): RoomPoll[] | null {
    const room = this.roomsById.get(roomId);
    if (!room || !room.participants.has(actorId)) return null;
    const poll = room.polls.find((p) => p.id === pollId && !p.closed);
    if (!poll) return null;

    for (const opt of poll.options) {
      opt.voterIds = opt.voterIds.filter((id) => id !== actorId);
      if (opt.id === optionId) opt.voterIds.push(actorId);
    }
    return room.polls;
  }

  closePoll(roomId: string, actorId: string, pollId: string): RoomPoll[] | null {
    const room = this.roomsById.get(roomId);
    const actor = room?.participants.get(actorId);
    const poll = room?.polls.find((p) => p.id === pollId);
    if (!room || !actor || !poll) return null;
    if (actor.role === 'host' || actor.role === 'co-host' || poll.createdById === actor.id) {
      poll.closed = true;
    }
    return room.polls;
  }

  addQueueItem(
    roomId: string,
    actorId: string,
    item: { title: string; kind: 'url' | 'youtube' | 'local_note'; url?: string },
  ): MovieQueueItem[] {
    const room = this.resolveRoom(roomId);
    const actor = room.participants.get(actorId);
    if (!actor) throw new RoomServiceError(403, ROOM_ERROR_CODES.UNAUTHORIZED, 'Not in room.');

    room.movieQueue.push({
      id: `q_${nanoid(8)}`,
      title: sanitizeChatText(item.title),
      kind: item.kind,
      url: item.url,
      addedById: actor.id,
      addedByName: actor.displayName,
      addedAt: Date.now(),
    });
    return [...room.movieQueue];
  }

  removeQueueItem(roomId: string, actorId: string, itemId: string): MovieQueueItem[] | null {
    const room = this.roomsById.get(roomId);
    const actor = room?.participants.get(actorId);
    if (!room || !actor) return null;
    const item = room.movieQueue.find((q) => q.id === itemId);
    if (!item) return null;
    if (actor.role === 'host' || actor.role === 'co-host' || item.addedById === actor.id) {
      room.movieQueue = room.movieQueue.filter((q) => q.id !== itemId);
    }
    return [...room.movieQueue];
  }

  // --- Phase 4: Watch Together ---

  private canControlPlayback(room: InternalRoom, actor: Participant): boolean {
    return (
      actor.role === 'host' ||
      actor.role === 'co-host' ||
      room.permissions.allowGuestPlaybackControl
    );
  }

  setWatchSource(
    roomId: string,
    actorId: string,
    sourceInput: Omit<WatchSource, 'setById' | 'setByName'>,
  ): { watchState: WatchState; activity: ActiveActivity } {
    const room = this.resolveRoom(roomId);
    const actor = room.participants.get(actorId);
    if (!actor) throw new RoomServiceError(403, ROOM_ERROR_CODES.UNAUTHORIZED, 'Not in room.');
    if (!this.canControlPlayback(room, actor) && sourceInput.kind !== 'screen_share') {
      throw new RoomServiceError(
        403,
        ROOM_ERROR_CODES.FORBIDDEN,
        'Only the host or co-host can change the video right now.',
      );
    }

    const source: WatchSource = {
      ...sourceInput,
      setById: actor.id,
      setByName: actor.displayName,
    };

    room.watchState = {
      ...room.watchState,
      source,
      isPlaying: source.kind === 'screen_share',
      anchorMediaTimeSec: 0,
      anchorServerTimeMs: Date.now(),
      playbackRate: 1,
      pausedByBuffer: false,
      bufferingParticipantIds: [],
      participantStatuses: {
        [actor.id]: {
          participantId: actor.id,
          status: 'ready',
          fileHash: source.fileHash,
          updatedAt: Date.now(),
        },
      },
    };
    room.activeActivity = { type: 'watch', label: source.title };

    return {
      watchState: { ...room.watchState },
      activity: { ...room.activeActivity },
    };
  }

  applyWatchControl(
    roomId: string,
    actorId: string,
    input: { action: 'play' | 'pause' | 'seek' | 'rate'; mediaTimeSec: number; playbackRate?: number },
  ): WatchState {
    const room = this.resolveRoom(roomId);
    const actor = room.participants.get(actorId);
    if (!actor) throw new RoomServiceError(403, ROOM_ERROR_CODES.UNAUTHORIZED, 'Not in room.');
    if (!this.canControlPlayback(room, actor)) {
      throw new RoomServiceError(
        403,
        ROOM_ERROR_CODES.FORBIDDEN,
        'Host has enabled host-only playback control.',
      );
    }

    const now = Date.now();
    const ws = room.watchState;
    const currentEstimated = computeExpectedMediaTimeSec(ws, now, 0);

    if (input.action === 'play') {
      ws.isPlaying = true;
      ws.pausedByBuffer = false;
      ws.anchorMediaTimeSec = input.mediaTimeSec;
      ws.anchorServerTimeMs = now;
    } else if (input.action === 'pause') {
      ws.isPlaying = false;
      ws.pausedByBuffer = false;
      ws.anchorMediaTimeSec = input.mediaTimeSec;
      ws.anchorServerTimeMs = now;
    } else if (input.action === 'seek') {
      ws.anchorMediaTimeSec = input.mediaTimeSec;
      ws.anchorServerTimeMs = now;
    } else if (input.action === 'rate' && typeof input.playbackRate === 'number') {
      ws.anchorMediaTimeSec = currentEstimated;
      ws.anchorServerTimeMs = now;
      ws.playbackRate = Math.max(0.5, Math.min(2, input.playbackRate));
    }

    return { ...ws, participantStatuses: { ...ws.participantStatuses } };
  }

  updateParticipantWatchStatus(
    roomId: string,
    participantId: string,
    input: { status: ParticipantSyncStatus; fileHash?: string; driftMs?: number },
  ): WatchState | null {
    const room = this.roomsById.get(roomId);
    if (!room || !room.participants.has(participantId)) return null;

    const ws = room.watchState;
    const expectedHash = ws.source?.fileHash;
    const computedStatus: ParticipantSyncStatus =
      expectedHash && input.fileHash && expectedHash !== input.fileHash
        ? 'mismatch'
        : input.status;

    ws.participantStatuses[participantId] = {
      participantId,
      status: computedStatus,
      fileHash: input.fileHash,
      driftMs: input.driftMs,
      updatedAt: Date.now(),
    };

    const bufferingIds = Object.values(ws.participantStatuses)
      .filter((s) => s.status === 'buffering')
      .map((s) => s.participantId);
    ws.bufferingParticipantIds = bufferingIds;

    const now = Date.now();
    if (ws.waitForEveryone) {
      if (bufferingIds.length > 0 && ws.isPlaying) {
        ws.anchorMediaTimeSec = computeExpectedMediaTimeSec(ws, now, 0);
        ws.anchorServerTimeMs = now;
        ws.isPlaying = false;
        ws.pausedByBuffer = true;
      } else if (bufferingIds.length === 0 && ws.pausedByBuffer) {
        ws.anchorServerTimeMs = now;
        ws.isPlaying = true;
        ws.pausedByBuffer = false;
      }
    }

    return { ...ws, participantStatuses: { ...ws.participantStatuses } };
  }

  stopWatch(roomId: string, actorId: string): { watchState: WatchState; activity: ActiveActivity } | null {
    const room = this.roomsById.get(roomId);
    const actor = room?.participants.get(actorId);
    if (!room || !actor) return null;
    if (!this.canControlPlayback(room, actor) && room.watchState.source?.setById !== actor.id) {
      return null;
    }
    room.watchState = {
      ...initialWatchState(),
      waitForEveryone: room.watchState.waitForEveryone,
    };
    room.activeActivity = room.gamePluginId
      ? { type: 'game', gameId: room.gamePluginId, label: getGamePlugin(room.gamePluginId).label }
      : { type: 'hangout' };
    return { watchState: room.watchState, activity: room.activeActivity };
  }

  // --- Phase 5: Games ---

  launchGame(
    roomId: string,
    actorId: string,
    gameId: GameId,
  ): {
    gameState: ActiveGameState;
    activity: ActiveActivity;
    secrets?: SecretEmit[];
  } {
    const room = this.resolveRoom(roomId);
    const actor = room.participants.get(actorId);
    if (!actor) throw new RoomServiceError(403, ROOM_ERROR_CODES.UNAUTHORIZED, 'Not in room.');

    if (
      actor.role === 'guest' &&
      !room.permissions.allowGuestGameStart
    ) {
      throw new RoomServiceError(
        403,
        ROOM_ERROR_CODES.FORBIDDEN,
        'Only the host or co-host can start games right now.',
      );
    }

    const plugin = getGamePlugin(gameId);
    const participants = Array.from(room.participants.values());
    const init = plugin.createInitialState(participants);
    room.gamePluginId = gameId;
    room.gameInternalState = init.internalState;
    room.activeActivity = { type: 'game', gameId, label: plugin.label };

    return {
      gameState: init.publicState,
      activity: room.activeActivity,
      secrets: init.secrets,
    };
  }

  handleGameAction(
    roomId: string,
    actorId: string,
    action: GameClientAction,
  ): {
    gameState: ActiveGameState;
    secrets?: SecretEmit[];
    systemNotice?: string;
  } {
    const room = this.resolveRoom(roomId);
    const actor = room.participants.get(actorId);
    if (!actor) throw new RoomServiceError(403, ROOM_ERROR_CODES.UNAUTHORIZED, 'Not in room.');
    if (!room.gamePluginId || room.gamePluginId !== action.gameId || !room.gameInternalState) {
      throw new RoomServiceError(409, ROOM_ERROR_CODES.CONFLICT, 'That game is not currently active.');
    }

    const plugin = getGamePlugin(room.gamePluginId);
    const participants = Array.from(room.participants.values());
    const outcome = plugin.handleAction(room.gameInternalState, actor, action, participants);
    room.gameInternalState = outcome.internalState;
    return {
      gameState: outcome.publicState,
      secrets: outcome.secrets,
      systemNotice: outcome.systemNotice,
    };
  }

  exitGame(roomId: string): { activity: ActiveActivity } | null {
    const room = this.roomsById.get(roomId);
    if (!room) return null;
    room.gamePluginId = null;
    room.gameInternalState = null;
    room.activeActivity = room.watchState.source
      ? { type: 'watch', label: room.watchState.source.title }
      : { type: 'hangout' };
    return { activity: room.activeActivity };
  }

  // --- Participant & Connection Lifecycle ---

  updateParticipantMediaState(
    roomId: string,
    participantId: string,
    patch: {
      micEnabled?: boolean;
      camEnabled?: boolean;
      screenSharing?: boolean;
      isSpeaking?: boolean;
      handRaised?: boolean;
    },
  ): Participant | null {
    const room = this.roomsById.get(roomId);
    const participant = room?.participants.get(participantId);
    if (!participant) return null;

    if (typeof patch.micEnabled === 'boolean') participant.micEnabled = patch.micEnabled;
    if (typeof patch.camEnabled === 'boolean') participant.camEnabled = patch.camEnabled;
    if (typeof patch.screenSharing === 'boolean') participant.screenSharing = patch.screenSharing;
    if (typeof patch.isSpeaking === 'boolean') participant.isSpeaking = patch.isSpeaking;
    if (typeof patch.handRaised === 'boolean') participant.handRaised = patch.handRaised;
    return { ...participant };
  }

  updateConnectionMetrics(
    roomId: string,
    participantId: string,
    metrics: Partial<Pick<ConnectionMetrics, 'pingMs' | 'packetLossPct' | 'bitrateKbps'>>,
  ): Participant | null {
    const room = this.roomsById.get(roomId);
    const participant = room?.participants.get(participantId);
    if (!participant) return null;

    const pingMs = Math.max(0, Math.round(metrics.pingMs ?? participant.connectionMetrics.pingMs));
    const packetLossPct = Math.max(
      0,
      Math.min(
        100,
        Number((metrics.packetLossPct ?? participant.connectionMetrics.packetLossPct).toFixed(2)),
      ),
    );
    const bitrateKbps = Math.max(
      0,
      Math.round(metrics.bitrateKbps ?? participant.connectionMetrics.bitrateKbps),
    );

    participant.connectionMetrics = {
      pingMs,
      packetLossPct,
      bitrateKbps,
      quality: classifyConnectionQuality(pingMs, packetLossPct),
    };
    return { ...participant };
  }

  markReconnected(roomId: string, participantId: string): Participant | null {
    const key = `${roomId}:${participantId}`;
    const pending = this.disconnectTimers.get(key);
    if (pending) {
      clearTimeout(pending);
      this.disconnectTimers.delete(key);
    }

    const room = this.roomsById.get(roomId);
    const participant = room?.participants.get(participantId);
    if (!participant) return null;

    participant.connectionState = 'connected';
    return { ...participant };
  }

  scheduleDisconnectRemoval(
    roomId: string,
    participantId: string,
    onGraceExpired: (result: {
      participantId: string;
      displayName: string;
      newHost?: Participant;
      gameUpdate?: { gameState: ActiveGameState; secrets?: SecretEmit[]; systemNotice?: string };
    }) => void,
  ): Participant | null {
    const room = this.roomsById.get(roomId);
    const participant = room?.participants.get(participantId);
    if (!room || !participant) return null;

    participant.connectionState = 'reconnecting';
    const key = `${roomId}:${participantId}`;
    const existing = this.disconnectTimers.get(key);
    if (existing) clearTimeout(existing);

    const timer = setTimeout(() => {
      this.disconnectTimers.delete(key);
      const result = this.leaveRoom(roomId, participantId);
      if (result) {
        onGraceExpired({
          participantId,
          displayName: result.removed.displayName,
          newHost: result.newHost,
          gameUpdate: result.gameUpdate,
        });
      }
    }, this.disconnectGraceMs);

    this.disconnectTimers.set(key, timer);
    return { ...participant };
  }

  removeWaitingGuest(roomId: string, waitingId: string): WaitingGuest[] | null {
    const room = this.roomsById.get(roomId);
    if (!room) return null;
    if (!room.waitingGuests.delete(waitingId)) return null;
    this.scheduleRoomCleanupIfEmpty(room);
    return Array.from(room.waitingGuests.values());
  }

  leaveRoom(
    roomId: string,
    participantId: string,
  ): {
    removed: Participant;
    newHost?: Participant;
    snapshot: RoomSnapshot;
    gameUpdate?: { gameState: ActiveGameState; secrets?: SecretEmit[]; systemNotice?: string };
  } | null {
    const key = `${roomId}:${participantId}`;
    const pending = this.disconnectTimers.get(key);
    if (pending) {
      clearTimeout(pending);
      this.disconnectTimers.delete(key);
    }

    const room = this.roomsById.get(roomId);
    if (!room) return null;

    const removed = room.participants.get(participantId);
    if (!removed) return null;

    room.participants.delete(participantId);
    delete room.watchState.participantStatuses[participantId];

    let newHost: Participant | undefined;
    if (removed.role === 'host' && room.participants.size > 0) {
      const remaining = Array.from(room.participants.values()).sort(
        (a, b) => a.joinedAt - b.joinedAt,
      );
      const candidate =
        remaining.find((p) => p.role === 'co-host') ?? remaining[0];
      if (candidate) {
        candidate.role = 'host';
        newHost = { ...candidate };
      }
    }

    let gameUpdate:
      | { gameState: ActiveGameState; secrets?: SecretEmit[]; systemNotice?: string }
      | undefined;

    if (room.gamePluginId && room.gameInternalState) {
      const plugin = getGamePlugin(room.gamePluginId);
      const remaining = Array.from(room.participants.values());
      const res = plugin.onParticipantLeave?.(room.gameInternalState, participantId, remaining);
      if (res) {
        room.gameInternalState = res.internalState;
        gameUpdate = {
          gameState: res.publicState,
          secrets: res.secrets,
          systemNotice: res.systemNotice,
        };
      }
    }

    this.scheduleRoomCleanupIfEmpty(room);

    return {
      removed,
      newHost,
      snapshot: this.toSnapshot(room),
      gameUpdate,
    };
  }

  closeRoom(
    roomId: string,
    actorId: string,
  ): { closedBy: string; waitingIds: string[] } {
    const room = this.resolveRoom(roomId);
    const actor = room.participants.get(actorId);
    if (!actor || actor.role !== 'host') {
      throw new RoomServiceError(
        403,
        ROOM_ERROR_CODES.FORBIDDEN,
        'Only the room host can close the room for everyone.',
      );
    }

    const waitingIds = Array.from(room.waitingGuests.keys());
    for (const pId of room.participants.keys()) {
      const key = `${roomId}:${pId}`;
      const timer = this.disconnectTimers.get(key);
      if (timer) {
        clearTimeout(timer);
        this.disconnectTimers.delete(key);
      }
    }
    this.cancelRoomCleanup(room.roomId);

    const reason = `Room closed by ${actor.displayName}`;
    this.closedRoomReasons.set(room.roomId, reason);
    this.closedRoomReasons.set(room.rawCode, reason);
    this.roomsById.delete(room.roomId);
    this.roomIdByRawCode.delete(room.rawCode);

    return { closedBy: actor.displayName, waitingIds };
  }
}
