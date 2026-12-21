'use client';

import type { CollectionStatus, MyMonitoringRequest } from '@transcendence/schemas';
import { LineCode } from '@transcendence/ui';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import {
  directionLabel,
  lastAttemptLabel,
  monitoringMessage,
  STATUS_LABELS,
} from '../../lib/monitoring-messages';
import { watchMyMonitoring } from '../../lib/monitoring-stream';
import { formatOperatingDay } from '../../lib/operating-days';

type Listing =
  | { status: 'loading' }
  | { status: 'failed'; code: string }
  | { status: 'done'; requests: MyMonitoringRequest[] };

const statusStyle: Record<CollectionStatus, string> = {
  pending: 'bg-warn-soft border-warn',
  running: 'bg-night text-night-ink border-led',
  done: 'bg-ok-soft border-ok',
  failed: 'bg-alert-soft border-alert',
};

const linkStyle =
  'text-ink focus-visible:outline-focus rounded-sm font-bold underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-offset-2';

/**
 * Lists the signed-in person's monitoring requests with the status and last poll of each collection, updated live.
 */
export function MyRequestsList() {
  const [listing, setListing] = useState<Listing>({ status: 'loading' });
  const [live, setLive] = useState(true);

  useEffect(
    () =>
      watchMyMonitoring({
        onRequests: (requests) => setListing({ status: 'done', requests }),
        onConnection: setLive,
        onFailure: (code) =>
          setListing((current) =>
            current.status === 'done' && code !== 'unauthenticated'
              ? current
              : { status: 'failed', code },
          ),
      }),
    [],
  );

  if (listing.status === 'loading') {
    return (
      <p role="status" className="text-muted">
        Carregando seus pedidos…
      </p>
    );
  }
  if (listing.status === 'failed') {
    return (
      <p role="alert" className="border-alert bg-alert-soft rounded-sm border-l-4 px-4 py-3">
        {listing.code === 'unauthenticated'
          ? 'Entre na sua conta para ver seus pedidos.'
          : monitoringMessage(listing.code)}{' '}
        {listing.code === 'unauthenticated' ? (
          <Link href="/entrar" className={linkStyle}>
            Entrar
          </Link>
        ) : null}
      </p>
    );
  }
  if (listing.requests.length === 0) {
    return (
      <p className="text-muted">
        Você ainda não pediu nenhum acompanhamento.{' '}
        <Link href="/monitorar" className={linkStyle}>
          Pedir acompanhamento
        </Link>
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <p role="status" className="text-muted">
        {live
          ? null
          : 'Conexão perdida. Tentando de novo; o que aparece aqui pode estar desatualizado.'}
      </p>
      <ul className="flex flex-col gap-3">
        {listing.requests.map((request) => (
          <li
            key={request.id}
            className="border-line bg-surface flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4"
          >
            <div className="flex min-w-0 flex-col gap-1">
              <div className="flex flex-wrap items-baseline gap-x-3">
                <LineCode code={request.routeId} tone="sign" size="md" />
                <span className="font-bold">
                  {directionLabel(request.headsign, request.directionId)}
                </span>
              </div>
              <p className="text-muted">{formatOperatingDay(request.operatingDay)}</p>
              {request.lastAttempt ? (
                <p className="text-muted text-sm">{lastAttemptLabel(request.lastAttempt)}</p>
              ) : null}
            </div>
            <p
              aria-live="polite"
              className={`rounded-sm border-l-4 px-3 py-1 font-bold ${statusStyle[request.status]}`}
            >
              {STATUS_LABELS[request.status]}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
