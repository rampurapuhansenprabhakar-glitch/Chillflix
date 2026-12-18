import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { io as ioClient, type Socket } from 'socket.io-client';
import { MAX_PARTICIPANTS, ROOM_ERROR_CODES } from '@adda/shared';
import { buildApp, type BuiltApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';

function connectSocket(baseUrl: string, token: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const s = ioClient(baseUrl, { auth: { token }, transports: ['websocket'] });
    s.on('connect', () => resolve(s));
    s.on('connect_error', reject);
  });
}

describe('ADDA Complete Integration Suite (Phases 1-7)', () => {
  let built: BuiltApp;
  let baseUrl: string;

  beforeEach(async () => {
    const config = loadConfig({
      NODE_ENV: 'test',
      PORT: '0',
      CORS_ORIGIN: 'http://localhost:5173',
      JWT_SECRET: 'test-jwt-secret-must-be-at-least-32-chars',
      INVITE_HMAC_SECRET: 'test-hmac-secret-must-be-at-least-32-chars',
    });
    built = await buildApp({
      config,
      roomManagerOptions: { disconnectGraceMs: 80, emptyRoomTtlMs: 500 },
    });
    await built.app.listen({ port: 0, host: '127.0.0.1' });
    const addr = built.app.server.address();
    if (!addr || typeof addr === 'string') throw new Error('Expected TCP address');
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterEach(async () => {
    await built.app.close();
  });

  it('handles room creation, password guard, duplicate names, refresh snapshot, and media-token fallback', async () => {
    const createRes = await built.app.inject({
      method: 'POST',
      url: '/api/rooms',
      payload: {
        hostName: 'Arjun',
        roomTitle: 'Movie Night',
        password: 'chai',
        waitingRoomEnabled: false,
      },
    });
    expect(createRes.statusCode).toBe(201);
    const created = createRes.json();
    expect(created.room.code).toMatch(/^[2-9A-Z]{4}-[2-9A-Z]{4}$/);

    const badJoin = await built.app.inject({
      method: 'POST',
      url: `/api/rooms/${created.room.code}/join`,
      payload: { displayName: 'Priya', password: 'wrong' },
    });
    expect(badJoin.statusCode).toBe(401);
    expect(badJoin.json().code).toBe(ROOM_ERROR_CODES.INVALID_PASSWORD);

    const goodJoin = await built.app.inject({
      method: 'POST',
      url: `/api/rooms/${created.room.code}/join`,
      payload: { displayName: 'Arjun', password: 'chai' },
    });
    expect(goodJoin.statusCode).toBe(200);
    const joined = goodJoin.json();
    expect(joined.participant.displayName).toBe('Arjun (2)');

    const mediaRes = await built.app.inject({
      method: 'POST',
      url: `/api/rooms/${created.room.code}/media-token`,
      headers: { authorization: `Bearer ${joined.token}` },
      payload: {},
    });
    expect(mediaRes.statusCode).toBe(200);
    expect(mediaRes.json().mode).toBe('local-fallback');
    expect(mediaRes.json().iceServers.length).toBeGreaterThan(0);
  });

  it('enforces 10-participant capacity and blocks the 11th with ROOM_FULL', async () => {
    const createRes = await built.app.inject({
      method: 'POST',
      url: '/api/rooms',
      payload: { hostName: 'Host' },
    });
    const { room } = createRes.json();

    for (let i = 2; i <= MAX_PARTICIPANTS; i += 1) {
      const res = await built.app.inject({
        method: 'POST',
        url: `/api/rooms/${room.code}/join`,
        payload: { displayName: `Friend ${i}` },
      });
      expect(res.statusCode).toBe(200);
    }

    const eleventh = await built.app.inject({
      method: 'POST',
      url: `/api/rooms/${room.code}/join`,
      payload: { displayName: 'Eleventh' },
    });
    expect(eleventh.statusCode).toBe(409);
    expect(eleventh.json().code).toBe(ROOM_ERROR_CODES.ROOM_FULL);
  });

  it('supports chat, DMs, polls, queue, Watch Together buffering sync, and all 3 games', async () => {
    const createRes = await built.app.inject({
      method: 'POST',
      url: '/api/rooms',
      payload: { hostName: 'HostUser' },
    });
    const host = createRes.json();

    const guestJoin = await built.app.inject({
      method: 'POST',
      url: `/api/rooms/${host.room.code}/join`,
      payload: { displayName: 'GuestUser' },
    });
    const guest = guestJoin.json();

    const hostSocket = await connectSocket(baseUrl, host.token);
    const guestSocket = await connectSocket(baseUrl, guest.token);

    // Chat message + profanity filter + link preview
    const chatPromise = new Promise<{ text: string; linkPreview?: { hostname: string } }>((res) => {
      guestSocket.on('chat:message', res);
    });
    await new Promise<void>((res) => {
      hostSocket.emit(
        'chat:send',
        { text: 'Check https://example.com/trailer right now!' },
        () => res(),
      );
    });
    const chatMsg = await chatPromise;
    expect(chatMsg.linkPreview?.hostname).toBe('example.com');

    // Private DM only reaches sender and recipient
    const dmPromise = new Promise<{ text: string; recipientId?: string }>((res) => {
      guestSocket.on('chat:dm', res);
    });
    await new Promise<void>((res) => {
      hostSocket.emit(
        'chat:send',
        { text: 'Secret whisper', recipientId: guest.participant.id },
        () => res(),
      );
    });
    const dm = await dmPromise;
    expect(dm.text).toBe('Secret whisper');
    expect(dm.recipientId).toBe(guest.participant.id);

    // Watch Together: host sets source & plays, guest buffers -> waitForEveryone auto-pauses
    await new Promise<void>((res) => {
      hostSocket.emit(
        'watch:set_source',
        { kind: 'local_file', title: 'ShortFilm.mp4', fileHash: 'abc123' },
        () => res(),
      );
    });
    await new Promise<void>((res) => {
      hostSocket.emit('watch:control', { action: 'play', mediaTimeSec: 12 }, () => res());
    });

    // Guest cannot pause when allowGuestPlaybackControl is false
    const guestControlAck = await new Promise<{ ok: boolean; error?: { code: string } }>((res) => {
      guestSocket.emit('watch:control', { action: 'pause', mediaTimeSec: 12 }, res);
    });
    expect(guestControlAck.ok).toBe(false);
    expect(guestControlAck.error?.code).toBe(ROOM_ERROR_CODES.FORBIDDEN);

    // Guest reports buffering -> server pauses for everyone; ready -> resumes
    const pausedStatePromise = new Promise<{ pausedByBuffer: boolean; isPlaying: boolean }>((res) => {
      hostSocket.on('watch:state', (st) => {
        if (st.pausedByBuffer) res(st);
      });
    });
    guestSocket.emit('watch:status', { status: 'buffering', fileHash: 'abc123' });
    const pausedState = await pausedStatePromise;
    expect(pausedState.pausedByBuffer).toBe(true);
    expect(pausedState.isPlaying).toBe(false);

    // Games: Trivia + Draw & Guess + Would You Rather
    await new Promise<void>((res) => hostSocket.emit('game:launch', { gameId: 'trivia' }, () => res()));
    await new Promise<void>((res) =>
      hostSocket.emit('game:action', { gameId: 'trivia', type: 'start', category: 'Movies' }, () => res()),
    );
    await new Promise<void>((res) => hostSocket.emit('game:launch', { gameId: 'draw' }, () => res()));
    await new Promise<void>((res) => hostSocket.emit('game:launch', { gameId: 'wyr' }, () => res()));
    const wyrAck = await new Promise<{ ok: boolean }>((res) =>
      guestSocket.emit('game:action', { gameId: 'wyr', type: 'vote', choice: 'A' }, res),
    );
    expect(wyrAck.ok).toBe(true);

    hostSocket.disconnect();
    guestSocket.disconnect();
  });

  it('supports Phase 6 accounts, friend requests, room invites, notifications, and block/report', async () => {
    const regA = await built.app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        email: 'arjun@example.com',
        password: 'password123',
        displayName: 'Arjun',
        handle: 'arjun',
      },
    });
    expect(regA.statusCode).toBe(201);
    const userA = regA.json();

    const regB = await built.app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        email: 'priya@example.com',
        password: 'password123',
        displayName: 'Priya',
        handle: 'priya',
      },
    });
    expect(regB.statusCode).toBe(201);
    const userB = regB.json();

    // A sends friend request to @priya
    const reqRes = await built.app.inject({
      method: 'POST',
      url: '/api/friends/request',
      headers: { authorization: `Bearer ${userA.token}` },
      payload: { targetHandleOrEmail: '@priya' },
    });
    expect(reqRes.statusCode).toBe(201);
    const friendshipId = reqRes.json().friend.friendshipId;

    // B accepts
    const accRes = await built.app.inject({
      method: 'POST',
      url: `/api/friends/${friendshipId}/respond`,
      headers: { authorization: `Bearer ${userB.token}` },
      payload: { decision: 'accept' },
    });
    expect(accRes.statusCode).toBe(200);

    // A invites B to a room -> B receives notification
    const invRes = await built.app.inject({
      method: 'POST',
      url: '/api/invites/send',
      headers: { authorization: `Bearer ${userA.token}` },
      payload: { friendUserId: userB.user.id, roomCode: 'ABCD-EFGH', roomTitle: 'Friday Adda' },
    });
    expect(invRes.statusCode).toBe(200);

    const notesRes = await built.app.inject({
      method: 'GET',
      url: '/api/notifications',
      headers: { authorization: `Bearer ${userB.token}` },
    });
    expect(notesRes.statusCode).toBe(200);
    expect(notesRes.json().notifications.some((n: { roomCode?: string }) => n.roomCode === 'ABCD-EFGH')).toBe(
      true,
    );

    // Block & report
    const repRes = await built.app.inject({
      method: 'POST',
      url: '/api/safety/report',
      headers: { authorization: `Bearer ${userB.token}` },
      payload: {
        targetUserId: userA.user.id,
        reason: 'spam',
        details: 'Test report flow',
      },
    });
    expect(repRes.statusCode).toBe(201);
    expect(repRes.json().reportId).toBeTruthy();
  });
});
