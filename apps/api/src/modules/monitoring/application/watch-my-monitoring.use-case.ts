import type { MyMonitoringRequest } from '@transcendence/schemas';
import {
  catchError,
  defer,
  distinctUntilChanged,
  EMPTY,
  exhaustMap,
  finalize,
  type Observable,
  ReplaySubject,
  share,
  takeUntil,
} from 'rxjs';

import type { ListMyMonitoring } from './list-my-monitoring.use-case';

export class WatchMyMonitoring {
  private readonly feeds = new Map<string, Observable<MyMonitoringRequest[]>>();
  private readonly closed = new ReplaySubject<void>(1);

  /**
   * Receives the listing it repeats, the ticks that start each reading, the first one at once, and what to do with a listing that fails.
   */
  constructor(
    private readonly list: Pick<ListMyMonitoring, 'execute'>,
    private readonly ticks: Observable<unknown>,
    private readonly onError: (error: unknown) => void,
  ) {}

  /**
   * Emits the person's requests at once and again whenever they change; everyone watching the same person shares one read of the database, which stops when the last one leaves.
   */
  execute(userId: string): Observable<MyMonitoringRequest[]> {
    let feed = this.feeds.get(userId);
    if (!feed) {
      feed = this.poll(userId);
      this.feeds.set(userId, feed);
    }
    return feed.pipe(takeUntil(this.closed));
  }

  /**
   * Ends every open stream, so the API can shut down without waiting for the browsers to leave.
   */
  onModuleDestroy(): void {
    this.closed.next();
  }

  /**
   * Repeats the listing on every tick without overlapping reads, skipping equal answers; a failed read is reported and the next one tries again.
   */
  private poll(userId: string): Observable<MyMonitoringRequest[]> {
    return this.ticks.pipe(
      exhaustMap(() =>
        defer(() => this.list.execute(userId)).pipe(
          catchError((error: unknown) => {
            this.onError(error);
            return EMPTY;
          }),
        ),
      ),
      distinctUntilChanged((a, b) => JSON.stringify(a) === JSON.stringify(b)),
      finalize(() => this.feeds.delete(userId)),
      share({ connector: () => new ReplaySubject<MyMonitoringRequest[]>(1) }),
    );
  }
}
