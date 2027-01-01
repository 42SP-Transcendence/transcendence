import type { MyMonitoringRequest } from '@transcendence/schemas';
import {
  catchError,
  defer,
  distinctUntilChanged,
  EMPTY,
  exhaustMap,
  expand,
  filter,
  finalize,
  merge,
  mergeMap,
  type Observable,
  of,
  ReplaySubject,
  retry,
  share,
  takeUntil,
  tap,
  timer,
} from 'rxjs';

import type { ListMyMonitoring } from './list-my-monitoring.use-case';
import type { MonitoringRepository } from './ports';

const RETRY_MS = 5_000;

export class WatchMyMonitoring {
  private readonly feeds = new Map<string, Observable<MyMonitoringRequest[]>>();
  private readonly closed = new ReplaySubject<void>(1);
  private readonly affected: Observable<string[] | null>;

  /**
   * Receives the listing it repeats, who follows a collection, the changed collection ids (null when any may have changed), what to do with a failure and the pause before reading again after one.
   */
  constructor(
    private readonly list: Pick<ListMyMonitoring, 'execute'>,
    monitoring: Pick<MonitoringRepository, 'listFollowers'>,
    changes: Observable<string | null>,
    private readonly onError: (error: unknown) => void,
    private readonly retryMs = RETRY_MS,
  ) {
    this.affected = changes.pipe(
      mergeMap((jobId) =>
        jobId === null
          ? of(null)
          : defer(() => monitoring.listFollowers(jobId, [...this.feeds.keys()])).pipe(
              catchError((error: unknown) => {
                this.onError(error);
                return of(null);
              }),
            ),
      ),
      share(),
    );
  }

  /**
   * Emits the person's requests at once and again whenever they change; everyone watching the same person shares one read of the database, which stops when the last one leaves.
   */
  execute(userId: string): Observable<MyMonitoringRequest[]> {
    let feed = this.feeds.get(userId);
    if (!feed) {
      feed = this.follow(userId);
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
   * Lists at once and after each change that affects the person, without overlapping reads: a change during a read causes one more read. Equal answers are skipped and a failed read is reported and tried again.
   */
  private follow(userId: string): Observable<MyMonitoringRequest[]> {
    let stale = false;
    const read = defer(() => {
      stale = false;
      return this.list.execute(userId);
    }).pipe(
      retry({
        delay: (error: unknown) => {
          this.onError(error);
          return timer(this.retryMs);
        },
      }),
    );
    return merge(
      this.affected.pipe(filter((userIds) => userIds === null || userIds.includes(userId))),
      of(null),
    ).pipe(
      tap(() => (stale = true)),
      exhaustMap(() => read.pipe(expand(() => (stale ? read : EMPTY)))),
      distinctUntilChanged((a, b) => JSON.stringify(a) === JSON.stringify(b)),
      finalize(() => this.feeds.delete(userId)),
      share({ connector: () => new ReplaySubject<MyMonitoringRequest[]>(1) }),
    );
  }
}
