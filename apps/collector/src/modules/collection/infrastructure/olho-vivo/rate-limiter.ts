export type RateLimiterOptions = {
  perSecond: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
};

export class RateLimiter {
  private nextSlot = 0;
  private readonly spacingMs: number;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(options: RateLimiterOptions) {
    this.spacingMs = Math.ceil(1000 / options.perSecond);
    this.now = options.now ?? Date.now;
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  async acquire(): Promise<void> {
    const now = this.now();
    const slot = Math.max(now, this.nextSlot);
    this.nextSlot = slot + this.spacingMs;
    if (slot > now) {
      await this.sleep(slot - now);
    }
  }
}
