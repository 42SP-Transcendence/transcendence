import { z } from 'zod';

import { requiredOr } from './fields.js';

export const LINE_SEARCH_MIN_LENGTH = 2;
export const LINE_SEARCH_MAX_LENGTH = 60;

export const lineSearchQuerySchema = z.object({
  q: z
    .string({ error: requiredOr('query_required', 'query_invalid') })
    .trim()
    .min(LINE_SEARCH_MIN_LENGTH, { error: 'query_too_short' })
    .max(LINE_SEARCH_MAX_LENGTH, { error: 'query_too_long' }),
});

export const lineSearchResultSchema = z.object({
  routeId: z.string(),
  longName: z.string().nullable(),
  variants: z.array(
    z.object({
      id: z.uuid(),
      directionId: z.union([z.literal(0), z.literal(1)]),
      headsign: z.string().nullable(),
    }),
  ),
});

export type LineSearchQuery = z.output<typeof lineSearchQuerySchema>;
export type LineSearchResult = z.output<typeof lineSearchResultSchema>;
