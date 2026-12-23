import { readdir, readFile } from 'node:fs/promises';
import { Pool, type PoolClient } from 'pg';
import { store as seed } from './memoryStore.js';
import type {
  User, CelebrityProfile, CelebrityMedia, OrganisationProfile, AppEvent,
  TicketBooking, CallSession, SupportTicket, SupportMessage, AdminAuditLog,
} from '../types/index.js';

type Sql = Pick<PoolClient, 'query'>;
export interface Session { id: string; userId: string; expiresAt: string }
export interface Block { id: string; blockerId: string; blockedId: string }
export interface Challenge {
  key: string;
  codeHash: string;
  payload: Record<string, unknown>;
  expiresAt: string;
  attempts: number;
}

class Collection<T> {
  constructor(private table: string, private sql?: Sql, private memory = new Map<string, T>()) {}

  async get(id: string, lock = false): Promise<T | undefined> {
    if (!this.sql) return structuredClone(this.memory.get(id));
    const result = await this.sql.query(
      `SELECT body FROM ${this.table} WHERE id = $1${lock ? ' FOR UPDATE' : ''}`, [id]
    );
    return result.rows[0]?.body as T | undefined;
  }

  async list(): Promise<T[]> {
    if (!this.sql) return structuredClone(Array.from(this.memory.values()));
    const result = await this.sql.query(`SELECT body FROM ${this.table}`);
    return result.rows.map((row: { body: T }) => row.body);
  }

  async put(id: string, value: T): Promise<void> {
    if (!this.sql) {
      this.memory.set(id, structuredClone(value));
      return;
    }
    await this.sql.query(
      `INSERT INTO ${this.table} (id, body) VALUES ($1, $2::jsonb)
       ON CONFLICT (id) DO UPDATE SET body = EXCLUDED.body`, [id, JSON.stringify(value)]
    );
  }

  async delete(id: string): Promise<void> {
    if (!this.sql) { this.memory.delete(id); return; }
    await this.sql.query(`DELETE FROM ${this.table} WHERE id = $1`, [id]);
  }
}

export class PlatformStore {
  readonly users: Collection<User>;
  readonly celebrities: Collection<CelebrityProfile>;
  readonly celebrityMedia: Collection<CelebrityMedia>;
  readonly organisations: Collection<OrganisationProfile>;
  readonly events: Collection<AppEvent>;
  readonly bookings: Collection<TicketBooking>;
  readonly callSessions: Collection<CallSession>;
  readonly supportTickets: Collection<SupportTicket>;
  readonly supportMessages: Collection<SupportMessage>;
  readonly auditLogs: Collection<AdminAuditLog>;
  readonly sessions: Collection<Session>;
  readonly blocks: Collection<Block>;
  private challenges = new Map<string, Challenge>();
  private limits = new Map<string, { count: number; resetAt: number }>();
  readonly queue: Array<{ userId: string; enqueuedAt: number }> = [];

  constructor(private pool?: Pool, private sql?: Sql, seedDemo = false) {
    const db = sql ?? pool;
    const map = <T>(entries: Iterable<[string, T]>) => new Map(seedDemo ? entries : []);
    this.users = new Collection('friends_users', db, map(seed.users));
    this.celebrities = new Collection('friends_celebrities', db, map(seed.celebrities));
    this.celebrityMedia = new Collection('friends_media', db, map(
      Array.from(seed.celebrityMedia.values()).flat().map((v) => [v.id, v] as [string, CelebrityMedia])
    ));
    this.organisations = new Collection('friends_organisations', db, map(seed.organisations));
    this.events = new Collection('friends_events', db, map(seed.events));
    this.bookings = new Collection('friends_bookings', db, map(seed.bookings));
    this.callSessions = new Collection('friends_calls', db, map(seed.callSessions));
    this.supportTickets = new Collection('friends_tickets', db, map(seed.supportTickets));
    this.supportMessages = new Collection('friends_messages', db, map(
      Array.from(seed.supportMessages.values()).flat().map((v) => [v.id, v] as [string, SupportMessage])
    ));
    this.auditLogs = new Collection('friends_audit', db, map(seed.auditLogs.map((v) => [v.id, v])));
    this.sessions = new Collection('friends_sessions', db);
    this.blocks = new Collection('friends_blocks', db);
  }

  async transaction<T>(fn: (store: PlatformStore) => Promise<T>): Promise<T> {
    if (!this.pool) return fn(this);
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(new PlatformStore(undefined, client));
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  }

  async findUser(field: 'username' | 'email' | 'phoneNumber', value: string): Promise<User | undefined> {
    const normalized = value.trim().toLowerCase();
    const db = this.sql ?? this.pool;
    if (db) {
      const result = await db.query(
        'SELECT body FROM friends_users WHERE lower(body->>$1) = $2 LIMIT 1', [field, normalized]
      );
      return result.rows[0]?.body as User | undefined;
    }
    return (await this.users.list()).find((user) => user[field]?.toLowerCase() === normalized);
  }

  async saveChallenge(challenge: Challenge): Promise<void> {
    const db = this.sql ?? this.pool;
    if (!db) { this.challenges.set(challenge.key, structuredClone(challenge)); return; }
    await db.query(`INSERT INTO auth_challenges (key, code_hash, payload, expires_at, attempts)
      VALUES ($1,$2,$3::jsonb,$4,0) ON CONFLICT (key) DO UPDATE SET
      code_hash=EXCLUDED.code_hash, payload=EXCLUDED.payload, expires_at=EXCLUDED.expires_at, attempts=0`,
      [challenge.key, challenge.codeHash, JSON.stringify(challenge.payload), challenge.expiresAt]);
  }

  async consumeChallenge(key: string, codeHash: string): Promise<Record<string, unknown> | undefined> {
    if (!this.pool && !this.sql) {
      const challenge = this.challenges.get(key);
      if (!challenge || Date.parse(challenge.expiresAt) <= Date.now() || challenge.attempts >= 5) return;
      challenge.attempts++;
      if (challenge.codeHash !== codeHash) return;
      this.challenges.delete(key);
      return challenge.payload;
    }
    // A single statement serializes attempts and consumes a matching challenge once.
    const db = this.sql ?? this.pool!;
    const result = await db.query(`UPDATE auth_challenges SET attempts=attempts+1,
      expires_at=CASE WHEN code_hash=$2 THEN now() ELSE expires_at END
      WHERE key=$1 AND expires_at > now() AND attempts < 5
      RETURNING payload, (code_hash=$2) AS matched`, [key, codeHash]);
    if (result.rows[0]?.matched) {
      await db.query('DELETE FROM auth_challenges WHERE key=$1 AND code_hash=$2 AND expires_at <= now()', [key, codeHash]);
    }
    return result.rows[0]?.matched ? result.rows[0].payload : undefined;
  }

  async rateLimit(key: string, maximum: number, seconds: number): Promise<boolean> {
    const db = this.sql ?? this.pool;
    if (db) {
      const result = await db.query(`INSERT INTO auth_limits (key,count,reset_at)
        VALUES ($1,1,now()+$2*interval '1 second') ON CONFLICT (key) DO UPDATE SET
        count=CASE WHEN auth_limits.reset_at <= now() THEN 1 ELSE auth_limits.count+1 END,
        reset_at=CASE WHEN auth_limits.reset_at <= now() THEN EXCLUDED.reset_at ELSE auth_limits.reset_at END
        RETURNING count`, [key, seconds]);
      return Number(result.rows[0].count) <= maximum;
    }
    const current = this.limits.get(key);
    const entry = current && current.resetAt > Date.now() ? current : { count: 0, resetAt: Date.now() + seconds * 1000 };
    entry.count++;
    this.limits.set(key, entry);
    return entry.count <= maximum;
  }
}

const pool = process.env.DATABASE_URL ? new Pool({ connectionString: process.env.DATABASE_URL, max: 10 }) : undefined;
export const store = new PlatformStore(pool, undefined, !pool && process.env.NODE_ENV !== 'production');

export async function initializeDatabase(): Promise<void> {
  if (!pool) {
    if (process.env.NODE_ENV === 'production') throw new Error('DATABASE_URL is required in production');
    return;
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(73912041)');
    await client.query('CREATE TABLE IF NOT EXISTS friends_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
    const directory = new URL('../../db/migrations/', import.meta.url);
    const files = (await readdir(directory)).filter((name) => name.endsWith('.sql')).sort();
    for (const name of files) {
      const applied = await client.query('SELECT 1 FROM friends_migrations WHERE name=$1', [name]);
      if (applied.rowCount) continue;
      await client.query(await readFile(new URL(name, directory), 'utf8'));
      await client.query('INSERT INTO friends_migrations (name) VALUES ($1)', [name]);
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}

export async function closeDatabase(): Promise<void> { await pool?.end(); }

export async function pruneExpiredAuthData(): Promise<void> {
  if (!pool) return;
  await pool.query('DELETE FROM auth_challenges WHERE expires_at <= now()');
  await pool.query('DELETE FROM auth_limits WHERE reset_at <= now()');
  await pool.query("DELETE FROM friends_sessions WHERE (body->>'expiresAt')::timestamptz <= now()");
}
