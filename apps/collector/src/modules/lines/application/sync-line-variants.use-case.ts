import { LineCode } from '@transcendence/core';

import {
  type TransitDataSource,
  TransitDataSourceError,
} from '../../collection/application/transit-data-source';
import type { FoundLine, LineFailure } from '../domain/variant-plan';
import type { LineVariantRepository, SavedVariants } from './ports';

const PAUSE_MS = 1_000;
const MAX_CONSECUTIVE_FAILURES = 5;

export type SyncOptions = {
  now?: () => Date;
  pause?: (ms: number) => Promise<void>;
  onProgress?: (done: number, total: number) => void;
};

export type SyncReport = Omit<SavedVariants, 'conflicts'> & {
  requested: number;
  queried: number;
  notFound: string[];
  circular: string[];
  failures: LineFailure[];
  stopped?: string;
};

/**
 * Waits for the given number of milliseconds.
 */
function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Returns the message of anything thrown.
 */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class SyncLineVariants {
  private readonly now: () => Date;
  private readonly pause: (ms: number) => Promise<void>;
  private readonly onProgress: (done: number, total: number) => void;

  /**
   * Receives the stored variants, the transit data source and, for tests, the clock and the pause between queries.
   */
  constructor(
    private readonly variants: LineVariantRepository,
    private readonly source: Pick<TransitDataSource, 'lineVariants'>,
    options: SyncOptions = {},
  ) {
    this.now = options.now ?? (() => new Date());
    this.pause = options.pause ?? wait;
    this.onProgress = options.onProgress ?? (() => undefined);
  }

  /**
   * Looks up the given bus routes, or every imported one, at most one query per second, and saves what was found at the end; it stops early when the token is refused or five queries fail in a row.
   */
  async execute(only?: string[]): Promise<SyncReport> {
    const seenAt = this.now();
    const imported = await this.variants.busRouteIds();
    const known = new Set(imported);
    const requested = only ? [...new Set(only)] : imported;
    const failures: LineFailure[] = [];
    const lines: { routeId: string; line: LineCode }[] = [];
    for (const routeId of requested) {
      if (!known.has(routeId)) {
        failures.push({ routeId, reason: 'not a bus route in the imported GTFS' });
        continue;
      }
      try {
        lines.push({ routeId, line: LineCode.parse(routeId) });
      } catch (error) {
        failures.push({ routeId, reason: messageOf(error) });
      }
    }

    const found: FoundLine[] = [];
    const notFound: string[] = [];
    const circular: string[] = [];
    let queried = 0;
    let consecutiveFailures = 0;
    let stopped: string | undefined;
    for (const { routeId, line } of lines) {
      if (queried > 0) {
        await this.pause(PAUSE_MS);
      }
      queried++;
      try {
        const variants = await this.source.lineVariants(line);
        consecutiveFailures = 0;
        if (variants.length === 0) {
          notFound.push(routeId);
        } else {
          found.push({
            routeId,
            variants: variants.map((variant) => ({
              routeId,
              directionId: variant.direction.toGtfs(),
              sourceId: variant.sourceId,
              sign: variant.line.sign,
              type: variant.line.type,
              terminalMain: variant.terminalMain,
              terminalSecondary: variant.terminalSecondary,
            })),
          });
          if (variants.some((variant) => variant.circular)) {
            circular.push(routeId);
          }
        }
      } catch (error) {
        failures.push({ routeId, reason: messageOf(error) });
        consecutiveFailures++;
        if (error instanceof TransitDataSourceError && error.outcome === 'auth_failed') {
          stopped = 'the Olho Vivo API refused the token or the session';
        } else if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
          stopped = `${MAX_CONSECUTIVE_FAILURES} queries failed in a row`;
        }
      }
      this.onProgress(queried, lines.length);
      if (stopped) {
        break;
      }
    }

    const { conflicts, ...saved } = await this.variants.save(found, seenAt);
    return {
      ...saved,
      requested: requested.length,
      queried,
      notFound,
      circular,
      failures: [...failures, ...conflicts],
      stopped,
    };
  }
}
