import { z } from 'zod';

import { requiredOr } from './fields.js';

export const PROTOCOL_CHANNELS = ['sp156', 'lai'] as const;
export const PROTOCOL_NUMBER_MAX_LENGTH = 40;

export const newComplaintProtocolSchema = z.object({
  channel: z.enum(PROTOCOL_CHANNELS, {
    error: requiredOr('channel_required', 'channel_invalid'),
  }),
  protocolNumber: z
    .string({ error: requiredOr('protocol_number_required', 'protocol_number_invalid') })
    .trim()
    .min(1, { abort: true, error: 'protocol_number_required' })
    .max(PROTOCOL_NUMBER_MAX_LENGTH, { abort: true, error: 'protocol_number_too_long' })
    .regex(/^(?=.*\d)[\dA-Za-z./-]+$/, { error: 'protocol_number_invalid' })
    .toUpperCase(),
  registeredAt: z
    .string({ error: requiredOr('registered_at_required', 'registered_at_invalid') })
    .regex(/^2\d{3}-/, { abort: true, error: 'registered_at_invalid' })
    .pipe(z.iso.date({ error: 'registered_at_invalid' })),
});

export const complaintProtocolSchema = newComplaintProtocolSchema.extend({
  id: z.uuid(),
  created: z.boolean(),
});

export type NewComplaintProtocol = z.output<typeof newComplaintProtocolSchema>;
export type ComplaintProtocol = z.output<typeof complaintProtocolSchema>;
