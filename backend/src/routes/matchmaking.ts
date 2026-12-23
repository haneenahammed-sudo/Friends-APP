import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { authenticate, getAuthenticatedUser, requireRestriction, requireRole } from '../middleware/auth.js';
import { store } from '../store/platformStore.js';
import type { CallSession } from '../types/index.js';

interface MatchedPair {
  session: CallSession;
  partnerDisplayName: string;
}

const pendingMatches = new Map<string, MatchedPair>();

export async function matchmakingRoutes(app: FastifyInstance) {
  app.post(
    '/matchmaking/join',
    { preHandler: [authenticate, requireRole('NORMAL'), requireRestriction('can_random_call')] },
    async (request) => {
      const user = await getAuthenticatedUser(request);

      const existingMatch = pendingMatches.get(user.id);
      if (existingMatch) {
        pendingMatches.delete(user.id);
        return {
          status: 'MATCHED',
          session: existingMatch.session,
          partnerDisplayName: existingMatch.partnerDisplayName,
          rtcToken: `dev-audio-token-${existingMatch.session.roomName}`,
        };
      }

      // Remove if already queued
      for (let i = store.queue.length - 1; i >= 0; i--) if (store.queue[i].userId === user.id) store.queue.splice(i, 1);

      // Look for an available waiting user who is not blocked
      const blocks = await store.blocks.list();
      const partnerIndex = store.queue.findIndex((candidate) => candidate.userId !== user.id &&
        !blocks.some((b) => (b.blockerId === user.id && b.blockedId === candidate.userId) ||
          (b.blockedId === user.id && b.blockerId === candidate.userId)));

      if (partnerIndex >= 0) {
        const [partnerEntry] = store.queue.splice(partnerIndex, 1);
        const partner = await store.users.get(partnerEntry.userId);
        if (!partner) return { status: 'IDLE' };
        const roomName = `random-${crypto.randomUUID()}`;
        const session: CallSession = {
          id: crypto.randomUUID(),
          callType: 'RANDOM_FRIEND',
          roomName,
          callerId: partner.id,
          calleeId: user.id,
          startedAt: new Date().toISOString(),
        };
        await store.callSessions.put(session.id, session);

        pendingMatches.set(partner.id, {
          session,
          partnerDisplayName: user.displayName,
        });

        return {
          status: 'MATCHED',
          session,
          partnerDisplayName: partner.displayName,
          rtcToken: `dev-audio-token-${roomName}`,
        };
      }

      store.queue.push({ userId: user.id, enqueuedAt: Date.now() });
      return {
        status: 'WAITING',
        waitingSince: new Date().toISOString(),
        estimatedWaitSeconds: 10,
      };
    }
  );

  app.get(
    '/matchmaking/status',
    { preHandler: [authenticate, requireRole('NORMAL')] },
    async (request) => {
      const user = await getAuthenticatedUser(request);
      const match = pendingMatches.get(user.id);
      if (match) {
        pendingMatches.delete(user.id);
        return {
          status: 'MATCHED',
          session: match.session,
          partnerDisplayName: match.partnerDisplayName,
          rtcToken: `dev-audio-token-${match.session.roomName}`,
        };
      }

      const queueEntry = store.queue.find((item) => item.userId === user.id);
      if (!queueEntry) {
        return { status: 'IDLE' };
      }

      return {
        status: 'WAITING',
        waitedSeconds: Math.floor((Date.now() - queueEntry.enqueuedAt) / 1000),
      };
    }
  );

  app.post(
    '/matchmaking/leave',
    { preHandler: [authenticate, requireRole('NORMAL')] },
    async (request) => {
      const user = await getAuthenticatedUser(request);
      for (let i = store.queue.length - 1; i >= 0; i--) if (store.queue[i].userId === user.id) store.queue.splice(i, 1);
      pendingMatches.delete(user.id);
      return { status: 'IDLE' };
    }
  );
}
