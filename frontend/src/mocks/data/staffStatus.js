import { deepFreeze } from './freeze.js';

/**
 * The answer of GET /staff/ops/status for the mock (Batch 21b). ALL OF THIS IS SYNTHETIC. Only what the staff landing page reads is meaningful (`asOf` and `attention`); the other numbers are the shape of the contract with plain
 * made-up values, for the Service status page of a later batch to replace with its own fixture. `attention` has one item so the landing page has something to show; the real list is whatever the server finds.
 */
export const OPS_STATUS = deepFreeze({
  environment: 'staging',
  asOf: '2026-12-13T03:15:00Z',
  attention: ['OUTBOX_BACKLOG'],
  attentionAfterSeconds: 300,
  outbox: { due: 37, oldestDueAt: '2026-12-13T03:09:00Z', oldestDueAgeSeconds: 360, expiredClaims: 0, dead: 0 },
  settlements: { overdue: 0, oldestDueAt: null, oldestDueAgeSeconds: null },
  unknownOrders: { count: 2, oldestSince: '2026-12-13T03:11:00Z', oldestAgeSeconds: 240 },
  market: { newestQuoteAt: '2026-12-13T03:14:30Z', newestQuoteAgeSeconds: 30 },
  documents: { pending: 1, oldestPendingAt: '2026-12-13T03:14:00Z', oldestPendingAgeSeconds: 60, failed: 0 },
  email: { queued: 0, oldestQueuedAt: null, oldestQueuedAgeSeconds: null },
  scans: { pending: 0, oldestPendingAt: null, oldestPendingAgeSeconds: null, failed: 0 },
  validation: { violations: 0 },
  databasePool: { open: 8, inUse: 3, max: 20 },
});
