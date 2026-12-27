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

export class ApiRequestError extends Error {
  /**
   * Carries the HTTP status and the API error code of a failed request.
   */
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
    this.name = 'ApiRequestError';
  }
}

/**
 * Calls an API path with the session cookie and parses the answer with the given schema, or throws an ApiRequestError.
 */
async function call<T>(path: string, schema: z.ZodType<T>, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, { ...init, credentials: 'include' });
  } catch {
    throw new ApiRequestError(0, 'network_error');
  }
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const data = typeof payload === 'object' && payload !== null ? payload : {};
    const code =
      'message' in data && typeof data.message === 'string' ? data.message : 'unexpected_error';
    throw new ApiRequestError(response.status, code);
  }
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    throw new ApiRequestError(response.status, 'unexpected_error');
  }
  return parsed.data;
}

/**
 * Searches the lines by code, name or terminal through GET /api/lines.
 */
export function searchLines(query: string): Promise<LineSearchResult[]> {
  return call(`/api/lines?${new URLSearchParams({ q: query })}`, z.array(lineSearchResultSchema));
}

/**
 * Asks for the monitoring of a line variant on one day through POST /api/monitoring-requests.
 */
export function requestMonitoring(input: NewMonitoringRequest): Promise<MonitoringRequest> {
  return call('/api/monitoring-requests', monitoringRequestSchema, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}

/**
 * Lists the signed-in person's requests through GET /api/monitoring-requests.
 */
export function listMyMonitoring(): Promise<MyMonitoringRequest[]> {
  return call('/api/monitoring-requests', z.array(myMonitoringRequestSchema));
}
