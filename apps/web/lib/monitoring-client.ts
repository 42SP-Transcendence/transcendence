import {
  type LineSearchResult,
  lineSearchResultSchema,
  type MonitoringRequest,
  monitoringRequestSchema,
  type MyMonitoringRequest,
  myMonitoringRequestSchema,
  type NewMonitoringRequest,
  z,
} from '@transcendence/schemas';

import { apiCall } from './api-client';

/**
 * Searches the lines by code, name or terminal through GET /api/lines.
 */
export function searchLines(query: string): Promise<LineSearchResult[]> {
  return apiCall(
    `/api/lines?${new URLSearchParams({ q: query })}`,
    z.array(lineSearchResultSchema),
  );
}

/**
 * Asks for the monitoring of a line variant on one day through POST /api/monitoring-requests.
 */
export function requestMonitoring(input: NewMonitoringRequest): Promise<MonitoringRequest> {
  return apiCall('/api/monitoring-requests', monitoringRequestSchema, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}

/**
 * Lists the signed-in person's requests through GET /api/monitoring-requests.
 */
export function listMyMonitoring(): Promise<MyMonitoringRequest[]> {
  return apiCall('/api/monitoring-requests', z.array(myMonitoringRequestSchema));
}
