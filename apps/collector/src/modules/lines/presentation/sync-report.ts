import type { SyncReport } from '../application/sync-line-variants.use-case';

/**
 * Renders the sync report as plain text: the totals, then the lines not found, circular or failed.
 */
export function formatSyncReport(report: SyncReport): string {
  const lines = [
    `Line variants sync ${report.stopped ? `stopped early: ${report.stopped}` : 'finished'}`,
    `Lines: ${report.requested} requested, ${report.queried} queried, ${report.notFound.length} not found, ${report.failures.length} failed`,
    `Variants: ${report.created} created, ${report.updated} updated, ${report.unchanged} unchanged`,
  ];
  if (report.notFound.length > 0) {
    lines.push('', `Not found: ${report.notFound.join(', ')}`);
  }
  if (report.circular.length > 0) {
    lines.push('', `Circular, check their directions: ${report.circular.join(', ')}`);
  }
  if (report.failures.length > 0) {
    lines.push('', 'Failed:');
    for (const { routeId, reason } of report.failures) {
      lines.push(`  ${routeId}: ${reason}`);
    }
  }
  return lines.join('\n');
}
