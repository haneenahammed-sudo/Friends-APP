import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { authenticate, getAuthenticatedUser } from '../middleware/auth.js';
import { DEFAULT_RESTRICTIONS, store } from '../store/memoryStore.js';
import type { User } from '../types/index.js';

const RequestOtpSchema = z.object({
  phoneNumber: z.string().min(8).max(20),
});

const VerifyOtpSchema = z.object({
  phoneNumber: z.string().min(8).max(20),
  otpCode: z.string().length(6),
  displayName: z.string().min(2).max(100).optional(),
  role: z.enum(['NORMAL', 'CELEBRITY', 'ORGANISATION']).optional(),
  companyName: z.string().min(2).max(150).optional(),
  stageName: z.string().min(2).max(120).optional(),
});

export async function authRoutes(app: FastifyInstance) {
  app.post('/auth/request-otp', async (request, reply) => {
    const body = RequestOtpSchema.safeParse(request.body);
    if (!body.success) {
      return reply.code(400).send({ error: body.error.flatten() });
    }

    // In production, integrate Twilio / MSG91 / Firebase Auth.
    // For local dev, generate a 6-digit OTP (or use 123456 for quick testing).
    const code = process.env.NODE_ENV === 'production'
      ? String(Math.floor(100000 + Math.random() * 900000))
      : '123456';

    store.otps.set(body.data.phoneNumber, {
      code,
      expiresAt: Date.now() + 5 * 60 * 1000,
    });

    return {
      message: 'OTP sent successfully',
      expiresInSeconds: 300,
      ...(process.env.NODE_ENV !== 'production' ? { devOtp: code } : {}),
    };
  });

  app.post('/auth/verify-otp', async (request, reply) => {
    const body = VerifyOtpSchema.safeParse(request.body);
    if (!body.success) {
      return reply.code(400).send({ error: body.error.flatten() });
    }

    const { phoneNumber, otpCode, displayName, role, companyName, stageName } = body.data;
    const otpEntry = store.otps.get(phoneNumber);
    if (!otpEntry || otpEntry.code !== otpCode || otpEntry.expiresAt < Date.now()) {
      return reply.code(400).send({ error: 'Invalid or expired OTP' });
    }
    store.otps.delete(phoneNumber);

    let user = store.findUserByPhone(phoneNumber);
    let isNewUser = false;

    if (!user) {
      isNewUser = true;
      const chosenRole = role ?? 'NORMAL';
      const newUser: User = {
        id: crypto.randomUUID(),
        phoneNumber,
        displayName: displayName ?? `User-${phoneNumber.slice(-4)}`,
        role: chosenRole,
        status: 'ACTIVE',
        restrictions: { ...DEFAULT_RESTRICTIONS },
        isPremium: false,
        createdAt: new Date().toISOString(),
      };
      store.users.set(newUser.id, newUser);

      if (chosenRole === 'CELEBRITY') {
        store.celebrities.set(newUser.id, {
          userId: newUser.id,
          stageName: stageName ?? newUser.displayName,
          bio: '',
          verifiedStatus: 'PENDING',
          isAvailableForCalls: false,
        });
        store.celebrityMedia.set(newUser.id, []);
      } else if (chosenRole === 'ORGANISATION') {
        store.organisations.set(newUser.id, {
          userId: newUser.id,
          companyName: companyName ?? newUser.displayName,
          description: '',
          verifiedStatus: 'PENDING',
        });
      }
      user = newUser;
    }

    if (user.status !== 'ACTIVE') {
      return reply.code(403).send({
        error: `Account is ${user.status.toLowerCase()}. Contact Customer Care.`,
      });
    }

    const token = app.jwt.sign({ userId: user.id, role: user.role });
    return { token, isNewUser, user };
  });

  app.get('/auth/me', { preHandler: [authenticate] }, async (request) => {
    return { user: getAuthenticatedUser(request) };
  });

  app.post('/auth/upgrade-premium', { preHandler: [authenticate] }, async (request) => {
    const user = getAuthenticatedUser(request);
    user.isPremium = true;
    user.premiumExpiresAt = new Date(Date.now() + 30 * 86400000).toISOString();
    return {
      message: 'Upgraded to Premium Plan',
      user,
    };
  });
}
