import type { QueueRepository, VisitApi } from './visit';

export function retryDelay(attempt: number): number {
  return Math.min(60_000, 1000 * 2 ** Math.min(Math.max(1, attempt), 6));
}

/** One worker per app process. SQLite remains authoritative across process deaths. */
export class SyncWorker {
  private running: Promise<void> | null = null;

  constructor(
    private readonly repo: QueueRepository,
    private readonly api: VisitApi,
    private readonly canSync: () => boolean,
    private readonly onChange: () => void = () => {},
    private readonly now = Date.now,
  ) {}

  run(): Promise<void> {
    if (this.running) return this.running;
    const work = this.drain().finally(() => { this.running = null; });
    this.running = work;
    return work;
  }

  private async drain(): Promise<void> {
    if (!this.canSync()) return;
    for (const visit of await this.repo.due(this.now())) {
      if (!this.canSync()) return;
      // Atomic conditional update prevents claiming an already-processed row.
      if (!(await this.repo.claim(visit.id, this.now()))) continue;
      this.onChange();
      try {
        await this.api.send(visit);
      } catch (error) {
        const count = visit.retryCount + 1;
        await this.repo.markFailed(visit.id, count, this.now() + retryDelay(count),
          error instanceof Error ? error.message : 'Sync failed');
        this.onChange();
        continue;
      }
      // A successful server receipt precedes the local acknowledgement.
      // If this write fails, recovery replays the same idempotency key.
      await this.repo.markSynced(visit.id, this.now());
      this.onChange();
    }
  }
}
