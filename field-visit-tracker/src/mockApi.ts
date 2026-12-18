import type { ReceiptStore, Visit, VisitApi } from './visit';

export type DemoMode = 'normal' | 'fail' | 'offline';

export class MockApi implements VisitApi {
  constructor(
    private readonly receipts: ReceiptStore,
    private readonly online: () => boolean,
    private readonly mode: () => DemoMode,
    private readonly delay = () => new Promise<void>(resolve => setTimeout(resolve, 650)),
  ) {}

  async send(visit: Visit): Promise<void> {
    if (!this.online() || this.mode() === 'offline') throw new Error('Connection lost');
    await this.delay();
    if (!this.online() || this.mode() === 'offline') throw new Error('Connection lost');
    if (this.mode() === 'fail') throw new Error('Mock server unavailable');
    // Every new visit fails once, then recovers; no random behavior.
    if (visit.retryCount === 0) throw new Error('Simulated first-attempt failure');
    await this.receipts.accept(visit);
  }
}
