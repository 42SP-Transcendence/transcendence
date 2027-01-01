import type { FoundLine, LineFailure } from '../domain/variant-plan';

export type SavedVariants = {
  created: number;
  updated: number;
  unchanged: number;
  conflicts: LineFailure[];
};

export interface LineVariantRepository {
  busRouteIds(): Promise<string[]>;
  save(lines: FoundLine[], seenAt: Date): Promise<SavedVariants>;
}

export const LINE_VARIANT_REPOSITORY = Symbol('LINE_VARIANT_REPOSITORY');
