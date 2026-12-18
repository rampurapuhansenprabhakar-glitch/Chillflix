import { buildApp } from './app.js';

async function main() {
  const { app, config } = await buildApp();

  const shutdown = async (signal: string) => {
    app.log.info(`Received ${signal}, shutting down ADDA API...`);
    await app.close();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  await app.listen({
    port: config.PORT,
    host: config.HOST,
  });

  app.log.info(`ADDA API + WebSocket server listening on http://${config.HOST}:${config.PORT}`);
}

main().catch((err) => {
  console.error('Failed to start ADDA API server:', err);
  process.exit(1);
});
