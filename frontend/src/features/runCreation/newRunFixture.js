/**
 * ILLUSTRATIVE states of the "Mulai run baru" dialog and result panel for the development preview (Batch 15c; development, mock mode only: StockDetailRoute). Not data of any API, not a run of anyone: the run numbers and the dates are made up to compare the look
 * with FigCraft s42 and to measure it in a browser. The one amount (`1234567.00`, a starting cash "menurut server") exists only in the `created` variant, to see that a figure the SERVER gave is drawn as given; it is not a rule, not a default and not FigCraft's figure.
 * Nothing in the application imports this file except the preview.
 */
export const NEW_RUN_PREVIEW_VARIANTS = Object.freeze([
  'confirm', 'confirm-undated', 'confirming-busy',
  'creating', 'created', 'created-minimal', 'created-recovered',
  'uncertain', 'uncertain-notfound', 'uncertain-observed', 'recovering',
  'rejected-blocked', 'rejected-closed', 'rejected-unavailable', 'auth', 'unavailable',
]);

const request = { accountId: 1, currentPaperRunId: 2 };
const attempt = { key: '33333333-3333-4333-8333-333333333333', request, fingerprint: 'illustrative', contextKey: '1:1:2', authGeneration: 1, accountId: 1, runId: 2 };
const state = (status, outcome, recoveries = 0) => ({ status, draft: null, attempt, outcome, recoveries });
const created = (runExtra = {}, extra = {}) => state('CREATED', { kind: 'CREATED', run: { accountId: 1, previousPaperRunId: 2, paperRunId: 3, startedAt: '2026-12-17T04:00:00Z', rulesVersion: 'SIM-RULES-1.2', startingCash: '1234567.00', ...runExtra }, replayed: false, ...extra });
const uncertain = (reason, extra = {}, recoveries = 0) => state('OUTCOME_UNCERTAIN', { kind: 'OUTCOME_UNCERTAIN', reason, code: null, status: null, requestId: null, retryAfterSeconds: null, ...extra }, recoveries);
const rejected = (category, code, status) => state('REJECTED', { kind: 'REJECTED', category, code, status, requestId: null, retryAfterSeconds: null });
const draft = (startedAt = '2026-12-01T01:30:00Z') => ({ request, run: { paperRunId: 2, startedAt }, assessment: { verdict: 'ELIGIBLE', reason: 'ACTIVE_RUN_ON_SCREEN', advisory: true, accountId: 1, currentPaperRunId: 2 } });

const VARIANTS = {
  confirm: { dialog: { draft: draft() } },
  'confirm-undated': { dialog: { draft: draft(null) } },
  'confirming-busy': { dialog: { draft: draft(), busy: true } },
  creating: { runState: state('CREATING', null) },
  created: { runState: created() },
  'created-minimal': { runState: created({ startedAt: null, rulesVersion: null, startingCash: null }) },
  'created-recovered': { runState: created({}, { recovered: true, source: 'RECEIPT_AND_ACCOUNT', lookup: 'CONFIRMED' }) },
  uncertain: { runState: uncertain('NETWORK') },
  'uncertain-notfound': { runState: uncertain('RECEIPT_NOT_FOUND', { recoveryAttempts: 2 }, 2) },
  'uncertain-observed': { runState: uncertain('RECEIPT_NOT_FOUND', { recoveryAttempts: 1, observation: { activeRunId: 3, replacedRunStatus: 'ARCHIVED', runCount: 3 } }, 1) },
  recovering: { runState: state('RECOVERING', { kind: 'RECOVERING', previous: null }, 1) },
  'rejected-blocked': { runState: rejected('BLOCKED', 'RUN_RESET_BLOCKED', 409) },
  'rejected-closed': { runState: rejected('RUN_CLOSED', 'PAPER_RUN_CLOSED', 409) },
  'rejected-unavailable': { runState: rejected('UNAVAILABLE_NOW', 'DATABASE_BUSY', 503), canRetry: true },
  auth: { runState: state('AUTH_REQUIRED', { kind: 'AUTH_REQUIRED', code: 'TOKEN_EXPIRED', status: 401, requestId: null, retryAfterSeconds: null }), canRetry: true },
  unavailable: { runState: null, unavailable: true },
};

/** @returns {{ dialog?: object, runState?: object | null, unavailable?: boolean, canRetry?: boolean } | null} the props for a variant, or null for an unknown one */
export function newRunPreviewOf(variant) {
  return Object.hasOwn(VARIANTS, variant) ? { ...VARIANTS[variant] } : null;
}
