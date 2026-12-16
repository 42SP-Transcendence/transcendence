import type {
  AssessmentRecord,
  BandAssessments,
  CollectionEvidence,
} from '../application/band-assessments';

export class FakeBandAssessments implements BandAssessments {
  readonly evidence = new Map<string, CollectionEvidence | null>();
  readonly saved: AssessmentRecord[] = [];
  readonly lookups: { methodVersion: string; limit: number }[] = [];

  /**
   * Lists the configured jobs that have no assessment by that method yet, up to limit.
   */
  findUnassessed(methodVersion: string, limit: number): Promise<string[]> {
    this.lookups.push({ methodVersion, limit });
    const done = new Set(
      this.saved
        .filter((record) => record.methodVersion === methodVersion)
        .map((record) => record.jobId),
    );
    return Promise.resolve(
      [...this.evidence.keys()].filter((jobId) => !done.has(jobId)).slice(0, limit),
    );
  }

  /**
   * Returns the configured evidence of the job, or null.
   */
  loadEvidence(jobId: string): Promise<CollectionEvidence | null> {
    return Promise.resolve(this.evidence.get(jobId) ?? null);
  }

  /**
   * Keeps the record and returns how many bands it holds.
   */
  save(record: AssessmentRecord): Promise<number> {
    this.saved.push(record);
    return Promise.resolve(record.assessments.length);
  }
}
