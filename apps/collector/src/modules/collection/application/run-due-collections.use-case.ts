import type { CollectionOutcome } from '@transcendence/core';

import { classifyPositions } from '../domain/attempt-outcome';
import type { AttemptRecord, CollectionJobs, DueCollection } from './collection-jobs';
import {
  type CityPositions,
  type PositionsSnapshot,
  type TransitDataSource,
  TransitDataSourceError,
} from './transit-data-source';

const MAX_CITY_CLAIM = 500;
const RECORDS_AT_ONCE = 5;

export type TickReport = {
  finished: number;
  polled: { jobId: string; outcome: CollectionOutcome }[];
};

export class RunDueCollections {
  private inFlight = 0;
  private cityRunning = false;

  /**
   * Receives the job queue, the transit data source and the clock used to time each request.
   */
  constructor(
    private readonly jobs: CollectionJobs,
    private readonly source: TransitDataSource,
    private readonly clock: () => Date = () => new Date(),
    private readonly maxInFlight = 25,
    private readonly cityThreshold = 60,
  ) {}

  /**
   * Closes the collections whose day ended, then polls the due ones, never holding more than maxInFlight across overlapping ticks.
   */
  async execute(now: Date): Promise<TickReport> {
    const finished = await this.jobs.finishExpired(now);
    if (this.cityRunning) {
      return { finished, polled: [] };
    }
    const { active, due: waiting } = await this.jobs.workload(now);
    if (active > this.cityThreshold && waiting > 0) {
      const polled = await this.pollCity(now);
      if (polled) {
        return { finished, polled };
      }
    }
    return { finished, polled: await this.pollLines(now) };
  }

  private async pollCity(now: Date): Promise<TickReport['polled'] | null> {
    this.cityRunning = true;
    try {
      const requestedAt = this.clock();
      let city: CityPositions;
      try {
        city = await this.source.cityPositions();
      } catch {
        return null;
      }
      const due = await this.jobs.claimDue(now, MAX_CITY_CLAIM);
      const polled: TickReport['polled'] = [];
      for (let start = 0; start < due.length; start += RECORDS_AT_ONCE) {
        polled.push(
          ...(await Promise.all(
            due.slice(start, start + RECORDS_AT_ONCE).map(async (job) => ({
              jobId: job.jobId,
              outcome: await this.record(job, requestedAt, async () => city(job.sourceId)),
            })),
          )),
        );
      }
      return polled;
    } finally {
      this.cityRunning = false;
    }
  }

  private async pollLines(now: Date): Promise<TickReport['polled']> {
    const free = this.maxInFlight - this.inFlight;
    if (free <= 0) {
      return [];
    }
    const due = await this.jobs.claimDue(now, free);
    this.inFlight += due.length;
    return Promise.all(
      due.map(async (job) => {
        try {
          const requestedAt = this.clock();
          const outcome = await this.record(job, requestedAt, () =>
            this.source.positions(job.sourceId),
          );
          return { jobId: job.jobId, outcome };
        } finally {
          this.inFlight -= 1;
        }
      }),
    );
  }

  /**
   * Queries one collection, classifies the answer and records the attempt, failures included.
   */
  private async record(
    job: DueCollection,
    requestedAt: Date,
    query: () => Promise<PositionsSnapshot>,
  ): Promise<CollectionOutcome> {
    let record: AttemptRecord;
    try {
      const snapshot = await query();
      record = {
        jobId: job.jobId,
        requestedAt,
        outcome: classifyPositions(
          snapshot.vehicles.map((vehicle) => vehicle.observedAt),
          requestedAt,
        ),
        httpStatus: 200,
        latencyMs: snapshot.latencyMs,
        referenceClock: snapshot.referenceClock,
        raw: snapshot.raw,
        positions: snapshot.vehicles,
      };
    } catch (error) {
      const failure = error instanceof TransitDataSourceError ? error : null;
      record = {
        jobId: job.jobId,
        requestedAt,
        outcome: failure?.outcome ?? 'collector_failed',
        httpStatus: failure?.httpStatus,
        latencyMs: this.clock().getTime() - requestedAt.getTime(),
        positions: [],
      };
    }
    await this.jobs.recordAttempt(record);
    return record.outcome;
  }
}
