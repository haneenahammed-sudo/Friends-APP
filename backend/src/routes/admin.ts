import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { authenticate, getAuthenticatedUser, requireRole, sanitizeUser } from '../middleware/auth.js';
import { store } from '../store/memoryStore.js';

const UpdateStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'SUSPENDED', 'BANNED']),
  reason: z.string().min(3).max(500),
});

const UpdateRestrictionsSchema = z.object({
  can_random_call: z.boolean().optional(),
  can_call_celebrities: z.boolean().optional(),
  can_book_events: z.boolean().optional(),
  can_create_events: z.boolean().optional(),
  can_upload_media: z.boolean().optional(),
  reason: z.string().min(3).max(500),
});

const VerifySchema = z.object({
  verifiedStatus: z.enum(['APPROVED', 'REJECTED']),
  reason: z.string().optional(),
});

export async function adminRoutes(app: FastifyInstance) {
  const adminGuard = [authenticate, requireRole('SUPER_ADMIN')];

  // List all users on platform
  app.get('/admin/users', { preHandler: adminGuard }, async () => {
    return {
      users: Array.from(store.users.values(), sanitizeUser),
      celebrities: Array.from(store.celebrities.values()),
      organisations: Array.from(store.organisations.values()),
    };
  });

  // Block / Suspend / Reactivate any user
  app.patch('/admin/users/:userId/status', { preHandler: adminGuard }, async (request, reply) => {
    const admin = getAuthenticatedUser(request);
    const { userId } = request.params as { userId: string };
    const target = store.users.get(userId);
    if (!target) return reply.code(404).send({ error: 'User not found' });

    const body = UpdateStatusSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: body.error.flatten() });

    target.status = body.data.status;
    store.auditLogs.unshift({
      id: crypto.randomUUID(),
      adminId: admin.id,
      targetUserId: target.id,
      action: `STATUS_${body.data.status}`,
      details: { reason: body.data.reason },
      createdAt: new Date().toISOString(),
    });

    return { user: sanitizeUser(target) };
  });

  // Apply granular feature restrictions
  app.patch('/admin/users/:userId/restrictions', { preHandler: adminGuard }, async (request, reply) => {
    const admin = getAuthenticatedUser(request);
    const { userId } = request.params as { userId: string };
    const target = store.users.get(userId);
    if (!target) return reply.code(404).send({ error: 'User not found' });

    const body = UpdateRestrictionsSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: body.error.flatten() });

    const { reason, ...flags } = body.data;
    target.restrictions = { ...target.restrictions, ...flags };

    store.auditLogs.unshift({
      id: crypto.randomUUID(),
      adminId: admin.id,
      targetUserId: target.id,
      action: 'UPDATE_RESTRICTIONS',
      details: { flags, reason },
      createdAt: new Date().toISOString(),
    });

    return { user: sanitizeUser(target) };
  });

  // Approve / Reject Celebrity account
  app.patch('/admin/celebrities/:userId/verify', { preHandler: adminGuard }, async (request, reply) => {
    const admin = getAuthenticatedUser(request);
    const { userId } = request.params as { userId: string };
    const celeb = store.celebrities.get(userId);
    if (!celeb) return reply.code(404).send({ error: 'Celebrity not found' });

    const body = VerifySchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: body.error.flatten() });

    celeb.verifiedStatus = body.data.verifiedStatus;
    store.auditLogs.unshift({
      id: crypto.randomUUID(),
      adminId: admin.id,
      targetUserId: userId,
      action: `CELEBRITY_${body.data.verifiedStatus}`,
      details: { reason: body.data.reason ?? '' },
      createdAt: new Date().toISOString(),
    });

    return { celebrity: celeb };
  });

  // Approve / Reject Organisation account
  app.patch('/admin/organisations/:userId/verify', { preHandler: adminGuard }, async (request, reply) => {
    const admin = getAuthenticatedUser(request);
    const { userId } = request.params as { userId: string };
    const org = store.organisations.get(userId);
    if (!org) return reply.code(404).send({ error: 'Organisation not found' });

    const body = VerifySchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: body.error.flatten() });

    org.verifiedStatus = body.data.verifiedStatus;
    store.auditLogs.unshift({
      id: crypto.randomUUID(),
      adminId: admin.id,
      targetUserId: userId,
      action: `ORGANISATION_${body.data.verifiedStatus}`,
      details: { reason: body.data.reason ?? '' },
      createdAt: new Date().toISOString(),
    });

    return { organisation: org };
  });

  // Audit logs
  app.get('/admin/audit-logs', { preHandler: adminGuard }, async () => {
    return { logs: store.auditLogs };
  });
}
