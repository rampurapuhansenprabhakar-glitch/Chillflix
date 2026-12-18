import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  CreateRoomSchema,
  JoinRoomSchema,
  ROOM_ERROR_CODES,
  UpdateRoomSettingsSchema,
  WaitingDecisionSchema,
} from '@adda/shared';
import type { AppConfig } from '../config.js';
import { verifyRoomToken, type RoomTokenClaims } from '../security/crypto.js';
import { createMediaTokenForParticipant } from '../services/livekit.js';
import { RoomManager, RoomServiceError } from '../services/room-store.js';
import type { SocketRoomGateway } from '../ws/socket-server.js';

function sendRoomError(reply: FastifyReply, err: unknown) {
  if (err instanceof RoomServiceError) {
    return reply.status(err.statusCode).send(err.toPayload());
  }
  throw err;
}

async function authenticateRoomRequest(
  request: FastifyRequest,
  config: AppConfig,
): Promise<RoomTokenClaims> {
  const authHeader = request.headers.authorization;
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    throw new RoomServiceError(
      401,
      ROOM_ERROR_CODES.UNAUTHORIZED,
      'Missing room authentication token.',
    );
  }
  const claims = await verifyRoomToken(token, config.JWT_SECRET);
  if (!claims || claims.purpose !== 'room') {
    throw new RoomServiceError(
      401,
      ROOM_ERROR_CODES.UNAUTHORIZED,
      'Invalid or expired room session.',
    );
  }
  return claims;
}

const CURATED_GIFS = [
  { id: 'popcorn', title: 'Popcorn Time', url: 'https://media.tenor.com/5tG5V5N6lV0AAAAC/popcorn-movie.gif', tags: ['popcorn', 'movie', 'watch'] },
  { id: 'clap', title: 'Applause', url: 'https://media.tenor.com/1sQ3R6k8g0QAAAAC/clap-applause.gif', tags: ['clap', 'nice', 'bravo'] },
  { id: 'laugh', title: 'Laughing', url: 'https://media.tenor.com/8vX7Y8G6Q4sAAAAC/laugh-lol.gif', tags: ['lol', 'haha', 'funny'] },
  { id: 'wow', title: 'Mind Blown', url: 'https://media.tenor.com/0N3kM9F7p7UAAAAC/mind-blown.gif', tags: ['wow', 'shocked', 'omg'] },
  { id: 'gg', title: 'Good Game', url: 'https://media.tenor.com/7W8t8yK0X2QAAAAC/gg-game.gif', tags: ['gg', 'game', 'win'] },
  { id: 'cheers', title: 'Cheers', url: 'https://media.tenor.com/4Q2kX9f6r6sAAAAC/cheers-toast.gif', tags: ['cheers', 'party', 'chai'] },
];

export function registerRoomRoutes(
  app: FastifyInstance,
  roomManager: RoomManager,
  config: AppConfig,
  getGateway: () => SocketRoomGateway | undefined,
): void {
  app.get('/api/health', async () => ({
    ok: true,
    service: 'adda-api',
    phase: 7,
    livekitConfigured: Boolean(
      config.LIVEKIT_URL && config.LIVEKIT_API_KEY && config.LIVEKIT_API_SECRET,
    ),
    databaseConfigured: Boolean(config.DATABASE_URL),
    redisConfigured: Boolean(config.REDIS_URL),
    timestamp: Date.now(),
    uptimeSec: Math.round(process.uptime()),
    activeRooms: roomManager.activeRoomCount,
  }));

  app.get<{ Querystring: { q?: string } }>('/api/gifs/search', async (request) => {
    const query = (request.query.q ?? '').trim();
    if (config.TENOR_API_KEY) {
      try {
        const endpoint = query
          ? `https://tenor.googleapis.com/v2/search?q=${encodeURIComponent(query)}&key=${encodeURIComponent(config.TENOR_API_KEY)}&limit=12&media_filter=tinygif`
          : `https://tenor.googleapis.com/v2/featured?key=${encodeURIComponent(config.TENOR_API_KEY)}&limit=12&media_filter=tinygif`;
        const res = await fetch(endpoint);
        if (res.ok) {
          const data = (await res.json()) as {
            results?: Array<{
              id: string;
              content_description?: string;
              media_formats?: { tinygif?: { url: string } };
            }>;
          };
          const items = (data.results ?? [])
            .map((r) => ({
              id: r.id,
              title: r.content_description || 'GIF',
              url: r.media_formats?.tinygif?.url ?? '',
            }))
            .filter((r) => Boolean(r.url));
          return { provider: 'tenor', items };
        }
      } catch {
        // Fall through to curated list cleanly
      }
    }

    const qLower = query.toLowerCase();
    const items = qLower
      ? CURATED_GIFS.filter(
          (g) =>
            g.title.toLowerCase().includes(qLower) ||
            g.tags.some((t) => t.includes(qLower)),
        )
      : CURATED_GIFS;

    return { provider: 'curated', items };
  });

  app.post(
    '/api/rooms',
    {
      config: {
        rateLimit: { max: 20, timeWindow: '1 minute' },
      },
    },
    async (request, reply) => {
      const parsed = CreateRoomSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          code: ROOM_ERROR_CODES.VALIDATION_ERROR,
          message: parsed.error.issues[0]?.message ?? 'Invalid room details.',
        });
      }
      const created = await roomManager.createRoom(parsed.data);
      return reply.status(201).send(created);
    },
  );

  app.get<{ Params: { codeOrId: string } }>(
    '/api/rooms/:codeOrId/preview',
    async (request, reply) => {
      try {
        const preview = roomManager.getPreview(request.params.codeOrId);
        return reply.send(preview);
      } catch (err) {
        return sendRoomError(reply, err);
      }
    },
  );

  app.post<{ Params: { codeOrId: string } }>(
    '/api/rooms/:codeOrId/join',
    {
      config: {
        rateLimit: { max: 30, timeWindow: '1 minute' },
      },
    },
    async (request, reply) => {
      const parsed = JoinRoomSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          code: ROOM_ERROR_CODES.VALIDATION_ERROR,
          message: parsed.error.issues[0]?.message ?? 'Invalid join details.',
        });
      }

      try {
        const result = await roomManager.joinRoom(request.params.codeOrId, parsed.data);
        if (result.status === 'joined') {
          getGateway()?.broadcastParticipantJoined(result.room.roomId, result.participant);
        } else {
          getGateway()?.broadcastWaitingQueueUpdated(result.roomPreview.roomId);
        }
        return reply.send(result);
      } catch (err) {
        return sendRoomError(reply, err);
      }
    },
  );

  app.post<{ Params: { codeOrId: string } }>(
    '/api/rooms/:codeOrId/media-token',
    async (request, reply) => {
      try {
        const claims = await authenticateRoomRequest(request, config);
        const preview = roomManager.getPreview(request.params.codeOrId);
        if (claims.roomId !== preview.roomId) {
          throw new RoomServiceError(
            403,
            ROOM_ERROR_CODES.FORBIDDEN,
            'Session token does not match this room.',
          );
        }
        const participant = roomManager.getParticipant(claims.roomId, claims.participantId);
        if (!participant) {
          throw new RoomServiceError(
            403,
            ROOM_ERROR_CODES.UNAUTHORIZED,
            'Not an active room member.',
          );
        }
        const perms = roomManager.getRoomPermissions(claims.roomId);
        const canScreenShare =
          participant.role === 'host' ||
          participant.role === 'co-host' ||
          Boolean(perms?.allowGuestScreenShare);

        const mediaToken = await createMediaTokenForParticipant(
          config,
          claims.roomId,
          participant,
          canScreenShare,
        );
        return reply.send(mediaToken);
      } catch (err) {
        return sendRoomError(reply, err);
      }
    },
  );

  app.get<{ Params: { codeOrId: string } }>(
    '/api/rooms/:codeOrId/snapshot',
    async (request, reply) => {
      try {
        const claims = await authenticateRoomRequest(request, config);
        const preview = roomManager.getPreview(request.params.codeOrId);
        if (claims.roomId !== preview.roomId) {
          throw new RoomServiceError(
            403,
            ROOM_ERROR_CODES.FORBIDDEN,
            'Session token does not match this room.',
          );
        }
        const snapshot = roomManager.getSnapshotForParticipant(
          claims.roomId,
          claims.participantId,
        );
        return reply.send(snapshot);
      } catch (err) {
        return sendRoomError(reply, err);
      }
    },
  );

  app.patch<{ Params: { codeOrId: string } }>(
    '/api/rooms/:codeOrId/settings',
    async (request, reply) => {
      const parsed = UpdateRoomSettingsSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          code: ROOM_ERROR_CODES.VALIDATION_ERROR,
          message: parsed.error.issues[0]?.message ?? 'Invalid settings update.',
        });
      }

      try {
        const claims = await authenticateRoomRequest(request, config);
        const snapshot = roomManager.updateSettings(
          claims.roomId,
          claims.participantId,
          parsed.data,
        );
        getGateway()?.broadcastSettingsUpdated(snapshot);
        return reply.send(snapshot);
      } catch (err) {
        return sendRoomError(reply, err);
      }
    },
  );

  app.post<{ Params: { codeOrId: string } }>(
    '/api/rooms/:codeOrId/waiting-decision',
    async (request, reply) => {
      const parsed = WaitingDecisionSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          code: ROOM_ERROR_CODES.VALIDATION_ERROR,
          message: parsed.error.issues[0]?.message ?? 'Invalid waiting-room decision.',
        });
      }

      try {
        const claims = await authenticateRoomRequest(request, config);
        const outcome = await roomManager.resolveWaitingGuest(
          claims.roomId,
          claims.participantId,
          parsed.data.guestId,
          parsed.data.decision,
        );
        getGateway()?.notifyWaitingDecision(claims.roomId, parsed.data.guestId, outcome);
        return reply.send({ ok: true, snapshot: outcome.snapshot });
      } catch (err) {
        return sendRoomError(reply, err);
      }
    },
  );

  app.post<{ Params: { codeOrId: string } }>(
    '/api/rooms/:codeOrId/leave',
    async (request, reply) => {
      try {
        const claims = await authenticateRoomRequest(request, config);
        const left = roomManager.leaveRoom(claims.roomId, claims.participantId);
        if (left) {
          getGateway()?.broadcastParticipantLeft(claims.roomId, left);
        }
        return reply.send({ ok: true });
      } catch (err) {
        return sendRoomError(reply, err);
      }
    },
  );

  app.post<{ Params: { codeOrId: string } }>(
    '/api/rooms/:codeOrId/close',
    async (request, reply) => {
      try {
        const claims = await authenticateRoomRequest(request, config);
        const closed = roomManager.closeRoom(claims.roomId, claims.participantId);
        getGateway()?.broadcastRoomClosed(claims.roomId, closed);
        return reply.send({ ok: true });
      } catch (err) {
        return sendRoomError(reply, err);
      }
    },
  );
}
