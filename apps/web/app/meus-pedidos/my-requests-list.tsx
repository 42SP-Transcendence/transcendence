'use client';

import type { CollectionStatus, MyMonitoringRequest } from '@transcendence/schemas';
import { LineCode } from '@transcendence/ui';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { ApiRequestError, listMyMonitoring } from '../../lib/monitoring-client';
import { directionLabel, monitoringMessage, STATUS_LABELS } from '../../lib/monitoring-messages';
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
 * Lists the signed-in person's monitoring requests with the status of each collection.
 */
export function MyRequestsList() {
  const [listing, setListing] = useState<Listing>({ status: 'loading' });

  useEffect(() => {
    let active = true;
    listMyMonitoring().then(
      (requests) => {
        if (active) {
          setListing({ status: 'done', requests });
        }
      },
      (error: unknown) => {
        if (active) {
          setListing({
            status: 'failed',
            code: error instanceof ApiRequestError ? error.code : 'unexpected_error',
          });
        }
      },
    );
    return () => {
      active = false;
    };
  }, []);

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
          </div>
          <p className={`rounded-sm border-l-4 px-3 py-1 font-bold ${statusStyle[request.status]}`}>
            {STATUS_LABELS[request.status]}
          </p>
        </li>
      ))}
    </ul>
  );
}
