import crypto from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { authenticate, extractCookie, getAuthenticatedUser, sanitizeUser, SESSION_COOKIE_NAME } from '../middleware/auth.js';
import { DEFAULT_RESTRICTIONS } from '../store/memoryStore.js';
import { store } from '../store/platformStore.js';
import { hashSecurePassword, verifyPassword } from '../security/password.js';
import { sendVerificationEmail } from '../security/email.js';
import { firebaseEnabled, firebaseRegister, firebaseReset, firebaseSignIn } from '../security/firebaseAuth.js';
import type { User } from '../types/index.js';

const emailSchema = z.string().trim().email().max(254).transform((v) => v.toLowerCase());
const passwordSchema = z.string().min(12).max(128);
const registration = z.object({
  email: emailSchema,
  username: z.string().trim().min(3).max(60).regex(/^[a-zA-Z0-9_]+$/).transform((v) => v.toLowerCase()),
  password: passwordSchema,
  displayName: z.string().trim().min(2).max(100),
  role: z.enum(['NORMAL', 'CELEBRITY', 'ORGANISATION']).default('NORMAL'),
});
const codeInput = z.object({ email: emailSchema, code: z.string().regex(/^\d{6}$/) });
const signupCodeInput = codeInput.extend({ requestId: z.string().uuid() });
const devOtps = new Map<string, number>();
const production = () => process.env.NODE_ENV === 'production';

function digest(value: string): string {
  return crypto.createHmac('sha256', process.env.JWT_SECRET ?? 'friends-app-dev-secret-change-in-prod')
    .update(value).digest('hex');
}
function challengeHash(purpose: string, email: string, code: string): string {
  return digest(purpose + ':' + email + ':' + code);
}
function clearCookie(reply: FastifyReply) {
  reply.header('Set-Cookie', SESSION_COOKIE_NAME + '=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0' +
    (production() ? '; Secure' : ''));
}
async function session(app: FastifyInstance, reply: FastifyReply, user: User) {
  const sessionId = crypto.randomUUID();
  await store.sessions.put(sessionId, { id: sessionId, userId: user.id, expiresAt: new Date(Date.now() + 900000).toISOString() });
  const token = app.jwt.sign({ userId: user.id, role: user.role, sessionId });
  reply.header('Set-Cookie', SESSION_COOKIE_NAME + '=' + encodeURIComponent(token) +
    '; Path=/; HttpOnly; SameSite=Lax; Max-Age=900' + (production() ? '; Secure' : ''));
  return { token, user: sanitizeUser(user) };
}
async function alreadySignedIn(app: FastifyInstance, request: FastifyRequest, reply: FastifyReply) {
  try {
    const cookie = extractCookie(request.headers.cookie, SESSION_COOKIE_NAME);
    if (!cookie) return false;
    const claims = app.jwt.verify<{ userId: string; sessionId?: string }>(cookie);
    const current = claims.sessionId ? await store.sessions.get(claims.sessionId) : undefined;
    const user = current ? await store.users.get(claims.userId) : undefined;
    if (current && current.userId === claims.userId && Date.parse(current.expiresAt) > Date.now() && user?.status === 'ACTIVE') {
      reply.code(409).send({ error: 'Sign out before switching accounts.' });
      return true;
    }
    clearCookie(reply);
  } catch { clearCookie(reply); }
  return false;
}
async function limited(request: FastifyRequest, reply: FastifyReply, scope: string, identity: string) {
  const ipOk = await store.rateLimit('ip:' + scope + ':' + digest(request.ip), 120, 60);
  const identityOk = await store.rateLimit('id:' + scope + ':' + digest(identity.toLowerCase()), 12, 900);
  if (!ipOk || !identityOk) {
    reply.code(429).send({ error: 'Too many attempts. Please try again later.' });
    return true;
  }
  return false;
}
async function sendCode(email: string, purpose: 'signup' | 'reset', payload: Record<string, unknown>, requestId = '') {
  const code = crypto.randomInt(0, 1000000).toString().padStart(6, '0');
  // Delivery precedes activation so an undelivered code cannot be used.
  await sendVerificationEmail(email, code, purpose);
  await store.saveChallenge({
    key: purpose + ':' + email + ':' + requestId, codeHash: challengeHash(purpose + requestId, email, code), payload,
    expiresAt: new Date(Date.now() + 600000).toISOString(), attempts: 0,
  });
}
async function createProfile(user: User, db = store) {
  if (user.role === 'CELEBRITY') {
    await db.celebrities.put(user.id, { userId: user.id, stageName: user.displayName, bio: '',
      verifiedStatus: 'PENDING', isAvailableForCalls: false });
  } else if (user.role === 'ORGANISATION') {
    await db.organisations.put(user.id, { userId: user.id, companyName: user.displayName,
      description: '', verifiedStatus: 'PENDING' });
  }
}

export async function authRoutes(app: FastifyInstance) {
  app.post('/auth/register', async (request, reply) => {
    if (await alreadySignedIn(app, request, reply)) return;
    const body = registration.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'Enter a valid email, username and password of at least 12 characters.' });
    const { email, username, password, displayName, role } = body.data;
    if (await limited(request, reply, 'signup', email)) return;
    if (await store.findUser('username', username)) return reply.code(409).send({ error: 'Username is already taken.' });
    if (await store.findUser('email', email)) return reply.code(202).send({ verificationRequired: true });
    if (firebaseEnabled()) {
      try {
        const uid = await firebaseRegister(email, password);
        const pending: User = { id: crypto.randomUUID(), firebaseUid: uid, email, username, displayName, role,
          phoneNumber: '', status: 'ACTIVE', restrictions: { ...DEFAULT_RESTRICTIONS }, isPremium: false,
          createdAt: new Date().toISOString() };
        await store.saveChallenge({ key: 'firebase-signup:' + email, codeHash: digest(uid), payload: { user: pending },
          expiresAt: new Date(Date.now() + 86400000).toISOString(), attempts: 0 });
        return reply.code(202).send({ verificationRequired: true, verificationMode: 'link' });
      } catch { return reply.code(503).send({ error: 'Unable to send the verification link. Please try again.' }); }
    }
    const pending = {
      id: crypto.randomUUID(), email, username, passwordHash: await hashSecurePassword(password),
      displayName, role, phoneNumber: '', status: 'ACTIVE', restrictions: { ...DEFAULT_RESTRICTIONS },
      isPremium: false, createdAt: new Date().toISOString(),
    };
    const requestId = crypto.randomUUID();
    try { await sendCode(email, 'signup', { user: pending }, requestId); }
    catch { return reply.code(503).send({ error: 'Email delivery is temporarily unavailable.' }); }
    return reply.code(202).send({ verificationRequired: true, requestId });
  });

  app.post('/auth/verify-email', async (request, reply) => {
    if (firebaseEnabled()) return reply.code(410).send({ error: 'Open the verification link in your email.' });
    if (await alreadySignedIn(app, request, reply)) return;
    const body = signupCodeInput.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid email or code.' });
    const { email, code, requestId } = body.data;
    if (await limited(request, reply, 'verify', email)) return;
    const payload = await store.consumeChallenge('signup:' + email + ':' + requestId,
      challengeHash('signup' + requestId, email, code));
    if (!payload?.user) return reply.code(400).send({ error: 'Invalid or expired code. Register again to request a new code.' });
    const user = { ...(payload.user as User), emailVerifiedAt: new Date().toISOString() };
    try {
      await store.transaction(async (db) => {
        await db.users.put(user.id, user);
        await createProfile(user, db);
      });
    } catch (error) {
      if ((error as { code?: string }).code === '23505') return reply.code(409).send({ error: 'Email or username already registered.' });
      throw error;
    }
    return reply.code(201).send(await session(app, reply, user));
  });

  app.post('/auth/login-password', async (request, reply) => {
    if (await alreadySignedIn(app, request, reply)) return;
    const body = z.object({ username: z.string().trim().min(2).max(254), password: z.string().min(1).max(128) }).safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'Username and password are required.' });
    const { username, password } = body.data;
    if (await limited(request, reply, 'login', username)) return;
    if (firebaseEnabled()) {
      const existing = await store.findUser(username.includes('@') ? 'email' : 'username', username);
      const email = existing?.email ?? (username.includes('@') ? username.toLowerCase() : '');
      if (!email) return reply.code(401).send({ error: 'Invalid username or password.' });
      try {
        const identity = await firebaseSignIn(email, password);
        if (!identity.emailVerified) return reply.code(403).send({ error: 'Verify your email using the link first.' });
        let user = existing;
        if (!user) {
          const pending = await store.consumeChallenge('firebase-signup:' + email, digest(identity.localId));
          user = pending?.user as User | undefined;
          if (!user || user.firebaseUid !== identity.localId) {
            return reply.code(400).send({ error: 'Registration expired. Register again with the same email and password.' });
          }
          const verified = { ...user, emailVerifiedAt: new Date().toISOString() };
          await store.transaction(async (db) => { await db.users.put(verified.id, verified); await createProfile(verified, db); });
          user = verified;
        }
        if (user.firebaseUid !== identity.localId || user.status !== 'ACTIVE') throw new Error('Invalid identity');
        return session(app, reply, user);
      } catch { return reply.code(401).send({ error: 'Invalid username or password, or registration could not be completed.' }); }
    }
    const user = await store.findUser(username.includes('@') ? 'email' : 'username', username);
    if (!user || !await verifyPassword(password, user.passwordHash) || user.status !== 'ACTIVE' ||
        (production() && !user.emailVerifiedAt)) {
      return reply.code(401).send({ error: 'Invalid username or password.' });
    }
    return session(app, reply, user);
  });

  app.post('/auth/request-reset', async (request, reply) => {
    const body = z.object({ email: emailSchema }).safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid email.' });
    const { email } = body.data;
    if (await limited(request, reply, 'reset', email)) return;
    if (firebaseEnabled()) {
      try { await firebaseReset(email); } catch { request.log.warn('Password reset delivery failed'); }
      return reply.code(202).send({ message: 'If the account exists, a reset link has been sent.' });
    }
    const user = await store.findUser('email', email);
    if (user?.emailVerifiedAt && user.status === 'ACTIVE') {
      try { await sendCode(email, 'reset', { userId: user.id }); }
      catch { request.log.warn('Password reset delivery failed'); }
    }
    return reply.code(202).send({ message: 'If the account exists, a code has been sent.' });
  });

  app.post('/auth/reset-password', async (request, reply) => {
    if (firebaseEnabled()) return reply.code(410).send({ error: 'Open the reset link in your email.' });
    const body = codeInput.extend({ password: passwordSchema }).safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid email, code or password.' });
    const { email, code, password } = body.data;
    if (await limited(request, reply, 'reset-verify', email)) return;
    const payload = await store.consumeChallenge('reset:' + email + ':', challengeHash('reset', email, code));
    const user = payload?.userId ? await store.users.get(String(payload.userId)) : undefined;
    if (!user || user.email !== email || user.status !== 'ACTIVE') return reply.code(400).send({ error: 'Invalid or expired code.' });
    user.passwordHash = await hashSecurePassword(password);
    await store.transaction(async (db) => {
      await db.users.put(user.id, user);
      for (const item of await db.sessions.list()) if (item.userId === user.id) await db.sessions.delete(item.id);
    });
    return { message: 'Password changed. Sign in again.' };
  });

  app.post('/auth/logout', { preHandler: [authenticate] }, async (request, reply) => {
    if (request.user.sessionId) await store.sessions.delete(request.user.sessionId);
    clearCookie(reply);
    return { message: 'Signed out successfully.' };
  });
  app.get('/auth/me', { preHandler: [authenticate] }, async (request) => ({ user: sanitizeUser(await getAuthenticatedUser(request)) }));
  app.post('/auth/upgrade-premium', { preHandler: [authenticate] }, async (request, reply) => {
    if (production()) return reply.code(503).send({ error: 'Premium purchases are not available yet.' });
    const user = await getAuthenticatedUser(request);
    user.isPremium = true;
    user.premiumExpiresAt = new Date(Date.now() + 30 * 86400000).toISOString();
    await store.users.put(user.id, user);
    return { message: 'Upgraded to Premium Plan', user: sanitizeUser(user) };
  });

  // Local-only phone flow retained for existing automated tests.
  app.post('/auth/request-otp', async (request, reply) => {
    if (production()) return reply.code(503).send({ error: 'Phone verification is unavailable. Use email.' });
    const body = z.object({ phoneNumber: z.string().min(8).max(20) }).safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid phone number.' });
    devOtps.set(body.data.phoneNumber, Date.now() + 300000);
    return { devOtp: '123456', expiresInSeconds: 300 };
  });
  app.post('/auth/verify-otp', async (request, reply) => {
    if (production()) return reply.code(503).send({ error: 'Phone verification is unavailable. Use email.' });
    if (await alreadySignedIn(app, request, reply)) return;
    const body = z.object({ phoneNumber: z.string().min(8).max(20), otpCode: z.string(),
      role: z.enum(['NORMAL', 'CELEBRITY', 'ORGANISATION']).optional(), displayName: z.string().optional() }).safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid phone or code.' });
    const { phoneNumber, otpCode, role, displayName } = body.data;
    if (otpCode !== '123456' || (devOtps.get(phoneNumber) ?? 0) < Date.now()) return reply.code(400).send({ error: 'Invalid or expired OTP.' });
    devOtps.delete(phoneNumber);
    let user = await store.findUser('phoneNumber', phoneNumber);
    const isNewUser = !user;
    if (!user) {
      user = { id: crypto.randomUUID(), phoneNumber, displayName: displayName ?? 'User', role: role ?? 'NORMAL',
        status: 'ACTIVE', restrictions: { ...DEFAULT_RESTRICTIONS }, isPremium: false, createdAt: new Date().toISOString() };
      const created = user;
      await store.transaction(async (db) => { await db.users.put(created.id, created); await createProfile(created, db); });
    }
    if (user.status !== 'ACTIVE') return reply.code(403).send({ error: 'Account unavailable.' });
    return { ...await session(app, reply, user), isNewUser };
  });
}
