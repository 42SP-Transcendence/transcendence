'use client';

import {
  LINE_SEARCH_MAX_LENGTH,
  LINE_SEARCH_MIN_LENGTH,
  type LineSearchResult,
} from '@transcendence/schemas';
import { LineCode } from '@transcendence/ui';
import Link from 'next/link';
import { type FormEvent, type ReactNode, useState } from 'react';

import { errorCodeOf } from '../lib/api-client';
import { searchLines } from '../lib/monitoring-client';
import { directionLabel, monitoringMessage } from '../lib/monitoring-messages';
import { SubmitButton } from './submit-button';
import { TextField } from './text-field';

type Search =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'done'; query: string; lines: LineSearchResult[] };

export interface ChosenDirection {
  variantId: string;
  routeId: string;
  direction: string;
}

interface LinePickerProps {
  chosen: ChosenDirection | null;
  onChoose: (chosen: ChosenDirection | null) => void;
  children?: ReactNode;
}

export const linkStyle =
  'text-ink focus-visible:outline-focus rounded-sm font-bold underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-offset-2';

/**
 * Searches the lines by code, name or terminal and lets the person pick one direction; the children show under the results once any line is found.
 */
export function LinePicker({ chosen, onChoose, children }: LinePickerProps) {
  const [query, setQuery] = useState('');
  const [queryError, setQueryError] = useState<string>();
  const [search, setSearch] = useState<Search>({ status: 'idle' });

  /**
   * Validates the query and searches the lines, clearing any earlier choice.
   */
  async function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = query.trim();
    onChoose(null);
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
      setQueryError(errorCodeOf(error));
    }
  }

  return (
    <div className="flex flex-col gap-6">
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
      {queryError === 'unauthenticated' ? (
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
        <>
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
                            onChoose({ variantId: variant.id, routeId: line.routeId, direction })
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
          {children}
        </>
      ) : null}
    </div>
  );
}
