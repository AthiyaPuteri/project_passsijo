/**
 * Operations status (developer guide 20.1 and its "initial alerts").
 *
 *   GET /api/v1/staff/ops/status    roles: TRADING_OPS, SECURITY_OPS or ADMIN
 *
 * Shows the backlogs that tell whether the worker keeps up, plus the data check and the
 * connection pool. `attention` lists what needs a person now:
 *
 *   OUTBOX_DEAD            an event gave up after all attempts
 *   OUTBOX_BACKLOG         an event has waited longer than ATTENTION_AFTER_SECONDS
 *   OUTBOX_EXPIRED_CLAIMS  a worker claimed events and stopped (the next tick takes them over)
 *   SETTLEMENT_OVERDUE     a settlement is still PENDING longer than ATTENTION_AFTER_SECONDS after due
 *   UNKNOWN_ORDERS         an order has been UNKNOWN longer than ATTENTION_AFTER_SECONDS
 *   DATA_VIOLATIONS        bns_cek_validasi has rows (run `npm run check:data` for details)
 *   POOL_FULL              every database connection is in use right now
 *
 * The worker's own liveness is on its health port (/health/ready); a backlog that keeps growing
 * here is how the API side notices a stopped worker.
 */

export const ATTENTION_AFTER_SECONDS = 300;
/** E-mail retries back off up to an hour (email.rules.js), so only a longer wait needs a person. */
export const EMAIL_ATTENTION_AFTER_SECONDS = 3900;

/**
 * What the worker reports on its health port (worker.js) and what stops the "all is well" message of the AWS server.
 * Failed documents and waiting or failed scans are left out: the demo data starts with both, so they would always ring.
 */
const WORKER_ATTENTION = ['OUTBOX_DEAD', 'OUTBOX_BACKLOG', 'OUTBOX_EXPIRED_CLAIMS', 'SETTLEMENT_OVERDUE', 'UNKNOWN_ORDERS', 'DOCUMENTS_BACKLOG', 'EMAIL_BACKLOG'];

const ageSeconds = (iso, now) => (iso ? Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / 1000)) : null);

/** The age of each backlog's oldest item, and the codes of the ones that need a person. */
function judgeBacklogs(backlogs, now) {
  const ages = {
    outbox: ageSeconds(backlogs.outbox.oldestDueAt, now),
    settlements: ageSeconds(backlogs.settlements.oldestDueAt, now),
    unknownOrders: ageSeconds(backlogs.unknownOrders.oldestSince, now),
    documents: ageSeconds(backlogs.documents.oldestPendingAt, now),
    // An e-mail retry waits up to an hour on purpose, so a queued e-mail is only late after that.
    email: ageSeconds(backlogs.email.oldestQueuedAt, now),
    scans: ageSeconds(backlogs.scans.oldestPendingAt, now),
  };
  const late = (age, after = ATTENTION_AFTER_SECONDS) => age !== null && age > after;
  const attention = [
    backlogs.outbox.dead > 0 && 'OUTBOX_DEAD',
    late(ages.outbox) && 'OUTBOX_BACKLOG',
    backlogs.outbox.expiredClaims > 0 && 'OUTBOX_EXPIRED_CLAIMS',
    late(ages.settlements) && 'SETTLEMENT_OVERDUE',
    late(ages.unknownOrders) && 'UNKNOWN_ORDERS',
    late(ages.documents) && 'DOCUMENTS_BACKLOG',
    backlogs.documents.failed > 0 && 'DOCUMENTS_FAILED',
    late(ages.email, EMAIL_ATTENTION_AFTER_SECONDS) && 'EMAIL_BACKLOG',
    late(ages.scans) && 'SCAN_BACKLOG',
    backlogs.scans.failed > 0 && 'SCANS_FAILED',
  ].filter(Boolean);
  return { ages, attention };
}

export function createOpsStatusService({ db, repository, clock, marketConfig, poolMax }) {
  const readBacklogs = (connection, now) => repository.readBacklogs(connection, { datasetId: marketConfig.datasetId, now: now.toISOString() });

  return {
    /** The codes for the worker's own health answer. */
    async getWorkerAttention() {
      const now = clock.now();
      const { attention } = judgeBacklogs(await db.withConnection((connection) => readBacklogs(connection, now)), now);
      return attention.filter((code) => WORKER_ATTENTION.includes(code));
    },

    async getStatus() {
      const now = clock.now();
      const { backlogs, violations } = await db.withReadOnlySnapshot(async (connection) => ({
        backlogs: await readBacklogs(connection, now),
        violations: await repository.countValidationViolations(connection),
      }));
      const pool = { ...(db.poolStatistics?.() ?? {}), max: poolMax };
      const { ages, attention: late } = judgeBacklogs(backlogs, now);
      const attention = [
        ...late,
        violations > 0 && 'DATA_VIOLATIONS',
        pool.inUse !== undefined && pool.inUse >= poolMax && 'POOL_FULL',
      ].filter(Boolean);

      return {
        asOf: now.toISOString(),
        attention,
        attentionAfterSeconds: ATTENTION_AFTER_SECONDS,
        outbox: { ...backlogs.outbox, oldestDueAgeSeconds: ages.outbox },
        settlements: { ...backlogs.settlements, oldestDueAgeSeconds: ages.settlements },
        unknownOrders: { ...backlogs.unknownOrders, oldestAgeSeconds: ages.unknownOrders },
        market: { ...backlogs.market, newestQuoteAgeSeconds: ageSeconds(backlogs.market.newestQuoteAt, now) },
        documents: { ...backlogs.documents, oldestPendingAgeSeconds: ages.documents },
        email: { ...backlogs.email, oldestQueuedAgeSeconds: ages.email },
        scans: { ...backlogs.scans, oldestPendingAgeSeconds: ages.scans },
        validation: { violations },
        databasePool: pool,
      };
    },
  };
}
