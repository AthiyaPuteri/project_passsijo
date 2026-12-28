/**
 * Worker health (developer guide 20.1: "HTTP API health cannot prove worker health").
 *
 * The worker serves its own small health endpoints on WORKER_HEALTH_PORT (default 3101, 0 = off):
 *
 *   GET /health/live     200 while the process runs
 *   GET /health/ready    200 when the last tick is recent AND the database answers, else 503
 *   GET /health/worker   details: last tick, how long it took, last success/error of each job,
 *                        `dataCheck`: when the scheduled data check last ran and what it found, and
 *                        `attention`: the backlogs that need a person (opsStatus.service.js), null
 *                        when they could not be read
 *
 * A job that worked but reports `failed` items counts as an error, not as a success: one order or
 * settlement that fails in every tick must be noticed too.
 *
 * "Recent" means within max(3 ticks, 30 seconds). A tick that is still running counts as recent
 * until it has run that long, so one slow tick under load does not flap the health check.
 * Nothing here is written to the database: a stopped worker cannot update a row, and the
 * container platform reads these endpoints directly.
 */
import { createServer } from 'node:http';

const MIN_STALE_AFTER_MS = 30_000;

/**
 * Keeps the worker's recent activity in memory.
 * @param {{ tickMs: number, now?: () => Date, details?: () => object }} options
 *        `details` adds more sections to /health/worker, for example the last data check.
 */
export function createWorkerHealth({ tickMs, now = () => new Date(), details = () => ({}) }) {
  const staleAfterMs = Math.max(3 * tickMs, MIN_STALE_AFTER_MS);
  const startedAt = now();
  const state = { ticks: 0, lastTickStartedAt: null, lastTickFinishedAt: null, lastTickMs: null, running: false, jobs: {} };

  return {
    staleAfterMs,

    tickStarted() {
      state.running = true;
      state.lastTickStartedAt = now();
    },

    /** @param {Record<string, object>} results what runJobsOnce returned (`{ error }` for a failed job, `{ failed: 2 }` for failed items) */
    tickFinished(results) {
      const finished = now();
      state.running = false;
      state.ticks += 1;
      state.lastTickFinishedAt = finished;
      state.lastTickMs = state.lastTickStartedAt ? finished.getTime() - state.lastTickStartedAt.getTime() : null;
      for (const [name, result] of Object.entries(results)) {
        const job = (state.jobs[name] ??= { lastSuccessAt: null, lastErrorAt: null, lastError: null });
        const error = result?.error ?? (result?.failed > 0 ? `ITEMS_FAILED: ${result.failed}` : null);
        if (error) {
          job.lastErrorAt = finished;
          job.lastError = String(error).slice(0, 120);
        } else {
          job.lastSuccessAt = finished;
        }
      }
    },

    /** True when the worker is ticking: a recent finished tick, or a running tick that is not too old. */
    isTicking() {
      const nowMs = now().getTime();
      const recent = (date) => date !== null && nowMs - date.getTime() <= staleAfterMs;
      return recent(state.lastTickFinishedAt) || (state.running && recent(state.lastTickStartedAt));
    },

    /** Plain JSON for /health/worker. Contains no data about customers. */
    snapshot() {
      const iso = (date) => (date ? date.toISOString() : null);
      return {
        startedAt: iso(startedAt),
        ticks: state.ticks,
        running: state.running,
        lastTickStartedAt: iso(state.lastTickStartedAt),
        lastTickFinishedAt: iso(state.lastTickFinishedAt),
        lastTickMs: state.lastTickMs,
        staleAfterMs,
        ticking: this.isTicking(),
        jobs: Object.fromEntries(
          Object.entries(state.jobs).map(([name, job]) => [
            name,
            { lastSuccessAt: iso(job.lastSuccessAt), lastErrorAt: iso(job.lastErrorAt), lastError: job.lastError },
          ]),
        ),
        ...details(),
      };
    },
  };
}

/**
 * Starts the health server. Resolves with the Node server once it listens.
 * @param {{ health: ReturnType<typeof createWorkerHealth>, db: { ping(): Promise<void> }, port: number, host: string, logger: object, readAttention?: () => Promise<string[]> }} options
 */
export function startWorkerHealthServer({ health, db, port, host, logger, readAttention = async () => [] }) {
  const send = (res, status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
  };

  const server = createServer(async (req, res) => {
    if (req.method !== 'GET') return send(res, 405, { status: 'method_not_allowed' });
    const path = (req.url ?? '/').split('?')[0];
    if (path === '/health/live') return send(res, 200, { status: 'ok' });
    if (path === '/health/worker') return send(res, 200, { ...health.snapshot(), attention: await readAttention().catch(() => null) });
    if (path === '/health/ready') {
      if (!health.isTicking()) return send(res, 503, { status: 'not_ready', reason: 'NO_RECENT_TICK' });
      try {
        await db.ping();
      } catch {
        return send(res, 503, { status: 'not_ready', reason: 'DATABASE_UNAVAILABLE' });
      }
      return send(res, 200, { status: 'ready' });
    }
    return send(res, 404, { status: 'not_found' });
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      logger.info({ event: 'worker_health_listening', host, port: server.address().port });
      resolve(server);
    });
  });
}
