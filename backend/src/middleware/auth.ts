import type { FastifyReply, FastifyRequest } from 'fastify';
import { store } from '../store/platformStore.js';
import type { User, UserRestrictions, UserRole } from '../types/index.js';

export const SESSION_COOKIE_NAME = 'friends_session';

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: { userId: string; role: UserRole; sessionId?: string };
    user: { userId: string; role: UserRole; sessionId?: string };
  }
}

export function extractCookie(cookieHeader: string | undefined, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) {
      return decodeURIComponent(rest.join('='));
    }
  }
  return undefined;
}

export function sanitizeUser(user: User): Omit<User, 'passwordHash'> {
  return {
    id: user.id,
    phoneNumber: user.phoneNumber,
    email: user.email,
    emailVerifiedAt: user.emailVerifiedAt,
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    status: user.status,
    restrictions: user.restrictions,
    isPremium: user.isPremium,
    premiumExpiresAt: user.premiumExpiresAt,
    createdAt: user.createdAt,
  };
}

export async function authenticate(request: FastifyRequest, reply: FastifyReply) {
  try {
    const authHeader = request.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      await request.jwtVerify();
    } else {
      const cookieToken = extractCookie(request.headers.cookie, SESSION_COOKIE_NAME);
      if (!cookieToken) {
        return reply.code(401).send({ error: 'Unauthorized' });
      }
      const decoded = request.server.jwt.verify<{ userId: string; role: UserRole }>(cookieToken);
      request.user = decoded;
    }

    const session = request.user.sessionId ? await store.sessions.get(request.user.sessionId) : undefined;
    if (!session || session.userId !== request.user.userId || Date.parse(session.expiresAt) <= Date.now()) {
      return reply.code(401).send({ error: 'Session expired' });
    }
    const user = await store.users.get(request.user.userId);
    if (!user) {
      const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
      reply.header(
        'Set-Cookie',
        `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT${secure}`
      );
      return reply.code(401).send({ error: 'Account not found' });
    }
    if (user.status !== 'ACTIVE') {
      return reply.code(403).send({
        error: `Account is ${user.status.toLowerCase()}. Please contact Customer Care.`,
      });
    }
  } catch {
    return reply.code(401).send({ error: 'Unauthorized' });
  }
}

export function requireRole(...roles: UserRole[]) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const user = await store.users.get(request.user.userId);
    if (!user || !roles.includes(user.role)) {
      return reply.code(403).send({ error: 'Insufficient role permissions' });
    }
  };
}

export function requireRestriction(flag: keyof UserRestrictions) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const user = await store.users.get(request.user.userId);
    if (!user || !user.restrictions[flag]) {
      return reply.code(403).send({
        error: `Action restricted by platform administrator (${flag})`,
      });
    }
  };
}

export async function getAuthenticatedUser(request: FastifyRequest): Promise<User> {
  const user = await store.users.get(request.user.userId);
  if (!user) throw new Error('Authenticated user missing from store');
  return user;
}
