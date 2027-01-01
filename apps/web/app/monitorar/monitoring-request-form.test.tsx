import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MonitoringRequestForm } from './monitoring-request-form';

const TOWARD_LAPA = '0193a6f2-7c1e-7d4b-9a3e-2f5c8b1d4e60';
const TOWARD_CENTER = '0193a6f2-7c1e-7d4b-9a3e-2f5c8b1d4e61';

const lines = [
  {
    routeId: '8000-10',
    longName: 'Lapa - Term. Pq. D. Pedro II',
    variants: [
      { id: TOWARD_LAPA, directionId: 0, headsign: 'Lapa' },
      { id: TOWARD_CENTER, directionId: 1, headsign: 'Term. Pq. D. Pedro II' },
    ],
  },
];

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
 * Types a query and runs the search.
 */
async function searchFor(query: string) {
  await userEvent.type(screen.getByRole('searchbox', { name: 'Linha' }), query);
  await userEvent.click(screen.getByRole('button', { name: 'Buscar' }));
}

describe('MonitoringRequestForm', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-21T15:00:00Z'));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it('asks for at least two characters before searching', async () => {
    render(<MonitoringRequestForm />);
    await searchFor('8');

    expect(screen.getByRole('searchbox', { name: 'Linha' })).toHaveAccessibleDescription(
      expect.stringContaining('Digite pelo menos 2 letras ou números.'),
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('searches, then requests the chosen direction on the chosen day', async () => {
    fetchMock.mockResolvedValueOnce(json(200, lines)).mockResolvedValueOnce(
      json(200, {
        id: '0193a6f2-7c1e-7d4b-9a3e-2f5c8b1d4e70',
        collectionJobId: '0193a6f2-7c1e-7d4b-9a3e-2f5c8b1d4e71',
        lineVariantId: TOWARD_CENTER,
        operatingDay: '2026-12-22',
        created: true,
      }),
    );
    render(<MonitoringRequestForm />);
    await searchFor('lapa');

    expect(fetchMock).toHaveBeenCalledWith('/api/lines?q=lapa', { credentials: 'include' });
    expect(await screen.findByText('1 linha encontrada.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: 'Sentido Term. Pq. D. Pedro II' }));
    await userEvent.selectOptions(screen.getByLabelText('Dia'), 'Amanhã, ter., 22/12');
    await userEvent.click(screen.getByRole('button', { name: 'Pedir acompanhamento' }));

    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'Pedido feito: a linha 8000-10, sentido term. pq. d. pedro ii, será acompanhada em ter., 22/12.',
      ),
    );
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/monitoring-requests',
      expect.objectContaining({
        method: 'POST',
        credentials: 'include',
        body: JSON.stringify({ lineVariantId: TOWARD_CENTER, operatingDay: '2026-12-22' }),
      }),
    );
    expect(screen.getByRole('link', { name: 'Ver meus pedidos' })).toHaveAttribute(
      'href',
      '/meus-pedidos',
    );
  });

  it('offers today and the next seven days in São Paulo', async () => {
    vi.setSystemTime(new Date('2026-12-22T02:30:00Z'));
    fetchMock.mockResolvedValueOnce(json(200, lines));
    render(<MonitoringRequestForm />);
    await searchFor('8000');

    const options = (await screen.findAllByRole('option')).map((option) => option.textContent);
    expect(options).toHaveLength(8);
    expect(options[0]).toBe('Hoje, seg., 21/12');
    expect(options[7]).toBe('seg., 28/12');
  });

  it('tells the person when the request already existed', async () => {
    fetchMock.mockResolvedValueOnce(json(200, lines)).mockResolvedValueOnce(
      json(200, {
        id: '0193a6f2-7c1e-7d4b-9a3e-2f5c8b1d4e70',
        collectionJobId: '0193a6f2-7c1e-7d4b-9a3e-2f5c8b1d4e71',
        lineVariantId: TOWARD_LAPA,
        operatingDay: '2026-12-21',
        created: false,
      }),
    );
    render(<MonitoringRequestForm />);
    await searchFor('8000');
    await userEvent.click(await screen.findByRole('radio', { name: 'Sentido Lapa' }));
    await userEvent.click(screen.getByRole('button', { name: 'Pedir acompanhamento' }));

    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('O pedido continua valendo.'),
    );
  });

  it('asks for a direction before sending', async () => {
    fetchMock.mockResolvedValueOnce(json(200, lines));
    render(<MonitoringRequestForm />);
    await searchFor('8000');
    await userEvent.click(await screen.findByRole('button', { name: 'Pedir acompanhamento' }));

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Escolha a linha e o sentido que você quer acompanhar.',
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('says when no line matches', async () => {
    fetchMock.mockResolvedValueOnce(json(200, []));
    render(<MonitoringRequestForm />);
    await searchFor('xyz');

    expect(await screen.findByText('Nenhuma linha encontrada para “xyz”.')).toBeInTheDocument();
  });

  it.each([
    ['too_many_open_requests', 'Você já tem 5 pedidos para hoje ou para os próximos dias.'],
    ['collector_full', 'O coletor já está no limite de linhas acompanhadas neste dia.'],
    ['collection_day_over', 'A coleta deste dia já terminou. Escolha outro dia.'],
  ])('announces a 409 %s', async (code, text) => {
    fetchMock
      .mockResolvedValueOnce(json(200, lines))
      .mockResolvedValueOnce(json(409, { statusCode: 409, message: code }));
    render(<MonitoringRequestForm />);
    await searchFor('8000');
    await userEvent.click(await screen.findByRole('radio', { name: 'Sentido Lapa' }));
    await userEvent.click(screen.getByRole('button', { name: 'Pedir acompanhamento' }));

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(text));
  });

  it('sends a signed-out person to the sign-in page', async () => {
    fetchMock.mockResolvedValueOnce(json(401, { statusCode: 401, message: 'unauthenticated' }));
    render(<MonitoringRequestForm />);
    await searchFor('8000');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Você precisa entrar na sua conta para pedir um acompanhamento.',
    );
    expect(screen.getByRole('link', { name: 'Entrar' })).toHaveAttribute('href', '/entrar');
  });
});
