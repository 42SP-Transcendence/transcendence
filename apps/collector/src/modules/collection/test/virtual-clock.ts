export class VirtualClock {
  time = 0;
  private timers: { due: number; resolve: () => void }[] = [];

  readonly now = (): number => this.time;

  readonly sleep = (ms: number): Promise<void> =>
    new Promise((resolve) => this.timers.push({ due: this.time + ms, resolve }));

  async advanceTo(target: number): Promise<void> {
    for (;;) {
      await new Promise((resolve) => setImmediate(resolve));
      this.timers.sort((a, b) => a.due - b.due);
      const next = this.timers[0];
      if (!next || next.due > target) {
        break;
      }
      this.timers.shift();
      this.time = next.due;
      next.resolve();
    }
    this.time = target;
  }
}
