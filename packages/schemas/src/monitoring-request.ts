import { z } from 'zod';

import { lineVariantIdSchema, operatingDaySchema } from './fields.js';

export const newMonitoringRequestSchema = z.object({
  lineVariantId: lineVariantIdSchema,
  operatingDay: operatingDaySchema,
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
});

export type CollectionStatus = (typeof COLLECTION_STATUSES)[number];
export type MyMonitoringRequest = z.output<typeof myMonitoringRequestSchema>;
