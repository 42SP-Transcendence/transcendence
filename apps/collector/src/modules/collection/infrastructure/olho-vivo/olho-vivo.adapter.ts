import type { LineCode } from '@transcendence/core';

import {
  type CityPositions,
  type LineVariant,
  type PositionsSnapshot,
  type TransitDataSource,
  TransitDataSourceError,
} from '../../application/transit-data-source';
import { CircuitOpenError } from './circuit-breaker';
import { OlhoVivoAuthError, OlhoVivoRequestError } from './olho-vivo.errors';
import {
  OlhoVivoMappingError,
  toCityPositions,
  toLineVariants,
  toLineVehicles,
  toPositions,
} from './olho-vivo.mapper';
import type { OlhoVivoHttpClient, OlhoVivoResponse } from './olho-vivo-http.client';

/**
 * Tells whether a failed request is the SPTrans side being down or slow: 5xx, 429, timeout, network error, or a body that is not JSON.
 */
function sourceUnavailable(error: OlhoVivoRequestError): boolean {
  return error.retryable || error.failure === 'invalid_response';
}

/**
 * Turns client and mapping errors into the typed error of the port, telling the SPTrans side apart from our own failures and keeping other errors as they are.
 */
function translate(error: unknown): unknown {
  if (error instanceof OlhoVivoAuthError) {
    return new TransitDataSourceError('auth_failed', error.message);
  }
  if (error instanceof OlhoVivoRequestError) {
    const outcome = sourceUnavailable(error) ? 'source_unavailable' : 'collector_failed';
    return new TransitDataSourceError(outcome, error.message, error.status);
  }
  if (error instanceof CircuitOpenError) {
    return new TransitDataSourceError('source_unavailable', error.message);
  }
  if (error instanceof OlhoVivoMappingError) {
    return new TransitDataSourceError('collector_failed', error.message);
  }
  return error;
}

export class OlhoVivoAdapter implements TransitDataSource {
  /**
   * Receives the HTTP client that handles the session, retries and the circuit breaker.
   */
  constructor(private readonly client: Pick<OlhoVivoHttpClient, 'get'>) {}

  /**
   * Returns the buses of one line variant with the raw response kept for evidence; an empty list is a valid answer.
   */
  async positions(sourceId: number): Promise<PositionsSnapshot> {
    return this.call(
      () => this.client.get('/Posicao/Linha', { codigoLinha: sourceId }),
      (response) => ({
        ...toPositions(response.body),
        raw: response.text,
        latencyMs: response.durationMs,
      }),
    );
  }

  async cityPositions(): Promise<CityPositions> {
    return this.call(
      () => this.client.get('/Posicao'),
      (response) => {
        const { referenceClock, lines } = toCityPositions(response.body);
        return (sourceId: number) => {
          const item = lines.get(sourceId);
          try {
            return {
              referenceClock,
              vehicles: item === undefined ? [] : toLineVehicles(item),
              raw: JSON.stringify({ hr: referenceClock, l: item === undefined ? [] : [item] }),
              latencyMs: response.durationMs,
            };
          } catch (error) {
            throw translate(error);
          }
        };
      },
    );
  }

  /**
   * Returns the variants of a line, one per direction, searching by its sign and keeping only the requested type.
   */
  async lineVariants(line: LineCode): Promise<LineVariant[]> {
    return this.call(
      () => this.client.get('/Linha/Buscar', { termosBusca: line.sign }),
      (response) => toLineVariants(response.body, line),
    );
  }

  /**
   * Runs a request and its mapping, reporting any failure as a TransitDataSourceError.
   */
  private async call<T>(
    request: () => Promise<OlhoVivoResponse>,
    map: (response: OlhoVivoResponse) => T,
  ): Promise<T> {
    try {
      return map(await request());
    } catch (error) {
      throw translate(error);
    }
  }
}
