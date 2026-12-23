import { randomUUID } from 'node:crypto';
import { closeDatabase, store } from './store/platformStore.js';

// Run from a trusted operator environment with DATABASE_URL configured.
const email = process.argv[2]?.trim().toLowerCase();
if (!process.env.DATABASE_URL || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error('Set DATABASE_URL and provide the verified account email.');
  process.exit(1);
}
try {
  await store.transaction(async (db) => {
    const found = await db.findUser('email', email);
    const user = found ? await db.users.get(found.id, true) : undefined;
    if (!user?.emailVerifiedAt || user.status !== 'ACTIVE') {
      throw new Error('An active, email-verified account is required.');
    }
    if (user.role === 'SUPER_ADMIN') throw new Error('Account is already an administrator.');
    user.role = 'SUPER_ADMIN';
    await db.users.put(user.id, user);
    const log = { id: randomUUID(), adminId: user.id, targetUserId: user.id,
      action: 'OPERATOR_GRANT_ADMIN', details: { source: 'trusted-operator-cli' }, createdAt: new Date().toISOString() };
    await db.auditLogs.put(log.id, log);
  });
  console.log('Administrator role granted.');
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Unable to grant role.');
  process.exitCode = 1;
} finally { await closeDatabase(); }
