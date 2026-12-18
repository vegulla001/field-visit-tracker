/** Exercise production SQL against a real on-disk SQLite database in Node.
 * The small adapter mirrors Expo's async API; this is not a native-device test. */
jest.mock('expo-sqlite', () => ({}));
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SQLiteDatabase } from 'expo-sqlite';
import { SqliteVisits } from '../src/database';
import { makeVisit } from '../src/visit';

function adapter(db: DatabaseSync): SQLiteDatabase {
  return {
    execAsync: async (sql: string) => { db.exec(sql); },
    runAsync: async (sql: string, ...params: SQLInputValue[]) => db.prepare(sql).run(...params),
    getAllAsync: async (sql: string, ...params: SQLInputValue[]) => db.prepare(sql).all(...params),
    getFirstAsync: async (sql: string, ...params: SQLInputValue[]) => db.prepare(sql).get(...params) ?? null,
  } as unknown as SQLiteDatabase;
}

test('SQLite persists visits, retry metadata, and idempotent receipts across close/reopen', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'field-visits-'));
  const path = join(dir, 'visits.db');
  let db = new DatabaseSync(path);
  try {
    const now = Date.now();
    let repo = new SqliteVisits(adapter(db));
    await repo.initialize();
    const visit = makeVisit('test-id', { shopName:'Store', outcome:'Shop closed', note:'Come back' }, now);
    await repo.insert(visit);
    expect(await repo.claim(visit.id, now)).toBe(true);
    await repo.markFailed(visit.id, 1, now + 10_000, 'Unavailable');
    db.close();

    db = new DatabaseSync(path);
    repo = new SqliteVisits(adapter(db));
    await repo.initialize();
    expect(await repo.today(new Date(now))).toEqual([expect.objectContaining({ id:visit.id, status:'failed', retryCount:1, nextRetryAt:now + 10_000, lastError:'Unavailable' })]);
    expect(await repo.due(now)).toEqual([]);
    await repo.retryNow(now,visit.id);
    expect(await repo.claim(visit.id, now)).toBe(true);
    expect(await repo.claim(visit.id, now)).toBe(false);
    await repo.accept(visit);
    // Simulate process death between server acceptance and local acknowledgement.
    db.close();

    db = new DatabaseSync(path);
    repo = new SqliteVisits(adapter(db));
    await repo.initialize();
    expect(await repo.today(new Date(now))).toEqual([expect.objectContaining({status:'pending',retryCount:1})]);
    await repo.accept(visit);
    expect(db.prepare('SELECT COUNT(*) AS count FROM mock_receipts').get()?.count).toBe(1);
    expect(await repo.claim(visit.id, Date.now())).toBe(true);
    await repo.markSynced(visit.id, Date.now());
    expect(await repo.unsyncedCount()).toBe(0);
    expect(await repo.today(new Date(now))).toEqual([expect.objectContaining({ status:'synced' })]);
    expect(await repo.today(new Date(now + 2 * 86400000))).toEqual([]);
  } finally {
    try { db.close(); } catch {}
    rmSync(dir,{recursive:true,force:true});
  }
});
