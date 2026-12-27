import { buildDossier, DOSSIER_METHOD, type DossierInput } from './dossier.js';
import type { WaitAssessment } from './wait-assessment.js';

const FORBIDDEN =
  /não passou|não circulou|não houve viagem|viagem não (aconteceu|foi realizada)|não rodou/i;

/**
 * Builds a dossier input for a 40-minute wait from 18:00 to 18:40 in São Paulo on 15/12/2026, with the given assessment and band.
 */
function input(
  assessment: Partial<WaitAssessment> = {},
  band: DossierInput['band'] = { verdict: 'compatible', scheduledHeadwaySecs: 600 },
): DossierInput {
  return {
    line: {
      code: '8000-10',
      name: 'Pça. Ramos de Azevedo – Term. Lapa',
      headsign: 'Pça. Ramos De Azevedo',
    },
    stopName: 'Av. Francisco Matarazzo, 1000',
    wait: {
      startedAt: new Date('2026-12-15T21:00:00Z'),
      endedAt: new Date('2026-12-15T21:40:00Z'),
      outcome: 'gave_up',
    },
    assessment: {
      waitSecs: 2400,
      coverageRatio: 1,
      firstObservationAt: new Date('2026-12-15T21:00:00Z'),
      gaps: [],
      estimatedPasses: [],
      scheduledHeadwaySecs: 600,
      initialObservation: null,
      ...assessment,
    },
    band,
  };
}

/**
 * Joins every text of a dossier, to check what it states.
 */
function allText(dossier: ReturnType<typeof buildDossier>): string {
  return [dossier.lai, dossier.sp156?.text ?? '', ...(dossier.callScript ?? [])].join('\n');
}

describe('buildDossier', () => {
  it('is named dossie-v1', () => {
    expect(DOSSIER_METHOD).toBe('dossie-v1');
  });

  it.each([
    ['below', 'band_below'],
    ['attention', 'band_attention'],
  ] as const)('suggests the 156 complaint when the band is %s', (verdict, indication) => {
    const dossier = buildDossier(input({ waitSecs: 300 }, { verdict, scheduledHeadwaySecs: 600 }));

    expect(dossier).toMatchObject({ indication, complaintSuggested: true });
    expect(dossier.sp156).not.toBeNull();
    expect(dossier.callScript).not.toBeNull();
  });

  it('suggests the 156 complaint when the wait is longer than 1.5 times the headway', () => {
    expect(buildDossier(input({ waitSecs: 901 }))).toMatchObject({
      indication: 'long_wait',
      complaintSuggested: true,
    });
    expect(buildDossier(input({ waitSecs: 900 }))).toMatchObject({
      indication: 'none',
      complaintSuggested: false,
      sp156: null,
      callScript: null,
    });
  });

  it('suggests only the LAI request when the band is not estimable, however long the wait', () => {
    const dossier = buildDossier(
      input({ waitSecs: 2400 }, { verdict: 'not_estimable', scheduledHeadwaySecs: 600 }),
    );

    expect(dossier).toMatchObject({
      indication: 'band_not_estimable',
      complaintSuggested: false,
      sp156: null,
      callScript: null,
    });
    expect(dossier.explanation).toContain('menos de 70%');
  });

  it('uses the headway of the frozen schedule when there is no band assessment', () => {
    expect(buildDossier(input({ waitSecs: 2400, scheduledHeadwaySecs: 600 }, null))).toMatchObject({
      indication: 'long_wait',
    });
  });

  it.each([
    ['no scheduled headway', { waitSecs: 2400, scheduledHeadwaySecs: null }],
    ['a wait within 1.5 times the headway', { waitSecs: 900, scheduledHeadwaySecs: 600 }],
  ])('never claims the collection showed no problem without a band, with %s', (_label, wait) => {
    const dossier = buildDossier(input(wait, null));

    expect(dossier).toMatchObject({
      indication: 'band_not_assessed',
      complaintSuggested: false,
      sp156: null,
      callScript: null,
    });
    expect(dossier.explanation).not.toContain('não mostrou indício');
  });

  it('always writes the LAI request with the line, direction, day and São Paulo times', () => {
    const { lai } = buildDossier(input());

    expect(lai).toContain('Lei Federal 12.527/2011');
    expect(lai).toContain(
      'linha 8000-10 (Pça. Ramos de Azevedo – Term. Lapa), sentido Pça. Ramos De Azevedo, no dia 15/12/2026, entre 18:00 e 18:40',
    );
    expect(lai).toContain('não comprovam, por si só, que alguma viagem deixou de ser realizada');
  });

  it('asks in the LAI request for every stretch the collection did not cover, without blaming SPTrans for it', () => {
    const { lai } = buildDossier(
      input({
        gaps: [
          {
            start: new Date('2026-12-15T21:00:00Z'),
            end: new Date('2026-12-15T21:05:00Z'),
            cause: 'before_collection',
          },
          {
            start: new Date('2026-12-15T21:10:00Z'),
            end: new Date('2026-12-15T21:20:00Z'),
            cause: 'sptrans',
          },
          {
            start: new Date('2026-12-15T21:30:00Z'),
            end: new Date('2026-12-15T21:32:00Z'),
            cause: 'ours',
          },
        ],
      }),
    );

    expect(lai).toContain(
      '6. Em especial, os registros de localização entre 18:00 e 18:05, entre 18:10 e 18:20, entre 18:30 e 18:32, trechos que o acompanhamento independente não cobriu.',
    );
    expect(lai).not.toContain('a consulta pública não trouxe dados');
    expect(lai).toContain(
      'A coleta da linha só começou às 18:05; o trecho anterior não foi observado.',
    );
    expect(lai).toContain('Entre 18:10 e 18:20, a API Olho Vivo não trouxe posições atualizadas.');
    expect(lai).toContain(
      'Entre 18:30 e 18:32, a coleta do observatório falhou; esse trecho não é atribuído à SPTrans.',
    );
  });

  it('fills the 156 fields in order and ends the call script asking for the protocol number', () => {
    const dossier = buildDossier(
      input(
        {
          estimatedPasses: [
            {
              vehiclePrefix: '11001',
              departedAt: new Date('2026-12-15T20:50:00Z'),
              estimatedAt: new Date('2026-12-15T21:12:00Z'),
            },
          ],
        },
        { verdict: 'below', scheduledHeadwaySecs: 600 },
      ),
    );

    expect(dossier.sp156?.fields.map((field) => field.label)).toEqual([
      'Linha',
      'Sentido',
      'Data',
      'Horário',
      'Ponto',
      'Descrição',
    ]);
    expect(dossier.sp156?.fields[3]?.value).toBe('das 18:00 às 18:40');
    expect(dossier.sp156?.text).toContain('e desisti de esperar às 18:40');
    expect(dossier.sp156?.text).toContain(
      'A programação previa um ônibus a cada 10 min nesse horário.',
    );
    expect(dossier.sp156?.text).toContain(
      '1 passagem de ônibus da linha foi estimada no ponto entre 18:00 e 18:40, às 18:12',
    );
    expect(dossier.callScript).toHaveLength(6);
    expect(dossier.callScript?.at(-1)).toBe('Pode me informar o número do protocolo, por favor?');
  });

  it('says the person boarded when they did', () => {
    const dossier = buildDossier({
      ...input({}, { verdict: 'below', scheduledHeadwaySecs: 600 }),
      wait: {
        startedAt: new Date('2026-12-15T21:00:00Z'),
        endedAt: new Date('2026-12-15T21:40:00Z'),
        outcome: 'boarded',
      },
    });

    expect(dossier.callScript?.[1]).toContain('e embarquei às 18:40.');
  });

  it.each([
    [
      'no pass and full coverage',
      input({ waitSecs: 2400 }, { verdict: 'below', scheduledHeadwaySecs: 600 }),
    ],
    ['no pass and no coverage', input({ coverageRatio: 0, waitSecs: 2400 })],
    [
      'a band that is not estimable',
      input({}, { verdict: 'not_estimable', scheduledHeadwaySecs: 600 }),
    ],
  ])('never states that a trip did not run, with %s', (_label, value) => {
    expect(allText(buildDossier(value))).not.toMatch(FORBIDDEN);
  });
});
