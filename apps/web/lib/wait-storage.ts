import { WAIT_OUTCOMES, z } from '@transcendence/schemas';

const STORAGE_KEY = 'observatorio:espera';

const savedWaitSchema = z.object({
  lineVariantId: z.uuid(),
  routeId: z.string(),
  direction: z.string(),
  stopId: z.string(),
  stopName: z.string(),
  startedAt: z.iso.datetime(),
  headwaySecs: z.number().int().positive().nullable(),
  monitoring: z.enum(['pending', 'created', 'existing', 'failed']),
  endedAt: z.iso.datetime().optional(),
  outcome: z.enum(WAIT_OUTCOMES).optional(),
  reportId: z.uuid().optional(),
});

export type SavedWait = z.output<typeof savedWaitSchema>;

/**
 * Returns the raw wait kept on this device, or null when there is none or storage is blocked.
 */
export function storedWaitSnapshot(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

/**
 * Calls back when another tab changes the stored wait, and returns the function that stops listening.
 */
export function subscribeToStoredWait(onChange: () => void): () => void {
  window.addEventListener('storage', onChange);
  return () => window.removeEventListener('storage', onChange);
}

/**
 * Parses a raw stored wait, or returns null when there is none or it is unreadable.
 */
export function parseStoredWait(raw: string | null): SavedWait | null {
  if (raw === null) {
    return null;
  }
  try {
    const parsed = savedWaitSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * Reads the wait kept on this device, or null when there is none, it is unreadable or storage is blocked.
 */
export function loadWait(): SavedWait | null {
  return parseStoredWait(storedWaitSnapshot());
}

/**
 * Keeps the wait on this device so a reload or a lost connection does not lose it; storage errors are ignored.
 */
export function saveWait(wait: SavedWait): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(wait));
  } catch {
    return;
  }
}

/**
 * Forgets the wait kept on this device; storage errors are ignored.
 */
export function clearWait(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    return;
  }
}
