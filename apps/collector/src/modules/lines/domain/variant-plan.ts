export type Variant = {
  routeId: string;
  directionId: number;
  sourceId: number;
  sign: string;
  type: number;
  terminalMain: string;
  terminalSecondary: string;
};

export type StoredVariant = Variant & { id: string };

export type FoundLine = { routeId: string; variants: Variant[] };

export type LineFailure = { routeId: string; reason: string };

export type VariantPlan = {
  create: Variant[];
  update: StoredVariant[];
  unchanged: StoredVariant[];
  conflicts: LineFailure[];
};

/**
 * Identifies a variant by its route and direction, which stay the same when SPTrans changes its code.
 */
function keyOf(variant: Variant): string {
  return `${variant.routeId}|${variant.directionId}`;
}

/**
 * Tells whether two variants hold the same data.
 */
function sameData(a: Variant, b: Variant): boolean {
  return (
    a.sourceId === b.sourceId &&
    a.sign === b.sign &&
    a.type === b.type &&
    a.terminalMain === b.terminalMain &&
    a.terminalSecondary === b.terminalSecondary
  );
}

/**
 * Finds the first line that cannot be saved: a repeated direction, or a source id that another variant would still hold.
 */
function firstConflict(lines: FoundLine[], stored: StoredVariant[]): LineFailure | undefined {
  const incoming = new Set<string>();
  for (const { routeId, variants } of lines) {
    for (const variant of variants) {
      const key = keyOf(variant);
      if (incoming.has(key)) {
        return { routeId, reason: `more than one variant for direction ${variant.directionId}` };
      }
      incoming.add(key);
    }
  }
  const owners = new Map(
    stored
      .filter((variant) => !incoming.has(keyOf(variant)))
      .map((variant) => [variant.sourceId, keyOf(variant)]),
  );
  for (const { routeId, variants } of lines) {
    for (const variant of variants) {
      const owner = owners.get(variant.sourceId);
      if (owner !== undefined) {
        return { routeId, reason: `source id ${variant.sourceId} already belongs to ${owner}` };
      }
      owners.set(variant.sourceId, keyOf(variant));
    }
  }
  return undefined;
}

/**
 * Compares the lines found with the stored variants, leaving out whole lines that conflict until the rest can be saved together.
 */
export function planVariants(found: FoundLine[], stored: StoredVariant[]): VariantPlan {
  const plan: VariantPlan = { create: [], update: [], unchanged: [], conflicts: [] };
  let lines = found;
  let conflict = firstConflict(lines, stored);
  while (conflict) {
    const { routeId } = conflict;
    plan.conflicts.push(conflict);
    lines = lines.filter((line) => line.routeId !== routeId);
    conflict = firstConflict(lines, stored);
  }
  const current = new Map(stored.map((variant) => [keyOf(variant), variant]));
  for (const variant of lines.flatMap((line) => line.variants)) {
    const existing = current.get(keyOf(variant));
    if (!existing) {
      plan.create.push(variant);
    } else if (sameData(existing, variant)) {
      plan.unchanged.push(existing);
    } else {
      plan.update.push({ ...variant, id: existing.id });
    }
  }
  return plan;
}
