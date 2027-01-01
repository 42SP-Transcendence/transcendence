import { RunDueCollections } from '../../application/run-due-collections.use-case';
import { FakeCollectionJobs } from '../../test/fake-collection-jobs';
import { VirtualClock } from '../../test/virtual-clock';
import { OlhoVivoAdapter } from './olho-vivo.adapter';
import { OlhoVivoHttpClient } from './olho-vivo-http.client';
import { RateLimiter } from './rate-limiter';

function collector(due: number) {
  const clock = new VirtualClock();
  const queried: number[] = [];
  const fetch = (async (input: URL) => {
    if (input.pathname.endsWith('/Login/Autenticar')) {
      return new Response('true', { headers: { 'Set-Cookie': 'session=1' } });
    }
    queried.push(clock.time);
    return new Response('{"hr":"12:00","vs":[]}');
  }) as typeof globalThis.fetch;
  const jobs = new FakeCollectionJobs();
  jobs.due = Array.from({ length: due }, (_, i) => ({ jobId: `job-${i}`, sourceId: i }));
  const client = new OlhoVivoHttpClient({
    token: 'a'.repeat(64),
    fetch,
    limiter: new RateLimiter({ perSecond: 5, now: clock.now, sleep: clock.sleep }),
    logger: { log: () => undefined, warn: () => undefined },
  });
  const run = new RunDueCollections(
    jobs,
    new OlhoVivoAdapter(client),
    () => new Date(clock.time),
    25,
    Number.POSITIVE_INFINITY,
  );
  return { clock, queried, run };
}

describe('collector rate limit', () => {
  it('never exceeds the rate, even when ticks overlap', async () => {
    const { clock, queried, run } = collector(60);

    const ticks = [run.execute(new Date(0))];
    await clock.advanceTo(1_000);
    ticks.push(run.execute(new Date(clock.time)));
    await clock.advanceTo(5_000);
    ticks.push(run.execute(new Date(clock.time)));
    await clock.advanceTo(30_000);
    await Promise.all(ticks);

    expect(queried.length).toBeGreaterThan(25);
    const gaps = queried.slice(1).map((time, i) => time - (queried[i] as number));
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(200);
  });

  it('queries 100 due collections within 30 seconds', async () => {
    const { clock, queried, run } = collector(100);

    const ticks = [];
    for (let time = 0; time < 30_000; time += 5_000) {
      await clock.advanceTo(time);
      ticks.push(run.execute(new Date(time)));
    }
    await clock.advanceTo(30_000);
    await Promise.all(ticks);

    expect(queried).toHaveLength(100);
    expect(Math.max(...queried)).toBeLessThan(30_000);
  });
});
