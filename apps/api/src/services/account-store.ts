import { nanoid } from 'nanoid';
import {
  AVATAR_COLORS,
  ROOM_ERROR_CODES,
  type AppNotification,
  type AvatarConfig,
  type FriendItem,
  type UserProfile,
} from '@adda/shared';
import type { AppConfig } from '../config.js';
import { hashPassword, verifyPassword } from '../security/crypto.js';
import { RoomServiceError } from './room-store.js';
import { SignJWT, jwtVerify } from 'jose';

interface InternalUser extends UserProfile {
  passwordHash: string;
}

interface InternalFriendship {
  id: string;
  requesterId: string;
  addresseeId: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: number;
}

interface InternalReport {
  id: string;
  reporterId: string;
  targetUserId?: string;
  roomCode?: string;
  reason: string;
  details: string;
  createdAt: number;
}

/**
 * Phase 6 Account, Friends, Presence, Notifications, Invitations & Safety Store.
 * Runs cleanly in-memory for zero-DB quick testing and pairs with Prisma schema
 * (`apps/api/prisma/schema.prisma`) for PostgreSQL persistence in production.
 */
export class AccountManager {
  private readonly usersById = new Map<string, InternalUser>();
  private readonly userIdByEmail = new Map<string, string>();
  private readonly userIdByHandle = new Map<string, string>();
  private readonly friendships = new Map<string, InternalFriendship>();
  private readonly notificationsByUser = new Map<string, AppNotification[]>();
  private readonly blocksByBlocker = new Map<string, Set<string>>();
  private readonly reports: InternalReport[] = [];
  private readonly onlineUserIds = new Set<string>();

  constructor(private readonly config: AppConfig) {}

  private toPublicProfile(user: InternalUser): UserProfile {
    const isOnline = this.onlineUserIds.has(user.id);
    const effectivePresence =
      user.presenceStatus === 'invisible'
        ? 'offline'
        : isOnline
          ? user.presenceStatus
          : 'online';
    return {
      id: user.id,
      email: user.email,
      handle: user.handle,
      displayName: user.displayName,
      bio: user.bio,
      avatar: user.avatar,
      presenceStatus: user.presenceStatus,
      effectivePresence,
      createdAt: user.createdAt,
    };
  }

  private async signUserToken(user: InternalUser): Promise<string> {
    const key = new TextEncoder().encode(this.config.JWT_SECRET);
    return new SignJWT({
      purpose: 'account',
      userId: user.id,
      handle: user.handle,
    })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt()
      .setExpirationTime('7d')
      .setIssuer('adda-api')
      .sign(key);
  }

  async verifyUserToken(token: string): Promise<UserProfile> {
    try {
      const key = new TextEncoder().encode(this.config.JWT_SECRET);
      const { payload } = await jwtVerify(token, key, { issuer: 'adda-api' });
      if (payload.purpose !== 'account' || typeof payload.userId !== 'string') {
        throw new Error('invalid');
      }
      const user = this.usersById.get(payload.userId);
      if (!user) throw new Error('missing');
      this.onlineUserIds.add(user.id);
      return this.toPublicProfile(user);
    } catch {
      throw new RoomServiceError(
        401,
        ROOM_ERROR_CODES.UNAUTHORIZED,
        'Please sign in again to access your account.',
      );
    }
  }

  async register(input: {
    email: string;
    password: string;
    displayName: string;
    handle: string;
  }): Promise<{ user: UserProfile; token: string }> {
    const email = input.email.toLowerCase();
    const handle = input.handle.toLowerCase();

    if (this.userIdByEmail.has(email)) {
      throw new RoomServiceError(
        409,
        ROOM_ERROR_CODES.CONFLICT,
        'An account with this email already exists.',
      );
    }
    if (this.userIdByHandle.has(handle)) {
      throw new RoomServiceError(
        409,
        ROOM_ERROR_CODES.CONFLICT,
        `Handle @${handle} is already taken.`,
      );
    }

    const id = `u_${nanoid(14)}`;
    const color = AVATAR_COLORS[this.usersById.size % AVATAR_COLORS.length] ?? AVATAR_COLORS[0];
    const user: InternalUser = {
      id,
      email,
      handle,
      passwordHash: hashPassword(input.password),
      displayName: input.displayName.trim(),
      bio: '',
      avatar: { type: 'initials', color },
      presenceStatus: 'online',
      effectivePresence: 'online',
      createdAt: Date.now(),
    };

    this.usersById.set(id, user);
    this.userIdByEmail.set(email, id);
    this.userIdByHandle.set(handle, id);
    this.onlineUserIds.add(id);

    const token = await this.signUserToken(user);
    return { user: this.toPublicProfile(user), token };
  }

  async login(emailRaw: string, password: string): Promise<{ user: UserProfile; token: string }> {
    const userId = this.userIdByEmail.get(emailRaw.toLowerCase());
    const user = userId ? this.usersById.get(userId) : undefined;
    if (!user || !verifyPassword(password, user.passwordHash)) {
      throw new RoomServiceError(
        401,
        ROOM_ERROR_CODES.UNAUTHORIZED,
        'Invalid email or password.',
      );
    }
    this.onlineUserIds.add(user.id);
    const token = await this.signUserToken(user);
    return { user: this.toPublicProfile(user), token };
  }

  updateProfile(
    userId: string,
    patch: {
      displayName?: string;
      bio?: string;
      presenceStatus?: 'online' | 'away' | 'invisible';
      avatar?: AvatarConfig;
    },
  ): UserProfile {
    const user = this.usersById.get(userId);
    if (!user) {
      throw new RoomServiceError(404, ROOM_ERROR_CODES.UNAUTHORIZED, 'Account not found.');
    }
    if (patch.displayName) user.displayName = patch.displayName.trim();
    if (typeof patch.bio === 'string') user.bio = patch.bio.trim();
    if (patch.presenceStatus) user.presenceStatus = patch.presenceStatus;
    if (patch.avatar) user.avatar = patch.avatar;
    return this.toPublicProfile(user);
  }

  private pushNotification(
    userId: string,
    note: Omit<AppNotification, 'id' | 'read' | 'createdAt'>,
  ): void {
    const list = this.notificationsByUser.get(userId) ?? [];
    list.unshift({
      ...note,
      id: `n_${nanoid(10)}`,
      read: false,
      createdAt: Date.now(),
    });
    this.notificationsByUser.set(userId, list.slice(0, 50));
  }

  isBlockedEitherWay(userA: string, userB: string): boolean {
    return (
      Boolean(this.blocksByBlocker.get(userA)?.has(userB)) ||
      Boolean(this.blocksByBlocker.get(userB)?.has(userA))
    );
  }

  sendFriendRequest(requesterId: string, targetHandleOrEmail: string): FriendItem {
    const requester = this.usersById.get(requesterId);
    if (!requester) {
      throw new RoomServiceError(401, ROOM_ERROR_CODES.UNAUTHORIZED, 'Not signed in.');
    }

    const key = targetHandleOrEmail.replace(/^@/, '').trim().toLowerCase();
    const targetId = this.userIdByHandle.get(key) ?? this.userIdByEmail.get(key);
    const target = targetId ? this.usersById.get(targetId) : undefined;
    if (!target) {
      throw new RoomServiceError(
        404,
        ROOM_ERROR_CODES.VALIDATION_ERROR,
        `No user found matching "${targetHandleOrEmail}".`,
      );
    }

    if (target.id === requesterId) {
      throw new RoomServiceError(
        400,
        ROOM_ERROR_CODES.VALIDATION_ERROR,
        'You cannot send a friend request to yourself.',
      );
    }

    if (this.isBlockedEitherWay(requesterId, target.id)) {
      throw new RoomServiceError(
        403,
        ROOM_ERROR_CODES.FORBIDDEN,
        'Cannot connect with this user due to block settings.',
      );
    }

    for (const f of this.friendships.values()) {
      const samePair =
        (f.requesterId === requesterId && f.addresseeId === target.id) ||
        (f.requesterId === target.id && f.addresseeId === requesterId);
      if (samePair && f.status !== 'declined') {
        throw new RoomServiceError(
          409,
          ROOM_ERROR_CODES.CONFLICT,
          f.status === 'accepted' ? 'Already friends!' : 'Friend request already pending.',
        );
      }
    }

    const id = `fr_${nanoid(12)}`;
    const record: InternalFriendship = {
      id,
      requesterId,
      addresseeId: target.id,
      status: 'pending',
      createdAt: Date.now(),
    };
    this.friendships.set(id, record);

    this.pushNotification(target.id, {
      kind: 'friend_request',
      title: 'New friend request',
      body: `${requester.displayName} (@${requester.handle}) wants to add you as a friend.`,
      fromUserId: requester.id,
    });

    const pub = this.toPublicProfile(target);
    return {
      friendshipId: id,
      status: 'pending_outgoing',
      user: {
        id: pub.id,
        handle: pub.handle,
        displayName: pub.displayName,
        avatar: pub.avatar,
        effectivePresence: pub.effectivePresence,
        bio: pub.bio,
      },
    };
  }

  respondFriendRequest(
    actorId: string,
    friendshipId: string,
    decision: 'accept' | 'decline',
  ): { ok: boolean } {
    const f = this.friendships.get(friendshipId);
    if (!f || f.addresseeId !== actorId || f.status !== 'pending') {
      throw new RoomServiceError(
        404,
        ROOM_ERROR_CODES.VALIDATION_ERROR,
        'Friend request not found.',
      );
    }

    f.status = decision === 'accept' ? 'accepted' : 'declined';
    if (decision === 'accept') {
      const actor = this.usersById.get(actorId);
      this.pushNotification(f.requesterId, {
        kind: 'friend_accepted',
        title: 'Friend request accepted',
        body: `${actor?.displayName ?? 'Your friend'} accepted your friend request!`,
        fromUserId: actorId,
      });
    }
    return { ok: true };
  }

  listFriends(userId: string): FriendItem[] {
    const blocked = this.blocksByBlocker.get(userId);
    const items: FriendItem[] = [];
    for (const f of this.friendships.values()) {
      if (f.status === 'declined') continue;
      if (f.requesterId !== userId && f.addresseeId !== userId) continue;

      const otherId = f.requesterId === userId ? f.addresseeId : f.requesterId;
      if (blocked?.has(otherId)) continue;
      const other = this.usersById.get(otherId);
      if (!other) continue;
      const pub = this.toPublicProfile(other);

      items.push({
        friendshipId: f.id,
        status:
          f.status === 'accepted'
            ? 'accepted'
            : f.requesterId === userId
              ? 'pending_outgoing'
              : 'pending_incoming',
        user: {
          id: pub.id,
          handle: pub.handle,
          displayName: pub.displayName,
          avatar: pub.avatar,
          effectivePresence: pub.effectivePresence,
          bio: pub.bio,
        },
      });
    }
    return items;
  }

  inviteFriendToRoom(senderId: string, friendUserId: string, roomCode: string, roomTitle: string): void {
    if (this.isBlockedEitherWay(senderId, friendUserId)) {
      throw new RoomServiceError(403, ROOM_ERROR_CODES.FORBIDDEN, 'Cannot invite blocked user.');
    }
    const sender = this.usersById.get(senderId);
    const target = this.usersById.get(friendUserId);
    if (!sender || !target) {
      throw new RoomServiceError(404, ROOM_ERROR_CODES.VALIDATION_ERROR, 'Friend not found.');
    }

    this.pushNotification(target.id, {
      kind: 'room_invite',
      title: `${sender.displayName} invited you to an ADDA`,
      body: `Join "${roomTitle}" using code ${roomCode}`,
      roomCode,
      fromUserId: sender.id,
    });
  }

  listNotifications(userId: string): AppNotification[] {
    return this.notificationsByUser.get(userId) ?? [];
  }

  markNotificationsRead(userId: string): void {
    const list = this.notificationsByUser.get(userId) ?? [];
    for (const n of list) n.read = true;
  }

  blockUser(blockerId: string, targetUserId: string): void {
    if (blockerId === targetUserId) return;
    const set = this.blocksByBlocker.get(blockerId) ?? new Set<string>();
    set.add(targetUserId);
    this.blocksByBlocker.set(blockerId, set);
  }

  unblockUser(blockerId: string, targetUserId: string): void {
    this.blocksByBlocker.get(blockerId)?.delete(targetUserId);
  }

  listBlockedUsers(blockerId: string): Array<{ id: string; handle: string; displayName: string }> {
    const ids = this.blocksByBlocker.get(blockerId) ?? new Set<string>();
    const out: Array<{ id: string; handle: string; displayName: string }> = [];
    for (const id of ids) {
      const u = this.usersById.get(id);
      if (u) out.push({ id: u.id, handle: u.handle, displayName: u.displayName });
    }
    return out;
  }

  fileReport(
    reporterId: string,
    input: { targetUserId?: string; roomCode?: string; reason: string; details: string },
  ): { reportId: string } {
    const id = `rep_${nanoid(10)}`;
    this.reports.push({
      id,
      reporterId,
      targetUserId: input.targetUserId,
      roomCode: input.roomCode,
      reason: input.reason,
      details: input.details,
      createdAt: Date.now(),
    });
    return { reportId: id };
  }
}
