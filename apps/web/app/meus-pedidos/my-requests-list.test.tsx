import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MyRequestsList } from './my-requests-list';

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
 * Builds one listed request of line 8000-10 with the given id, day and status.
 */
function request(id: string, operatingDay: string, status: string, directionId = 0) {
  return {
    id,
    operatingDay,
    status,
    routeId: '8000-10',
    directionId,
    headsign: directionId === 0 ? 'LAPA' : 'TERM. PQ. D. PEDRO II',
    createdAt: '2026-12-21T15:00:00.000Z',
  };
}

describe('MyRequestsList', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it('lists each request with its direction, day and status', async () => {
    fetchMock.mockResolvedValueOnce(
      json(200, [
        request('0193a6f2-7c1e-7d4b-9a3e-2f5c8b1d4e72', '2026-12-22', 'pending', 1),
        request('0193a6f2-7c1e-7d4b-9a3e-2f5c8b1d4e71', '2026-12-21', 'running'),
        request('0193a6f2-7c1e-7d4b-9a3e-2f5c8b1d4e70', '2026-12-18', 'done'),
        request('0193a6f2-7c1e-7d4b-9a3e-2f5c8b1d4e69', '2026-12-17', 'failed'),
      ]),
    );
    render(<MyRequestsList />);

    const items = await screen.findAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      '8000-10Sentido TERM. PQ. D. PEDRO IIter., 22/12Agendada',
      '8000-10Sentido LAPAseg., 21/12Em coleta',
      '8000-10Sentido LAPAsex., 18/12Concluída',
      '8000-10Sentido LAPAqui., 17/12Interrompida',
    ]);
    expect(fetchMock).toHaveBeenCalledWith('/api/monitoring-requests', { credentials: 'include' });
  });

  it('invites the person to make a first request', async () => {
    fetchMock.mockResolvedValueOnce(json(200, []));
    render(<MyRequestsList />);

    expect(
      await screen.findByText(/Você ainda não pediu nenhum acompanhamento/),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Pedir acompanhamento' })).toHaveAttribute(
      'href',
      '/monitorar',
    );
  });

  it('sends a signed-out person to the sign-in page', async () => {
    fetchMock.mockResolvedValueOnce(json(401, { statusCode: 401, message: 'unauthenticated' }));
    render(<MyRequestsList />);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Entre na sua conta para ver seus pedidos.',
    );
    expect(screen.getByRole('link', { name: 'Entrar' })).toHaveAttribute('href', '/entrar');
  });

  it('announces a network failure', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    render(<MyRequestsList />);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível conectar ao servidor.',
    );
  });
});
