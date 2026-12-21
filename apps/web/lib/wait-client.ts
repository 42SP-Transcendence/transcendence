import {
  type VariantSchedule,
  variantScheduleSchema,
  type WaitOutcome,
  z,
} from '@transcendence/schemas';

import { apiCall } from './api-client';

const storedReportSchema = z.object({ id: z.uuid() });

const dossierSchema = z.object({
  id: z.uuid(),
  explanation: z.string(),
  complaintSuggested: z.boolean(),
});

export type GeneratedDossier = z.output<typeof dossierSchema>;

export interface FinishedWait {
  lineVariantId: string;
  stopId: string;
  startedAt: string;
  endedAt: string;
  outcome: WaitOutcome;
}

/**
 * Reads the stops and bands of a line direction on the day through GET /api/lines/variants/:id/schedule.
 */
export function getVariantSchedule(variantId: string, day: string): Promise<VariantSchedule> {
  return apiCall(
    `/api/lines/variants/${encodeURIComponent(variantId)}/schedule?${new URLSearchParams({ day })}`,
    variantScheduleSchema,
  );
}

/**
 * Stores a finished wait through POST /api/wait-reports and returns the id of the report.
 */
export async function reportWait(wait: FinishedWait): Promise<string> {
  const stored = await apiCall('/api/wait-reports', storedReportSchema, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(wait),
  });
  return stored.id;
}

/**
 * Builds or returns the dossier of a stored wait through POST /api/wait-reports/:id/dossier.
 */
export function generateDossier(reportId: string): Promise<GeneratedDossier> {
  return apiCall(`/api/wait-reports/${encodeURIComponent(reportId)}/dossier`, dossierSchema, {
    method: 'POST',
  });
}
