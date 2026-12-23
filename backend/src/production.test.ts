import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('Production safeguards', () => {
  it('requires an explicit strong JWT secret', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('JWT_SECRET', '');
    vi.resetModules();
    const { buildServer } = await import('./server.js');
    expect(() => buildServer()).toThrow('Production requires a strong JWT_SECRET');
  });

  it('disables demo identities and unverified signup paths', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('JWT_SECRET', 'test-only-secret-with-at-least-32-characters');
    vi.resetModules();
    const { buildServer } = await import('./server.js');
    const { store } = await import('./store/memoryStore.js');
    const app = buildServer();
    try {
      expect(store.users.size).toBe(0);
      const login = await app.inject({
        method: 'POST', url: '/auth/login-password',
        payload: { username: 'superadmin', password: 'Admin@12345' },
      });
      expect(login.statusCode).toBe(401);
      const request = await app.inject({
        method: 'POST', url: '/auth/request-otp', payload: { phoneNumber: '+15550000005' },
      });
      expect(request.statusCode).toBe(503);
      const verify = await app.inject({
        method: 'POST', url: '/auth/verify-otp',
        payload: { phoneNumber: '+15550000005', otpCode: '123456' },
      });
      expect(verify.statusCode).toBe(503);
      const register = await app.inject({ method: 'POST', url: '/auth/register', payload: {} });
      expect(register.statusCode).toBe(400);
    } finally {
      await app.close();
    }
  });
});
