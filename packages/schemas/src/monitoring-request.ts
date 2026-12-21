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

export const COLLECTION_STATUSES = ['pending', 'running', 'done', 'failed'] as const;

export const myMonitoringRequestSchema = z.object({
  id: z.uuid(),
  operatingDay: z.iso.date(),
  status: z.enum(COLLECTION_STATUSES),
  routeId: z.string(),
  directionId: z.union([z.literal(0), z.literal(1)]),
  headsign: z.string(),
  createdAt: z.iso.datetime(),
  lastAttempt: z
    .object({
      requestedAt: z.iso.datetime(),
      outcome: z.enum([
        'ok',
        'stale',
        'empty',
        'auth_failed',
        'source_unavailable',
        'collector_failed',
      ]),
      vehicleCount: z.number().int().nonnegative(),
    })
    .nullable(),
});

export type CollectionStatus = (typeof COLLECTION_STATUSES)[number];
export type MyMonitoringRequest = z.output<typeof myMonitoringRequestSchema>;
export type LastCollectionAttempt = NonNullable<MyMonitoringRequest['lastAttempt']>;
