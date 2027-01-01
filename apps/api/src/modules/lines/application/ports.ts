import type { VariantSchedule } from '@transcendence/schemas';

export interface VariantMatch {
  id: string;
  routeId: string;
  directionId: 0 | 1;
  longName: string | null;
  headsign: string | null;
}

export interface LineRepository {
  search(query: string, limit: number): Promise<VariantMatch[]>;
  schedule(variantId: string, day: string): Promise<VariantSchedule | null>;
}

export const LINE_REPOSITORY = Symbol('LINE_REPOSITORY');
