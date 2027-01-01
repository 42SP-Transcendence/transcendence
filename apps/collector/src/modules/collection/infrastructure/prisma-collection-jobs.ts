import { OperatingDay } from '@transcendence/core';
import {
  COLLECTION_CHANGED_CHANNEL,
  type Prisma,
  type PrismaClient,
} from '@transcendence/database';

import type {
  AttemptRecord,
  CollectionJobs,
  DueCollection,
  NewCollection,
  ScheduledCollection,
  Workload,
} from '../application/collection-jobs';
import { freezeSchedule, type TripStop, type VariantTrip } from '../domain/frozen-schedule';

type ClaimedJob = DueCollection & {
  starting: boolean;
  routeId: string;
  directionId: number;
  operatingDay: string;
};

type SnapshotTrip = Omit<VariantTrip, 'stops'> & {
  routeId: string;
  directionId: number;
  stops: (Omit<TripStop, 'stopId'> & { stopId: string })[];
};

type ScheduleSnapshot = { feedId: number | null; trips: SnapshotTrip[] };

/**
 * Converts an operating day into the UTC-midnight Date that Prisma writes to a DATE column.
 */
function asDateColumn(day: OperatingDay): Date {
  return new Date(`${day.toString()}T00:00:00Z`);
}

/**
 * Tells whether Prisma refused a write because of a unique constraint.
 */
function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002';
}

/**
 * Keeps the raw answer as JSON when it parses, or as text otherwise, so evidence is never lost.
 */
function rawJson(raw: string | undefined): Prisma.InputJsonValue | undefined {
  if (raw === undefined) {
    return undefined;
  }
  try {
    return JSON.parse(raw) as Prisma.InputJsonValue;
  } catch {
    return { text: raw };
  }
}

export class PrismaCollectionJobs implements CollectionJobs {
  /**
   * Receives the shared Prisma client.
   */
  constructor(private readonly prisma: PrismaClient) {}

  /**
   * Creates the job of a line direction and day, or returns the existing one; the unique key settles concurrent requests.
   */
  async schedule(collection: NewCollection): Promise<ScheduledCollection> {
    const key = {
      lineVariantId: collection.lineVariantId,
      operatingDay: asDateColumn(collection.operatingDay),
    };
    try {
      const job = await this.prisma.collectionJob.create({
        data: { ...key, intervalSecs: collection.intervalSecs, nextPollAt: collection.firstPollAt },
        select: { id: true },
      });
      return { jobId: job.id, created: true };
    } catch (error) {
      if (!isUniqueViolation(error)) {
        throw error;
      }
      const job = await this.prisma.collectionJob.findUniqueOrThrow({
        where: { lineVariantId_operatingDay: key },
        select: { id: true },
      });
      return { jobId: job.id, created: false };
    }
  }

  /**
   * Marks as done every open job whose São Paulo day has ended.
   */
  async finishExpired(now: Date): Promise<number> {
    return this.prisma.$executeRaw`
      WITH finished AS (
        UPDATE collection_jobs
        SET status = 'done', finished_at = ${now}
        WHERE status IN ('pending', 'running')
          AND ((operating_day + 1)::timestamp AT TIME ZONE 'America/Sao_Paulo') <= ${now}
        RETURNING id
      )
      SELECT pg_notify(${COLLECTION_CHANGED_CHANNEL}, id::text) FROM finished`;
  }

  async workload(now: Date): Promise<Workload> {
    const [counts] = await this.prisma.$queryRaw<Workload[]>`
      SELECT
        count(*) FILTER (WHERE status = 'running' OR next_poll_at <= ${now})::int AS active,
        count(*) FILTER (WHERE next_poll_at <= ${now})::int AS due
      FROM collection_jobs
      WHERE status IN ('pending', 'running')`;
    return counts ?? { active: 0, due: 0 };
  }

  /**
   * Reserves the due jobs with SKIP LOCKED and pushes their next poll one interval ahead, so no two collectors take the same job; a job claimed for the first time gets its schedule frozen in the same transaction.
   */
  async claimDue(now: Date, limit: number): Promise<DueCollection[]> {
    return this.prisma.$transaction(async (tx) => {
      const claimed = await tx.$queryRaw<ClaimedJob[]>`
        WITH due AS (
          SELECT id, started_at FROM collection_jobs
          WHERE status IN ('pending', 'running') AND next_poll_at <= ${now}
          ORDER BY next_poll_at
          LIMIT ${limit}
          FOR UPDATE SKIP LOCKED
        ), claimed AS (
          UPDATE collection_jobs AS job
          SET status = 'running',
              started_at = COALESCE(job.started_at, ${now}),
              next_poll_at = ${now}::timestamptz + make_interval(secs => job.interval_secs)
          FROM due
          WHERE job.id = due.id
          RETURNING job.id, job.line_variant_id, job.operating_day, due.started_at IS NULL AS starting
        )
        SELECT claimed.id AS "jobId", variant.olho_vivo_cl AS "sourceId", claimed.starting,
               variant.route_id AS "routeId", variant.direction_id AS "directionId",
               to_char(claimed.operating_day, 'YYYY-MM-DD') AS "operatingDay"
        FROM claimed
        JOIN line_variants AS variant ON variant.id = claimed.line_variant_id`;
      const starting = claimed.filter((job) => job.starting);
      if (starting.length > 0) {
        await this.freeze(tx, starting);
        for (const { jobId } of starting) {
          await this.notifyChange(tx, jobId);
        }
      }
      return claimed.map(({ jobId, sourceId }) => ({ jobId, sourceId }));
    });
  }

  private async notifyChange(tx: Prisma.TransactionClient, jobId: string): Promise<void> {
    await tx.$executeRaw`SELECT pg_notify(${COLLECTION_CHANGED_CHANNEL}, ${jobId})`;
  }

  /**
   * Copies the current feed id and each starting job's bands and stop offsets, read in one statement so a concurrent GTFS import is seen whole or not at all.
   */
  private async freeze(tx: Prisma.TransactionClient, jobs: ClaimedJob[]): Promise<void> {
    const [snapshot] = await tx.$queryRaw<ScheduleSnapshot[]>`
      SELECT
        (SELECT id FROM gtfs_feeds ORDER BY imported_at DESC, id DESC LIMIT 1) AS "feedId",
        COALESCE((
          SELECT json_agg(json_build_object(
            'routeId', trip.route_id,
            'directionId', trip.direction_id,
            'tripId', trip.trip_id,
            'calendar', json_build_object(
              'monday', calendar.monday, 'tuesday', calendar.tuesday,
              'wednesday', calendar.wednesday, 'thursday', calendar.thursday,
              'friday', calendar.friday, 'saturday', calendar.saturday, 'sunday', calendar.sunday,
              'startDate', to_char(calendar.start_date, 'YYYY-MM-DD'),
              'endDate', to_char(calendar.end_date, 'YYYY-MM-DD')),
            'frequencies', COALESCE((
              SELECT json_agg(json_build_object(
                'startSecs', frequency.start_secs,
                'endSecs', frequency.end_secs,
                'headwaySecs', frequency.headway_secs))
              FROM frequencies AS frequency
              WHERE frequency.trip_id = trip.trip_id), '[]'::json),
            'stops', COALESCE((
              SELECT json_agg(json_build_object(
                'stopSequence', stop_time.stop_sequence,
                'stopId', stop_time.stop_id::text,
                'arrivalOffsetSecs', stop_time.arrival_offset_secs,
                'lat', stop.lat,
                'lon', stop.lon))
              FROM stop_times AS stop_time
              JOIN stops AS stop ON stop.stop_id = stop_time.stop_id
              WHERE stop_time.trip_id = trip.trip_id), '[]'::json)))
          FROM trips AS trip
          JOIN calendars AS calendar ON calendar.service_id = trip.service_id
          WHERE (trip.route_id, trip.direction_id) IN (
            SELECT * FROM unnest(${jobs.map((job) => job.routeId)}::text[], ${jobs.map((job) => job.directionId)}::smallint[]))
        ), '[]'::json) AS trips`;
    const feedId = snapshot?.feedId ?? null;
    const trips = snapshot?.trips ?? [];
    const bands: Prisma.ScheduledBandCreateManyInput[] = [];
    const stopOffsets: Prisma.ScheduledStopOffsetCreateManyInput[] = [];
    for (const job of jobs) {
      const frozen = freezeSchedule(
        OperatingDay.parse(job.operatingDay),
        trips
          .filter((trip) => trip.routeId === job.routeId && trip.directionId === job.directionId)
          .map((trip) => ({
            ...trip,
            stops: trip.stops.map((stop) => ({ ...stop, stopId: BigInt(stop.stopId) })),
          })),
      );
      bands.push(...frozen.bands.map((band) => ({ jobId: job.jobId, ...band })));
      stopOffsets.push(...frozen.stopOffsets.map((stop) => ({ jobId: job.jobId, ...stop })));
    }
    if (feedId !== null) {
      await tx.collectionJob.updateMany({
        where: { id: { in: jobs.map((job) => job.jobId) } },
        data: { gtfsFeedId: feedId },
      });
    }
    if (bands.length > 0) {
      await tx.scheduledBand.createMany({ data: bands });
    }
    if (stopOffsets.length > 0) {
      await tx.scheduledStopOffset.createMany({ data: stopOffsets });
    }
  }

  /**
   * Stores the attempt and its positions in one transaction. Any missing daily partition is created before it, because creating one waits for every transaction that already wrote an attempt and two of them would deadlock.
   */
  async recordAttempt(attempt: AttemptRecord): Promise<void> {
    const days = new Set(
      attempt.positions.map((position) => OperatingDay.containing(position.observedAt).toString()),
    );
    for (const day of days) {
      await this.prisma.$queryRaw`SELECT ensure_vehicle_positions_partition(${day}::date)`;
    }
    await this.prisma.$transaction(async (tx) => {
      const { id } = await tx.collectionAttempt.create({
        data: {
          jobId: attempt.jobId,
          requestedAt: attempt.requestedAt,
          outcome: attempt.outcome,
          httpStatus: attempt.httpStatus ?? null,
          latencyMs: attempt.latencyMs,
          referenceHr: attempt.referenceClock ?? null,
          vehicleCount: attempt.positions.length,
          rawResponse: rawJson(attempt.raw),
        },
        select: { id: true },
      });
      await this.notifyChange(tx, attempt.jobId);
      if (attempt.positions.length === 0) {
        return;
      }
      await tx.vehiclePosition.createMany({
        data: attempt.positions.map((position) => ({
          jobId: attempt.jobId,
          attemptId: id,
          vehiclePrefix: position.vehiclePrefix,
          observedAt: position.observedAt,
          lat: position.lat,
          lon: position.lon,
          accessible: position.accessible,
        })),
        skipDuplicates: true,
      });
    });
  }
}
