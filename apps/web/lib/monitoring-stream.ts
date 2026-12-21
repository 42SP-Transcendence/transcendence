import { type MyMonitoringRequest, myMonitoringRequestSchema, z } from '@transcendence/schemas';

import { ApiRequestError, listMyMonitoring } from './monitoring-client';

const STREAM_PATH = '/api/monitoring-requests/stream';
const FIRST_RETRY_MS = 5_000;
const MAX_RETRY_MS = 60_000;
const LOST_AFTER_MS = 10_000;

const requestsSchema = z.array(myMonitoringRequestSchema);

export interface MonitoringWatcher {
  onRequests: (requests: MyMonitoringRequest[]) => void;
  onConnection: (live: boolean) => void;
  onFailure: (code: string) => void;
}

/**
 * Parses the data of a stream event, or returns null when it is not a list of requests.
 */
function parseRequests(data: string): MyMonitoringRequest[] | null {
  try {
    const parsed = requestsSchema.safeParse(JSON.parse(data));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * Follows the signed-in person's requests: lists them, then keeps a server-sent event stream open. The browser reopens a dropped stream by itself; when it gives up, this lists again with growing pauses and opens a new one, stopping only when the session has ended. Returns the function that stops following.
 */
export function watchMyMonitoring(watcher: MonitoringWatcher): () => void {
  let stopped = false;
  let source: EventSource | null = null;
  let retryMs = FIRST_RETRY_MS;
  let retryTimer: number | undefined;
  let lostTimer: number | undefined;

  /**
   * Tries everything again after a pause that doubles up to a minute.
   */
  function retryLater() {
    retryTimer = window.setTimeout(() => void connect(), retryMs);
    retryMs = Math.min(retryMs * 2, MAX_RETRY_MS);
  }

  /**
   * Reports the connection as lost only when it stays down for a while, because the server ends every stream now and then on purpose.
   */
  function noticeDrop() {
    lostTimer ??= window.setTimeout(() => watcher.onConnection(false), LOST_AFTER_MS);
  }

  /**
   * Opens the event stream and passes its lists on.
   */
  function openStream() {
    const stream = new EventSource(STREAM_PATH);
    source = stream;
    stream.addEventListener('open', () => {
      window.clearTimeout(lostTimer);
      lostTimer = undefined;
      retryMs = FIRST_RETRY_MS;
      watcher.onConnection(true);
    });
    stream.addEventListener('requests', (event: MessageEvent<string>) => {
      const requests = parseRequests(event.data);
      if (requests) {
        watcher.onRequests(requests);
      }
    });
    stream.addEventListener('error', () => {
      noticeDrop();
      if (stream.readyState === EventSource.CLOSED) {
        stream.close();
        retryLater();
      }
    });
  }

  /**
   * Lists the requests, which also tells an ended session apart from a lost connection, and then opens the stream.
   */
  async function connect() {
    try {
      const requests = await listMyMonitoring();
      if (stopped) {
        return;
      }
      watcher.onRequests(requests);
      openStream();
    } catch (error) {
      if (stopped) {
        return;
      }
      const code = error instanceof ApiRequestError ? error.code : 'unexpected_error';
      watcher.onFailure(code);
      if (code !== 'unauthenticated') {
        retryLater();
      }
    }
  }

  void connect();
  return () => {
    stopped = true;
    source?.close();
    window.clearTimeout(retryTimer);
    window.clearTimeout(lostTimer);
  };
}
