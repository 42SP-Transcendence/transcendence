import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { readRecording } from './olho-vivo-recordings';

export const SERVER_TOKEN = 'replay-token';

const SESSION = 'apiCredentials=replay-session';

export interface OlhoVivoServer {
  baseUrl: string;
  close: () => Promise<void>;
}

/**
 * Starts a local HTTP server that answers like the Olho Vivo API from a folder of recordings: the login gives a session cookie, a query without it gets 401 and one never recorded gets 404.
 */
export async function startOlhoVivoServer(directory: string): Promise<OlhoVivoServer> {
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1');
    if (request.method === 'POST' && url.pathname === '/Login/Autenticar') {
      const accepted = url.searchParams.get('token') === SERVER_TOKEN;
      response.writeHead(200, accepted ? { 'Set-Cookie': `${SESSION}; path=/; HttpOnly` } : {});
      response.end(String(accepted));
      return;
    }
    if (request.headers.cookie !== SESSION) {
      response.writeHead(401).end();
      return;
    }
    readRecording(directory, url.pathname, url.searchParams).then(
      (text) => response.writeHead(text === null ? 404 : 200).end(text ?? ''),
      () => response.writeHead(500).end(),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    close: () =>
      new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeAllConnections();
      }),
  };
}
