import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { authenticate, getAuthenticatedUser, requireRole, sanitizeUser } from '../middleware/auth.js';
import { store, type PlatformStore } from '../store/platformStore.js';

const statusSchema = z.object({
  status: z.enum(['ACTIVE', 'SUSPENDED', 'BANNED']), reason: z.string().min(3).max(500),
});
const restrictionsSchema = z.object({
  can_random_call: z.boolean().optional(), can_call_celebrities: z.boolean().optional(),
  can_book_events: z.boolean().optional(), can_create_events: z.boolean().optional(),
  can_upload_media: z.boolean().optional(), reason: z.string().min(3).max(500),
});
const verifySchema = z.object({
  verifiedStatus: z.enum(['APPROVED', 'REJECTED']), reason: z.string().max(500).optional(),
});

async function audit(db: PlatformStore, adminId: string, targetUserId: string, action: string, details: Record<string, unknown>) {
  const log = { id: randomUUID(), adminId, targetUserId, action, details, createdAt: new Date().toISOString() };
  await db.auditLogs.put(log.id, log);
}

export async function adminRoutes(app: FastifyInstance) {
  const guard = [authenticate, requireRole('SUPER_ADMIN')];
  app.get('/admin/users', { preHandler: guard }, async () => ({
    users: (await store.users.list()).map(sanitizeUser),
    celebrities: await store.celebrities.list(),
    organisations: await store.organisations.list(),
  }));
  app.patch('/admin/users/:userId/status', { preHandler: guard }, async (request, reply) => {
    const admin = await getAuthenticatedUser(request);
    const { userId } = request.params as { userId: string };
    const body = statusSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: body.error.flatten() });
    if (userId === admin.id && body.data.status !== 'ACTIVE') return reply.code(400).send({ error: 'Cannot disable your own account.' });
    const target = await store.transaction(async (db) => {
      const user = await db.users.get(userId, true);
      if (!user) return;
      user.status = body.data.status;
      await db.users.put(user.id, user);
      await audit(db, admin.id, user.id, 'STATUS_' + user.status, { reason: body.data.reason });
      return user;
    });
    return target ? { user: sanitizeUser(target) } : reply.code(404).send({ error: 'User not found' });
  });
  app.patch('/admin/users/:userId/restrictions', { preHandler: guard }, async (request, reply) => {
    const admin = await getAuthenticatedUser(request);
    const { userId } = request.params as { userId: string };
    const body = restrictionsSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: body.error.flatten() });
    const target = await store.transaction(async (db) => {
      const user = await db.users.get(userId, true);
      if (!user) return;
      const { reason, ...flags } = body.data;
      user.restrictions = { ...user.restrictions, ...flags };
      await db.users.put(user.id, user);
      await audit(db, admin.id, user.id, 'UPDATE_RESTRICTIONS', { flags, reason });
      return user;
    });
    return target ? { user: sanitizeUser(target) } : reply.code(404).send({ error: 'User not found' });
  });
  for (const kind of ['celebrities', 'organisations'] as const) {
    app.patch('/admin/' + kind + '/:userId/verify', { preHandler: guard }, async (request, reply) => {
      const admin = await getAuthenticatedUser(request);
      const { userId } = request.params as { userId: string };
      const body = verifySchema.safeParse(request.body);
      if (!body.success) return reply.code(400).send({ error: body.error.flatten() });
      const updated = await store.transaction(async (db) => {
        const profile = await db[kind].get(userId, true);
        if (!profile) return;
        profile.verifiedStatus = body.data.verifiedStatus;
        if (kind === 'celebrities') await db.celebrities.put(userId, profile as Awaited<ReturnType<typeof db.celebrities.get>> & {});
        else await db.organisations.put(userId, profile as Awaited<ReturnType<typeof db.organisations.get>> & {});
        await audit(db, admin.id, userId, kind.toUpperCase() + '_' + profile.verifiedStatus, { reason: body.data.reason ?? '' });
        return profile;
      });
      return updated ? { [kind === 'celebrities' ? 'celebrity' : 'organisation']: updated } : reply.code(404).send({ error: 'Profile not found' });
    });
  }
  app.get('/admin/audit-logs', { preHandler: guard }, async () => ({
    logs: (await store.auditLogs.list()).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  }));
}
