import type { z } from '@transcendence/schemas';

class ApiRequestError extends Error {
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
export async function apiCall<T>(
  path: string,
  schema: z.ZodType<T>,
  init: RequestInit = {},
): Promise<T> {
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
 * Returns the error code of a failed request, or unexpected_error for anything else.
 */
export function errorCodeOf(error: unknown): string {
  return error instanceof ApiRequestError ? error.code : 'unexpected_error';
}
