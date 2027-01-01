import {
  newComplaintProtocolSchema,
  PROTOCOL_NUMBER_MAX_LENGTH,
  protocolAnswerSchema,
} from './complaint-protocol.js';

const valid = { channel: 'sp156', protocolNumber: '2026-0012345', registeredAt: '2026-12-16' };

/**
 * Returns the field and code of every issue found in the input.
 */
function issuesOf(input: unknown): [string, string][] {
  const result = newComplaintProtocolSchema.safeParse(input);
  return (result.error?.issues ?? []).map((issue) => [issue.path.join('.'), issue.message]);
}

describe('newComplaintProtocolSchema', () => {
  it.each(['sp156', 'lai'])('accepts a protocol of the %s channel', (channel) => {
    expect(newComplaintProtocolSchema.parse({ ...valid, channel })).toEqual({ ...valid, channel });
  });

  it('trims the number and writes its letters in upper case, so it is stored in one form', () => {
    expect(
      newComplaintProtocolSchema.parse({ ...valid, protocolNumber: '  ab12/2026 ' }).protocolNumber,
    ).toBe('AB12/2026');
  });

  it('names every missing field', () => {
    expect(issuesOf({})).toEqual([
      ['channel', 'channel_required'],
      ['protocolNumber', 'protocol_number_required'],
      ['registeredAt', 'registered_at_required'],
    ]);
  });

  it.each([
    [{ channel: 'telefone' }, 'channel', 'channel_invalid'],
    [{ protocolNumber: '   ' }, 'protocolNumber', 'protocol_number_required'],
    [{ protocolNumber: 'protocolo' }, 'protocolNumber', 'protocol_number_invalid'],
    [{ protocolNumber: '123 456' }, 'protocolNumber', 'protocol_number_invalid'],
    [
      { protocolNumber: '1'.repeat(PROTOCOL_NUMBER_MAX_LENGTH + 1) },
      'protocolNumber',
      'protocol_number_too_long',
    ],
    [{ registeredAt: '16/12/2026' }, 'registeredAt', 'registered_at_invalid'],
    [{ registeredAt: '2026-02-30' }, 'registeredAt', 'registered_at_invalid'],
  ])('refuses %j', (change, field, code) => {
    expect(issuesOf({ ...valid, ...change })).toEqual([[field, code]]);
  });
});

describe('protocolAnswerSchema', () => {
  it('accepts a calendar date', () => {
    expect(protocolAnswerSchema.parse({ answeredAt: '2026-12-20' })).toEqual({
      answeredAt: '2026-12-20',
    });
  });

  it.each([
    [{}, 'answered_at_required'],
    [{ answeredAt: '20/12/2026' }, 'answered_at_invalid'],
    [{ answeredAt: '2026-02-30' }, 'answered_at_invalid'],
  ])('refuses %j', (input, code) => {
    expect(protocolAnswerSchema.safeParse(input).error?.issues[0]?.message).toBe(code);
  });
});
