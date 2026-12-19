import { afterAll, describe, expect, it } from 'vitest';
import { buildServer } from '../server.js';

describe('Admin user responses', () => {
  const app = buildServer();

  afterAll(async () => {
    await app.close();
  });

  it('omits password hashes from lists and account updates', async () => {
    const login = await app.inject({
      method: 'POST',
      url: '/auth/login-password',
      payload: { username: 'superadmin', password: 'Admin@12345' },
    });
    expect(login.statusCode).toBe(200);
    const headers = { authorization: `Bearer ${login.json().token}` };

    const list = await app.inject({ method: 'GET', url: '/admin/users', headers });
    expect(list.statusCode).toBe(200);
    const users = list.json().users as Array<Record<string, unknown>>;
    expect(users.length).toBeGreaterThan(0);
    for (const user of users) expect(user).not.toHaveProperty('passwordHash');

    const userId = users.find((user) => user.username === 'alex')!.id;
    const status = await app.inject({
      method: 'PATCH',
      url: `/admin/users/${userId}/status`,
      headers,
      payload: { status: 'ACTIVE', reason: 'Test update' },
    });
    expect(status.statusCode).toBe(200);
    expect(status.json().user).not.toHaveProperty('passwordHash');

    const restrictions = await app.inject({
      method: 'PATCH',
      url: `/admin/users/${userId}/restrictions`,
      headers,
      payload: { can_random_call: true, reason: 'Test update' },
    });
    expect(restrictions.statusCode).toBe(200);
    expect(restrictions.json().user).not.toHaveProperty('passwordHash');
  });
});
