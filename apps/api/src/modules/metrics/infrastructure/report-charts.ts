import type { Coverage, Totals } from './report-figures';

export const CHART_WIDTH = 515;

const HEIGHT = 170;

const PLOT = { left: 30, right: 5, top: 22, bottom: 20 };

const EXPECTED_COLOR = '#B8C4CC';

const ESTIMATED_COLOR = '#0E3B4F';

const COVERAGE_COLORS = ['#0E3B4F', '#B8C4CC', '#E3A04C', '#B9381F', '#7E3714'];

function text(x: number, y: number, content: string, anchor = 'start', size = 8): string {
  const escaped = content.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  return `<text x="${x}" y="${y}" font-family="Roboto" font-size="${size}" text-anchor="${anchor}" fill="#12181D">${escaped}</text>`;
}

function rect(x: number, y: number, width: number, height: number, fill: string): string {
  return `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${fill}"/>`;
}

function svg(height: number, parts: string[]): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${CHART_WIDTH}" height="${height}" viewBox="0 0 ${CHART_WIDTH} ${height}">${parts.join('')}</svg>`;
}

export function departuresChart(points: Totals[]): string {
  const width = CHART_WIDTH - PLOT.left - PLOT.right;
  const height = HEIGHT - PLOT.top - PLOT.bottom;
  const max = Math.ceil(Math.max(1, ...points.flatMap((p) => [p.expected, p.estimated])));
  const slot = width / Math.max(1, points.length);
  const bar = Math.min(14, slot * 0.4);
  const every = Math.ceil(points.length / 16);
  const parts = [
    rect(PLOT.left, 4, 8, 8, EXPECTED_COLOR),
    text(PLOT.left + 12, 11, 'Previstas no GTFS'),
    rect(PLOT.left + 100, 4, 8, 8, ESTIMATED_COLOR),
    text(PLOT.left + 112, 11, 'Estimadas'),
    text(PLOT.left - 4, PLOT.top + 3, String(max), 'end'),
    text(PLOT.left - 4, PLOT.top + height, '0', 'end'),
    rect(PLOT.left, PLOT.top + height, width, 0.5, '#545E66'),
  ];
  points.forEach((point, index) => {
    const center = PLOT.left + slot * (index + 0.5);
    for (const [value, x, color] of [
      [point.expected, center - bar, EXPECTED_COLOR],
      [point.estimated, center, ESTIMATED_COLOR],
    ] as const) {
      const size = (value / max) * height;
      parts.push(rect(x, PLOT.top + height - size, bar, size, color));
    }
    if (index % every === 0) {
      parts.push(text(center, HEIGHT - 8, point.label, 'middle', 7));
    }
    if (point.samples === 0) {
      parts.push(text(center, PLOT.top + height - 4, '–', 'middle'));
    }
  });
  return svg(HEIGHT, parts);
}

export function coverageChart(slices: Coverage[]): string {
  const total = slices.reduce((sum, slice) => sum + slice.seconds, 0);
  const parts: string[] = [];
  let x = 0;
  slices.forEach((slice, index) => {
    const share = total > 0 ? slice.seconds / total : 0;
    const color = COVERAGE_COLORS[index] ?? ESTIMATED_COLOR;
    parts.push(rect(x, 0, share * CHART_WIDTH, 24, color));
    x += share * CHART_WIDTH;
    parts.push(
      rect(0, 34 + index * 14, 8, 8, color),
      text(12, 41 + index * 14, `${slice.label}: ${(share * 100).toFixed(1).replace('.', ',')}%`),
    );
  });
  return svg(34 + slices.length * 14, parts);
}
