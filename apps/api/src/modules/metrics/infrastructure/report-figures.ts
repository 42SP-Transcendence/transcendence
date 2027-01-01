import { OperatingDay } from '@transcendence/core';
import type { LineMetrics, LineMetricsDay } from '@transcendence/schemas';

export type Totals = { label: string; expected: number; estimated: number; samples: number };

export type Coverage = { label: string; seconds: number };

const GAP_LABELS = {
  before_collection: 'Antes da coleta',
  sptrans: 'Falta da SPTrans',
  ours: 'Falha da nossa coleta',
} as const;

export function shortDay(day: string): string {
  return `${day.slice(8, 10)}/${day.slice(5, 7)}`;
}

export function clock(seconds: number): string {
  const hours = String(Math.floor(seconds / 3600)).padStart(2, '0');
  return `${hours}:${String(Math.floor((seconds % 3600) / 60)).padStart(2, '0')}`;
}

function totalsOf(label: string, bands: LineMetricsDay['bands']): Totals {
  const estimable = bands.filter((band) => band.estimatedDepartures !== null);
  return {
    label,
    expected: estimable.reduce((total, band) => total + band.expectedDepartures, 0),
    estimated: estimable.reduce((total, band) => total + (band.estimatedDepartures ?? 0), 0),
    samples: estimable.length,
  };
}

export function totalsByDay(metrics: LineMetrics): Totals[] {
  return metrics.days.map((day) => totalsOf(shortDay(day.day), day.bands));
}

export function averagesByBand(metrics: LineMetrics): Totals[] {
  const bands = metrics.days.flatMap((day) => day.bands);
  return [...new Set(bands.map((band) => band.startSecs))]
    .sort((a, b) => a - b)
    .map((start) => {
      const totals = totalsOf(
        clock(start),
        bands.filter((band) => band.startSecs === start),
      );
      return {
        ...totals,
        expected: totals.samples > 0 ? totals.expected / totals.samples : 0,
        estimated: totals.samples > 0 ? totals.estimated / totals.samples : 0,
      };
    });
}

export function coverageOf(metrics: LineMetrics, now: Date): Coverage[] {
  const seconds = { covered: 0, notCollected: 0, before_collection: 0, sptrans: 0, ours: 0 };
  for (const { day, collected, gaps } of metrics.days) {
    const date = OperatingDay.parse(day);
    const end = Math.min(date.next().instantAt(0).getTime(), now.getTime());
    const elapsed = Math.max(0, end - date.instantAt(0).getTime()) / 1000;
    if (!collected) {
      seconds.notCollected += elapsed;
      continue;
    }
    let missing = 0;
    for (const gap of gaps) {
      const length = (Date.parse(gap.end) - Date.parse(gap.start)) / 1000;
      seconds[gap.cause] += length;
      missing += length;
    }
    seconds.covered += Math.max(0, elapsed - missing);
  }
  return [
    { label: 'Com dados', seconds: seconds.covered },
    { label: 'Dia sem coleta', seconds: seconds.notCollected },
    { label: GAP_LABELS.before_collection, seconds: seconds.before_collection },
    { label: GAP_LABELS.sptrans, seconds: seconds.sptrans },
    { label: GAP_LABELS.ours, seconds: seconds.ours },
  ];
}
