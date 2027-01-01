import 'reflect-metadata';

import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

import { loadCollectorEnv, orExit } from '../../../config/env';
import { DatabaseModule } from '../../../database/database.module';
import { SyncLineVariants } from '../application/sync-line-variants.use-case';
import { LinesModule } from '../lines.module';
import { formatSyncReport } from './sync-report';

@Module({ imports: [DatabaseModule, LinesModule] })
class SyncLineVariantsCommandModule {}

/**
 * Syncs the given lines, or all of them with --all, and prints the report, exiting with 1 when nothing was requested from an empty schedule, a line failed or the run stopped early.
 */
async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const all = args.length === 1 && args[0] === '--all';
  if (args.length === 0 || (!all && args.some((arg) => arg.startsWith('-')))) {
    console.error('Usage: pnpm lines:sync <line such as 8000-10>... | --all');
    process.exitCode = 2;
    return;
  }
  if (!orExit(() => loadCollectorEnv()).SPTRANS_API_TOKEN) {
    console.error('SPTRANS_API_TOKEN is not set');
    process.exitCode = 1;
    return;
  }
  const app = await NestFactory.createApplicationContext(SyncLineVariantsCommandModule, {
    logger: ['error', 'warn'],
  });
  try {
    const report = await app.get(SyncLineVariants).execute(all ? undefined : args);
    console.log(formatSyncReport(report));
    if (report.requested === 0) {
      console.error('No bus routes found, import the GTFS first');
    }
    if (report.requested === 0 || report.failures.length > 0 || report.stopped) {
      process.exitCode = 1;
    }
  } finally {
    await app.close();
  }
}

void main();
