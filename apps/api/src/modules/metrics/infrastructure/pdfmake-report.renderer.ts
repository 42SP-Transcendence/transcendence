import { SAO_PAULO_TIME_ZONE } from '@transcendence/core';
import pdfmake from 'pdfmake';
import roboto from 'pdfmake/fonts/Roboto.js';
import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';

import type { LineReport, ReportRenderer } from '../application/ports';
import { CHART_WIDTH, coverageChart, departuresChart } from './report-charts';
import { averagesByBand, clock, coverageOf, shortDay, totalsByDay } from './report-figures';

const MAX_TABLE_ROWS = 300;

const FONT_FILES = new Set<string>(Object.values(roboto.Roboto));

const DATE_TIME = new Intl.DateTimeFormat('pt-BR', {
  timeZone: SAO_PAULO_TIME_ZONE,
  dateStyle: 'short',
  timeStyle: 'short',
});

const HEADER = [
  'Dia',
  'Faixa',
  'Intervalo programado',
  'Previstas',
  'Estimadas',
  'Maior intervalo',
  'Cobertura',
];

pdfmake.setFonts(roboto);
pdfmake.setUrlAccessPolicy(() => false);
pdfmake.setLocalAccessPolicy((path) => FONT_FILES.has(path));

function minutes(seconds: number | null): string {
  return seconds === null ? '–' : `${Math.round(seconds / 60)} min`;
}

function tableOf({ metrics }: LineReport): Content[] {
  const rows = metrics.days.flatMap((day) =>
    day.bands.map((band) => [
      shortDay(day.day),
      `${clock(band.startSecs)}–${clock(band.endSecs)}`,
      minutes(band.scheduledHeadwaySecs),
      String(band.expectedDepartures),
      band.estimatedDepartures === null ? 'não estimável' : String(band.estimatedDepartures),
      minutes(band.maxGapSecs),
      `${Math.round(band.coverageRatio * 100)}%`,
    ]),
  );
  if (rows.length === 0) {
    return [{ text: 'Nenhuma faixa programada com coleta no período.' }];
  }
  const table: Content = {
    table: {
      headerRows: 1,
      widths: ['auto', '*', 'auto', 'auto', 'auto', 'auto', 'auto'],
      body: [
        HEADER.map((title) => ({ text: title, bold: true })),
        ...rows.slice(0, MAX_TABLE_ROWS),
      ],
    },
    layout: 'lightHorizontalLines',
    fontSize: 8,
  };
  if (rows.length <= MAX_TABLE_ROWS) {
    return [table];
  }
  return [
    table,
    {
      text: `A tabela mostra as primeiras ${MAX_TABLE_ROWS} de ${rows.length} faixas. Escolha um período menor para ver as demais.`,
      margin: [0, 6, 0, 0],
    },
  ];
}

function documentOf(report: LineReport): TDocumentDefinitions {
  const { line, metrics, generatedAt } = report;
  const title = `Linha ${line.code}, sentido ${line.headsign}`;
  const chart = (heading: string, svg: string): Content[] => [
    { text: heading, style: 'heading' },
    { svg, width: CHART_WIDTH },
  ];
  return {
    info: { title },
    pageSize: 'A4',
    pageMargins: [40, 40, 40, 40],
    defaultStyle: { font: 'Roboto', fontSize: 9 },
    styles: {
      title: { fontSize: 16, bold: true },
      heading: { fontSize: 11, bold: true, margin: [0, 14, 0, 6] },
    },
    footer: (page, pages) => ({ text: `${page} de ${pages}`, alignment: 'center', fontSize: 8 }),
    content: [
      { text: title, style: 'title' },
      `Período de ${shortDay(metrics.from)}/${metrics.from.slice(0, 4)} a ${shortDay(metrics.to)}/${metrics.to.slice(0, 4)}. Gerado em ${DATE_TIME.format(generatedAt)}.`,
      `Partidas do terminal estimadas pelo método ${metrics.departureMethod}, a partir das posições da API Olho Vivo. A contagem é uma estimativa e não mede a qualidade do serviço.`,
      ...chart('Partidas por dia, nas faixas estimáveis', departuresChart(totalsByDay(metrics))),
      ...chart(
        'Partidas por faixa horária, média dos dias',
        departuresChart(averagesByBand(metrics)),
      ),
      ...chart('Cobertura dos dados no período', coverageChart(coverageOf(metrics, generatedAt))),
      { text: 'Faixas horárias', style: 'heading' },
      ...tableOf(report),
    ],
  };
}

export class PdfmakeReportRenderer implements ReportRenderer {
  async render(report: LineReport): Promise<Buffer> {
    return pdfmake.createPdf(documentOf(report)).getBuffer();
  }
}
