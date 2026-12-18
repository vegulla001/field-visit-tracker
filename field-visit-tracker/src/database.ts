import * as SQLite from 'expo-sqlite';
import type { QueueRepository, ReceiptStore, Visit } from './visit';
import { localDayBounds } from './visit';

export const SCHEMA = `
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = FULL;
  CREATE TABLE IF NOT EXISTS visits (
    id TEXT PRIMARY KEY NOT NULL,
    shopName TEXT NOT NULL,
    outcome TEXT NOT NULL,
    note TEXT NOT NULL,
    createdAt INTEGER NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('pending', 'syncing', 'failed', 'synced')),
    retryCount INTEGER NOT NULL DEFAULT 0,
    nextRetryAt INTEGER NOT NULL,
    syncedAt INTEGER,
    lastError TEXT
  );
  CREATE INDEX IF NOT EXISTS visits_by_date ON visits(createdAt);
  CREATE INDEX IF NOT EXISTS visits_by_retry ON visits(status, nextRetryAt);
  CREATE TABLE IF NOT EXISTS mock_receipts (
    id TEXT PRIMARY KEY NOT NULL,
    payload TEXT NOT NULL,
    receivedAt INTEGER NOT NULL
  );
`;

export class SqliteVisits implements QueueRepository, ReceiptStore {
  constructor(private readonly db: SQLite.SQLiteDatabase) {}

  async initialize() {
    await this.db.execAsync(SCHEMA);
    await this.recoverInterrupted(Date.now());
  }

  async insert(v: Visit) {
    await this.db.runAsync(
      'INSERT INTO visits (id, shopName, outcome, note, createdAt, status, retryCount, nextRetryAt, syncedAt, lastError) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      v.id, v.shopName, v.outcome, v.note, v.createdAt, v.status, v.retryCount, v.nextRetryAt, v.syncedAt, v.lastError,
    );
  }

  today(now = new Date()) {
    const [start, end] = localDayBounds(now);
    return this.db.getAllAsync<Visit>('SELECT * FROM visits WHERE createdAt >= ? AND createdAt < ? ORDER BY createdAt DESC, id DESC', start, end);
  }

  async unsyncedCount() {
    const row = await this.db.getFirstAsync<{ count: number }>("SELECT COUNT(*) AS count FROM visits WHERE status != 'synced'");
    return row?.count ?? 0;
  }

  due(now: number) {
    return this.db.getAllAsync<Visit>("SELECT * FROM visits WHERE status IN ('pending','failed') AND nextRetryAt <= ? ORDER BY createdAt, id", now);
  }

  async claim(id: string, now: number) {
    const result = await this.db.runAsync("UPDATE visits SET status = 'syncing' WHERE id = ? AND status IN ('pending','failed') AND nextRetryAt <= ?", id, now);
    return result.changes === 1;
  }

  async markSynced(id: string, now: number) {
    await this.db.runAsync("UPDATE visits SET status = 'synced', syncedAt = ?, lastError = NULL WHERE id = ? AND status = 'syncing'", now, id);
  }

  async markFailed(id: string, count: number, retryAt: number, error: string) {
    await this.db.runAsync("UPDATE visits SET status = 'failed', retryCount = ?, nextRetryAt = ?, lastError = ? WHERE id = ? AND status = 'syncing'", count, retryAt, error, id);
  }

  async recoverInterrupted(now: number) {
    await this.db.runAsync("UPDATE visits SET status = 'pending', nextRetryAt = ? WHERE status = 'syncing'", now);
  }

  async retryNow(now: number, id?: string) {
    if (id) {
      await this.db.runAsync("UPDATE visits SET nextRetryAt = ? WHERE id = ? AND status IN ('pending','failed')", now, id);
    } else {
      await this.db.runAsync("UPDATE visits SET nextRetryAt = ? WHERE status IN ('pending','failed')", now);
    }
  }

  async accept(visit: Visit) {
    // The local stub mimics a server enforcing a unique idempotency key.
    const { id, shopName, outcome, note, createdAt } = visit;
    await this.db.runAsync('INSERT OR IGNORE INTO mock_receipts (id, payload, receivedAt) VALUES (?, ?, ?)',
      id, JSON.stringify({ id, shopName, outcome, note, createdAt }), Date.now());
  }
}

let opening: Promise<SqliteVisits> | undefined;
export function openVisits(): Promise<SqliteVisits> {
  if (!opening) {
    opening = (async () => {
      const db = await SQLite.openDatabaseAsync('field-visits.db');
      const repo = new SqliteVisits(db);
      try { await repo.initialize(); return repo; }
      catch (error) { await db.closeAsync(); throw error; }
    })().catch(error => { opening = undefined; throw error; });
  }
  return opening;
}
