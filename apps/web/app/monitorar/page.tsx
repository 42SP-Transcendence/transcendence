import type { Metadata } from 'next';

import { MonitoringRequestForm } from './monitoring-request-form';

export const metadata: Metadata = { title: 'Pedir acompanhamento · Observatório' };

/**
 * Page at /monitorar where a person picks a line, a direction and a day to be monitored.
 */
export default function MonitoringRequestPage() {
  return (
    <div className="px-gutter py-section mx-auto flex w-full max-w-2xl flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 className="font-display text-3xl font-extrabold text-balance">Pedir acompanhamento</h1>
        <p className="text-muted">
          Escolha a linha, o sentido e o dia. O Observatório registra a posição dos ônibus durante o
          dia todo e compara com a tabela da SPTrans.
        </p>
      </header>
      <MonitoringRequestForm />
    </div>
  );
}
