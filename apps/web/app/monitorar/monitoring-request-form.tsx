'use client';

import {
  LINE_SEARCH_MAX_LENGTH,
  LINE_SEARCH_MIN_LENGTH,
  type LineSearchResult,
  type MonitoringRequest,
} from '@transcendence/schemas';
import { LineCode } from '@transcendence/ui';
import Link from 'next/link';
import { type FormEvent, useState } from 'react';

import { FormAlert } from '../../components/form-alert';
import { SubmitButton } from '../../components/submit-button';
import { TextField } from '../../components/text-field';
import { ApiRequestError, requestMonitoring, searchLines } from '../../lib/monitoring-client';
import { directionLabel, monitoringMessage } from '../../lib/monitoring-messages';
import { formatOperatingDay, upcomingDays } from '../../lib/operating-days';

const DAYS_OFFERED = 8;

type Search =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'done'; query: string; lines: LineSearchResult[] };

interface Chosen {
  variantId: string;
  routeId: string;
  direction: string;
}

const linkStyle =
  'text-ink focus-visible:outline-focus rounded-sm font-bold underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-offset-2';

/**
 * Returns the error code of a failed request, or unexpected_error for anything else.
 */
function codeOf(error: unknown): string {
  return error instanceof ApiRequestError ? error.code : 'unexpected_error';
}

/**
 * Screen to search a line, choose its direction and day, and ask for its monitoring.
 */
export function MonitoringRequestForm() {
  const [days] = useState(() => upcomingDays(new Date(), DAYS_OFFERED));
  const [query, setQuery] = useState('');
  const [queryError, setQueryError] = useState<string>();
  const [search, setSearch] = useState<Search>({ status: 'idle' });
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [day, setDay] = useState(days[0]?.value ?? '');
  const [requestError, setRequestError] = useState<string>();
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ request: MonitoringRequest; chosen: Chosen } | null>(null);
  const signInNeeded = queryError === 'unauthenticated' || requestError === 'unauthenticated';

  /**
   * Validates the query and searches the lines, clearing any earlier choice.
   */
  async function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = query.trim();
    setChosen(null);
    setResult(null);
    setRequestError(undefined);
    if (trimmed.length < LINE_SEARCH_MIN_LENGTH) {
      setQueryError('query_too_short');
      return;
    }
    setQueryError(undefined);
    setSearch({ status: 'loading' });
    try {
      setSearch({ status: 'done', query: trimmed, lines: await searchLines(trimmed) });
    } catch (error) {
      setSearch({ status: 'idle' });
      setQueryError(codeOf(error));
    }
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
      setRequestError(codeOf(error));
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <form role="search" noValidate onSubmit={handleSearch} className="flex flex-col gap-4">
        <TextField
          label="Linha"
          type="search"
          hint="Código, nome ou terminal, como 8000-10 ou Lapa."
          maxLength={LINE_SEARCH_MAX_LENGTH}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          error={queryError === 'unauthenticated' ? undefined : monitoringMessage(queryError)}
        />
        <SubmitButton
          pending={search.status === 'loading'}
          label="Buscar"
          pendingLabel="Buscando…"
        />
      </form>

      {signInNeeded ? (
        <p role="alert" className="border-alert bg-alert-soft rounded-sm border-l-4 px-4 py-3">
          {monitoringMessage('unauthenticated')}{' '}
          <Link href="/entrar" className={linkStyle}>
            Entrar
          </Link>
        </p>
      ) : null}

      <p aria-live="polite" className="text-muted">
        {search.status === 'done'
          ? search.lines.length === 0
            ? `Nenhuma linha encontrada para “${search.query}”.`
            : `${search.lines.length} ${search.lines.length === 1 ? 'linha encontrada' : 'linhas encontradas'}.`
          : null}
      </p>

      {search.status === 'done' && search.lines.length > 0 ? (
        <form noValidate onSubmit={handleRequest} className="flex flex-col gap-6">
          <ul className="flex flex-col gap-4">
            {search.lines.map((line) => (
              <li key={line.routeId}>
                <fieldset className="border-line bg-surface flex flex-col gap-3 rounded-lg border p-4">
                  <legend className="flex flex-wrap items-baseline gap-x-3 px-1">
                    <LineCode code={line.routeId} tone="sign" size="md" />
                    {line.longName ? <span className="font-bold">{line.longName}</span> : null}
                  </legend>
                  {line.variants.map((variant) => {
                    const direction = directionLabel(variant.headsign, variant.directionId);
                    return (
                      <label key={variant.id} className="flex min-h-11 items-center gap-3">
                        <input
                          type="radio"
                          name="variant"
                          value={variant.id}
                          checked={chosen?.variantId === variant.id}
                          onChange={() =>
                            setChosen({ variantId: variant.id, routeId: line.routeId, direction })
                          }
                          className="accent-button size-5"
                        />
                        {direction}
                      </label>
                    );
                  })}
                </fieldset>
              </li>
            ))}
          </ul>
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
          <FormAlert
            message={
              requestError === 'unauthenticated' ? undefined : monitoringMessage(requestError)
            }
          />
          <SubmitButton
            pending={sending}
            label="Pedir acompanhamento"
            pendingLabel="Enviando pedido…"
          />
        </form>
      ) : null}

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
