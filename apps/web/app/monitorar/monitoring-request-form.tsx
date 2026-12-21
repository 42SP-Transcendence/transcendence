'use client';

import type { MonitoringRequest } from '@transcendence/schemas';
import Link from 'next/link';
import { type FormEvent, useState } from 'react';

import { FormAlert } from '../../components/form-alert';
import { type ChosenDirection, LinePicker, linkStyle } from '../../components/line-picker';
import { SubmitButton } from '../../components/submit-button';
import { errorCodeOf } from '../../lib/api-client';
import { requestMonitoring } from '../../lib/monitoring-client';
import { monitoringMessage } from '../../lib/monitoring-messages';
import { formatOperatingDay, upcomingDays } from '../../lib/operating-days';

const DAYS_OFFERED = 8;

/**
 * Screen to search a line, choose its direction and day, and ask for its monitoring.
 */
export function MonitoringRequestForm() {
  const [days] = useState(() => upcomingDays(new Date(), DAYS_OFFERED));
  const [chosen, setChosen] = useState<ChosenDirection | null>(null);
  const [day, setDay] = useState(days[0]?.value ?? '');
  const [requestError, setRequestError] = useState<string>();
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{
    request: MonitoringRequest;
    chosen: ChosenDirection;
  } | null>(null);

  /**
   * Keeps the chosen direction and clears the outcome of an earlier request.
   */
  function choose(next: ChosenDirection | null) {
    setChosen(next);
    setResult(null);
    setRequestError(undefined);
  }

  /**
   * Sends the request for the chosen direction and day, then shows whether it is new or was already there.
   */
  async function handleRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!chosen) {
      setRequestError('variant_required');
      return;
    }
    setRequestError(undefined);
    setSending(true);
    try {
      const request = await requestMonitoring({
        lineVariantId: chosen.variantId,
        operatingDay: day,
      });
      setResult({ request, chosen });
    } catch (error) {
      setRequestError(errorCodeOf(error));
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <LinePicker chosen={chosen} onChoose={choose}>
        <form noValidate onSubmit={handleRequest} className="flex flex-col gap-6">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="dia" className="font-bold">
              Dia
            </label>
            <select
              id="dia"
              value={day}
              onChange={(event) => setDay(event.target.value)}
              className="border-muted bg-surface text-ink focus-visible:outline-focus w-full rounded-sm border-2 px-3 py-2.5 text-base focus-visible:outline-3 focus-visible:outline-offset-2"
            >
              {days.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          {requestError === 'unauthenticated' ? (
            <p role="alert" className="border-alert bg-alert-soft rounded-sm border-l-4 px-4 py-3">
              {monitoringMessage('unauthenticated')}{' '}
              <Link href="/entrar" className={linkStyle}>
                Entrar
              </Link>
            </p>
          ) : (
            <FormAlert message={monitoringMessage(requestError)} />
          )}
          <SubmitButton
            pending={sending}
            label="Pedir acompanhamento"
            pendingLabel="Enviando pedido…"
          />
        </form>
      </LinePicker>
      <div role="status">
        {result ? (
          <div className="border-ok bg-ok-soft flex flex-col gap-2 rounded-sm border-l-4 px-4 py-3">
            <p>
              {result.request.created
                ? `Pedido feito: a linha ${result.chosen.routeId}, ${result.chosen.direction.toLowerCase()}, será acompanhada em ${formatOperatingDay(result.request.operatingDay)}.`
                : `Você já tinha pedido a linha ${result.chosen.routeId}, ${result.chosen.direction.toLowerCase()}, em ${formatOperatingDay(result.request.operatingDay)}. O pedido continua valendo.`}
            </p>
            <Link href="/meus-pedidos" className={linkStyle}>
              Ver meus pedidos
            </Link>
          </div>
        ) : null}
      </div>
    </div>
  );
}
