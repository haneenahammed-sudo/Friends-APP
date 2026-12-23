import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { sendVerificationEmail } from './security/email.js';

vi.mock('./security/email.js', () => ({ sendVerificationEmail: vi.fn() }));

// Run only against a dedicated disposable PostgreSQL database.
describe.skipIf(!process.env.TEST_DATABASE_URL)('PostgreSQL account integration', () => {
  it('migrates, registers, authenticates and reads the account through a new connection', async () => {
    vi.stubEnv('DATABASE_URL', process.env.TEST_DATABASE_URL!);
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('JWT_SECRET', 'integration-test-only-secret-with-32-characters');
    vi.resetModules();
    const { initializeDatabase, closeDatabase } = await import('./store/platformStore.js');
    const { store } = await import('./store/platformStore.js');
    const { buildServer } = await import('./server.js');
    const app = buildServer();
    const reader = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
    const suffix = randomUUID().replaceAll('-', '').slice(0, 12);
    const email = suffix + '@example.com';
    try {
      await initializeDatabase();
      await initializeDatabase();
      const registration = await app.inject({ method: 'POST', url: '/auth/register',
        payload: { email, username: 'test_' + suffix, password: 'Integration password 123', displayName: 'Integration User' } });
      expect(registration.statusCode).toBe(202);
      const code = vi.mocked(sendVerificationEmail).mock.calls.at(-1)![1];
      const verified = await app.inject({ method: 'POST', url: '/auth/verify-email',
        payload: { email, code, requestId: registration.json().requestId } });
      expect(verified.statusCode).toBe(201);
      const row = await reader.query("SELECT body FROM friends_users WHERE body->>'email'=$1", [email]);
      expect(row.rows[0].body.emailVerifiedAt).toBeTruthy();
      expect(row.rows[0].body.passwordHash).toMatch(/^scrypt-v1\$/);
      const token = verified.json().token;
      expect((await app.inject({ method: 'GET', url: '/auth/me', headers: { authorization: 'Bearer ' + token } })).statusCode).toBe(200);
      expect((await app.inject({ method: 'POST', url: '/auth/login-password',
        payload: { username: email, password: 'Integration password 123' } })).statusCode).toBe(200);
      const orgId = randomUUID();
      const eventId = randomUUID();
      const tierId = randomUUID();
      const user = row.rows[0].body;
      await store.users.put(orgId, { ...user, id: orgId, email: undefined, username: undefined,
        role: 'ORGANISATION', passwordHash: undefined });
      await store.organisations.put(orgId, { userId: orgId, companyName: 'Test Organisation',
        description: '', verifiedStatus: 'APPROVED' });
      await store.events.put(eventId, { id: eventId, organisationId: orgId, title: 'Test event',
        description: 'Integration event', venueName: 'Venue', city: 'City', latitude: 0, longitude: 0,
        startAt: new Date().toISOString(), endAt: new Date().toISOString(), createdAt: new Date().toISOString(),
        ticketTiers: [{ id: tierId, name: 'General', priceCents: 0, currency: 'USD',
          totalQuantity: 1, remainingQuantity: 1 }] });
      const bookings = await Promise.all([1, 2].map(() => app.inject({
        method: 'POST', url: '/events/' + eventId + '/book',
        headers: { authorization: 'Bearer ' + token }, payload: { tierId, quantity: 1 },
      })));
      expect(bookings.map((r) => r.statusCode).sort()).toEqual([201, 409]);
      expect((await store.events.get(eventId))?.ticketTiers[0].remainingQuantity).toBe(0);
      const cookie = String(verified.headers['set-cookie']).split(';')[0];
      expect((await app.inject({ method: 'POST', url: '/auth/logout', headers: { cookie } })).statusCode).toBe(403);
      expect((await app.inject({ method: 'POST', url: '/auth/logout',
        headers: { cookie, origin: 'https://friends-app-self.vercel.app' } })).statusCode).toBe(200);
      expect((await app.inject({ method: 'GET', url: '/auth/me', headers: { authorization: 'Bearer ' + token } })).statusCode).toBe(401);
    } finally {
      await app.close();
      await closeDatabase();
      await reader.end();
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  }, 30000);
});
