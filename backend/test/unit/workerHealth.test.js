/**
 * Worker health (developer guide 20.1): ticks are tracked in memory and served on the worker's
 * own port, because the API's health check cannot prove the worker is alive.
 */
import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createOpsStatusService } from '../../src/modules/ops/opsStatus.service.js';
import { createWorkerHealth, startWorkerHealthServer } from '../../src/modules/ops/workerHealth.js';
import { createSilentLogger } from '../../src/shared/logger.js';

function fakeClock(start = '2026-12-02T03:00:00.000Z') {
  let ms = new Date(start).getTime();
  return { now: () => new Date(ms), advance: (seconds) => (ms += seconds * 1000) };
}

describe('worker health state', () => {
  test('not ticking before the first tick; ticking after it; stale after max(3 ticks, 30 s)', () => {
    const clock = fakeClock();
    const health = createWorkerHealth({ tickMs: 1000, now: clock.now });
    expect(health.staleAfterMs).toBe(30_000);
    expect(health.isTicking()).toBe(false);
    health.tickStarted();
    clock.advance(1);
    health.tickFinished({ matching: { fills: 2 } });
    expect(health.isTicking()).toBe(true);
    clock.advance(30);
    expect(health.isTicking()).toBe(true);
    clock.advance(1);
    expect(health.isTicking()).toBe(false);
    expect(createWorkerHealth({ tickMs: 20_000 }).staleAfterMs).toBe(60_000);
  });

  test('a long tick that is still running counts until it is too old', () => {
    const clock = fakeClock();
    const health = createWorkerHealth({ tickMs: 1000, now: clock.now });
    health.tickStarted();
    clock.advance(25);
    expect(health.isTicking()).toBe(true);
    clock.advance(10);
    expect(health.isTicking()).toBe(false); // stuck for 35 s
  });

  test('remembers the last success and the last error of each job', () => {
    const clock = fakeClock();
    const health = createWorkerHealth({ tickMs: 1000, now: clock.now });
    health.tickStarted();
    clock.advance(2);
    health.tickFinished({ settlement: { settled: 0 }, matching: { error: 'NJS-040' } });
    const snap = health.snapshot();
    expect(snap).toMatchObject({ ticks: 1, running: false, lastTickMs: 2000, ticking: true });
    expect(snap.jobs.settlement).toEqual({ lastSuccessAt: '2026-12-02T03:00:02.000Z', lastErrorAt: null, lastError: null });
    expect(snap.jobs.matching).toEqual({ lastSuccessAt: null, lastErrorAt: '2026-12-02T03:00:02.000Z', lastError: 'NJS-040' });
  });

  test('a job with failed items is an error, until a round without them', () => {
    const clock = fakeClock();
    const health = createWorkerHealth({ tickMs: 1000, now: clock.now });
    health.tickFinished({ settlement: { settled: 3, failed: 1 } });
    expect(health.snapshot().jobs.settlement).toEqual({ lastSuccessAt: null, lastErrorAt: '2026-12-02T03:00:00.000Z', lastError: 'ITEMS_FAILED: 1' });
    clock.advance(1);
    health.tickFinished({ settlement: { settled: 1, failed: 0 } });
    expect(health.snapshot().jobs.settlement.lastSuccessAt).toBe('2026-12-02T03:00:01.000Z');
  });

  test('the backlogs the worker reports: old work, but not the failed document and scan of the demo data', async () => {
    const now = new Date('2026-12-02T03:00:00.000Z');
    const none = { oldestDueAt: null, oldestSince: null, oldestPendingAt: null, oldestQueuedAt: null, dead: 0, expiredClaims: 0, failed: 0 };
    const attention = (changes) =>
      createOpsStatusService({
        db: { withConnection: (work) => work({}) },
        repository: { readBacklogs: async () => ({ outbox: none, settlements: none, unknownOrders: none, documents: none, email: none, scans: none, ...changes }) },
        clock: { now: () => now },
        marketConfig: { datasetId: 1 },
      }).getWorkerAttention();
    const failed = { ...none, failed: 1, oldestPendingAt: '2026-03-02T04:50:00.000Z' };
    expect(await attention({ documents: { ...none, failed: 1 }, scans: failed })).toEqual([]);
    expect(await attention({ outbox: { ...none, dead: 1, expiredClaims: 1 }, settlements: { ...none, oldestDueAt: '2026-12-02T02:54:59.000Z' } })).toEqual([
      'OUTBOX_DEAD', 'OUTBOX_EXPIRED_CLAIMS', 'SETTLEMENT_OVERDUE',
    ]);
  });
});

describe('worker health server', () => {
  let server;
  let base;
  const clock = fakeClock();
  const health = createWorkerHealth({ tickMs: 1000, now: clock.now });
  const db = { down: false, async ping() { if (this.down) throw new Error('down'); } };

  beforeAll(async () => {
    server = await startWorkerHealthServer({ health, db, port: 0, host: '127.0.0.1', logger: createSilentLogger() });
    base = `http://127.0.0.1:${server.address().port}`;
  });
  afterAll(() => new Promise((resolve) => server.close(resolve)));

  const get = async (path) => {
    const res = await fetch(`${base}${path}`);
    return { status: res.status, body: await res.json() };
  };

  test('live always; ready only with a recent tick and a working database', async () => {
    expect(await get('/health/live')).toEqual({ status: 200, body: { status: 'ok' } });
    expect(await get('/health/ready')).toEqual({ status: 503, body: { status: 'not_ready', reason: 'NO_RECENT_TICK' } });
    health.tickStarted();
    health.tickFinished({ matching: { fills: 0 } });
    expect((await get('/health/ready')).status).toBe(200);
    db.down = true;
    expect(await get('/health/ready')).toEqual({ status: 503, body: { status: 'not_ready', reason: 'DATABASE_UNAVAILABLE' } });
    db.down = false;
    expect((await get('/health/worker')).body).toMatchObject({ ticks: 1, ticking: true, jobs: { matching: { lastError: null } }, attention: [] });
    expect((await get('/nothing')).status).toBe(404);
  });
});

describe('the alarm check of the AWS server (infra/aws/worker-beat.sh)', () => {
  const path = fileURLToPath(new URL('../../../infra/aws/worker-beat.sh', import.meta.url));
  const script = readFileSync(path, 'utf8');
  const code = /node -e '\r?\n([\s\S]*?)\n'/.exec(script)[1];
  const run = (port) =>
    new Promise((resolve) => execFile(process.execPath, ['-e', code.replace('3101', port)], (error, out, problem) => resolve({ ok: !error, problem })));

  /** The health of a worker whose last tick finished `secondsAgo` with these job results, backlogs and data check. */
  async function check(results, { secondsAgo = 0, readAttention, dataCheck = { problems: 0 } } = {}) {
    const clock = fakeClock(new Date(Date.now() - secondsAgo * 1000).toISOString());
    const health = createWorkerHealth({ tickMs: 1000, now: clock.now, details: () => ({ dataCheck }) });
    health.tickStarted();
    health.tickFinished(results);
    clock.advance(secondsAgo);
    const server = await startWorkerHealthServer({ health, db: {}, port: 0, host: '127.0.0.1', logger: createSilentLogger(), readAttention });
    const { port } = server.address();
    const answer = await run(port);
    await new Promise((resolve) => server.close(resolve));
    return { ...answer, port };
  }

  test('passes only while the worker ticks and every job succeeds', async () => {
    const healthy = await check({ matching: { fills: 0 }, settlement: {} });
    expect(healthy).toMatchObject({ ok: true, problem: '' });
    expect(await check({ matching: { error: 'NJS-040' }, settlement: {} })).toMatchObject({ ok: false, problem: expect.stringContaining('success: matching') });
    expect(await check({ matching: {} }, { secondsAgo: 60 })).toMatchObject({ ok: false, problem: expect.stringContaining('stuck') });
    expect(await run(healthy.port)).toMatchObject({ ok: false }); // nothing listens there any more
  });

  test('stays silent for an item that keeps failing, old work and wrong data', async () => {
    const silent = (problem) => ({ ok: false, problem: expect.stringContaining(problem) });
    expect(await check({ settlement: { settled: 0, failed: 1 } })).toMatchObject(silent('success: settlement'));
    expect(await check({}, { readAttention: async () => ['OUTBOX_DEAD', 'SETTLEMENT_OVERDUE'] })).toMatchObject(silent('needs a person: OUTBOX_DEAD, SETTLEMENT_OVERDUE'));
    expect(await check({}, { readAttention: () => Promise.reject(new Error('ORA-00942')) })).toMatchObject(silent('could not be read'));
    expect(await check({}, { dataCheck: { problems: 2 } })).toMatchObject(silent('found 2 problems'));
  });

  // The whole script, with stand-ins for the programs of the server. On Windows it needs the bash of Git, not the one of WSL.
  const bash = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : 'bash';
  (process.platform !== 'win32' || existsSync(bash) ? test : test.skip)('sends the message only with room on the disks, an API that answers through NGINX and a working mailbox', async () => {
    const beat = ({ disk = '85%', down = 'nothing' }) =>
      new Promise((resolve) => {
        const standIns = `df() { printf 'Use%% Mounted on\n 40%% /\n ${disk.replace('%', '%%')} /srv/bions-test\n'; }
          curl() { [[ "$*" != *"${down}"* ]]; }
          docker() { :; }
          aws() { echo sent; }
          source "$0"`;
        execFile(bash, ['-c', standIns, path.replaceAll('\\', '/')], (error, out, problem) => resolve(error ? problem.trim() : out.trim()));
      });
    expect(await beat({})).toBe('sent');
    expect(await beat({ disk: '86%' })).toBe('Almost full: /srv/bions-test 86%');
    expect(await beat({ down: 'https://127.0.0.1:8443/health/ready' })).toContain('NGINX');
    expect(await beat({ down: ':8025' })).toContain('mailbox');
  });
});
