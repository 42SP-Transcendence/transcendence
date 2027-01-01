import type { PrismaClient } from '@transcendence/database';
import type { VariantSchedule } from '@transcendence/schemas';

import type { LineRepository, VariantMatch } from '../application/ports';

type Row = {
  id: string;
  route_id: string;
  direction_id: number;
  long_name: string | null;
  headsign: string | null;
};

type ChosenTrip = { trip_id: string; runs: boolean };

/**
 * Escapes the LIKE wildcards of a query so that it matches only as typed.
 */
function literal(query: string): string {
  return query.replace(/[\\%_]/g, (character) => `\\${character}`);
}

export class PrismaLineRepository implements LineRepository {
  /**
   * Receives the shared Prisma client.
   */
  constructor(private readonly prisma: PrismaClient) {}

  /**
   * Matches the line code by its start and the GTFS name and Olho Vivo terminals anywhere, ignoring case, keeping only directions with a GTFS trip and naming each by the headsign of the first one.
   */
  async search(query: string, limit: number): Promise<VariantMatch[]> {
    const pattern = literal(query);
    const rows = await this.prisma.$queryRaw<Row[]>`
      SELECT lv.id::text AS id, lv.route_id, lv.direction_id, r.long_name,
        (SELECT t.headsign FROM trips t
          WHERE t.route_id = lv.route_id AND t.direction_id = lv.direction_id
          ORDER BY t.trip_id LIMIT 1) AS headsign
      FROM line_variants lv
      LEFT JOIN routes r ON r.route_id = lv.route_id
      WHERE (lv.route_id ILIKE ${`${pattern}%`}
          OR r.long_name ILIKE ${`%${pattern}%`}
          OR lv.terminal_main ILIKE ${`%${pattern}%`}
          OR lv.terminal_secondary ILIKE ${`%${pattern}%`})
        AND EXISTS (SELECT 1 FROM trips t
          WHERE t.route_id = lv.route_id AND t.direction_id = lv.direction_id)
      ORDER BY lv.route_id, lv.direction_id
      LIMIT ${limit}`;
    return rows.map((row) => ({
      id: row.id,
      routeId: row.route_id,
      directionId: row.direction_id === 1 ? 1 : 0,
      longName: row.long_name,
      headsign: row.headsign,
    }));
  }

  /**
   * Reads the stops and the bands of the trip the collector would freeze for the day: the first by trip id among the direction's trips that run on it; when none runs, the stops come from the first trip and the bands are empty; null when the variant does not exist.
   */
  async schedule(variantId: string, day: string): Promise<VariantSchedule | null> {
    const variant = await this.prisma.lineVariant.findUnique({
      where: { id: variantId },
      select: { id: true },
    });
    if (!variant) {
      return null;
    }
    const [trip] = await this.prisma.$queryRaw<ChosenTrip[]>`
      SELECT t.trip_id,
        (c.start_date <= ${day}::date AND ${day}::date <= c.end_date AND
          CASE EXTRACT(DOW FROM ${day}::date)
            WHEN 0 THEN c.sunday WHEN 1 THEN c.monday WHEN 2 THEN c.tuesday
            WHEN 3 THEN c.wednesday WHEN 4 THEN c.thursday WHEN 5 THEN c.friday
            ELSE c.saturday END) AS runs
      FROM line_variants lv
      JOIN trips t ON t.route_id = lv.route_id AND t.direction_id = lv.direction_id
      JOIN calendars c ON c.service_id = t.service_id
      WHERE lv.id = ${variantId}::uuid
      ORDER BY runs DESC, t.trip_id
      LIMIT 1`;
    if (!trip) {
      return { stops: [], bands: [] };
    }
    const [stops, bands] = await Promise.all([
      this.prisma.stopTime.findMany({
        where: { tripId: trip.trip_id },
        orderBy: { stopSequence: 'asc' },
        select: { stopId: true, arrivalOffsetSecs: true, stop: { select: { name: true } } },
      }),
      trip.runs
        ? this.prisma.frequency.findMany({
            where: { tripId: trip.trip_id },
            orderBy: { startSecs: 'asc' },
            select: { startSecs: true, endSecs: true, headwaySecs: true },
          })
        : Promise.resolve([]),
    ]);
    return {
      stops: stops.map((stop) => ({
        stopId: stop.stopId.toString(),
        name: stop.stop.name,
        arrivalOffsetSecs: stop.arrivalOffsetSecs,
      })),
      bands,
    };
  }
}
