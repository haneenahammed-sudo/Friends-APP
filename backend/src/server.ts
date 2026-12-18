import { fileURLToPath } from 'node:url';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import websocket from '@fastify/websocket';
import Fastify from 'fastify';
import { adminRoutes } from './routes/admin.js';
import { authRoutes } from './routes/auth.js';
import { celebrityRoutes } from './routes/celebrities.js';
import { eventsRoutes } from './routes/events.js';
import { matchmakingRoutes } from './routes/matchmaking.js';
import { supportRoutes } from './routes/support.js';

export function buildServer() {
  const app = Fastify({ logger: true });

  app.register(cors, { origin: true });
  app.register(jwt, {
    secret: process.env.JWT_SECRET ?? 'friends-app-dev-secret-change-in-prod',
  });
  app.register(websocket);

  app.get('/health', async () => ({ status: 'ok', service: 'friends-app-backend' }));

  app.register(authRoutes);
  app.register(matchmakingRoutes);
  app.register(eventsRoutes);
  app.register(celebrityRoutes);
  app.register(supportRoutes);
  app.register(adminRoutes);

  return app;
}

const isMainModule = fileURLToPath(import.meta.url) === process.argv[1];
if (isMainModule) {
  const app = buildServer();
  const port = Number(process.env.PORT ?? 4000);
  app.listen({ port, host: '0.0.0.0' }).catch((err) => {
    app.log.error(err);
    process.exit(1);
  });
}
