'use client';

import {
  type VariantSchedule,
  WAIT_REPORT_MAX_MINUTES,
  type WaitOutcome,
} from '@transcendence/schemas';
import { LineCode } from '@transcendence/ui';
import Link from 'next/link';
import { useEffect, useState, useSyncExternalStore } from 'react';

import { type ChosenDirection, LinePicker, linkStyle } from '../../components/line-picker';
import { errorCodeOf } from '../../lib/api-client';
import { requestMonitoring } from '../../lib/monitoring-client';
import { formatClockTime, upcomingDays } from '../../lib/operating-days';
import {
  type GeneratedDossier,
  generateDossier,
  getVariantSchedule,
  reportWait,
} from '../../lib/wait-client';
import { DISCARD_CODES, waitMessage } from '../../lib/wait-messages';
import {
  clearWait,
  loadWait,
  parseStoredWait,
  type SavedWait,
  saveWait,
  storedWaitSnapshot,
  subscribeToStoredWait,
} from '../../lib/wait-storage';
import { formatElapsed, formatMinutes, headwayAt } from '../../lib/wait-timing';

type Screen =
  | { name: 'loading' }
  | { name: 'choose' }
  | { name: 'waiting'; wait: SavedWait }
  | { name: 'saving'; wait: SavedWait; error?: string }
  | { name: 'done'; wait: SavedWait; dossier: GeneratedDossier | null };

type Schedule =
  | { status: 'idle' }
  | { status: 'loading'; variantId: string }
  | { status: 'failed'; variantId: string }
  | { status: 'done'; variantId: string; schedule: VariantSchedule };

const OUTCOME_LABELS: Record<WaitOutcome, string> = {
  boarded: 'Embarquei',
  gave_up: 'Desisti',
};

const bigButton =
  'focus-visible:outline-focus min-h-14 w-full rounded-sm px-4 py-3 text-lg font-bold focus-visible:outline-3 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-70';
const primaryButton = `bg-button text-button-ink hover:bg-button-hover ${bigButton}`;
const secondaryButton = `border-muted bg-surface text-ink border-2 ${bigButton}`;

/**
 * Returns today's operating day in São Paulo, in the YYYY-MM-DD form.
 */
function todayInSaoPaulo(): string {
  return upcomingDays(new Date(), 1)[0]?.value ?? '';
}

/**
 * Returns how many whole seconds passed between two instants written in ISO 8601.
 */
function secondsBetween(start: string, end: string): number {
  return (new Date(end).getTime() - new Date(start).getTime()) / 1000;
}

/**
 * Picks the first screen from the wait kept on the device: none yet on the server, choosing when nothing is kept, the clock for a running wait and the retry for an unsaved one.
 */
function initialScreen(raw: string | null | undefined): Screen {
  if (raw === undefined) {
    return { name: 'loading' };
  }
  const saved = parseStoredWait(raw);
  if (saved === null) {
    return { name: 'choose' };
  }
  return saved.endedAt === undefined
    ? { name: 'waiting', wait: saved }
    : { name: 'saving', wait: saved, error: 'network_error' };
}

/**
 * Returns undefined on the server, where the device storage cannot be read.
 */
function serverSnapshot(): undefined {
  return undefined;
}

/**
 * Names the line, direction and stop of a wait, with the line code in the LED typeface.
 */
function WaitHeading({ wait }: { wait: SavedWait }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <LineCode code={wait.routeId} tone="sign" size="md" />
        <span className="font-bold">{wait.direction}</span>
      </div>
      <p className="text-muted">Ponto: {wait.stopName}</p>
    </div>
  );
}

/**
 * Waiting screen: a running clock, the scheduled headway and 1.5 times it as reference, and the buttons that end or cancel the wait.
 */
function WaitingScreen({
  wait,
  onFinish,
  onCancel,
}: {
  wait: SavedWait;
  onFinish: (outcome: WaitOutcome) => void;
  onCancel: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const [confirmingCancel, setConfirmingCancel] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const elapsed = (now - new Date(wait.startedAt).getTime()) / 1000;
  const limit = wait.headwaySecs === null ? null : wait.headwaySecs * 1.5;
  const progress = limit === null ? 0 : Math.min(1, elapsed / limit);

  return (
    <div className="flex flex-col gap-6">
      <WaitHeading wait={wait} />
      <div className="bg-night text-night-ink flex flex-col items-center gap-2 rounded-lg px-4 py-6">
        <p className="text-night-muted">Esperando desde {formatClockTime(wait.startedAt)}</p>
        <p className="font-led text-led text-6xl tabular-nums" aria-hidden="true">
          {formatElapsed(elapsed)}
        </p>
        <p className="sr-only">Tempo de espera: {formatElapsed(elapsed)}</p>
        {wait.headwaySecs !== null && limit !== null ? (
          <div className="flex w-full flex-col gap-2">
            <div
              className="bg-night-line h-2 w-full overflow-hidden rounded-full"
              aria-hidden="true"
            >
              <div
                className={`h-full ${progress >= 1 ? 'bg-alert' : 'bg-led'}`}
                style={{ width: `${progress * 100}%` }}
              />
            </div>
            <p className="text-night-muted text-center">
              Intervalo programado: {formatMinutes(wait.headwaySecs)}. Referência de 1,5 vez:{' '}
              {formatMinutes(limit)}.
            </p>
          </div>
        ) : (
          <p className="text-night-muted text-center">
            Não há intervalo programado para este horário.
          </p>
        )}
      </div>
      <p role="status" className="font-bold">
        {limit !== null && elapsed >= limit
          ? 'Você já espera mais de 1,5 vez o intervalo programado.'
          : null}
      </p>
      <p className="text-muted">
        {wait.monitoring === 'created'
          ? 'A coleta desta linha começou agora. O trecho antes disso vai aparecer no dossiê como não estimável.'
          : wait.monitoring === 'existing'
            ? 'Esta linha já estava sendo acompanhada hoje.'
            : wait.monitoring === 'failed'
              ? 'Não conseguimos pedir a coleta agora. A espera continua sendo registrada.'
              : 'Pedindo a coleta desta linha…'}
      </p>
      <div className="flex flex-col gap-3">
        <button type="button" className={primaryButton} onClick={() => onFinish('boarded')}>
          Embarquei
        </button>
        <button type="button" className={secondaryButton} onClick={() => onFinish('gave_up')}>
          Desisti
        </button>
        {confirmingCancel ? (
          <div
            role="group"
            aria-label="Descartar esta espera?"
            className="border-alert flex flex-col gap-3 rounded-sm border-l-4 px-4 py-3"
          >
            <p className="font-bold">Descartar esta espera? Ela não vira relato.</p>
            <button type="button" className={secondaryButton} onClick={onCancel}>
              Sim, descartar
            </button>
            <button
              type="button"
              className={secondaryButton}
              onClick={() => setConfirmingCancel(false)}
            >
              Continuar esperando
            </button>
          </div>
        ) : (
          <button
            type="button"
            className={`text-muted min-h-11 font-bold underline underline-offset-4 ${bigButton}`}
            onClick={() => setConfirmingCancel(true)}
          >
            Cancelar
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * The "Estou esperando" flow: pick the line, direction and stop, time the wait, then store it as a report and build its dossier, keeping it on the device until the report is saved.
 */
export function WaitFlow() {
  const stored = useSyncExternalStore(subscribeToStoredWait, storedWaitSnapshot, serverSnapshot);
  const [chosenScreen, setScreen] = useState<Screen | null>(null);
  const screen = chosenScreen ?? initialScreen(stored);
  const [chosen, setChosen] = useState<ChosenDirection | null>(null);
  const [schedule, setSchedule] = useState<Schedule>({ status: 'idle' });
  const [stopId, setStopId] = useState('');
  const [stopError, setStopError] = useState<string>();

  /**
   * Keeps the chosen direction and loads its stops and today's bands.
   */
  function choose(next: ChosenDirection | null) {
    setChosen(next);
    setStopId('');
    setStopError(undefined);
    if (!next) {
      setSchedule({ status: 'idle' });
      return;
    }
    const { variantId } = next;
    setSchedule({ status: 'loading', variantId });
    getVariantSchedule(variantId, todayInSaoPaulo()).then(
      (loaded) =>
        setSchedule((current) =>
          current.status === 'loading' && current.variantId === variantId
            ? { status: 'done', variantId, schedule: loaded }
            : current,
        ),
      () =>
        setSchedule((current) =>
          current.status === 'loading' && current.variantId === variantId
            ? { status: 'failed', variantId }
            : current,
        ),
    );
  }

  /**
   * Marks the start of the wait, keeps it on the device and asks for today's collection of the line without waiting for the answer.
   */
  function start() {
    if (!chosen || schedule.status !== 'done' || schedule.variantId !== chosen.variantId) {
      return;
    }
    const stop = schedule.schedule.stops.find((candidate) => candidate.stopId === stopId);
    if (!stop) {
      setStopError('stop_required');
      return;
    }
    const startedAt = new Date();
    const wait: SavedWait = {
      lineVariantId: chosen.variantId,
      routeId: chosen.routeId,
      direction: chosen.direction,
      stopId: stop.stopId,
      stopName: stop.name,
      startedAt: startedAt.toISOString(),
      headwaySecs: headwayAt(schedule.schedule, stop.stopId, startedAt),
      monitoring: 'pending',
    };
    saveWait(wait);
    setScreen({ name: 'waiting', wait });
    requestMonitoring({ lineVariantId: wait.lineVariantId, operatingDay: todayInSaoPaulo() }).then(
      (request) => updateMonitoring(wait.startedAt, request.created ? 'created' : 'existing'),
      () => updateMonitoring(wait.startedAt, 'failed'),
    );
  }

  /**
   * Records how the collection request went on the wait that is still running, if it is the same wait.
   */
  function updateMonitoring(startedAt: string, monitoring: SavedWait['monitoring']) {
    const current = loadWait();
    if (current?.startedAt === startedAt && current.endedAt === undefined) {
      saveWait({ ...current, monitoring });
    }
    setScreen((previous) =>
      previous?.name === 'waiting' && previous.wait.startedAt === startedAt
        ? { name: 'waiting', wait: { ...previous.wait, monitoring } }
        : previous,
    );
  }

  /**
   * Ends the wait with the outcome and stores it, unless it ran past the longest wait a report accepts.
   */
  function finish(wait: SavedWait, outcome: WaitOutcome) {
    const ended: SavedWait = { ...wait, endedAt: new Date().toISOString(), outcome };
    saveWait(ended);
    if (
      secondsBetween(wait.startedAt, ended.endedAt ?? wait.startedAt) >
      WAIT_REPORT_MAX_MINUTES * 60
    ) {
      setScreen({ name: 'saving', wait: ended, error: 'wait_too_long' });
      return;
    }
    void submit(ended);
  }

  /**
   * Stores the report, then builds its dossier; a dossier that is not ready yet is left for later, and a report that fails stays on the device to try again.
   */
  async function submit(wait: SavedWait) {
    setScreen({ name: 'saving', wait });
    let reportId = wait.reportId;
    if (reportId === undefined) {
      try {
        reportId = await reportWait({
          lineVariantId: wait.lineVariantId,
          stopId: wait.stopId,
          startedAt: wait.startedAt,
          endedAt: wait.endedAt ?? wait.startedAt,
          outcome: wait.outcome ?? 'gave_up',
        });
      } catch (error) {
        setScreen({ name: 'saving', wait, error: errorCodeOf(error) });
        return;
      }
      saveWait({ ...wait, reportId });
    }
    const dossier = await generateDossier(reportId).catch(() => null);
    clearWait();
    setScreen({ name: 'done', wait: { ...wait, reportId }, dossier });
  }

  /**
   * Forgets the current wait and goes back to choosing a line.
   */
  function discard() {
    clearWait();
    setChosen(null);
    setSchedule({ status: 'idle' });
    setStopId('');
    setScreen({ name: 'choose' });
  }

  if (screen.name === 'loading') {
    return null;
  }

  if (screen.name === 'waiting') {
    return (
      <WaitingScreen
        wait={screen.wait}
        onFinish={(outcome) => finish(screen.wait, outcome)}
        onCancel={discard}
      />
    );
  }

  if (screen.name === 'saving') {
    const { wait, error } = screen;
    return (
      <div className="flex flex-col gap-6">
        <WaitHeading wait={wait} />
        {error === undefined ? (
          <p role="status" className="text-lg font-bold">
            Salvando o relato…
          </p>
        ) : (
          <>
            <p role="alert" className="border-alert bg-alert-soft rounded-sm border-l-4 px-4 py-3">
              {waitMessage(error)}{' '}
              {error === 'unauthenticated' ? (
                <Link href="/entrar" className={linkStyle}>
                  Entrar
                </Link>
              ) : null}
            </p>
            <div className="flex flex-col gap-3">
              {DISCARD_CODES.has(error) ? null : (
                <button type="button" className={primaryButton} onClick={() => void submit(wait)}>
                  Tentar de novo
                </button>
              )}
              <button type="button" className={secondaryButton} onClick={discard}>
                Descartar esta espera
              </button>
            </div>
          </>
        )}
      </div>
    );
  }

  if (screen.name === 'done') {
    const { wait, dossier } = screen;
    const ended = wait.endedAt ?? wait.startedAt;
    return (
      <div className="flex flex-col gap-6">
        <WaitHeading wait={wait} />
        <div
          role="status"
          className="border-ok bg-ok-soft flex flex-col gap-2 rounded-sm border-l-4 px-4 py-3"
        >
          <p className="font-bold">Relato salvo.</p>
          <p>
            {OUTCOME_LABELS[wait.outcome ?? 'gave_up']}: esperou das{' '}
            {formatClockTime(wait.startedAt)} às {formatClockTime(ended)} (
            {formatElapsed(secondsBetween(wait.startedAt, ended))}).
          </p>
        </div>
        {dossier ? (
          <section className="flex flex-col gap-2" aria-labelledby="dossie-titulo">
            <h2 id="dossie-titulo" className="font-display text-2xl font-extrabold">
              Dossiê gerado
            </h2>
            <p>{dossier.explanation}</p>
            {dossier.complaintSuggested ? (
              <p className="font-bold">O dossiê sugere registrar uma reclamação no 156.</p>
            ) : null}
          </section>
        ) : (
          <p>
            O dossiê fica pronto quando a coleta do dia terminar. O relato já está guardado na sua
            conta.
          </p>
        )}
        <button type="button" className={secondaryButton} onClick={discard}>
          Nova espera
        </button>
      </div>
    );
  }

  const served = schedule.status === 'done' ? schedule.schedule.stops : [];
  const stops = served.filter(
    (stop, index) => served.findIndex(({ stopId: id }) => id === stop.stopId) === index,
  );
  return (
    <LinePicker chosen={chosen} onChoose={choose}>
      {chosen ? (
        <div className="flex flex-col gap-6">
          {schedule.status === 'loading' ? (
            <p role="status" className="text-muted">
              Carregando os pontos…
            </p>
          ) : null}
          {schedule.status === 'failed' ? (
            <p role="alert" className="border-alert bg-alert-soft rounded-sm border-l-4 px-4 py-3">
              {waitMessage('schedule_unavailable')}
            </p>
          ) : null}
          {schedule.status === 'done' ? (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="ponto" className="font-bold">
                Ponto
              </label>
              <select
                id="ponto"
                value={stopId}
                aria-invalid={stopError ? true : undefined}
                aria-describedby={stopError ? 'ponto-erro' : undefined}
                onChange={(event) => {
                  setStopId(event.target.value);
                  setStopError(undefined);
                }}
                className="border-muted bg-surface text-ink aria-invalid:border-alert focus-visible:outline-focus min-h-11 w-full rounded-sm border-2 px-3 py-2.5 text-base focus-visible:outline-3 focus-visible:outline-offset-2"
              >
                <option value="">Escolha o ponto</option>
                {stops.map((stop) => (
                  <option key={stop.stopId} value={stop.stopId}>
                    {stop.name}
                  </option>
                ))}
              </select>
              {stopError ? (
                <p id="ponto-erro" className="text-alert text-sm font-bold">
                  {waitMessage(stopError)}
                </p>
              ) : null}
            </div>
          ) : null}
          <button
            type="button"
            className={primaryButton}
            disabled={schedule.status !== 'done'}
            onClick={start}
          >
            Comecei a esperar
          </button>
        </div>
      ) : null}
    </LinePicker>
  );
}
