import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { WaitFlow } from './wait-flow';

const VARIANT_ID = '0193a6f2-7c1e-7d4b-9a3e-2f5c8b1d4e60';
const REPORT_ID = '0193a6f2-7c1e-7d4b-9a3e-2f5c8b1d4e80';
const STORAGE_KEY = 'observatorio:espera';

const lines = [
  {
    routeId: '8000-10',
    longName: 'Lapa - Term. Pq. D. Pedro II',
    variants: [{ id: VARIANT_ID, directionId: 0, headsign: 'Lapa' }],
  },
];

const schedule = {
  stops: [
    { stopId: '260015039', name: 'Term. Pq. D. Pedro II', arrivalOffsetSecs: 0 },
    { stopId: '260015040', name: 'R. Guaicurus', arrivalOffsetSecs: 600 },
  ],
  bands: [{ startSecs: 79_200, endSecs: 86_399, headwaySecs: 600 }],
};

const monitoring = {
  id: '0193a6f2-7c1e-7d4b-9a3e-2f5c8b1d4e70',
  collectionJobId: '0193a6f2-7c1e-7d4b-9a3e-2f5c8b1d4e71',
  lineVariantId: VARIANT_ID,
  operatingDay: '2026-12-21',
  created: true,
};

/**
 * Builds a fetch Response with a JSON body.
 */
function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/**
 * Searches line 8000, picks its direction and stop and starts the wait.
 */
async function startWaiting() {
  await userEvent.type(await screen.findByRole('searchbox', { name: 'Linha' }), '8000');
  await userEvent.click(screen.getByRole('button', { name: 'Buscar' }));
  await userEvent.click(await screen.findByRole('radio', { name: 'Sentido Lapa' }));
  await userEvent.selectOptions(await screen.findByLabelText('Ponto'), 'R. Guaicurus');
  await userEvent.click(screen.getByRole('button', { name: 'Comecei a esperar' }));
}

/**
 * Returns the body sent in the fetch call to the given path.
 */
function bodySentTo(fetchMock: ReturnType<typeof vi.fn<typeof fetch>>, path: string): unknown {
  const call = fetchMock.mock.calls.find(([url]) => url === path);
  return JSON.parse(String(call?.[1]?.body));
}

describe('WaitFlow', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-22T02:50:00Z'));
    vi.stubGlobal('fetch', fetchMock);
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it('times a wait that crosses midnight and stores it with the right instants', async () => {
    fetchMock
      .mockResolvedValueOnce(json(200, lines))
      .mockResolvedValueOnce(json(200, schedule))
      .mockResolvedValueOnce(json(200, monitoring))
      .mockResolvedValueOnce(json(201, { id: REPORT_ID }))
      .mockResolvedValueOnce(json(409, { statusCode: 409, message: 'collection_not_finished' }));
    render(<WaitFlow />);
    await startWaiting();

    expect(screen.getByText('Esperando desde 23:50')).toBeInTheDocument();
    expect(
      screen.getByText('Intervalo programado: 10 min. Referência de 1,5 vez: 15 min.'),
    ).toBeInTheDocument();
    expect(await screen.findByText(/A coleta desta linha começou agora/)).toBeInTheDocument();
    expect(bodySentTo(fetchMock, '/api/monitoring-requests')).toEqual({
      lineVariantId: VARIANT_ID,
      operatingDay: '2026-12-21',
    });

    vi.setSystemTime(new Date('2026-12-22T03:20:00Z'));
    await userEvent.click(screen.getByRole('button', { name: 'Embarquei' }));

    expect(await screen.findByText('Relato salvo.')).toBeInTheDocument();
    expect(screen.getByText('Embarquei: esperou das 23:50 às 00:20 (30:00).')).toBeInTheDocument();
    expect(
      screen.getByText(/O dossiê fica pronto quando a coleta do dia terminar/),
    ).toBeInTheDocument();
    expect(bodySentTo(fetchMock, '/api/wait-reports')).toEqual({
      lineVariantId: VARIANT_ID,
      stopId: '260015040',
      startedAt: '2026-12-22T02:50:00.000Z',
      endedAt: '2026-12-22T03:20:00.000Z',
      outcome: 'boarded',
    });
    expect(fetchMock).toHaveBeenLastCalledWith(
      `/api/wait-reports/${REPORT_ID}/dossier`,
      expect.objectContaining({ method: 'POST' }),
    );
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('shows the dossier explanation when it is ready', async () => {
    fetchMock
      .mockResolvedValueOnce(json(200, lines))
      .mockResolvedValueOnce(json(200, schedule))
      .mockResolvedValueOnce(json(200, { ...monitoring, created: false }))
      .mockResolvedValueOnce(json(201, { id: REPORT_ID }))
      .mockResolvedValueOnce(
        json(200, {
          id: '0193a6f2-7c1e-7d4b-9a3e-2f5c8b1d4e90',
          explanation: 'A espera passou de 1,5 vez o intervalo programado.',
          complaintSuggested: true,
        }),
      );
    render(<WaitFlow />);
    await startWaiting();
    expect(
      await screen.findByText('Esta linha já estava sendo acompanhada hoje.'),
    ).toBeInTheDocument();
    vi.setSystemTime(new Date('2026-12-22T03:10:00Z'));
    await userEvent.click(screen.getByRole('button', { name: 'Desisti' }));

    expect(await screen.findByRole('heading', { name: 'Dossiê gerado' })).toBeInTheDocument();
    expect(
      screen.getByText('A espera passou de 1,5 vez o intervalo programado.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('O dossiê sugere registrar uma reclamação no 156.'),
    ).toBeInTheDocument();
  });

  it('asks for the stop before starting', async () => {
    fetchMock.mockResolvedValueOnce(json(200, lines)).mockResolvedValueOnce(json(200, schedule));
    render(<WaitFlow />);
    await userEvent.type(await screen.findByRole('searchbox', { name: 'Linha' }), '8000');
    await userEvent.click(screen.getByRole('button', { name: 'Buscar' }));
    await userEvent.click(await screen.findByRole('radio', { name: 'Sentido Lapa' }));
    await screen.findByLabelText('Ponto');
    await userEvent.click(screen.getByRole('button', { name: 'Comecei a esperar' }));

    expect(screen.getByLabelText('Ponto')).toHaveAccessibleDescription(
      'Escolha o ponto onde você está esperando.',
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('offers once a stop that a circular line serves twice', async () => {
    const circular = {
      ...schedule,
      stops: [
        ...schedule.stops,
        { stopId: '260015039', name: 'Term. Pq. D. Pedro II', arrivalOffsetSecs: 1200 },
      ],
    };
    fetchMock.mockResolvedValueOnce(json(200, lines)).mockResolvedValueOnce(json(200, circular));
    render(<WaitFlow />);
    await userEvent.type(await screen.findByRole('searchbox', { name: 'Linha' }), '8000');
    await userEvent.click(screen.getByRole('button', { name: 'Buscar' }));
    await userEvent.click(await screen.findByRole('radio', { name: 'Sentido Lapa' }));
    await screen.findByLabelText('Ponto');

    expect(screen.getAllByRole('option', { name: 'Term. Pq. D. Pedro II' })).toHaveLength(1);
  });

  it('keeps waiting when the collection cannot be requested', async () => {
    fetchMock
      .mockResolvedValueOnce(json(200, lines))
      .mockResolvedValueOnce(json(200, schedule))
      .mockResolvedValueOnce(json(409, { statusCode: 409, message: 'too_many_open_requests' }));
    render(<WaitFlow />);
    await startWaiting();

    expect(
      await screen.findByText(
        'Não conseguimos pedir a coleta agora. A espera continua sendo registrada.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Embarquei' })).toBeEnabled();
  });

  it('keeps an unsaved report on the device and sends it again', async () => {
    fetchMock
      .mockResolvedValueOnce(json(200, lines))
      .mockResolvedValueOnce(json(200, schedule))
      .mockResolvedValueOnce(json(200, monitoring))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(json(201, { id: REPORT_ID }))
      .mockResolvedValueOnce(json(409, { statusCode: 409, message: 'assessment_pending' }));
    render(<WaitFlow />);
    await startWaiting();
    await screen.findByText(/A coleta desta linha começou agora/);
    vi.setSystemTime(new Date('2026-12-22T03:00:00Z'));
    await userEvent.click(screen.getByRole('button', { name: 'Embarquei' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Sem conexão agora. Sua espera continua guardada neste aparelho.',
    );
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}')).toMatchObject({
      endedAt: '2026-12-22T03:00:00.000Z',
      outcome: 'boarded',
    });
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));

    expect(await screen.findByText('Relato salvo.')).toBeInTheDocument();
  });

  it('resumes a wait kept on the device after a reload', async () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        lineVariantId: VARIANT_ID,
        routeId: '8000-10',
        direction: 'Sentido Lapa',
        stopId: '260015040',
        stopName: 'R. Guaicurus',
        startedAt: '2026-12-22T02:30:00.000Z',
        headwaySecs: 600,
        monitoring: 'created',
      }),
    );
    render(<WaitFlow />);

    expect(await screen.findByText('Esperando desde 23:30')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Você já espera mais de 1,5 vez o intervalo programado.',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('discards the wait only after confirming', async () => {
    fetchMock
      .mockResolvedValueOnce(json(200, lines))
      .mockResolvedValueOnce(json(200, schedule))
      .mockResolvedValueOnce(json(200, monitoring));
    render(<WaitFlow />);
    await startWaiting();
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Continuar esperando' }));
    expect(screen.getByRole('button', { name: 'Embarquei' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    await act(async () => {
      await userEvent.click(screen.getByRole('button', { name: 'Sim, descartar' }));
    });

    expect(await screen.findByRole('searchbox', { name: 'Linha' })).toBeInTheDocument();
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('refuses to store a wait longer than three hours', async () => {
    fetchMock
      .mockResolvedValueOnce(json(200, lines))
      .mockResolvedValueOnce(json(200, schedule))
      .mockResolvedValueOnce(json(200, monitoring));
    render(<WaitFlow />);
    await startWaiting();
    vi.setSystemTime(new Date('2026-12-22T06:00:00Z'));
    await userEvent.click(screen.getByRole('button', { name: 'Desisti' }));

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('A espera passou de 3 horas'),
    );
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
