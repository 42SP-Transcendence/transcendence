import { Client } from 'pg';
import { Observable, retry, timer } from 'rxjs';

const RECONNECT_MS = 2_000;

export function postgresNotifications(
  connectionString: string,
  channel: string,
  onError: (error: unknown) => void,
  reconnectMs = RECONNECT_MS,
): Observable<string | null> {
  return new Observable<string | null>((subscriber) => {
    const client = new Client({ connectionString, keepAlive: true });
    client.on('notification', ({ payload }) => subscriber.next(payload ?? null));
    client.on('error', (error) => subscriber.error(error));
    client.on('end', () => subscriber.error(new Error('LISTEN connection closed')));
    client
      .connect()
      .then(() => client.query(`LISTEN ${client.escapeIdentifier(channel)}`))
      .then(
        () => subscriber.next(null),
        (error: unknown) => subscriber.error(error),
      );
    return () => {
      client.end().catch(onError);
    };
  }).pipe(
    retry({
      delay: (error: unknown) => {
        onError(error);
        return timer(reconnectMs);
      },
    }),
  );
}
