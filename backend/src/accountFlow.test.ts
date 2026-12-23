import { afterAll, describe, expect, it, vi } from 'vitest';
import { buildServer } from './server.js';
import { sendVerificationEmail } from './security/email.js';

vi.mock('./security/email.js', () => ({ sendVerificationEmail: vi.fn() }));

describe('Verified account lifecycle', () => {
  const app = buildServer();
  afterAll(async () => app.close());

  it('verifies email, signs in, resets password and revokes sessions', async () => {
    const email = 'account-flow@example.com';
    const password = 'Initial secure password 123';
    const registration = await app.inject({ method: 'POST', url: '/auth/register',
      payload: { email, password, username: 'account_flow', displayName: 'Account Flow' } });
    expect(registration.statusCode).toBe(202);
    const code = vi.mocked(sendVerificationEmail).mock.calls.at(-1)![1];
    const before = await app.inject({ method: 'POST', url: '/auth/login-password',
      payload: { username: 'account_flow', password } });
    expect(before.statusCode).toBe(401);
    const requestId = registration.json().requestId;
    const verified = await app.inject({ method: 'POST', url: '/auth/verify-email', payload: { email, code, requestId } });
    expect(verified.statusCode).toBe(201);
    const token = verified.json().token;
    const headers = { authorization: 'Bearer ' + token };
    expect((await app.inject({ method: 'GET', url: '/auth/me', headers })).statusCode).toBe(200);
    expect((await app.inject({ method: 'POST', url: '/auth/verify-email', payload: { email, code, requestId } })).statusCode).toBe(400);
    await app.inject({ method: 'POST', url: '/auth/request-reset', payload: { email } });
    const resetCode = vi.mocked(sendVerificationEmail).mock.calls.at(-1)![1];
    const reset = await app.inject({ method: 'POST', url: '/auth/reset-password',
      payload: { email, code: resetCode, password: 'New secure password 456' } });
    expect(reset.statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/auth/me', headers })).statusCode).toBe(401);
    expect((await app.inject({ method: 'POST', url: '/auth/login-password',
      payload: { username: email, password: 'New secure password 456' } })).statusCode).toBe(200);
  }, 30000);
});
