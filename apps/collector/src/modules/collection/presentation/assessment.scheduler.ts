import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';

import { AssessFinishedCollections } from '../application/assess-finished-collections.use-case';

const ASSESS_EVERY_MS = 60_000;

@Injectable()
export class AssessmentScheduler {
  private readonly logger = new Logger(AssessmentScheduler.name);

  /**
   * Receives the use case that assesses the bands of finished collections.
   */
  constructor(private readonly assess: AssessFinishedCollections) {}

  /**
   * Every minute, assesses the collections whose day ended; it needs no Olho Vivo token, and a failed run is logged and retried on the next one.
   */
  @Interval(ASSESS_EVERY_MS)
  async run(): Promise<void> {
    try {
      for (const { jobId, saved } of await this.assess.execute()) {
        this.logger.log(`collection ${jobId}: stored ${saved} band assessment(s)`);
      }
    } catch (error) {
      this.logger.error(`band assessment failed: ${(error as Error).message}`);
    }
  }
}
