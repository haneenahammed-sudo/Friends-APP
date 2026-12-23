import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildServer } from './server.js';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('Firebase email authentication', () => {
  it('requires verified email before creating an app session', async () => {
    vi.stubEnv('FIREBASE_API_KEY', 'test-key');
    let verified = false;
    const fetchMock = vi.fn(async (url: string | URL | Request, options?: RequestInit) => {
      const action = String(url).split('accounts:')[1]?.split('?')[0];
      const body = JSON.parse(String(options?.body));
      if (action === 'lookup') return Response.json({ users: [{ localId: 'firebase-user-1', email: 'firebase@example.com', emailVerified: verified }] });
      if (action === 'sendOobCode') return Response.json({ email: body.email ?? 'firebase@example.com' });
      return Response.json({ localId: 'firebase-user-1', idToken: 'test-token' });
    });
    vi.stubGlobal('fetch', fetchMock);
    const app = buildServer();
    try {
      const password = 'Secure password 12345';
      const registration = await app.inject({ method: 'POST', url: '/auth/register', payload: {
        email: 'firebase@example.com', username: 'firebase_test', displayName: 'Firebase Test', password,
      } });
      expect(registration.statusCode).toBe(202);
      expect(registration.json().verificationMode).toBe('link');
      const login = () => app.inject({ method: 'POST', url: '/auth/login-password', payload: { username: 'firebase@example.com', password } });
      expect((await login()).statusCode).toBe(403);
      verified = true;
      const session = await login();
      expect(session.statusCode).toBe(200);
      expect(session.headers['set-cookie']).toContain('HttpOnly');
      expect((await app.inject({ method: 'POST', url: '/auth/request-reset', payload: { email: 'firebase@example.com' } })).statusCode).toBe(202);
      expect((await app.inject({ method: 'POST', url: '/auth/verify-email', payload: {} })).statusCode).toBe(410);
    } finally { await app.close(); }
  });
});
