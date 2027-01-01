const messages: Record<string, string> = {
  stop_required: 'Escolha o ponto onde você está esperando.',
  schedule_unavailable:
    'Não conseguimos ler os pontos desta linha agora. Tente de novo em instantes.',
  stop_not_on_line: 'Este ponto não é atendido por esta linha neste sentido. Escolha outro ponto.',
  line_variant_not_found: 'Esta linha não está mais disponível. Busque de novo.',
  wait_too_long: 'A espera passou de 3 horas e não pode virar relato. Descarte e comece de novo.',
  validation_failed:
    'O relato não foi aceito. Confira se o relógio do aparelho está certo, ou descarte esta espera.',
  unauthenticated: 'Sua sessão terminou. Entre de novo para salvar o relato.',
  too_many_requests: 'Muitas tentativas em pouco tempo. Aguarde alguns segundos e tente de novo.',
  network_error: 'Sem conexão agora. Sua espera continua guardada neste aparelho.',
  unexpected_error: 'Algo deu errado do nosso lado. Sua espera continua guardada neste aparelho.',
};

export const DISCARD_CODES = new Set([
  'stop_not_on_line',
  'line_variant_not_found',
  'wait_too_long',
]);

/**
 * Translates an error code of the waiting flow into Portuguese text.
 */
export function waitMessage(code: string | undefined): string | undefined {
  if (code === undefined) {
    return undefined;
  }
  return messages[code] ?? messages.unexpected_error;
}
