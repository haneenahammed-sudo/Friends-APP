import crypto from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  authenticate,
  extractCookie,
  getAuthenticatedUser,
  sanitizeUser,
  SESSION_COOKIE_NAME,
} from '../middleware/auth.js';
import { DEFAULT_RESTRICTIONS, hashPassword, store } from '../store/memoryStore.js';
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

const PasswordLoginSchema = z.object({
  username: z.string().min(2).max(60),
  password: z.string().min(4).max(128),
});

const RegisterSchema = z.object({
  username: z.string().min(3).max(60),
  password: z.string().min(6).max(128),
  phoneNumber: z.string().min(8).max(20),
  displayName: z.string().min(2).max(100),
  role: z.enum(['NORMAL', 'CELEBRITY', 'ORGANISATION']).default('NORMAL'),
  companyName: z.string().min(2).max(150).optional(),
  stageName: z.string().min(2).max(120).optional(),
});

function setSessionCookie(reply: FastifyReply, token: string) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  reply.header(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=900${secure}`
  );
}

function clearSessionCookie(reply: FastifyReply) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  reply.header(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT${secure}`
  );
}

function ensureNotAlreadySignedIn(app: FastifyInstance, request: FastifyRequest, reply: FastifyReply): boolean {
  const existingCookie = extractCookie(request.headers.cookie, SESSION_COOKIE_NAME);
  if (!existingCookie) return true;
  try {
    const decoded = app.jwt.verify<{ userId: string }>(existingCookie);
    const existingUser = store.users.get(decoded.userId);
    if (!existingUser || existingUser.status !== 'ACTIVE') {
      clearSessionCookie(reply);
      return true;
    }
    reply.code(409).send({
      error: 'You are already signed in. Please Sign Out before logging into another account.',
    });
    return false;
  } catch {
    clearSessionCookie(reply);
    return true;
  }
}

function createRoleProfileIfNeeded(
  user: User,
  opts?: { companyName?: string; stageName?: string }
) {
  if (user.role === 'CELEBRITY') {
    store.celebrities.set(user.id, {
      userId: user.id,
      stageName: opts?.stageName ?? user.displayName,
      bio: '',
      verifiedStatus: 'PENDING',
      isAvailableForCalls: false,
    });
    store.celebrityMedia.set(user.id, []);
  } else if (user.role === 'ORGANISATION') {
    store.organisations.set(user.id, {
      userId: user.id,
      companyName: opts?.companyName ?? user.displayName,
      description: '',
      verifiedStatus: 'PENDING',
    });
  }
}

export async function authRoutes(app: FastifyInstance) {
  app.post('/auth/request-otp', async (request, reply) => {
    if (process.env.NODE_ENV === 'production') {
      return reply.code(503).send({ error: 'Phone verification is temporarily unavailable.' });
    }
    const body = RequestOtpSchema.safeParse(request.body);
    if (!body.success) {
      return reply.code(400).send({ error: 'Please enter a valid mobile number (8-20 digits).' });
    }

    const code = '123456';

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
    if (process.env.NODE_ENV === 'production') {
      return reply.code(503).send({ error: 'Phone verification is temporarily unavailable.' });
    }
    if (!ensureNotAlreadySignedIn(app, request, reply)) return;

    const body = VerifyOtpSchema.safeParse(request.body);
    if (!body.success) {
      return reply.code(400).send({ error: 'Invalid mobile number or 6-digit OTP format.' });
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
      createRoleProfileIfNeeded(newUser, { companyName, stageName });
      user = newUser;
    }

    if (user.status !== 'ACTIVE') {
      return reply.code(403).send({
        error: `Account is ${user.status.toLowerCase()}. Contact Customer Care.`,
      });
    }

    const token = app.jwt.sign({ userId: user.id, role: user.role });
    setSessionCookie(reply, token);
    return { token, isNewUser, user: sanitizeUser(user) };
  });

  app.post('/auth/login-password', async (request, reply) => {
    if (!ensureNotAlreadySignedIn(app, request, reply)) return;

    const body = PasswordLoginSchema.safeParse(request.body);
    if (!body.success) {
      return reply.code(400).send({ error: 'Username and password are required.' });
    }

    const user = store.findUserByUsername(body.data.username);
    if (!user || !user.passwordHash || user.passwordHash !== hashPassword(body.data.password)) {
      return reply.code(401).send({ error: 'Invalid username or password' });
    }

    if (user.status !== 'ACTIVE') {
      return reply.code(403).send({
        error: `Account is ${user.status.toLowerCase()}. Contact Customer Care.`,
      });
    }

    const token = app.jwt.sign({ userId: user.id, role: user.role });
    setSessionCookie(reply, token);
    return { token, user: sanitizeUser(user) };
  });

  app.post('/auth/register', async (request, reply) => {
    if (process.env.NODE_ENV === 'production') {
      return reply.code(503).send({ error: 'Registration is temporarily unavailable.' });
    }
    if (!ensureNotAlreadySignedIn(app, request, reply)) return;

    const body = RegisterSchema.safeParse(request.body);
    if (!body.success) {
      return reply.code(400).send({ error: 'Please fill in all required registration fields.' });
    }

    if (store.findUserByUsername(body.data.username)) {
      return reply.code(409).send({ error: 'Username is already taken.' });
    }
    if (store.findUserByPhone(body.data.phoneNumber)) {
      return reply.code(409).send({ error: 'Mobile number is already registered.' });
    }

    const newUser: User = {
      id: crypto.randomUUID(),
      phoneNumber: body.data.phoneNumber,
      username: body.data.username.trim().toLowerCase(),
      passwordHash: hashPassword(body.data.password),
      displayName: body.data.displayName,
      role: body.data.role,
      status: 'ACTIVE',
      restrictions: { ...DEFAULT_RESTRICTIONS },
      isPremium: false,
      createdAt: new Date().toISOString(),
    };
    store.users.set(newUser.id, newUser);
    createRoleProfileIfNeeded(newUser, {
      companyName: body.data.companyName,
      stageName: body.data.stageName,
    });

    const token = app.jwt.sign({ userId: newUser.id, role: newUser.role });
    setSessionCookie(reply, token);
    return reply.code(201).send({ token, user: sanitizeUser(newUser) });
  });

  app.post('/auth/logout', async (_request, reply) => {
    clearSessionCookie(reply);
    return { message: 'Signed out successfully' };
  });

  app.get('/auth/me', { preHandler: [authenticate] }, async (request) => {
    return { user: sanitizeUser(getAuthenticatedUser(request)) };
  });

  app.post('/auth/upgrade-premium', { preHandler: [authenticate] }, async (request, reply) => {
    if (process.env.NODE_ENV === 'production') {
      return reply.code(503).send({ error: 'Premium purchases are not available yet.' });
    }
    const user = getAuthenticatedUser(request);
    user.isPremium = true;
    user.premiumExpiresAt = new Date(Date.now() + 30 * 86400000).toISOString();
    return {
      message: 'Upgraded to Premium Plan',
      user: sanitizeUser(user),
    };
  });
}
