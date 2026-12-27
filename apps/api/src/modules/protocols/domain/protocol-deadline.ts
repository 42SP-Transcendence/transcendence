import { OperatingDay } from '@transcendence/core';

const ANSWER_DEADLINE_DAYS = 10;

/**
 * Returns the last registration date, in the YYYY-MM-DD form, whose protocols complete the 10 days by the São Paulo day of an instant.
 */
export function lastOverdueDate(now: Date): string {
  return OperatingDay.containing(now).plusDays(-ANSWER_DEADLINE_DAYS).toString();
}
