import type { FastifyReply, FastifyRequest } from 'fastify';
import { store } from '../store/memoryStore.js';
import type { User, UserRestrictions, UserRole } from '../types/index.js';

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: { userId: string; role: UserRole };
    user: { userId: string; role: UserRole };
  }
}

export async function authenticate(request: FastifyRequest, reply: FastifyReply) {
  try {
    await request.jwtVerify();
    const user = store.users.get(request.user.userId);
    if (!user) {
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
    const user = store.users.get(request.user.userId);
    if (!user || !roles.includes(user.role)) {
      return reply.code(403).send({ error: 'Insufficient role permissions' });
    }
  };
}

export function requireRestriction(flag: keyof UserRestrictions) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const user = store.users.get(request.user.userId);
    if (!user || !user.restrictions[flag]) {
      return reply.code(403).send({
        error: `Action restricted by platform administrator (${flag})`,
      });
    }
  };
}

export function getAuthenticatedUser(request: FastifyRequest): User {
  const user = store.users.get(request.user.userId);
  if (!user) throw new Error('Authenticated user missing from store');
  return user;
}
