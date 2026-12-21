import type { MyMonitoringRequest } from '@transcendence/schemas';
import { startWith, Subject } from 'rxjs';

import { WatchMyMonitoring } from './watch-my-monitoring.use-case';

/**
 * Builds a listing with one request in the given status.
 */
function listing(status: MyMonitoringRequest['status']): MyMonitoringRequest[] {
  return [
    {
      id: 'request-1',
      operatingDay: '2026-12-01',
      status,
      routeId: '8000-10',
      directionId: 0,
      headsign: 'Lapa',
      createdAt: '2026-12-01T15:00:00.000Z',
      lastAttempt: null,
    },
  ];
}

describe('WatchMyMonitoring', () => {
  let answers: Map<string, MyMonitoringRequest[]>;
  let reads: string[];
  let errors: unknown[];
  let failing: boolean;
  let watch: WatchMyMonitoring;
  let ticks: Subject<null>;

  beforeEach(() => {
    ticks = new Subject();
    answers = new Map([['ana', listing('pending')]]);
    reads = [];
    errors = [];
    failing = false;
    const list = {
      execute: (userId: string) => {
        reads.push(userId);
        return failing
          ? Promise.reject(new Error('database down'))
          : Promise.resolve(answers.get(userId) ?? []);
      },
    };
    watch = new WatchMyMonitoring(list, ticks.pipe(startWith(null)), (error) => errors.push(error));
  });

  afterEach(() => {
    watch.onModuleDestroy();
  });

  /**
   * Lets the reading in progress finish.
   */
  function settle() {
    return new Promise((resolve) => setImmediate(resolve));
  }

  /**
   * Starts the next reading and lets it finish.
   */
  function tick() {
    ticks.next(null);
    return settle();
  }

  /**
   * Watches a person and returns the statuses received so far and the subscription.
   */
  function follow(userId: string) {
    const received: (string | undefined)[] = [];
    const subscription = watch
      .execute(userId)
      .subscribe((requests) => received.push(requests[0]?.status));
    return { received, subscription };
  }

  it('sends the list at once and again only when it changes', async () => {
    const { received } = follow('ana');
    await settle();
    await tick();
    await tick();
    expect(received).toEqual(['pending']);

    answers.set('ana', listing('running'));
    await tick();

    expect(received).toEqual(['pending', 'running']);
  });

  it('shares one read between two tabs, giving the late one the current list', async () => {
    const first = follow('ana');
    await settle();
    const second = follow('ana');
    answers.set('ana', listing('running'));
    await tick();

    expect(first.received).toEqual(['pending', 'running']);
    expect(second.received).toEqual(['pending', 'running']);
    expect(reads).toEqual(['ana', 'ana']);
  });

  it('keeps each person apart', async () => {
    follow('ana');
    const bia = follow('bia');
    await settle();

    expect(bia.received).toEqual([undefined]);
    expect(reads).toEqual(['ana', 'bia']);
  });

  it('stops reading when the last tab leaves and starts afresh for a new one', async () => {
    const { subscription } = follow('ana');
    await settle();
    subscription.unsubscribe();
    await tick();
    expect(reads).toEqual(['ana']);

    answers.set('ana', listing('done'));
    const { received } = follow('ana');
    await settle();

    expect(received).toEqual(['done']);
  });

  it('reports a failed read and goes on', async () => {
    failing = true;
    const { received } = follow('ana');
    await settle();
    expect(errors).toEqual([new Error('database down')]);

    failing = false;
    await tick();

    expect(received).toEqual(['pending']);
  });

  it('completes the open streams when the API shuts down', async () => {
    let completed = false;
    watch.execute('ana').subscribe({ complete: () => (completed = true) });
    await settle();

    watch.onModuleDestroy();

    expect(completed).toBe(true);
    expect(ticks.observed).toBe(false);
  });
});
