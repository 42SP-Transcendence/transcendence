import { z } from 'zod';

import { operatingDaySchema } from './fields.js';

export const LINE_METRICS_MAX_DAYS = 31;

const DAY_MS = 86_400_000;

export const lineMetricsQuerySchema = z
  .object({ from: operatingDaySchema, to: operatingDaySchema })
  .superRefine(({ from, to }, context) => {
    const days = (Date.parse(to) - Date.parse(from)) / DAY_MS + 1;
    if (days < 1) {
      context.addIssue({ code: 'custom', path: ['to'], message: 'period_invalid' });
    } else if (days > LINE_METRICS_MAX_DAYS) {
      context.addIssue({ code: 'custom', path: ['to'], message: 'period_too_long' });
    }
  });

const count = z.number().int().nonnegative();

const lineMetricsDaySchema = z.object({
  day: z.string(),
  collected: z.boolean(),
  hours: z.array(z.object({ hour: count, vehicles: count })),
  bands: z.array(
    z.object({
      startSecs: count,
      endSecs: count,
      scheduledHeadwaySecs: count,
      expectedDepartures: count,
      estimatedDepartures: count.nullable(),
      maxGapSecs: count.nullable(),
      coverageRatio: z.number().min(0).max(1),
    }),
  ),
  gaps: z.array(
    z.object({
      start: z.iso.datetime(),
      end: z.iso.datetime(),
      cause: z.enum(['before_collection', 'sptrans', 'ours']),
    }),
  ),
});

export const lineMetricsSchema = z.object({
  variantId: z.uuid(),
  from: z.string(),
  to: z.string(),
  departureMethod: z.string(),
  days: z.array(lineMetricsDaySchema),
});

export type LineMetricsQuery = z.output<typeof lineMetricsQuerySchema>;
export type LineMetricsDay = z.output<typeof lineMetricsDaySchema>;
export type LineMetrics = z.output<typeof lineMetricsSchema>;
