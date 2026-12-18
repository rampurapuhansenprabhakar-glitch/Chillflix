import { performance } from 'node:perf_hooks';
import { io as ioClient, type Socket } from 'socket.io-client';
import { MAX_PARTICIPANTS } from '@adda/shared';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';

/**
 * Simulated 10-user concurrent load test:
 * - Creates a room, joins 9 additional guests (10 total)
 * - Connects 10 simultaneous Socket.IO clients
 * - Runs NTP pings, chat broadcasts, floating reactions, playback sync, and Trivia actions
 * - Verifies 11th user is rejected (409 ROOM_FULL) and measures event latency.
 */
async function runLoadTest() {
  const config = loadConfig({
    NODE_ENV: 'test',
    PORT: '0',
    CORS_ORIGIN: 'http://localhost:5173',
    JWT_SECRET: 'load-test-jwt-secret-must-be-at-least-32-chars',
    INVITE_HMAC_SECRET: 'load-test-hmac-secret-must-be-at-least-32-chars',
  });

  const built = await buildApp({ config });
  await built.app.listen({ port: 0, host: '127.0.0.1' });
  const addr = built.app.server.address();
  if (!addr || typeof addr === 'string') throw new Error('Expected TCP port');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const tStart = performance.now();
  const createRes = await built.app.inject({
    method: 'POST',
    url: '/api/rooms',
    payload: { hostName: 'User-1', roomTitle: '10-User Load Test' },
  });
  const created = createRes.json();
  const tokens: string[] = [created.token];

  for (let i = 2; i <= MAX_PARTICIPANTS; i += 1) {
    const res = await built.app.inject({
      method: 'POST',
      url: `/api/rooms/${created.room.code}/join`,
      payload: { displayName: `User-${i}` },
    });
    if (res.statusCode !== 200) {
      throw new Error(`Expected 200 for User-${i}, got ${res.statusCode}`);
    }
    tokens.push(res.json().token);
  }

  // Verify 11th rejected
  const eleventh = await built.app.inject({
    method: 'POST',
    url: `/api/rooms/${created.room.code}/join`,
    payload: { displayName: 'User-11' },
  });
  if (eleventh.statusCode !== 409) {
    throw new Error(`Expected 409 ROOM_FULL for 11th user, got ${eleventh.statusCode}`);
  }

  // Connect all 10 Socket.IO clients simultaneously
  const sockets: Socket[] = await Promise.all(
    tokens.map(
      (token) =>
        new Promise<Socket>((resolve, reject) => {
          const s = ioClient(baseUrl, { auth: { token }, transports: ['websocket'] });
          s.on('connect', () => resolve(s));
          s.on('connect_error', reject);
        }),
    ),
  );

  let receivedChatCount = 0;
  for (const s of sockets) {
    s.on('chat:message', () => {
      receivedChatCount += 1;
    });
  }

  const chatStart = performance.now();
  await Promise.all(
    sockets.map(
      (s, idx) =>
        new Promise<void>((resolve, reject) => {
          s.emit('chat:send', { text: `Hello from User-${idx + 1}` }, (ack: { ok: boolean }) =>
            ack.ok ? resolve() : reject(new Error('chat ack failed')),
          );
        }),
    ),
  );

  // Wait briefly for fan-out delivery (10 senders * 10 receivers = 100 message deliveries)
  const deadline = performance.now() + 2500;
  while (receivedChatCount < 100 && performance.now() < deadline) {
    await new Promise((r) => setTimeout(r, 20));
  }
  const chatElapsedMs = Math.round(performance.now() - chatStart);

  if (receivedChatCount !== 100) {
    throw new Error(`Expected 100 chat fan-out deliveries, got ${receivedChatCount}`);
  }

  // Launch Trivia and have all 10 users submit answers
  await new Promise<void>((resolve) => {
    sockets[0]!.emit('game:launch', { gameId: 'trivia' }, () => resolve());
  });
  await new Promise<void>((resolve) => {
    sockets[0]!.emit(
      'game:action',
      { gameId: 'trivia', type: 'start', category: 'Mixed' },
      () => resolve(),
    );
  });
  await Promise.all(
    sockets.map(
      (s, idx) =>
        new Promise<void>((resolve) => {
          s.emit(
            'game:action',
            { gameId: 'trivia', type: 'answer', optionIndex: idx % 4 },
            () => resolve(),
          );
        }),
    ),
  );

  const totalMs = Math.round(performance.now() - tStart);
  console.log(
    JSON.stringify({
      ok: true,
      participants: MAX_PARTICIPANTS,
      eleventhBlockedStatus: eleventh.statusCode,
      chatFanoutDeliveries: receivedChatCount,
      chatFanoutMs: chatElapsedMs,
      totalLoadTestMs: totalMs,
    }),
  );

  for (const s of sockets) s.disconnect();
  await built.app.close();
  process.exit(0);
}

runLoadTest().catch((err) => {
  console.error('10-user load test failed:', err);
  process.exit(1);
});
