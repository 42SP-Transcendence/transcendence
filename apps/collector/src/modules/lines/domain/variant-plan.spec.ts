import { type FoundLine, planVariants, type StoredVariant, type Variant } from './variant-plan';

/**
 * Builds a variant of a route in a direction with the given source id.
 */
function variant(routeId: string, directionId: number, sourceId: number): Variant {
  return {
    routeId,
    directionId,
    sourceId,
    sign: routeId.split('-')[0] ?? routeId,
    type: 10,
    terminalMain: 'PÇA. RAMOS',
    terminalSecondary: 'TERM. LAPA',
  };
}

/**
 * Adds an id to a variant, as if it came from the database.
 */
function stored(id: string, value: Variant): StoredVariant {
  return { id, ...value };
}

/**
 * Groups variants of one route into a found line.
 */
function line(...variants: Variant[]): FoundLine {
  return { routeId: variants[0]?.routeId ?? '', variants };
}

describe('planVariants', () => {
  const a0 = variant('8000-10', 0, 1);
  const a1 = variant('8000-10', 1, 2);
  const b0 = variant('9000-10', 0, 3);

  it('creates new variants, then finds nothing to change when repeated', () => {
    expect(planVariants([line(a0, a1)], []).create).toEqual([a0, a1]);
    expect(planVariants([line(a0, a1)], [stored('a0', a0), stored('a1', a1)])).toEqual({
      create: [],
      update: [],
      unchanged: [stored('a0', a0), stored('a1', a1)],
      conflicts: [],
    });
  });

  it('keeps the id when the source id changes', () => {
    const changed = variant('8000-10', 0, 99);

    expect(planVariants([line(changed)], [stored('a0', a0)]).update).toEqual([
      stored('a0', changed),
    ]);
  });

  it('lets two lines swap source ids when both were found', () => {
    const plan = planVariants(
      [line(variant('8000-10', 0, 3)), line(variant('9000-10', 0, 1))],
      [stored('a0', a0), stored('b0', b0)],
    );

    expect(plan.update.map(({ id, sourceId }) => [id, sourceId])).toEqual([
      ['a0', 3],
      ['b0', 1],
    ]);
    expect(plan.conflicts).toEqual([]);
  });

  it('leaves a whole line out when its new source id belongs to a line that was not found', () => {
    const plan = planVariants(
      [line(variant('8000-10', 0, 3), variant('8000-10', 1, 50))],
      [stored('a0', a0), stored('a1', a1), stored('b0', b0)],
    );

    expect(plan).toEqual({
      create: [],
      update: [],
      unchanged: [],
      conflicts: [{ routeId: '8000-10', reason: 'source id 3 already belongs to 9000-10|0' }],
    });
  });

  it('also leaves out the lines that depended on one left out', () => {
    const plan = planVariants(
      [line(variant('7000-10', 0, 1)), line(variant('8000-10', 0, 3))],
      [stored('a0', a0), stored('b0', b0)],
    );

    expect(plan.conflicts.map((conflict) => conflict.routeId)).toEqual(['8000-10', '7000-10']);
    expect([...plan.create, ...plan.update]).toEqual([]);
  });

  it('refuses two variants for the same direction', () => {
    expect(planVariants([line(a0, variant('8000-10', 0, 7))], []).conflicts).toEqual([
      { routeId: '8000-10', reason: 'more than one variant for direction 0' },
    ]);
  });
});
