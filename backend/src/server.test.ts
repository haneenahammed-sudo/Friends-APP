import { describe, expect, it } from 'vitest';
import { buildServer } from './server.js';

describe('Friends App Backend Core Flows', () => {
  const app = buildServer();

  async function loginWithPhone(phoneNumber: string, role?: 'NORMAL' | 'CELEBRITY' | 'ORGANISATION') {
    await app.inject({
      method: 'POST',
      url: '/auth/request-otp',
      payload: { phoneNumber },
    });
    const res = await app.inject({
      method: 'POST',
      url: '/auth/verify-otp',
      payload: { phoneNumber, otpCode: '123456', role },
    });
    return res.json() as { token: string; user: { id: string; role: string; isPremium: boolean } };
  }

  it('pairs two normal users in Random Friend audio matchmaking', async () => {
    const u1 = await loginWithPhone('+15551110001', 'NORMAL');
    const u2 = await loginWithPhone('+15551110002', 'NORMAL');

    const join1 = await app.inject({
      method: 'POST',
      url: '/matchmaking/join',
      headers: { authorization: `Bearer ${u1.token}` },
    });
    expect(join1.json().status).toBe('WAITING');

    const join2 = await app.inject({
      method: 'POST',
      url: '/matchmaking/join',
      headers: { authorization: `Bearer ${u2.token}` },
    });
    expect(join2.json().status).toBe('MATCHED');
    expect(join2.json().session.callType).toBe('RANDOM_FRIEND');
  });

  it('enforces Premium-only gating for Celebrity audio/video calls', async () => {
    const normal = await loginWithPhone('+15550000001');
    const celebId = '22222222-2222-2222-2222-222222222222';

    const blockedRes = await app.inject({
      method: 'POST',
      url: `/celebrities/${celebId}/call`,
      headers: { authorization: `Bearer ${normal.token}` },
      payload: { mode: 'VIDEO' },
    });
    expect(blockedRes.statusCode).toBe(402);

    await app.inject({
      method: 'POST',
      url: '/auth/upgrade-premium',
      headers: { authorization: `Bearer ${normal.token}` },
    });

    const allowedRes = await app.inject({
      method: 'POST',
      url: `/celebrities/${celebId}/call`,
      headers: { authorization: `Bearer ${normal.token}` },
      payload: { mode: 'VIDEO' },
    });
    expect(allowedRes.statusCode).toBe(200);
    expect(allowedRes.json().session.callType).toBe('CELEBRITY_VIDEO');
  });

  it('returns location-based events and allows ticket booking', async () => {
    const normal = await loginWithPhone('+15550000001');
    const eventsRes = await app.inject({
      method: 'GET',
      url: '/events?lat=37.7749&lng=-122.4194&radiusKm=25',
      headers: { authorization: `Bearer ${normal.token}` },
    });
    const events = eventsRes.json().events;
    expect(events.length).toBeGreaterThan(0);

    const bookRes = await app.inject({
      method: 'POST',
      url: `/events/${events[0].id}/book`,
      headers: { authorization: `Bearer ${normal.token}` },
      payload: { tierId: events[0].ticketTiers[0].id, quantity: 2 },
    });
    expect(bookRes.statusCode).toBe(201);
    expect(bookRes.json().booking.qrCodeHash).toBeDefined();
  });

  it('allows Super Admin to restrict and ban users', async () => {
    const admin = await loginWithPhone('+15550000005');
    const target = await loginWithPhone('+15559990001', 'NORMAL');

    const banRes = await app.inject({
      method: 'PATCH',
      url: `/admin/users/${target.user.id}/status`,
      headers: { authorization: `Bearer ${admin.token}` },
      payload: { status: 'BANNED', reason: 'Policy violation' },
    });
    expect(banRes.statusCode).toBe(200);
    expect(banRes.json().user.status).toBe('BANNED');

    const blockedMe = await app.inject({
      method: 'GET',
      url: '/auth/me',
      headers: { authorization: `Bearer ${target.token}` },
    });
    expect(blockedMe.statusCode).toBe(403);
  });

  it('persists session via HttpOnly cookie and blocks switching accounts until sign out', async () => {
    const loginRes = await app.inject({
      method: 'POST',
      url: '/auth/login-password',
      payload: { username: 'alex', password: 'Friends@123' },
    });
    expect(loginRes.statusCode).toBe(200);
    const setCookie = loginRes.headers['set-cookie'] as string;
    expect(setCookie).toContain('friends_session=');
    const cookiePair = setCookie.split(';')[0];

    // Session persists on /auth/me without Bearer header
    const meRes = await app.inject({
      method: 'GET',
      url: '/auth/me',
      headers: { cookie: cookiePair },
    });
    expect(meRes.statusCode).toBe(200);
    expect(meRes.json().user.username).toBe('alex');

    // Trying to switch to another account while signed in is blocked (409)
    const switchRes = await app.inject({
      method: 'POST',
      url: '/auth/login-password',
      headers: { cookie: cookiePair },
      payload: { username: 'superadmin', password: 'Admin@12345' },
    });
    expect(switchRes.statusCode).toBe(409);

    // Sign out clears session cookie
    const logoutRes = await app.inject({
      method: 'POST',
      url: '/auth/logout',
      headers: { cookie: cookiePair },
    });
    expect(logoutRes.statusCode).toBe(200);
    expect(String(logoutRes.headers['set-cookie'])).toContain('Max-Age=0');
  });
});
