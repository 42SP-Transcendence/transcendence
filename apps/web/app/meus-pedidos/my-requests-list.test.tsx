import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MyRequestsList } from './my-requests-list';

class FakeEventSource extends EventTarget {
  static readonly CLOSED = 2;
  static opened: FakeEventSource[] = [];
  readyState = 1;

  /**
   * Records the stream so that the test can drive it.
   */
  constructor(readonly url: string) {
    super();
    FakeEventSource.opened.push(this);
  }

  /**
   * Marks the stream as closed, like the browser does.
   */
  close() {
    this.readyState = FakeEventSource.CLOSED;
  }

  /**
   * Delivers a list of requests as the server would.
   */
  send(requests: unknown) {
    act(() => {
      this.dispatchEvent(new MessageEvent('requests', { data: JSON.stringify(requests) }));
    });
  }

  /**
   * Drops the connection, for good when the browser gives up reopening it.
   */
  drop(readyState: number) {
    this.readyState = readyState;
    act(() => {
      this.dispatchEvent(new Event('error'));
    });
  }
}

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
 * Builds one listed request of line 8000-10 with the given id, day, status and last poll.
 */
function request(
  id: string,
  operatingDay: string,
  status: string,
  directionId = 0,
  lastAttempt: unknown = null,
) {
  return {
    id,
    operatingDay,
    status,
    routeId: '8000-10',
    directionId,
    headsign: directionId === 0 ? 'LAPA' : 'TERM. PQ. D. PEDRO II',
    createdAt: '2026-12-21T15:00:00.000Z',
    lastAttempt,
  };
}

describe('MyRequestsList', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('EventSource', FakeEventSource);
    FakeEventSource.opened = [];
  });

  afterEach(() => {
    vi.useRealTimers();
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

  describe('live updates', () => {
    const ID = '0193a6f2-7c1e-7d4b-9a3e-2f5c8b1d4e71';
    const pending = [request(ID, '2026-12-21', 'pending')];
    const running = [
      request(ID, '2026-12-21', 'running', 0, {
        requestedAt: '2026-12-21T17:03:00.000Z',
        outcome: 'ok',
        vehicleCount: 12,
      }),
    ];

    /**
     * Renders the list with one pending request and waits for its stream to open.
     */
    async function openList() {
      vi.useFakeTimers();
      fetchMock.mockResolvedValueOnce(json(200, pending));
      const view = render(<MyRequestsList />);
      await act(() => vi.advanceTimersByTimeAsync(0));
      expect(screen.getByText('Agendada')).toBeInTheDocument();
      return view;
    }

    it('shows an update from the stream without reloading, and closes it on leaving', async () => {
      const { unmount } = await openList();
      const [stream] = FakeEventSource.opened;
      expect(stream?.url).toBe('/api/monitoring-requests/stream');

      stream?.send(running);

      expect(screen.getByText('Em coleta')).toBeInTheDocument();
      expect(
        screen.getByText('Última consulta às 14:03: 12 ônibus localizados.'),
      ).toBeInTheDocument();
      unmount();
      expect(stream?.readyState).toBe(FakeEventSource.CLOSED);
    });

    it('ignores a malformed event', async () => {
      await openList();

      FakeEventSource.opened[0]?.send([{ id: 'x' }]);

      expect(screen.getByText('Agendada')).toBeInTheDocument();
    });

    it('warns only when the connection stays down, and clears the warning when it returns', async () => {
      await openList();
      const [stream] = FakeEventSource.opened;
      stream?.drop(0);
      await act(() => vi.advanceTimersByTimeAsync(9_000));
      expect(screen.queryByText(/Conexão perdida/)).not.toBeInTheDocument();
      await act(() => vi.advanceTimersByTimeAsync(1_000));
      expect(screen.getByText(/Conexão perdida/)).toBeInTheDocument();
      expect(screen.getByText('Agendada')).toBeInTheDocument();

      act(() => {
        stream?.dispatchEvent(new Event('open'));
      });

      expect(screen.queryByText(/Conexão perdida/)).not.toBeInTheDocument();
    });

    it('opens a new stream when the browser gives up, retrying until the API answers', async () => {
      await openList();
      fetchMock.mockResolvedValueOnce(json(502, null)).mockResolvedValueOnce(json(200, running));
      FakeEventSource.opened[0]?.drop(FakeEventSource.CLOSED);

      await act(() => vi.advanceTimersByTimeAsync(5_000));
      expect(FakeEventSource.opened).toHaveLength(1);
      expect(screen.getByText('Agendada')).toBeInTheDocument();
      await act(() => vi.advanceTimersByTimeAsync(10_000));

      expect(FakeEventSource.opened).toHaveLength(2);
      expect(screen.getByText('Em coleta')).toBeInTheDocument();
    });

    it('asks to sign in when the session ended, and stops retrying', async () => {
      await openList();
      fetchMock.mockResolvedValueOnce(json(401, { statusCode: 401, message: 'unauthenticated' }));
      FakeEventSource.opened[0]?.drop(FakeEventSource.CLOSED);
      await act(() => vi.advanceTimersByTimeAsync(5_000));

      expect(screen.getByRole('alert')).toHaveTextContent(
        'Entre na sua conta para ver seus pedidos.',
      );
      await act(() => vi.advanceTimersByTimeAsync(300_000));
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
  });
});
