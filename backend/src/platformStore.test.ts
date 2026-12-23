import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it } from 'vitest';
import { PlatformStore } from './store/platformStore.js';
import type { User } from './types/index.js';

describe('PostgreSQL persistence', () => {
  it('enforces unique identities, persists records across reopen and consumes challenges once', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'friends-pg-'));
    let db = new PGlite(directory);
    try {
      await db.exec(await readFile(new URL('../db/migrations/001_platform.sql', import.meta.url), 'utf8'));
      const sql = { query: (text: string, values?: unknown[]) => db.query(text, values) };
      const store = new PlatformStore(undefined, sql as never);
      const user: User = {
        id: '11111111-1111-1111-1111-111111111111', email: 'test@example.com',
        phoneNumber: '', username: 'testuser', displayName: 'Test User', role: 'NORMAL',
        status: 'ACTIVE', restrictions: { can_random_call: true, can_call_celebrities: true,
          can_book_events: true, can_create_events: true, can_upload_media: true },
        isPremium: false, createdAt: new Date().toISOString(),
      };
      await store.users.put(user.id, user);
      await expect(store.users.put('22222222-2222-2222-2222-222222222222',
        { ...user, id: '22222222-2222-2222-2222-222222222222' })).rejects.toThrow();
      await store.saveChallenge({ key: 'signup:test@example.com', codeHash: 'hash',
        payload: { userId: user.id }, expiresAt: new Date(Date.now() + 60000).toISOString(), attempts: 0 });
      expect(await store.consumeChallenge('signup:test@example.com', 'wrong')).toBeUndefined();
      expect(await store.consumeChallenge('signup:test@example.com', 'hash')).toEqual({ userId: user.id });
      expect(await store.consumeChallenge('signup:test@example.com', 'hash')).toBeUndefined();
      expect(await store.rateLimit('test', 1, 60)).toBe(true);
      expect(await store.rateLimit('test', 1, 60)).toBe(false);
      await db.close();
      db = new PGlite(directory);
      expect((await store.findUser('email', 'TEST@example.com'))?.id).toBe(user.id);
    } finally {
      await db.close();
      await rm(directory, { recursive: true, force: true });
    }
  }, 30000);
});
