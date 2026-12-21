import { deepFreeze } from './freeze.js';

/**
 * The starting data of the Staff Ops mock (Batch 21c). ALL OF THIS IS SYNTHETIC: it has the SHAPE of ServiceControl and OutboxEvent (backend/docs/openapi.yaml, read only) with made-up values. The times of the switches are built from the
 * clock of the mock when the state starts (mocks/staffOpsState.js), so a switch that "ends by itself" is in the future of whatever the test clock is.
 */
export const OPS_ENVIRONMENT = 'staging';

const HOUR = 60 * 60 * 1000;
const iso = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');

/** The six switches at the start. COMMUNITY_POSTING is off until tomorrow (so the page shows an off switch that ends by itself); AI was switched on again 3 hours ago; the others have never been switched. */
export function initialServiceControls(nowMs) {
  return {
    ORDER_SUBMISSION: null,
    SIMULATED_TRANSFERS: null,
    AI: { action: 'ENABLE', effectiveAt: iso(nowMs - 3 * HOUR), expiresAt: null, reason: 'Pemeriksaan model selesai, layanan dinyalakan kembali.' },
    COMMUNITY_POSTING: { action: 'DISABLE', effectiveAt: iso(nowMs - 2 * HOUR), expiresAt: iso(nowMs + 24 * HOUR), reason: 'Gelombang spam sedang dibersihkan oleh tim moderasi.' },
    UPLOADS: null,
    MARKET_DATA: null,
  };
}

const KINDS = [
  ['notification', 'NOTIFICATION_EMAIL', 'HANDLER_FAILED'],
  ['settlement', 'SETTLEMENT_NOTICE', 'LEASE_EXPIRED'],
  ['support_case', 'SUPPORT_REPLY_EMAIL', 'HANDLER_FAILED'],
];

/** 23 dead events (two pages at 20 per page), the newest has the highest id. No payload: the contract does not show one. */
export const DEAD_OUTBOX_EVENTS = deepFreeze(
  Array.from({ length: 23 }, (_, index) => {
    const id = 501 + index;
    const [aggregateType, eventType, lastErrorCode] = KINDS[index % KINDS.length];
    const created = Date.parse('2026-12-12T00:00:00Z') + index * HOUR;
    return {
      outboxEventId: id,
      aggregateType,
      aggregateKey: `${aggregateType === 'support_case' ? 'SUP' : 'REF'}-${7000 + index}`,
      eventType,
      dedupeKey: `${eventType.toLowerCase()}:${7000 + index}`,
      status: 'DEAD',
      attemptCount: lastErrorCode === 'LEASE_EXPIRED' ? 5 : 8,
      lastErrorCode,
      lastAttemptAt: iso(created + 20 * 60 * 1000),
      availableAt: iso(created + 20 * 60 * 1000),
      createdAt: iso(created),
    };
  }),
);

/** An event that is NOT dead (the worker is retrying it): a replay of it is 409 OUTBOX_EVENT_NOT_DEAD. */
export const RETRYING_OUTBOX_EVENT = deepFreeze({
  outboxEventId: 600,
  aggregateType: 'notification',
  aggregateKey: 'REF-9000',
  eventType: 'NOTIFICATION_EMAIL',
  dedupeKey: 'notification_email:9000',
  status: 'RETRY',
  attemptCount: 2,
  lastErrorCode: 'HANDLER_FAILED',
  lastAttemptAt: '2026-12-13T02:50:00Z',
  availableAt: '2026-12-13T03:20:00Z',
  createdAt: '2026-12-13T02:00:00Z',
});
