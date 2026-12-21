import { z } from 'zod';

import { operatingDaySchema } from './fields.js';

export const variantScheduleQuerySchema = z.object({ day: operatingDaySchema });

export const variantScheduleSchema = z.object({
  stops: z.array(
    z.object({
      stopId: z.string(),
      name: z.string(),
      arrivalOffsetSecs: z.number().int().nonnegative(),
    }),
  ),
  bands: z.array(
    z.object({
      startSecs: z.number().int().nonnegative(),
      endSecs: z.number().int().nonnegative(),
      headwaySecs: z.number().int().positive(),
    }),
  ),
});

export type VariantScheduleQuery = z.output<typeof variantScheduleQuerySchema>;
export type VariantSchedule = z.output<typeof variantScheduleSchema>;
