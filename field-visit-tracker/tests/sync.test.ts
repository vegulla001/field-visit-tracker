import { MockApi } from '../src/mockApi';
import { SyncWorker, retryDelay } from '../src/sync';
import { makeVisit, localDayBounds, type QueueRepository, type Visit, type ReceiptStore } from '../src/visit';

class MemoryQueue implements QueueRepository, ReceiptStore {
  rows = new Map<string, Visit>();
  receipts = new Map<string, Visit>();
  async due(now: number) {
    return [...this.rows.values()].filter(v => ['pending','failed'].includes(v.status) && v.nextRetryAt <= now).map(v => ({ ...v }));
  }
  async claim(id: string, now: number) {
    const row = this.rows.get(id);
    if (!row || !['pending','failed'].includes(row.status) || row.nextRetryAt > now) return false;
    row.status = 'syncing';
    return true;
  }
  async markSynced(id: string, now: number) {
    Object.assign(this.rows.get(id)!, { status:'synced', syncedAt:now, lastError:null });
  }
  async markFailed(id: string, retryCount: number, nextRetryAt: number, error: string) {
    Object.assign(this.rows.get(id)!, { status:'failed', retryCount, nextRetryAt, lastError:error });
  }
  async recoverInterrupted(now: number) {
    for (const row of this.rows.values()) if (row.status === 'syncing') Object.assign(row, { status:'pending', nextRetryAt:now });
  }
  async accept(v: Visit) { if (!this.receipts.has(v.id)) this.receipts.set(v.id, { ...v }); }
}

const setup = () => {
  let now = 1_000;
  let online = true;
  const repo = new MemoryQueue();
  const visit = makeVisit('v-1', {shopName:' Test Shop ', outcome:'Order placed', note:'  note  '}, now);
  repo.rows.set(visit.id,visit);
  const api = new MockApi(repo, () => online, () => 'normal', async () => {});
  const send = jest.spyOn(api, 'send');
  const worker = new SyncWorker(repo, api, () => online, () => {}, () => now);
  return {repo, visit, send, worker, api, setOnline:(v:boolean)=>{online=v;}, advance:(ms:number)=>{now+=ms;}};
};

test('offline save is not sent; reconnect triggers deterministic failure and timed recovery', async () => {
  const f=setup();
  f.setOnline(false);
  await f.worker.run();
  expect(f.send).not.toHaveBeenCalled();
  expect(f.visit.status).toBe('pending');
  f.setOnline(true);
  await f.worker.run();
  expect(f.visit).toMatchObject({status:'failed', retryCount:1, nextRetryAt:3000});
  f.advance(1999);
  await f.worker.run();
  expect(f.send).toHaveBeenCalledTimes(1);
  f.advance(1);
  await f.worker.run();
  expect(f.visit).toMatchObject({status:'synced',syncedAt:3000,lastError:null});
  expect(f.repo.receipts.size).toBe(1);
});

test('overlapping sync calls share a worker and do not duplicate sends', async () => {
  const f=setup();
  f.visit.retryCount=1;
  const first=f.worker.run();
  expect(f.worker.run()).toBe(first);
  await Promise.all([first,f.worker.run()]);
  expect(f.send).toHaveBeenCalledTimes(1);
  expect(f.visit.status).toBe('synced');
});

test('interrupted acknowledgement can be replayed idempotently', async () => {
  const f=setup();
  f.visit.retryCount=1;
  expect(await f.repo.claim(f.visit.id,1000)).toBe(true);
  await f.api.send(f.visit);
  expect(f.repo.receipts.size).toBe(1);
  expect(f.visit.status).toBe('syncing');
  await f.repo.recoverInterrupted(1000);
  await f.worker.run();
  expect(f.visit.status).toBe('synced');
  expect(f.repo.receipts.size).toBe(1);
});

test('network drop during API delay preserves visit and records retry', async () => {
  const f=setup();
  // Use a connectivity callback that changes during the transport delay.
  let network=true;
  const droppingApi=new MockApi(f.repo, () => network, () => 'normal', async () => {network=false;});
  const worker=new SyncWorker(f.repo,droppingApi,()=>network,()=>{},()=>1000);
  await worker.run();
  expect(f.visit).toMatchObject({status:'failed',lastError:'Connection lost',retryCount:1});
  expect(f.repo.receipts.size).toBe(0);
});

test('manual retry can bypass backoff without erasing the attempt count', async () => {
  const f=setup();
  await f.worker.run();
  f.visit.nextRetryAt=1000;
  await f.worker.run();
  expect(f.visit).toMatchObject({status:'synced',retryCount:1});
});

test('backoff doubles and caps at one minute', () => {
  expect([1,2,3,4,5,6,20].map(retryDelay)).toEqual([2000,4000,8000,16000,32000,60000,60000]);
});

test('form validation and local calendar boundaries', () => {
  expect(()=>makeVisit('x',{shopName:'  ',outcome:'Shop closed',note:''},1000)).toThrow();
  const v=makeVisit('x',{shopName:' Shop ',outcome:'Shop closed',note:' note '},1000);
  expect(v).toMatchObject({shopName:'Shop',note:'note',status:'pending'});
  const [start,end]=localDayBounds(new Date(2026,11,18,14));
  expect(new Date(start).getHours()).toBe(0);
  expect(new Date(end).getDate()).toBe(19);
});

test('forced server failure advances backoff; restoring the service allows a due retry', async () => {
  const f = setup();
  let mode: 'fail' | 'normal' = 'fail';
  let time = 1000;
  const api = new MockApi(f.repo, () => true, () => mode, async () => {});
  const worker = new SyncWorker(f.repo, api, () => true, () => {}, () => time);
  await worker.run();
  expect(f.visit).toMatchObject({status:'failed', retryCount:1, nextRetryAt:3000, lastError:'Mock server unavailable'});
  time = 3000;
  await worker.run();
  expect(f.visit).toMatchObject({status:'failed', retryCount:2, nextRetryAt:7000});
  mode = 'normal';
  time = 6999;
  await worker.run();
  expect(f.visit.status).toBe('failed');
  time = 7000;
  await worker.run();
  expect(f.visit.status).toBe('synced');
  expect(f.repo.receipts.size).toBe(1);
});
