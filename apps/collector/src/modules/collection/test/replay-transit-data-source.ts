import type { LineCode } from '@transcendence/core';

import type {
  CityPositions,
  LineVariant,
  PositionsSnapshot,
  TransitDataSource,
} from '../application/transit-data-source';
import { OlhoVivoAdapter } from '../infrastructure/olho-vivo/olho-vivo.adapter';
import { OlhoVivoRequestError } from '../infrastructure/olho-vivo/olho-vivo.errors';
import type { OlhoVivoResponse } from '../infrastructure/olho-vivo/olho-vivo-http.client';
import { readRecording, RECORDINGS } from './olho-vivo-recordings';

export class ReplayTransitDataSource implements TransitDataSource {
  private readonly adapter: OlhoVivoAdapter;

  /**
   * Receives the folder with the recorded Olho Vivo answers, by default the repository fixtures, and maps them like the live ones.
   */
  constructor(private readonly directory = RECORDINGS) {
    this.adapter = new OlhoVivoAdapter({ get: (path, query) => this.read(path, query) });
  }

  /**
   * Returns the recorded buses of a line variant, always the same ones.
   */
  positions(sourceId: number): Promise<PositionsSnapshot> {
    return this.adapter.positions(sourceId);
  }

  cityPositions(): Promise<CityPositions> {
    return this.adapter.cityPositions();
  }

  /**
   * Returns the recorded variants of a line.
   */
  lineVariants(line: LineCode): Promise<LineVariant[]> {
    return this.adapter.lineVariants(line);
  }

  /**
   * Answers a query from its recording as the HTTP client would, with 404 when it was never recorded.
   */
  private async read(
    path: string,
    query: Record<string, string | number> = {},
  ): Promise<OlhoVivoResponse> {
    const params = new URLSearchParams(
      Object.entries(query).map(([key, value]): [string, string] => [key, String(value)]),
    );
    const text = await readRecording(this.directory, path, params);
    if (text === null) {
      throw new OlhoVivoRequestError('http', `no recording for ${path}?${params}`, false, 404);
    }
    try {
      return { status: 200, body: JSON.parse(text), text, durationMs: 0 };
    } catch {
      throw new OlhoVivoRequestError(
        'invalid_response',
        `the recording for ${path}?${params} is not JSON`,
        false,
        200,
      );
    }
  }
}
