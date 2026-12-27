export interface ProtocolReminder {
  protocolNumber: string;
  registeredAt: string;
}

export interface EmailContent {
  subject: string;
  text: string;
}

/**
 * Writes the reminder sent when a 156 protocol, registered on a YYYY-MM-DD date, has gone 10 days without an answer.
 */
export function protocolReminderEmail({
  protocolNumber,
  registeredAt,
}: ProtocolReminder): EmailContent {
  const date = registeredAt.split('-').reverse().join('/');
  return {
    subject: `Seu protocolo ${protocolNumber} completou 10 dias sem resposta`,
    text: [
      'Olá!',
      '',
      `O protocolo ${protocolNumber}, registrado no 156 em ${date}, completou 10 dias sem resposta marcada no Observatório dos Ônibus.`,
      '',
      'Se a Prefeitura já respondeu, marque o protocolo como respondido no app.',
      'Se ainda não houve resposta, você pode cobrar pelo 156 informando o número do protocolo.',
      '',
      'Este é um e-mail automático, não é preciso respondê-lo.',
      'Observatório dos Ônibus',
    ].join('\n'),
  };
}
