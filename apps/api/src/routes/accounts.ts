import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  FriendRequestSchema,
  LoginAccountSchema,
  ROOM_ERROR_CODES,
  RegisterAccountSchema,
  ReportTargetSchema,
  UpdateProfileSchema,
  type UserProfile,
} from '@adda/shared';
import type { AppConfig } from '../config.js';
import { AccountManager } from '../services/account-store.js';
import { RoomServiceError } from '../services/room-store.js';

function handleErr(reply: FastifyReply, err: unknown) {
  if (err instanceof RoomServiceError) {
    return reply.status(err.statusCode).send(err.toPayload());
  }
  throw err;
}

async function authenticateUser(
  request: FastifyRequest,
  accounts: AccountManager,
): Promise<UserProfile> {
  const auth = request.headers.authorization;
  const token = auth?.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token) {
    throw new RoomServiceError(401, ROOM_ERROR_CODES.UNAUTHORIZED, 'Sign in required.');
  }
  return accounts.verifyUserToken(token);
}

export function registerAccountRoutes(
  app: FastifyInstance,
  accounts: AccountManager,
  config: AppConfig,
): void {
  app.get('/api/auth/providers', async () => ({
    emailPassword: true,
    googleOAuthConfigured: Boolean(config.GOOGLE_CLIENT_ID && config.GOOGLE_CLIENT_SECRET),
    persistenceMode: config.DATABASE_URL ? 'postgresql-ready' : 'in-memory-dev',
  }));

  app.post('/api/auth/register', async (request, reply) => {
    const parsed = RegisterAccountSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        code: ROOM_ERROR_CODES.VALIDATION_ERROR,
        message: parsed.error.issues[0]?.message ?? 'Invalid registration data.',
      });
    }
    try {
      const result = await accounts.register(parsed.data);
      return reply.status(201).send(result);
    } catch (err) {
      return handleErr(reply, err);
    }
  });

  app.post('/api/auth/login', async (request, reply) => {
    const parsed = LoginAccountSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        code: ROOM_ERROR_CODES.VALIDATION_ERROR,
        message: parsed.error.issues[0]?.message ?? 'Invalid login credentials.',
      });
    }
    try {
      const result = await accounts.login(parsed.data.email, parsed.data.password);
      return reply.send(result);
    } catch (err) {
      return handleErr(reply, err);
    }
  });

  app.get('/api/auth/me', async (request, reply) => {
    try {
      const user = await authenticateUser(request, accounts);
      return reply.send({ user });
    } catch (err) {
      return handleErr(reply, err);
    }
  });

  app.patch('/api/auth/profile', async (request, reply) => {
    const parsed = UpdateProfileSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        code: ROOM_ERROR_CODES.VALIDATION_ERROR,
        message: parsed.error.issues[0]?.message ?? 'Invalid profile update.',
      });
    }
    try {
      const user = await authenticateUser(request, accounts);
      const updated = accounts.updateProfile(user.id, parsed.data);
      return reply.send({ user: updated });
    } catch (err) {
      return handleErr(reply, err);
    }
  });

  app.get('/api/friends', async (request, reply) => {
    try {
      const user = await authenticateUser(request, accounts);
      return reply.send({ friends: accounts.listFriends(user.id) });
    } catch (err) {
      return handleErr(reply, err);
    }
  });

  app.post('/api/friends/request', async (request, reply) => {
    const parsed = FriendRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        code: ROOM_ERROR_CODES.VALIDATION_ERROR,
        message: parsed.error.issues[0]?.message ?? 'Enter a valid handle or email.',
      });
    }
    try {
      const user = await authenticateUser(request, accounts);
      const item = accounts.sendFriendRequest(user.id, parsed.data.targetHandleOrEmail);
      return reply.status(201).send({ friend: item });
    } catch (err) {
      return handleErr(reply, err);
    }
  });

  app.post<{ Params: { friendshipId: string }; Body: { decision: 'accept' | 'decline' } }>(
    '/api/friends/:friendshipId/respond',
    async (request, reply) => {
      try {
        const user = await authenticateUser(request, accounts);
        const decision = request.body?.decision === 'accept' ? 'accept' : 'decline';
        const res = accounts.respondFriendRequest(
          user.id,
          request.params.friendshipId,
          decision,
        );
        return reply.send(res);
      } catch (err) {
        return handleErr(reply, err);
      }
    },
  );

  app.post<{ Body: { friendUserId: string; roomCode: string; roomTitle: string } }>(
    '/api/invites/send',
    async (request, reply) => {
      try {
        const user = await authenticateUser(request, accounts);
        accounts.inviteFriendToRoom(
          user.id,
          request.body.friendUserId,
          request.body.roomCode,
          request.body.roomTitle,
        );
        return reply.send({ ok: true });
      } catch (err) {
        return handleErr(reply, err);
      }
    },
  );

  app.get('/api/notifications', async (request, reply) => {
    try {
      const user = await authenticateUser(request, accounts);
      return reply.send({ notifications: accounts.listNotifications(user.id) });
    } catch (err) {
      return handleErr(reply, err);
    }
  });

  app.post('/api/notifications/read', async (request, reply) => {
    try {
      const user = await authenticateUser(request, accounts);
      accounts.markNotificationsRead(user.id);
      return reply.send({ ok: true });
    } catch (err) {
      return handleErr(reply, err);
    }
  });

  app.get('/api/safety/blocks', async (request, reply) => {
    try {
      const user = await authenticateUser(request, accounts);
      return reply.send({ blocked: accounts.listBlockedUsers(user.id) });
    } catch (err) {
      return handleErr(reply, err);
    }
  });

  app.post<{ Body: { targetUserId: string } }>('/api/safety/block', async (request, reply) => {
    try {
      const user = await authenticateUser(request, accounts);
      accounts.blockUser(user.id, request.body.targetUserId);
      return reply.send({ ok: true });
    } catch (err) {
      return handleErr(reply, err);
    }
  });

  app.delete<{ Params: { targetUserId: string } }>(
    '/api/safety/block/:targetUserId',
    async (request, reply) => {
      try {
        const user = await authenticateUser(request, accounts);
        accounts.unblockUser(user.id, request.params.targetUserId);
        return reply.send({ ok: true });
      } catch (err) {
        return handleErr(reply, err);
      }
    },
  );

  app.post('/api/safety/report', async (request, reply) => {
    const parsed = ReportTargetSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        code: ROOM_ERROR_CODES.VALIDATION_ERROR,
        message: parsed.error.issues[0]?.message ?? 'Invalid report details.',
      });
    }
    try {
      const user = await authenticateUser(request, accounts);
      const res = accounts.fileReport(user.id, parsed.data);
      return reply.status(201).send(res);
    } catch (err) {
      return handleErr(reply, err);
    }
  });
}
