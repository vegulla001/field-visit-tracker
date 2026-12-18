import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import * as Crypto from 'expo-crypto';
import { openVisits, type SqliteVisits } from './database';
import { MockApi, type DemoMode } from './mockApi';
import { SyncWorker } from './sync';
import { makeVisit, type Visit, type VisitInput } from './visit';

export function useVisits() {
  const [visits, setVisits] = useState<Visit[]>([]);
  const [pending, setPending] = useState(0);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [online, setOnline] = useState(false);
  const [mode, setMode] = useState<DemoMode>('normal');
  const [generation, setGeneration] = useState(0);
  const repo = useRef<SqliteVisits | null>(null);
  const network = useRef(false);
  const demo = useRef<DemoMode>('normal');
  const tick = useRef<() => void>(() => {});
  const refresh = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    let alive = true;
    let active = AppState.currentState === 'active' || AppState.currentState == null;
    let busy = false;
    let dirty = false;
    let readVersion = 0;
    let worker: SyncWorker | undefined;
    let db: SqliteVisits | undefined;

    const report = (e: unknown) => {
      if (alive) setError(e instanceof Error ? e.message : String(e));
    };
    refresh.current = async () => {
      if (!db || !alive) return;
      const version = ++readVersion;
      const [rows, total] = await Promise.all([db.today(), db.unsyncedCount()]);
      if (alive && version === readVersion) {
        setVisits(rows);
        setPending(total);
      }
    };

    async function pump() {
      if (!alive || !active || !db || !worker) return;
      if (busy) { dirty = true; return; }
      busy = true;
      try {
        do {
          dirty = false;
          await worker.run();
          await refresh.current();
        } while (alive && active && dirty);
      } catch (e) {
        report(e);
        // Never leave a row claimed forever after a local database write error.
        try { await db.recoverInterrupted(Date.now()); await refresh.current(); }
        catch (recoveryError) { report(recoveryError); }
      } finally { busy = false; }
    }
    tick.current = () => { void pump(); };
    const unsubscribe = NetInfo.addEventListener(state => {
      network.current = state.isConnected === true && state.isInternetReachable !== false;
      if (alive) setOnline(network.current);
      tick.current();
    });
    const subscription = AppState.addEventListener('change', state => {
      active = state === 'active';
      if (active) { void NetInfo.refresh().catch(report); tick.current(); }
    });
    const timer = setInterval(() => tick.current(), 1000);

    void (async () => {
      try {
        db = await openVisits();
        if (!alive) return;
        repo.current = db;
        const api = new MockApi(db, () => network.current, () => demo.current);
        worker = new SyncWorker(db, api,
          () => alive && active && network.current && demo.current !== 'offline',
          () => { void refresh.current().catch(report); });
        await refresh.current();
        if (alive) { setReady(true); setError(null); tick.current(); }
      } catch (e) { report(e); }
    })();
    return () => {
      alive = false;
      unsubscribe();
      subscription.remove();
      clearInterval(timer);
      repo.current = null;
      tick.current = () => {};
      refresh.current = async () => {};
    };
  }, [generation]);

  const save = useCallback(async (input: VisitInput) => {
    if (!repo.current) throw new Error('Storage is not ready.');
    const visit = makeVisit(Crypto.randomUUID(), input, Date.now());
    await repo.current.insert(visit);
    // A committed save must not be reported as failed just because UI refresh failed.
    void refresh.current().catch(e => setError(String(e)));
    tick.current();
  }, []);

  const retry = useCallback(async (id?: string) => {
    if (!repo.current) return;
    try {
      await repo.current.retryNow(Date.now(), id);
      setError(null);
      await refresh.current();
      tick.current();
    } catch (e) { setError(String(e)); }
  }, []);

  const changeMode = useCallback((next: DemoMode) => {
    demo.current = next;
    setMode(next);
    tick.current();
  }, []);

  const reload = useCallback(() => {
    setError(null);
    setReady(false);
    setGeneration(v => v + 1);
  }, []);

  return { visits, pending, ready, error, online, mode, save, retry, changeMode, reload };
}
