import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { ROOM_ERROR_CODES } from '@adda/shared';
import { loadConfig, type AppConfig } from './config.js';
import { registerAccountRoutes } from './routes/accounts.js';
import { registerRoomRoutes } from './routes/rooms.js';
import { AccountManager } from './services/account-store.js';
import { RoomManager, type RoomManagerOptions } from './services/room-store.js';
import { SocketRoomGateway } from './ws/socket-server.js';

export interface BuiltApp {
  app: FastifyInstance;
  roomManager: RoomManager;
  accountManager: AccountManager;
  gateway: SocketRoomGateway;
  config: AppConfig;
}

export async function buildApp(options?: {
  config?: AppConfig;
  roomManagerOptions?: RoomManagerOptions;
}): Promise<BuiltApp> {
  const config = options?.config ?? loadConfig();
  const app = Fastify({
    logger:
      config.NODE_ENV === 'test'
        ? false
        : {
            level: config.NODE_ENV === 'development' ? 'info' : 'warn',
          },
    bodyLimit: 1_572_864, // 1.5 MB max JSON payload for compressed chat/avatar images
  });

  await app.register(helmet, {
    contentSecurityPolicy: false,
  });

  await app.register(cors, {
    origin: config.CORS_ORIGIN.split(',').map((s) => s.trim()),
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  });

  await app.register(rateLimit, {
    max: 160,
    timeWindow: '1 minute',
    errorResponseBuilder: () => ({
      code: ROOM_ERROR_CODES.RATE_LIMITED,
      message: 'Too many requests. Please pause for a few seconds and try again.',
    }),
  });

  const roomManager = new RoomManager(config, options?.roomManagerOptions);
  const accountManager = new AccountManager(config);
  let gateway: SocketRoomGateway | undefined;

  registerRoomRoutes(app, roomManager, config, () => gateway);
  registerAccountRoutes(app, accountManager, config);

  await app.ready();
  gateway = new SocketRoomGateway(app.server, roomManager, config);

  app.addHook('onClose', async () => {
    gateway?.dispose();
    roomManager.dispose();
    await gateway?.io.close();
  });

  return { app, roomManager, accountManager, gateway, config };
}
