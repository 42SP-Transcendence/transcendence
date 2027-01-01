import type { PrismaClient } from '@transcendence/database';

import type { LineVariantRepository, SavedVariants } from '../application/ports';
import { type FoundLine, planVariants, type Variant } from '../domain/variant-plan';

const BUS_ROUTE_TYPE = 3;

/**
 * Converts a variant into the columns of line_variants.
 */
function toColumns(variant: Variant) {
  return {
    routeId: variant.routeId,
    directionId: variant.directionId,
    olhoVivoCl: variant.sourceId,
    lt: variant.sign,
    tl: variant.type,
    terminalMain: variant.terminalMain,
    terminalSecondary: variant.terminalSecondary,
  };
}

export class PrismaLineVariantRepository implements LineVariantRepository {
  /**
   * Receives the shared Prisma client.
   */
  constructor(private readonly prisma: PrismaClient) {}

  /**
   * Lists the bus routes of the imported GTFS, leaving out metro and trains.
   */
  async busRouteIds(): Promise<string[]> {
    const routes = await this.prisma.route.findMany({
      where: { routeType: BUS_ROUTE_TYPE },
      select: { routeId: true },
      orderBy: { routeId: 'asc' },
    });
    return routes.map((route) => route.routeId);
  }

  /**
   * Saves the lines in one transaction without deleting any variant; source ids being changed turn negative first, so two variants can swap them without breaking the unique key.
   */
  async save(lines: FoundLine[], seenAt: Date): Promise<SavedVariants> {
    return this.prisma.$transaction(
      async (tx) => {
        const rows = await tx.lineVariant.findMany();
        const plan = planVariants(
          lines,
          rows.map(({ olhoVivoCl, lt: sign, tl: type, ...row }) => ({
            ...row,
            sourceId: olhoVivoCl,
            sign,
            type,
          })),
        );
        await tx.lineVariant.updateMany({
          where: { id: { in: plan.update.map((variant) => variant.id) } },
          data: { olhoVivoCl: { multiply: -1 } },
        });
        for (const variant of plan.update) {
          await tx.lineVariant.update({
            where: { id: variant.id },
            data: { ...toColumns(variant), lastSeenAt: seenAt },
          });
        }
        await tx.lineVariant.updateMany({
          where: { id: { in: plan.unchanged.map((variant) => variant.id) } },
          data: { lastSeenAt: seenAt },
        });
        await tx.lineVariant.createMany({
          data: plan.create.map((variant) => ({ ...toColumns(variant), lastSeenAt: seenAt })),
        });
        return {
          created: plan.create.length,
          updated: plan.update.length,
          unchanged: plan.unchanged.length,
          conflicts: plan.conflicts,
        };
      },
      { maxWait: 15_000, timeout: 120_000 },
    );
  }
}
