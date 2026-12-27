import { MailReminderSender } from './mail-reminder.sender';

describe('MailReminderSender', () => {
  it('emails the owner with the number and the date as registered', async () => {
    const sent: string[][] = [];
    const sender = new MailReminderSender({
      /**
       * Records the email instead of delivering it.
       */
      send: async (...email) => {
        sent.push(email);
      },
    });

    await sender.send({
      id: 'protocol-1',
      email: 'ana@exemplo.com',
      protocolNumber: '2026-0012345',
      registeredAt: '2026-12-16',
    });

    expect(sent).toEqual([
      [
        'ana@exemplo.com',
        'Seu protocolo 2026-0012345 completou 10 dias sem resposta',
        expect.stringContaining('registrado no 156 em 16/12/2026'),
      ],
    ]);
  });
});
