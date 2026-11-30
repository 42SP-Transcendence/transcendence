import { z } from 'zod';

import { lineVariantIdSchema, requiredOr } from './fields.js';

export const newMonitoringRequestSchema = z.object({
  lineVariantId: lineVariantIdSchema,
  operatingDay: z
    .string({ error: requiredOr('operating_day_required', 'operating_day_invalid') })
    .regex(/^2\d{3}-/, { abort: true, error: 'operating_day_invalid' })
    .pipe(z.iso.date({ error: 'operating_day_invalid' })),
});

export const monitoringRequestSchema = z.object({
  id: z.uuid(),
  collectionJobId: z.uuid(),
  lineVariantId: z.uuid(),
  operatingDay: z.iso.date(),
  created: z.boolean(),
});

export type NewMonitoringRequest = z.output<typeof newMonitoringRequestSchema>;
export type MonitoringRequest = z.output<typeof monitoringRequestSchema>;
