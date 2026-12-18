import type { Server as HttpServer } from 'node:http';
import { nanoid } from 'nanoid';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import {
  AddQueueItemSchema,
  ChatReactSchema,
  ChatSendSchema,
  CreatePollSchema,
  HostModerateSchema,
  ROOM_ERROR_CODES,
  SYNC_HEARTBEAT_MS,
  UpdateRoomSettingsSchema,
  VotePollSchema,
  WaitingDecisionSchema,
  WatchControlSchema,
  WatchSourceSchema,
  type ActiveGameState,
  type ClientToServerEvents,
  type Participant,
  type RoomSnapshot,
  type ServerToClientEvents,
} from '@adda/shared';
import type { AppConfig } from '../config.js';
import type { SecretEmit } from '../games/plugin.js';
import { verifyRoomToken, type RoomTokenClaims } from '../security/crypto.js';
import { ActionRateLimiter } from '../security/sanitize.js';
import { RoomManager, RoomServiceError } from '../services/room-store.js';

interface SocketData {
  claims: RoomTokenClaims;
}

type TypedServer = SocketIOServer<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;

type TypedSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;

function roomChannel(roomId: string): string {
  return `room:${roomId}`;
}

function participantChannel(roomId: string, participantId: string): string {
  return `participant:${roomId}:${participantId}`;
}

function waitingChannel(roomId: string, waitingId: string): string {
  return `waiting:${roomId}:${waitingId}`;
}

export class SocketRoomGateway {
  readonly io: TypedServer;
  private readonly rateLimiter = new ActionRateLimiter();
  private readonly watchHeartbeatTimer: NodeJS.Timeout;

  constructor(
    httpServer: HttpServer,
    private readonly roomManager: RoomManager,
    private readonly config: AppConfig,
  ) {
    this.io = new SocketIOServer(httpServer, {
      cors: {
        origin: config.CORS_ORIGIN.split(',').map((s) => s.trim()),
        credentials: true,
      },
      transports: ['websocket', 'polling'],
      maxHttpBufferSize: 1_048_576,
    });

    this.io.use(async (socket, next) => {
      const token =
        typeof socket.handshake.auth?.token === 'string'
          ? socket.handshake.auth.token
          : '';
      const claims = await verifyRoomToken(token, this.config.JWT_SECRET);
      if (!claims) {
        return next(new Error(ROOM_ERROR_CODES.UNAUTHORIZED));
      }
      socket.data.claims = claims;
      return next();
    });

    this.io.on('connection', (socket) => this.handleConnection(socket));

    // Broadcast authoritative playback heartbeat every 3 seconds for active Watch Together rooms
    this.watchHeartbeatTimer = setInterval(() => {
      for (const { roomId, watchState } of this.roomManager.listActiveWatchRooms()) {
        this.io.to(roomChannel(roomId)).emit('watch:heartbeat', {
          isPlaying: watchState.isPlaying,
          anchorMediaTimeSec: watchState.anchorMediaTimeSec,
          anchorServerTimeMs: watchState.anchorServerTimeMs,
          playbackRate: watchState.playbackRate,
          pausedByBuffer: watchState.pausedByBuffer,
        });
      }
    }, SYNC_HEARTBEAT_MS);
  }

  dispose(): void {
    clearInterval(this.watchHeartbeatTimer);
  }

  private emitSecrets(roomId: string, secrets?: SecretEmit[]): void {
    if (!secrets) return;
    for (const s of secrets) {
      this.io.to(participantChannel(roomId, s.participantId)).emit('game:secret_word', s.payload);
    }
  }

  private handleConnection(socket: TypedSocket): void {
    const { claims } = socket.data;

    if (claims.purpose === 'waiting') {
      socket.join(waitingChannel(claims.roomId, claims.participantId));
      this.broadcastWaitingQueueUpdated(claims.roomId);

      socket.on('disconnect', () => {
        const updatedQueue = this.roomManager.removeWaitingGuest(
          claims.roomId,
          claims.participantId,
        );
        if (updatedQueue) {
          this.io.to(roomChannel(claims.roomId)).emit('room:waiting_queue_updated', updatedQueue);
        }
      });
      return;
    }

    try {
      const reconnected = this.roomManager.markReconnected(claims.roomId, claims.participantId);
      const snapshot = this.roomManager.getSnapshotForParticipant(
        claims.roomId,
        claims.participantId,
      );
      socket.join(roomChannel(claims.roomId));
      socket.join(participantChannel(claims.roomId, claims.participantId));
      socket.emit('room:snapshot', snapshot);
      if (reconnected) {
        socket.to(roomChannel(claims.roomId)).emit('room:participant_updated', reconnected);
      }
    } catch {
      socket.emit('room:closed', {
        reason: 'This room session is no longer active.',
        closedBy: 'System',
      });
      socket.disconnect(true);
      return;
    }

    socket.on('room:sync_request', () => {
      try {
        const snapshot = this.roomManager.getSnapshotForParticipant(
          claims.roomId,
          claims.participantId,
        );
        socket.emit('room:snapshot', snapshot);
      } catch {
        // Ignore if removed
      }
    });

    socket.on('participant:update_media_state', (payload) => {
      const updated = this.roomManager.updateParticipantMediaState(
        claims.roomId,
        claims.participantId,
        payload,
      );
      if (updated) {
        this.io.to(roomChannel(claims.roomId)).emit('room:participant_updated', updated);
      }
    });

    socket.on('participant:raise_hand', (payload) => {
      const updated = this.roomManager.updateParticipantMediaState(
        claims.roomId,
        claims.participantId,
        { handRaised: Boolean(payload.raised) },
      );
      if (updated) {
        this.io.to(roomChannel(claims.roomId)).emit('room:participant_updated', updated);
      }
    });

    socket.on('net:ping', (payload) => {
      socket.emit('net:pong', {
        clientSentAt: payload.clientSentAt,
        serverTime: Date.now(),
      });
      if (typeof payload.pingMs === 'number') {
        const updated = this.roomManager.updateConnectionMetrics(
          claims.roomId,
          claims.participantId,
          {
            pingMs: payload.pingMs,
            packetLossPct: payload.packetLossPct,
            bitrateKbps: payload.bitrateKbps,
          },
        );
        if (updated) {
          this.io.to(roomChannel(claims.roomId)).emit('room:participant_updated', updated);
        }
      }
    });

    socket.on('room:update_settings', (payload, ack) => {
      const parsed = UpdateRoomSettingsSchema.safeParse(payload);
      if (!parsed.success) {
        ack?.({
          ok: false,
          error: {
            code: ROOM_ERROR_CODES.VALIDATION_ERROR,
            message: parsed.error.issues[0]?.message ?? 'Invalid room settings.',
          },
        });
        return;
      }
      try {
        const snapshot = this.roomManager.updateSettings(
          claims.roomId,
          claims.participantId,
          parsed.data,
        );
        this.broadcastSettingsUpdated(snapshot);
        ack?.({ ok: true });
      } catch (err) {
        if (err instanceof RoomServiceError) ack?.({ ok: false, error: err.toPayload() });
      }
    });

    socket.on('room:waiting_decision', async (payload, ack) => {
      const parsed = WaitingDecisionSchema.safeParse(payload);
      if (!parsed.success) {
        ack?.({
          ok: false,
          error: { code: ROOM_ERROR_CODES.VALIDATION_ERROR, message: 'Invalid decision.' },
        });
        return;
      }
      try {
        const outcome = await this.roomManager.resolveWaitingGuest(
          claims.roomId,
          claims.participantId,
          parsed.data.guestId,
          parsed.data.decision,
        );
        this.notifyWaitingDecision(claims.roomId, parsed.data.guestId, outcome);
        ack?.({ ok: true });
      } catch (err) {
        if (err instanceof RoomServiceError) ack?.({ ok: false, error: err.toPayload() });
      }
    });

    socket.on('room:moderate', (payload, ack) => {
      const parsed = HostModerateSchema.safeParse(payload);
      if (!parsed.success) {
        ack?.({
          ok: false,
          error: { code: ROOM_ERROR_CODES.VALIDATION_ERROR, message: 'Invalid moderation action.' },
        });
        return;
      }
      try {
        const outcome = this.roomManager.moderateParticipant(
          claims.roomId,
          claims.participantId,
          parsed.data.targetId,
          parsed.data.action,
        );

        if (outcome.forceMutedBy) {
          this.io
            .to(participantChannel(claims.roomId, parsed.data.targetId))
            .emit('room:force_mute', { byName: outcome.forceMutedBy });
          if (outcome.target) {
            this.io.to(roomChannel(claims.roomId)).emit('room:participant_updated', outcome.target);
          }
        } else if (outcome.removed && outcome.target) {
          this.io
            .to(participantChannel(claims.roomId, parsed.data.targetId))
            .emit('room:removed', {
              reason: outcome.banned
                ? 'You were banned from this room by the host.'
                : 'You were removed from this room by the host.',
              banned: Boolean(outcome.banned),
            });
          this.broadcastParticipantLeft(claims.roomId, {
            removed: outcome.target,
            newHost: outcome.newHost,
          });
        } else if (outcome.target) {
          this.io.to(roomChannel(claims.roomId)).emit('room:participant_updated', outcome.target);
        }
        ack?.({ ok: true });
      } catch (err) {
        if (err instanceof RoomServiceError) ack?.({ ok: false, error: err.toPayload() });
      }
    });

    // --- Phase 3: Chat, DMs, Reactions, Polls, Queue ---
    socket.on('chat:send', (payload, ack) => {
      if (!this.rateLimiter.allow(`chat:${claims.participantId}`, 12, 10_000)) {
        ack?.({
          ok: false,
          error: {
            code: ROOM_ERROR_CODES.RATE_LIMITED,
            message: 'You are sending messages too fast. Please wait a moment.',
          },
        });
        return;
      }

      const parsed = ChatSendSchema.safeParse(payload);
      if (!parsed.success) {
        ack?.({
          ok: false,
          error: {
            code: ROOM_ERROR_CODES.VALIDATION_ERROR,
            message: parsed.error.issues[0]?.message ?? 'Invalid chat message.',
          },
        });
        return;
      }

      try {
        const { message, isDm } = this.roomManager.sendChatMessage(
          claims.roomId,
          claims.participantId,
          parsed.data,
        );
        if (isDm && message.recipientId) {
          this.io.to(participantChannel(claims.roomId, claims.participantId)).emit('chat:dm', message);
          if (message.recipientId !== claims.participantId) {
            this.io.to(participantChannel(claims.roomId, message.recipientId)).emit('chat:dm', message);
          }
        } else {
          this.io.to(roomChannel(claims.roomId)).emit('chat:message', message);
        }
        ack?.({ ok: true });
      } catch (err) {
        if (err instanceof RoomServiceError) ack?.({ ok: false, error: err.toPayload() });
      }
    });

    socket.on('chat:react', (payload) => {
      const parsed = ChatReactSchema.safeParse(payload);
      if (!parsed.success) return;
      const reactions = this.roomManager.toggleMessageReaction(
        claims.roomId,
        claims.participantId,
        parsed.data.messageId,
        parsed.data.emoji,
      );
      if (reactions) {
        this.io.to(roomChannel(claims.roomId)).emit('chat:reaction_updated', {
          messageId: parsed.data.messageId,
          reactions,
        });
      }
    });

    socket.on('chat:typing', (payload) => {
      const actor = this.roomManager.getParticipant(claims.roomId, claims.participantId);
      if (!actor) return;
      socket.to(roomChannel(claims.roomId)).emit('chat:typing', {
        participantId: actor.id,
        displayName: actor.displayName,
        isTyping: Boolean(payload.isTyping),
      });
    });

    socket.on('reaction:send', (payload) => {
      if (!this.rateLimiter.allow(`react:${claims.participantId}`, 15, 5000)) return;
      const actor = this.roomManager.getParticipant(claims.roomId, claims.participantId);
      if (!actor) return;
      const emoji = String(payload.emoji).slice(0, 8);
      if (!emoji) return;
      this.io.to(roomChannel(claims.roomId)).emit('reaction:floating', {
        id: nanoid(8),
        emoji,
        senderName: actor.displayName,
      });
    });

    socket.on('poll:create', (payload, ack) => {
      const parsed = CreatePollSchema.safeParse(payload);
      if (!parsed.success) {
        ack?.({
          ok: false,
          error: {
            code: ROOM_ERROR_CODES.VALIDATION_ERROR,
            message: parsed.error.issues[0]?.message ?? 'Invalid poll.',
          },
        });
        return;
      }
      try {
        const polls = this.roomManager.createPoll(
          claims.roomId,
          claims.participantId,
          parsed.data.question,
          parsed.data.options,
        );
        this.io.to(roomChannel(claims.roomId)).emit('poll:updated', polls);
        ack?.({ ok: true });
      } catch (err) {
        if (err instanceof RoomServiceError) ack?.({ ok: false, error: err.toPayload() });
      }
    });

    socket.on('poll:vote', (payload) => {
      const parsed = VotePollSchema.safeParse(payload);
      if (!parsed.success) return;
      const polls = this.roomManager.votePoll(
        claims.roomId,
        claims.participantId,
        parsed.data.pollId,
        parsed.data.optionId,
      );
      if (polls) this.io.to(roomChannel(claims.roomId)).emit('poll:updated', polls);
    });

    socket.on('poll:close', (payload) => {
      const polls = this.roomManager.closePoll(claims.roomId, claims.participantId, payload.pollId);
      if (polls) this.io.to(roomChannel(claims.roomId)).emit('poll:updated', polls);
    });

    socket.on('queue:add', (payload, ack) => {
      const parsed = AddQueueItemSchema.safeParse(payload);
      if (!parsed.success) {
        ack?.({
          ok: false,
          error: { code: ROOM_ERROR_CODES.VALIDATION_ERROR, message: 'Invalid queue item.' },
        });
        return;
      }
      try {
        const queue = this.roomManager.addQueueItem(claims.roomId, claims.participantId, parsed.data);
        this.io.to(roomChannel(claims.roomId)).emit('queue:updated', queue);
        ack?.({ ok: true });
      } catch (err) {
        if (err instanceof RoomServiceError) ack?.({ ok: false, error: err.toPayload() });
      }
    });

    socket.on('queue:remove', (payload) => {
      const queue = this.roomManager.removeQueueItem(claims.roomId, claims.participantId, payload.itemId);
      if (queue) this.io.to(roomChannel(claims.roomId)).emit('queue:updated', queue);
    });

    // --- Phase 4: Watch Together ---
    socket.on('watch:set_source', (payload, ack) => {
      const parsed = WatchSourceSchema.safeParse(payload);
      if (!parsed.success) {
        ack?.({
          ok: false,
          error: {
            code: ROOM_ERROR_CODES.VALIDATION_ERROR,
            message: parsed.error.issues[0]?.message ?? 'Invalid media source.',
          },
        });
        return;
      }
      try {
        const { watchState, activity } = this.roomManager.setWatchSource(
          claims.roomId,
          claims.participantId,
          parsed.data,
        );
        this.io.to(roomChannel(claims.roomId)).emit('watch:state', watchState);
        this.io.to(roomChannel(claims.roomId)).emit('room:activity_updated', activity);
        ack?.({ ok: true });
      } catch (err) {
        if (err instanceof RoomServiceError) ack?.({ ok: false, error: err.toPayload() });
      }
    });

    socket.on('watch:control', (payload, ack) => {
      const parsed = WatchControlSchema.safeParse(payload);
      if (!parsed.success) {
        ack?.({
          ok: false,
          error: { code: ROOM_ERROR_CODES.VALIDATION_ERROR, message: 'Invalid playback action.' },
        });
        return;
      }
      try {
        const watchState = this.roomManager.applyWatchControl(
          claims.roomId,
          claims.participantId,
          parsed.data,
        );
        this.io.to(roomChannel(claims.roomId)).emit('watch:state', watchState);
        ack?.({ ok: true });
      } catch (err) {
        if (err instanceof RoomServiceError) ack?.({ ok: false, error: err.toPayload() });
      }
    });

    socket.on('watch:status', (payload) => {
      const watchState = this.roomManager.updateParticipantWatchStatus(
        claims.roomId,
        claims.participantId,
        payload,
      );
      if (watchState) {
        this.io.to(roomChannel(claims.roomId)).emit('watch:state', watchState);
      }
    });

    socket.on('watch:stop', () => {
      const res = this.roomManager.stopWatch(claims.roomId, claims.participantId);
      if (res) {
        this.io.to(roomChannel(claims.roomId)).emit('watch:state', res.watchState);
        this.io.to(roomChannel(claims.roomId)).emit('room:activity_updated', res.activity);
      }
    });

    // --- Phase 5: Games ---
    socket.on('game:launch', (payload, ack) => {
      try {
        const outcome = this.roomManager.launchGame(
          claims.roomId,
          claims.participantId,
          payload.gameId,
        );
        this.io.to(roomChannel(claims.roomId)).emit('game:state', outcome.gameState);
        this.io.to(roomChannel(claims.roomId)).emit('room:activity_updated', outcome.activity);
        this.emitSecrets(claims.roomId, outcome.secrets);
        ack?.({ ok: true });
      } catch (err) {
        if (err instanceof RoomServiceError) ack?.({ ok: false, error: err.toPayload() });
      }
    });

    socket.on('game:action', (payload, ack) => {
      try {
        const outcome = this.roomManager.handleGameAction(
          claims.roomId,
          claims.participantId,
          payload,
        );
        this.io.to(roomChannel(claims.roomId)).emit('game:state', outcome.gameState);
        this.emitSecrets(claims.roomId, outcome.secrets);
        if (outcome.systemNotice) {
          this.io.to(roomChannel(claims.roomId)).emit('system:notice', {
            message: outcome.systemNotice,
            level: 'info',
          });
        }
        ack?.({ ok: true });
      } catch (err) {
        if (err instanceof RoomServiceError) ack?.({ ok: false, error: err.toPayload() });
      }
    });

    socket.on('game:exit', () => {
      const res = this.roomManager.exitGame(claims.roomId);
      if (res) {
        this.io.to(roomChannel(claims.roomId)).emit('game:state', null);
        this.io.to(roomChannel(claims.roomId)).emit('room:activity_updated', res.activity);
      }
    });

    socket.on('room:leave', () => {
      const left = this.roomManager.leaveRoom(claims.roomId, claims.participantId);
      socket.leave(roomChannel(claims.roomId));
      socket.leave(participantChannel(claims.roomId, claims.participantId));
      if (left) {
        this.broadcastParticipantLeft(claims.roomId, left);
      }
    });

    socket.on('room:close', () => {
      try {
        const closed = this.roomManager.closeRoom(claims.roomId, claims.participantId);
        this.broadcastRoomClosed(claims.roomId, closed);
      } catch (err) {
        if (err instanceof RoomServiceError) {
          socket.emit('system:notice', { message: err.message, level: 'warning' });
        }
      }
    });

    socket.on('disconnect', () => {
      const reconnecting = this.roomManager.scheduleDisconnectRemoval(
        claims.roomId,
        claims.participantId,
        (expired) => {
          this.broadcastParticipantLeft(claims.roomId, {
            removed: {
              id: expired.participantId,
              displayName: expired.displayName,
            } as Participant,
            newHost: expired.newHost,
            gameUpdate: expired.gameUpdate,
          });
        },
      );
      if (reconnecting) {
        this.io.to(roomChannel(claims.roomId)).emit('room:participant_updated', reconnecting);
      }
    });
  }

  broadcastParticipantJoined(roomId: string, participant: Participant): void {
    this.io.to(roomChannel(roomId)).emit('room:participant_joined', participant);
    this.io.to(roomChannel(roomId)).emit('system:notice', {
      message: `${participant.displayName} joined the adda.`,
      level: 'info',
    });
  }

  broadcastWaitingQueueUpdated(roomId: string): void {
    const waitingGuests = this.roomManager.getWaitingGuests(roomId);
    this.io.to(roomChannel(roomId)).emit('room:waiting_queue_updated', waitingGuests);
  }

  broadcastSettingsUpdated(snapshot: RoomSnapshot): void {
    this.io.to(roomChannel(snapshot.roomId)).emit('room:settings_updated', {
      title: snapshot.title,
      locked: snapshot.locked,
      waitingRoomEnabled: snapshot.waitingRoomEnabled,
      accessSummary: snapshot.accessSummary,
      permissions: snapshot.permissions,
      waitForEveryone: snapshot.watchState.waitForEveryone,
    });
  }

  notifyWaitingDecision(
    roomId: string,
    guestId: string,
    outcome: {
      decision: 'approve' | 'reject';
      snapshot: RoomSnapshot;
      participant?: Participant;
      token?: string;
    },
  ): void {
    this.io
      .to(roomChannel(roomId))
      .emit('room:waiting_queue_updated', outcome.snapshot.waitingGuests);

    const target = waitingChannel(roomId, guestId);
    if (outcome.decision === 'approve' && outcome.participant && outcome.token) {
      this.io.to(target).emit('lobby:approved', {
        room: outcome.snapshot,
        participant: outcome.participant,
        token: outcome.token,
      });
      this.broadcastParticipantJoined(roomId, outcome.participant);
    } else {
      this.io.to(target).emit('lobby:rejected', {
        reason: 'The host declined your request to enter this room.',
      });
    }
  }

  broadcastParticipantLeft(
    roomId: string,
    left: {
      removed: Participant;
      newHost?: Participant;
      gameUpdate?: { gameState: ActiveGameState; secrets?: SecretEmit[]; systemNotice?: string };
    },
  ): void {
    this.io.to(roomChannel(roomId)).emit('room:participant_left', {
      participantId: left.removed.id,
      displayName: left.removed.displayName,
      newHostId: left.newHost?.id,
      newHostName: left.newHost?.displayName,
    });
    if (left.newHost) {
      this.io.to(roomChannel(roomId)).emit('room:participant_updated', left.newHost);
      this.io.to(roomChannel(roomId)).emit('system:notice', {
        message: `${left.removed.displayName} left. ${left.newHost.displayName} is now the host.`,
        level: 'info',
      });
    } else {
      this.io.to(roomChannel(roomId)).emit('system:notice', {
        message: `${left.removed.displayName} left the room.`,
        level: 'info',
      });
    }
    if (left.gameUpdate) {
      this.io.to(roomChannel(roomId)).emit('game:state', left.gameUpdate.gameState);
      this.emitSecrets(roomId, left.gameUpdate.secrets);
      if (left.gameUpdate.systemNotice) {
        this.io.to(roomChannel(roomId)).emit('system:notice', {
          message: left.gameUpdate.systemNotice,
          level: 'info',
        });
      }
    }
  }

  broadcastRoomClosed(
    roomId: string,
    closed: { closedBy: string; waitingIds: string[] },
  ): void {
    this.io.to(roomChannel(roomId)).emit('room:closed', {
      reason: `Room closed by ${closed.closedBy}.`,
      closedBy: closed.closedBy,
    });
    for (const waitingId of closed.waitingIds) {
      this.io.to(waitingChannel(roomId, waitingId)).emit('lobby:rejected', {
        reason: `Room was closed by ${closed.closedBy}.`,
      });
    }
  }
}
