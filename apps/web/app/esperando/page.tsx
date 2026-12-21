import type { Metadata } from 'next';

import { WaitFlow } from './wait-flow';

export const metadata: Metadata = { title: 'Estou esperando · Observatório' };

/**
 * Page at /esperando where a person at the stop times the wait and turns it into a report.
 */
export default function WaitingPage() {
  return (
    <div className="px-gutter py-section mx-auto flex w-full max-w-md flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 className="font-display text-3xl font-extrabold text-balance">Estou esperando</h1>
        <p className="text-muted">
          Marque o começo da espera no ponto. Linha, sentido, ponto e horários ficam registrados e
          viram o relato do dossiê.
        </p>
      </header>
      <WaitFlow />
    </div>
  );
}
