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
  const production = process.env.NODE_ENV === 'production';
  const secret = process.env.JWT_SECRET;
  if (production && (!secret || secret.length < 32 || secret === 'friends-app-dev-secret-change-in-prod')) {
    throw new Error('Production requires a strong JWT_SECRET of at least 32 characters');
  }
  const app = Fastify({ logger: true });

  // The hosted web app uses the same-origin Next.js API proxy.
  app.register(cors, { origin: production ? false : true });
  app.register(jwt, {
    secret: secret ?? 'friends-app-dev-secret-change-in-prod',
    sign: { expiresIn: '15m' },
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
