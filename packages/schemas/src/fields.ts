import { z } from 'zod';

/**
 * Builds the error map that tells a missing field apart from an invalid one.
 */
export function requiredOr(required: string, invalid: string): z.core.$ZodErrorMap {
  return (issue) => (issue.input === undefined ? required : invalid);
}

export const lineVariantIdSchema = z
  .string({ error: requiredOr('line_variant_required', 'line_variant_invalid') })
  .pipe(z.uuid({ error: 'line_variant_invalid' }));

export const operatingDaySchema = z
  .string({ error: requiredOr('operating_day_required', 'operating_day_invalid') })
  .regex(/^2\d{3}-/, { abort: true, error: 'operating_day_invalid' })
  .pipe(z.iso.date({ error: 'operating_day_invalid' }));
