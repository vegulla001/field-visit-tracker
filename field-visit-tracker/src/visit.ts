export const outcomes = [
  'Order placed',
  'Follow-up required',
  'Not interested',
  'Shop closed',
] as const;

export type Outcome = typeof outcomes[number];
export type SyncStatus = 'pending' | 'syncing' | 'failed' | 'synced';
export type VisitInput = { shopName: string; outcome: Outcome; note: string };
export type Visit = VisitInput & {
  id: string;
  createdAt: number;
  status: SyncStatus;
  retryCount: number;
  nextRetryAt: number;
  syncedAt: number | null;
  lastError: string | null;
};

export function localDayBounds(now = new Date()): [number, number] {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return [start.getTime(), end.getTime()];
}

export function makeVisit(id: string, input: VisitInput, now: number): Visit {
  const shopName = input.shopName.trim();
  if (!shopName || shopName.length > 100) throw new Error('Enter a shop name (1–100 characters).');
  if (!outcomes.includes(input.outcome)) throw new Error('Select an outcome.');
  if (input.note.length > 500) throw new Error('Notes must be 500 characters or fewer.');
  return {
    id, shopName, outcome: input.outcome, note: input.note.trim(), createdAt: now,
    status: 'pending', retryCount: 0, nextRetryAt: now, syncedAt: null, lastError: null,
  };
}

export interface QueueRepository {
  due(now: number): Promise<Visit[]>;
  claim(id: string, now: number): Promise<boolean>;
  markSynced(id: string, now: number): Promise<void>;
  markFailed(id: string, retryCount: number, nextRetryAt: number, error: string): Promise<void>;
  recoverInterrupted(now: number): Promise<void>;
}

export interface VisitApi {
  send(visit: Visit): Promise<void>;
}

export interface ReceiptStore {
  accept(visit: Visit): Promise<void>;
}
