import {
  type CollectionStatus,
  type LastCollectionAttempt,
  LINE_SEARCH_MIN_LENGTH,
} from '@transcendence/schemas';

import { formatClockTime } from './operating-days';

const messages: Record<string, string> = {
  query_too_short: `Digite pelo menos ${LINE_SEARCH_MIN_LENGTH} letras ou números.`,
  query_too_long: 'A busca ficou longa demais. Use só o código ou o nome da linha.',
  variant_required: 'Escolha a linha e o sentido que você quer acompanhar.',
  unauthenticated: 'Você precisa entrar na sua conta para pedir um acompanhamento.',
  line_variant_not_found: 'Esta linha não está mais disponível. Busque de novo.',
  collection_day_over: 'A coleta deste dia já terminou. Escolha outro dia.',
  operating_day_too_far: 'Só é possível pedir até 7 dias à frente.',
  too_many_open_requests:
    'Você já tem 5 pedidos para hoje ou para os próximos dias. Espere um desses dias passar para pedir outro.',
  collector_full:
    'O coletor já está no limite de linhas acompanhadas neste dia. Escolha outro dia ou um sentido que já esteja sendo acompanhado.',
  validation_failed: 'O pedido não foi aceito. Busque a linha e tente de novo.',
  too_many_requests: 'Muitas tentativas em pouco tempo. Aguarde alguns segundos e tente de novo.',
  network_error: 'Não foi possível conectar ao servidor. Verifique sua internet e tente de novo.',
  unexpected_error: 'Algo deu errado do nosso lado. Tente de novo em instantes.',
};

export const STATUS_LABELS: Record<CollectionStatus, string> = {
  pending: 'Agendada',
  running: 'Em coleta',
  done: 'Concluída',
  failed: 'Interrompida',
};

const failedAttempts: Record<Exclude<LastCollectionAttempt['outcome'], 'ok'>, string> = {
  empty: 'nenhum ônibus localizado',
  stale: 'a SPTrans devolveu posições antigas',
  source_unavailable: 'a SPTrans não respondeu',
  auth_failed: 'falha do nosso lado',
  collector_failed: 'falha do nosso lado',
};

/**
 * Tells when a collection was last polled and what came back, without ever saying that a trip did not run.
 */
export function lastAttemptLabel({
  requestedAt,
  outcome,
  vehicleCount,
}: LastCollectionAttempt): string {
  const found =
    outcome === 'ok'
      ? `${vehicleCount} ${vehicleCount === 1 ? 'ônibus localizado' : 'ônibus localizados'}`
      : failedAttempts[outcome];
  return `Última consulta às ${formatClockTime(requestedAt)}: ${found}.`;
}

/**
 * Translates a monitoring error code from the screen or the API into Portuguese text.
 */
export function monitoringMessage(code: string | undefined): string | undefined {
  if (code === undefined) {
    return undefined;
  }
  return messages[code] ?? messages.unexpected_error;
}

/**
 * Names a direction by its destination, falling back to its GTFS number when the feed has no headsign.
 */
export function directionLabel(headsign: string | null, directionId: 0 | 1): string {
  return headsign ? `Sentido ${headsign}` : `Sentido ${directionId === 0 ? 'ida' : 'volta'}`;
}
