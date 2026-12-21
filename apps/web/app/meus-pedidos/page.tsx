import type { Metadata } from 'next';
import Link from 'next/link';

import { MyRequestsList } from './my-requests-list';

export const metadata: Metadata = { title: 'Meus pedidos · Observatório' };

/**
 * Page at /meus-pedidos with the person's monitoring requests and the status of each collection.
 */
export default function MyRequestsPage() {
  return (
    <div className="px-gutter py-section mx-auto flex w-full max-w-2xl flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="font-display text-3xl font-extrabold text-balance">Meus pedidos</h1>
          <p className="text-muted">
            Os acompanhamentos que você pediu, do dia mais recente ao mais antigo.
          </p>
        </div>
        <Link
          href="/monitorar"
          className="bg-button text-button-ink hover:bg-button-hover focus-visible:outline-focus inline-flex min-h-11 items-center rounded-sm px-4 font-bold focus-visible:outline-3 focus-visible:outline-offset-2"
        >
          Novo pedido
        </Link>
      </header>
      <MyRequestsList />
    </div>
  );
}
