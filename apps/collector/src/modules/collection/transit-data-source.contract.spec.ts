import { OlhoVivoAdapter } from './infrastructure/olho-vivo/olho-vivo.adapter';
import { OlhoVivoHttpClient } from './infrastructure/olho-vivo/olho-vivo-http.client';
import { SERVER_TOKEN, startOlhoVivoServer } from './test/olho-vivo-server';
import { ReplayTransitDataSource } from './test/replay-transit-data-source';
import { describeTransitDataSourceContract } from './test/transit-data-source.contract';

describeTransitDataSourceContract('OlhoVivoAdapter', async (directory) => {
  const { baseUrl, close } = await startOlhoVivoServer(directory);
  const client = new OlhoVivoHttpClient({
    token: SERVER_TOKEN,
    baseUrl,
    logger: { log: () => undefined, warn: () => undefined },
  });
  return { source: new OlhoVivoAdapter(client), close };
});

describeTransitDataSourceContract('ReplayTransitDataSource', async (directory) => ({
  source: new ReplayTransitDataSource(directory),
}));
