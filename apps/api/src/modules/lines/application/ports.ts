export interface VariantMatch {
  id: string;
  routeId: string;
  directionId: 0 | 1;
  longName: string | null;
  headsign: string | null;
}

export interface LineRepository {
  search(query: string, limit: number): Promise<VariantMatch[]>;
}

export const LINE_REPOSITORY = Symbol('LINE_REPOSITORY');
