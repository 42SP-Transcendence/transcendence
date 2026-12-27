import type { BandVerdict } from './band-assessment.js';
import { SAO_PAULO_TIME_ZONE } from './operating-day.js';
import type { WaitAssessment, WaitGap } from './wait-assessment.js';

export const DOSSIER_METHOD = 'dossie-v1';

const LONG_WAIT_FACTOR = 1.5;

export type DossierIndication =
  | 'band_below'
  | 'band_attention'
  | 'long_wait'
  | 'band_not_estimable'
  | 'band_not_assessed'
  | 'none';

export type DossierInput = {
  line: { code: string; name: string; headsign: string };
  stopName: string;
  wait: { startedAt: Date; endedAt: Date; outcome: 'boarded' | 'gave_up' };
  assessment: WaitAssessment;
  band: { verdict: BandVerdict; scheduledHeadwaySecs: number } | null;
};

export type Sp156Field = { label: string; value: string };

export type Dossier = {
  indication: DossierIndication;
  complaintSuggested: boolean;
  explanation: string;
  lai: string;
  sp156: { fields: Sp156Field[]; text: string } | null;
  callScript: string[] | null;
};

const TIME = new Intl.DateTimeFormat('pt-BR', {
  timeZone: SAO_PAULO_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const DATE = new Intl.DateTimeFormat('pt-BR', {
  timeZone: SAO_PAULO_TIME_ZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

const EXPLANATIONS: Record<DossierIndication, string> = {
  band_below:
    'Na faixa horária da espera, as partidas observadas ficaram abaixo do esperado pela programação. Por isso, além do pedido de informação, sugerimos a reclamação no 156.',
  band_attention:
    'Na faixa horária da espera, as partidas observadas ficaram um pouco abaixo do esperado pela programação. Por isso, além do pedido de informação, sugerimos a reclamação no 156.',
  long_wait:
    'A espera passou de 1,5 vez o intervalo programado para o horário. Por isso, além do pedido de informação, sugerimos a reclamação no 156.',
  band_not_estimable:
    'A coleta cobriu menos de 70% da faixa horária da espera, então não dá para comparar com a programação. Sugerimos só o pedido de informação, que pede os registros oficiais.',
  band_not_assessed:
    'O horário da espera não tem uma faixa avaliada, então não dá para comparar com a programação. Sugerimos só o pedido de informação, que pede os registros oficiais.',
  none: 'A coleta não mostrou indício de problema na faixa horária, e a espera ficou dentro de 1,5 vez o intervalo programado. Sugerimos só o pedido de informação, que pede os registros oficiais.',
};

/**
 * Formats an instant as HH:MM in São Paulo time.
 */
function timeOf(instant: Date): string {
  return TIME.format(instant);
}

/**
 * Formats an instant as DD/MM/YYYY in São Paulo time.
 */
function dateOf(instant: Date): string {
  return DATE.format(instant);
}

/**
 * Rounds seconds to whole minutes.
 */
function minutesOf(seconds: number): number {
  return Math.round(seconds / 60);
}

/**
 * Picks the reason to suggest a 156 complaint, or why not: a band the collection could not estimate never suggests it; a band below or near expectations does; otherwise a wait longer than 1.5 times the scheduled headway does; without an assessed band, a shorter wait is never read as no sign of a problem.
 */
function indicationOf(input: DossierInput): DossierIndication {
  const verdict = input.band?.verdict;
  if (verdict === 'not_estimable') {
    return 'band_not_estimable';
  }
  if (verdict === 'below') {
    return 'band_below';
  }
  if (verdict === 'attention') {
    return 'band_attention';
  }
  const headway = input.band?.scheduledHeadwaySecs ?? input.assessment.scheduledHeadwaySecs;
  if (headway !== null && input.assessment.waitSecs > LONG_WAIT_FACTOR * headway) {
    return 'long_wait';
  }
  return verdict === undefined ? 'band_not_assessed' : 'none';
}

/**
 * Describes one missing stretch by whose gap it is, never as a bus that did not run.
 */
function gapSentence(gap: WaitGap): string {
  if (gap.cause === 'before_collection') {
    return `A coleta da linha só começou às ${timeOf(gap.end)}; o trecho anterior não foi observado.`;
  }
  if (gap.cause === 'sptrans') {
    return `Entre ${timeOf(gap.start)} e ${timeOf(gap.end)}, a API Olho Vivo não trouxe posições atualizadas.`;
  }
  return `Entre ${timeOf(gap.start)} e ${timeOf(gap.end)}, a coleta do observatório falhou; esse trecho não é atribuído à SPTrans.`;
}

/**
 * Says how many passes the collection estimated at the stop during the wait, with their times.
 */
function passesClause(input: DossierInput): string {
  const passes = input.assessment.estimatedPasses;
  const window = `entre ${timeOf(input.wait.startedAt)} e ${timeOf(input.wait.endedAt)}`;
  if (passes.length === 0) {
    return `nenhuma passagem de ônibus da linha foi estimada no ponto ${window}`;
  }
  const times = passes.map((pass) => timeOf(pass.estimatedAt)).join(', ');
  return passes.length === 1
    ? `1 passagem de ônibus da linha foi estimada no ponto ${window}, às ${times}`
    : `${passes.length} passagens de ônibus da linha foram estimadas no ponto ${window}, às ${times}`;
}

/**
 * Sums up what the collection recorded: the estimated passes and coverage, each gap with its cause, and the band verdict when it is below expectations.
 */
function evidenceSummary(input: DossierInput): string {
  const coverage = Math.round(input.assessment.coverageRatio * 100);
  const sentences = [
    `${passesClause(input)}, com coleta válida em ${coverage}% do período.`,
    ...input.assessment.gaps.map(gapSentence),
  ];
  if (input.band?.verdict === 'below') {
    sentences.push(
      'Na faixa horária da espera, as partidas observadas no terminal ficaram abaixo do esperado pela programação.',
    );
  } else if (input.band?.verdict === 'attention') {
    sentences.push(
      'Na faixa horária da espera, as partidas observadas no terminal ficaram um pouco abaixo do esperado pela programação.',
    );
  }
  return sentences.join(' ');
}

/**
 * Returns the scheduled headway of the wait in minutes, from the band or else from the frozen schedule.
 */
function headwayMinutes(input: DossierInput): number | null {
  const headway = input.band?.scheduledHeadwaySecs ?? input.assessment.scheduledHeadwaySecs;
  return headway === null ? null : minutesOf(headway);
}

/**
 * Writes the access to information request: it asks for the official records and states only what the public data showed, adding every stretch the collection did not cover, whatever its cause.
 */
function laiText(input: DossierInput): string {
  const { line, wait } = input;
  const unseen = input.assessment.gaps;
  const items = [
    'Programação de partidas vigente e quantidade de viagens previstas para o período, incluindo revisões aplicadas naquele dia.',
    'Registros de localização dos veículos da linha no período, com identificador do veículo, horário de captura e sentido atribuído.',
    'Registros oficiais de viagens realizadas, canceladas ou interrompidas no período e os critérios usados nessa classificação.',
    'Registros de indisponibilidade ou manutenção do sistema de monitoramento que tenham afetado o período.',
    'Dicionário de dados e regras de validação e publicação das posições na API Olho Vivo.',
  ];
  if (unseen.length > 0) {
    const stretches = unseen
      .map((gap) => `entre ${timeOf(gap.start)} e ${timeOf(gap.end)}`)
      .join(', ');
    items.push(
      `Em especial, os registros de localização ${stretches}, trechos que o acompanhamento independente não cobriu.`,
    );
  }
  return [
    'Pedido de acesso à informação – SPTrans',
    `Com base na Lei Federal 12.527/2011 (arts. 10 e 11), solicito, preferencialmente em formato aberto (CSV ou JSON), as informações abaixo sobre a linha ${line.code} (${line.name}), sentido ${line.headsign}, no dia ${dateOf(wait.startedAt)}, entre ${timeOf(wait.startedAt)} e ${timeOf(wait.endedAt)}:`,
    items.map((item, index) => `${index + 1}. ${item}`).join('\n'),
    `Contexto: um acompanhamento independente feito com dados públicos da API Olho Vivo registrou que ${evidenceSummary(input)} Esses registros mostram o que ficou visível nos dados públicos e não comprovam, por si só, que alguma viagem deixou de ser realizada. Por isso solicito os registros oficiais.`,
    'Caso parte das informações tenha acesso restrito, peço a parte disponível e a fundamentação da restrição.',
  ].join('\n\n');
}

/**
 * Says how the wait ended, at its end time.
 */
function endingClause(input: DossierInput): string {
  const end = timeOf(input.wait.endedAt);
  return input.wait.outcome === 'boarded' ? `embarquei às ${end}` : `desisti de esperar às ${end}`;
}

/**
 * Writes the 156 complaint fields and text from the wait and the evidence summary.
 */
function sp156Of(input: DossierInput): { fields: Sp156Field[]; text: string } {
  const { line, wait, stopName } = input;
  const date = dateOf(wait.startedAt);
  const start = timeOf(wait.startedAt);
  const end = timeOf(wait.endedAt);
  const headway = headwayMinutes(input);
  const text = [
    `Esperei o ônibus da linha ${line.code} (${line.name}), sentido ${line.headsign}, no ponto ${stopName}, no dia ${date}, das ${start} às ${end} (${minutesOf(input.assessment.waitSecs)} min), e ${endingClause(input)}.`,
    headway === null ? null : `A programação previa um ônibus a cada ${headway} min nesse horário.`,
    `Um acompanhamento independente com dados públicos da API Olho Vivo registrou que ${evidenceSummary(input)}`,
    'Peço que a SPTrans verifique a operação da linha nesse período e informe se houve viagens canceladas ou interrompidas e o motivo.',
  ]
    .filter((sentence): sentence is string => sentence !== null)
    .join(' ');
  return {
    fields: [
      { label: 'Linha', value: `${line.code} – ${line.name}` },
      { label: 'Sentido', value: line.headsign },
      { label: 'Data', value: date },
      { label: 'Horário', value: `das ${start} às ${end}` },
      { label: 'Ponto', value: stopName },
      { label: 'Descrição', value: text },
    ],
    text,
  };
}

/**
 * Writes the short spoken script for a 156 call, ending with the request for the protocol number.
 */
function callScriptOf(input: DossierInput): string[] {
  const { line, wait, stopName } = input;
  const headway = headwayMinutes(input);
  const passes = input.assessment.estimatedPasses.length;
  const coverage = Math.round(input.assessment.coverageRatio * 100);
  const recorded =
    passes === 0
      ? `nenhuma passagem de ônibus da linha estimada no ponto durante a espera, com coleta válida em ${coverage}% do tempo`
      : `${passes} ${passes === 1 ? 'passagem estimada' : 'passagens estimadas'} no ponto durante a espera`;
  return [
    `Olá, quero registrar uma reclamação sobre a linha ${line.code}, ${line.name}, sentido ${line.headsign}.`,
    `No dia ${dateOf(wait.startedAt)}, esperei no ponto ${stopName} das ${timeOf(wait.startedAt)} às ${timeOf(wait.endedAt)}, e ${endingClause(input)}.`,
    headway === null
      ? null
      : `A programação previa um ônibus a cada ${headway} minutos nesse horário, e eu esperei ${minutesOf(input.assessment.waitSecs)} minutos.`,
    `Um acompanhamento com dados públicos da SPTrans registrou ${recorded}.`,
    'Peço que verifiquem se houve viagens canceladas ou interrompidas nesse período.',
    'Pode me informar o número do protocolo, por favor?',
  ].filter((sentence): sentence is string => sentence !== null);
}

/**
 * Builds the dossier of a wait with dossie-v1: the access to information request always, and the 156 complaint and call script only when the band or the wait length point to a problem; no text ever states that a trip did not run.
 */
export function buildDossier(input: DossierInput): Dossier {
  const indication = indicationOf(input);
  const complaintSuggested =
    indication === 'band_below' || indication === 'band_attention' || indication === 'long_wait';
  return {
    indication,
    complaintSuggested,
    explanation: EXPLANATIONS[indication],
    lai: laiText(input),
    sp156: complaintSuggested ? sp156Of(input) : null,
    callScript: complaintSuggested ? callScriptOf(input) : null,
  };
}
