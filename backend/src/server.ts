import { fileURLToPath } from 'node:url';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import websocket from '@fastify/websocket';
import Fastify from 'fastify';
import { closeDatabase, initializeDatabase, pruneExpiredAuthData } from './store/platformStore.js';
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
  if (production) {
    const webOrigin = process.env.WEB_ORIGIN ?? 'https://friends-app-self.vercel.app';
    app.addHook('onRequest', async (request, reply) => {
      if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method) &&
          request.headers.cookie?.includes('friends_session=') && request.headers.origin !== webOrigin) {
        return reply.code(403).send({ error: 'Untrusted request origin.' });
      }
    });
  }
  app.addHook('onSend', async (_request, reply, payload) => {
    reply.header('Cache-Control', 'no-store');
    reply.header('X-Content-Type-Options', 'nosniff');
    return payload;
  });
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
  const start = async () => {
    if (process.env.NODE_ENV === 'production' && !process.env.FIREBASE_API_KEY) {
      throw new Error('FIREBASE_API_KEY is required in production');
    }
    const app = buildServer();
    await initializeDatabase();
    await pruneExpiredAuthData();
    const cleanup = setInterval(() => {
      void pruneExpiredAuthData().catch(() => app.log.warn('Expired authentication data cleanup failed'));
    }, 300000);
    cleanup.unref();
    app.addHook('onClose', async () => { clearInterval(cleanup); await closeDatabase(); });
    await app.listen({ port: Number(process.env.PORT ?? 4000), host: '0.0.0.0' });
    for (const signal of ['SIGTERM', 'SIGINT'] as const) {
      process.once(signal, () => { void app.close(); });
    }
  };
  start().catch((err) => { console.error(err); process.exit(1); });
}
