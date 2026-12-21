import type { PrismaClient } from '@transcendence/database';

import type { LineRepository, VariantMatch } from '../application/ports';

type Row = {
  id: string;
  route_id: string;
  direction_id: number;
  long_name: string | null;
  headsign: string | null;
};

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
   * Matches the line code by its start and the GTFS name and Olho Vivo terminals anywhere, ignoring case, naming each direction by the headsign of its first GTFS trip.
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
      WHERE lv.route_id ILIKE ${`${pattern}%`}
        OR r.long_name ILIKE ${`%${pattern}%`}
        OR lv.terminal_main ILIKE ${`%${pattern}%`}
        OR lv.terminal_secondary ILIKE ${`%${pattern}%`}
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
}
