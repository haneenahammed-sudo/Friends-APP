import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { authenticate, getAuthenticatedUser, requireRestriction, requireRole } from '../middleware/auth.js';
import { store } from '../store/memoryStore.js';
import type { CallSession, CelebrityMedia } from '../types/index.js';

const UploadMediaSchema = z.object({
  mediaType: z.enum(['PHOTO', 'VIDEO']),
  mediaUrl: z.string().url(),
  thumbnailUrl: z.string().url().optional(),
  caption: z.string().max(300).optional(),
});

const CelebrityCallSchema = z.object({
  mode: z.enum(['AUDIO', 'VIDEO']),
});

export async function celebrityRoutes(app: FastifyInstance) {
  // List verified celebrities & their media
  app.get('/celebrities', { preHandler: [authenticate] }, async () => {
    const celebrities = Array.from(store.celebrities.values()).map((celeb) => ({
      ...celeb,
      media: store.celebrityMedia.get(celeb.userId) ?? [],
    }));
    return { celebrities };
  });

  // Celebrity uploads a photo or video
  app.post(
    '/celebrities/media',
    { preHandler: [authenticate, requireRole('CELEBRITY'), requireRestriction('can_upload_media')] },
    async (request, reply) => {
      const user = getAuthenticatedUser(request);
      const body = UploadMediaSchema.safeParse(request.body);
      if (!body.success) {
        return reply.code(400).send({ error: body.error.flatten() });
      }

      const mediaItem: CelebrityMedia = {
        id: crypto.randomUUID(),
        celebrityId: user.id,
        mediaType: body.data.mediaType,
        mediaUrl: body.data.mediaUrl,
        thumbnailUrl: body.data.thumbnailUrl,
        caption: body.data.caption,
        createdAt: new Date().toISOString(),
      };

      const existing = store.celebrityMedia.get(user.id) ?? [];
      existing.unshift(mediaItem);
      store.celebrityMedia.set(user.id, existing);

      return reply.code(201).send({ media: mediaItem });
    }
  );

  // Celebrity toggles availability for incoming Premium calls
  app.patch(
    '/celebrities/availability',
    { preHandler: [authenticate, requireRole('CELEBRITY')] },
    async (request, reply) => {
      const user = getAuthenticatedUser(request);
      const celeb = store.celebrities.get(user.id);
      if (!celeb) {
        return reply.code(404).send({ error: 'Celebrity profile not found' });
      }
      const { isAvailableForCalls } = request.body as { isAvailableForCalls: boolean };
      celeb.isAvailableForCalls = Boolean(isAvailableForCalls);
      return { celebrity: celeb };
    }
  );

  // Normal User initiates Audio or Video call to a Celebrity (PREMIUM ONLY)
  app.post(
    '/celebrities/:celebrityId/call',
    { preHandler: [authenticate, requireRole('NORMAL'), requireRestriction('can_call_celebrities')] },
    async (request, reply) => {
      const user = getAuthenticatedUser(request);
      if (!user.isPremium) {
        return reply.code(402).send({
          error: 'Premium subscription required to audio or video call celebrities',
          upgradeRequired: true,
        });
      }

      const { celebrityId } = request.params as { celebrityId: string };
      const celeb = store.celebrities.get(celebrityId);
      if (!celeb) {
        return reply.code(404).send({ error: 'Celebrity not found' });
      }
      if (!celeb.isAvailableForCalls) {
        return reply.code(409).send({ error: 'Celebrity is currently unavailable for calls' });
      }

      const body = CelebrityCallSchema.safeParse(request.body);
      if (!body.success) {
        return reply.code(400).send({ error: body.error.flatten() });
      }

      const roomName = `celeb-${crypto.randomUUID()}`;
      const session: CallSession = {
        id: crypto.randomUUID(),
        callType: body.data.mode === 'VIDEO' ? 'CELEBRITY_VIDEO' : 'CELEBRITY_AUDIO',
        roomName,
        callerId: user.id,
        calleeId: celebrityId,
        startedAt: new Date().toISOString(),
      };
      store.callSessions.set(session.id, session);

      return {
        session,
        rtcToken: `dev-celeb-token-${roomName}`,
      };
    }
  );
}
