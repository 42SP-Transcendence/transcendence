import { databaseUrl, EnvValidationError, parseEnv, z } from '@transcendence/schemas';

export const databaseEnvSchema = z.object({ DATABASE_URL: databaseUrl });

export const collectorEnvSchema = databaseEnvSchema.extend({
  SPTRANS_API_TOKEN: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z
      .string()
      .regex(
        /^[0-9a-f]{64}$/i,
        'must be the 64-character hexadecimal token from the SPTrans developer portal',
      )
      .optional(),
  ),
  OLHO_VIVO_MAX_REQUESTS_PER_SECOND: z.coerce
    .number({ error: 'must be a whole number of requests' })
    .int('must be a whole number of requests')
    .min(1, 'must allow at least 1 request per second')
    .max(30, 'must allow at most 30 requests per second')
    .default(5),
  POSITIONS_RETENTION_DAYS: z.coerce
    .number({ error: 'must be a whole number of days' })
    .int('must be a whole number of days')
    .min(1, 'must keep at least 1 day')
    .default(30),
});

export type CollectorEnv = z.output<typeof collectorEnvSchema>;

/**
 * Reads and validates what the collector needs to poll the Olho Vivo API and store the results.
 */
export function loadCollectorEnv(source: NodeJS.ProcessEnv = process.env): CollectorEnv {
  return parseEnv('collector', collectorEnvSchema, source);
}

/**
 * Reads and validates only the database connection, for entry points that never call the Olho Vivo API.
 */
export function loadDatabaseEnv(
  source: NodeJS.ProcessEnv = process.env,
): z.output<typeof databaseEnvSchema> {
  return parseEnv('collector', databaseEnvSchema, source);
}

/**
 * Runs a loader before anything starts, printing the problems and exiting with code 1 when the environment is invalid.
 */
export function orExit<T>(load: () => T): T {
  try {
    return load();
  } catch (error) {
    if (error instanceof EnvValidationError) {
      console.error(error.message);
      process.exit(1);
    }
    throw error;
  }
}
