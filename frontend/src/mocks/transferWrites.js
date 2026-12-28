import { isCanonicalMoney, minorToMoney, moneyToMinor } from '../utils/money.js';
import { errorResponse, jsonResponse, notFound, validationError, fieldIssue } from './http.js';
import { nextTransferId, recordTransfer, topUpsMinor } from './transferLedger.js';

/**
 * POST /accounts/{accountId}/transfers against the mock API, with its stored outcomes per Idempotency-Key, in memory of THIS page.
 *
 * WHERE EACH BEHAVIOUR COMES FROM: openapi.yaml (tag Transfers) and the backend's transfers.service.js (read, never run): the strict body, 201 with the Transfer, 409 TOP_UP_LIMIT_REACHED with { dailyLimit, usedToday, requested },
 * 409 INSUFFICIENT_FUNDS with { requested, available } (the withdrawable cash), a refused transfer kept in the list as FAILED, 409 PAPER_RUN_CLOSED for a run that is not active, 409 IDEMPOTENCY_KEY_REUSED for the same key with another
 * request, and the stored answer replayed with `Idempotency-Replayed: true`. ASUMSI: the daily limit is the seeded SIM-RULES-1.2 value (Rp100.000.000) and the mock has one business day. `trading` says whose accounts, runs and money a transfer is about (handlers/tradingScope.js).
 */
const DAILY_TOP_UP_LIMIT = 10_000_000_000n; // Rp100.000.000,00 in sen
const BANK_LABEL = 'Dompet demo (SIM)';

let outcomes = new Map(); // the customer's Idempotency-Key (trading.slot) -> { fingerprint, direction, at, status, body }

/** Forgets every stored transfer outcome (tests and the developer controls). */
export function resetTransferWrites() {
  outcomes = new Map();
}

const isPlain = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

function checkBody(body) {
  if (!isPlain(body)) return [fieldIssue('body', 'body', 'INVALID_TYPE', 'The body must be an object.')];
  const issues = [];
  const extra = Object.keys(body).filter((name) => !['paperRunId', 'direction', 'amount'].includes(name));
  for (const name of extra) issues.push(fieldIssue('body', name, 'UNKNOWN_FIELD', `${name} is not allowed.`));
  if (!Number.isSafeInteger(body.paperRunId) || body.paperRunId < 1) issues.push(fieldIssue('body', 'paperRunId', 'INVALID_ID', 'paperRunId must be a positive whole number.'));
  if (!['TOP_UP', 'WITHDRAW'].includes(body.direction)) issues.push(fieldIssue('body', 'direction', 'INVALID_ENUM', 'direction must be TOP_UP or WITHDRAW.'));
  if (!isCanonicalMoney(body.amount) || moneyToMinor(body.amount) <= 0n) issues.push(fieldIssue('body', 'amount', 'INVALID_MONEY', 'amount must be positive money with two decimals.'));
  return issues;
}

/** POST /accounts/{accountId}/transfers */
export function transferAnswer(key, accountId, body, trading) {
  if (!key) return errorResponse({ status: 400, code: 'IDEMPOTENCY_KEY_REQUIRED', message: 'Send an Idempotency-Key header (a UUID) with this request.' });
  const issues = checkBody(body);
  if (issues.length > 0) return validationError(issues);
  const fingerprint = JSON.stringify(['TRANSFER', accountId, body.paperRunId, body.direction, body.amount]);
  const slot = trading.slot(key);
  const earlier = outcomes.get(slot);
  if (earlier) {
    if (earlier.fingerprint !== fingerprint) return errorResponse({ status: 409, code: 'IDEMPOTENCY_KEY_REUSED', message: 'This Idempotency-Key was already used for a different request.' });
    return jsonResponse(earlier.body, { status: earlier.status, headers: { 'Idempotency-Replayed': 'true' } });
  }
  if (!trading.ownsAccount(accountId)) return notFound('ACCOUNT_NOT_FOUND', 'The account was not found.');
  const run = trading.run(accountId, body.paperRunId);
  if (!run) return notFound('PAPER_RUN_NOT_FOUND', 'The simulation run was not found.');

  const at = trading.now();
  const amountMinor = moneyToMinor(body.amount);
  const row = (status, extra = {}) => ({ transferId: nextTransferId(), direction: body.direction, amount: body.amount, status, simulatedBankLabel: BANK_LABEL, failureCode: null, failureMessage: null, completedAt: null, failedAt: null, createdAt: at, ...extra });
  const refuse = (code, message, details, record) => {
    if (record) recordTransfer(run.paperRunId, row('FAILED', { failureCode: code, failureMessage: message, failedAt: at }));
    outcomes.set(slot, { fingerprint, direction: body.direction, at, status: 409, body: { error: { code, message, details, requestId: 'mock-stored' } } });
    return errorResponse({ status: 409, code, message, details });
  };

  if (run.status !== 'ACTIVE') return refuse('PAPER_RUN_CLOSED', 'This simulation run has ended.', [], false);
  if (body.direction === 'TOP_UP') {
    const used = topUpsMinor(run.paperRunId);
    if (used + amountMinor > DAILY_TOP_UP_LIMIT) {
      return refuse('TOP_UP_LIMIT_REACHED', 'This top-up is above the daily limit for virtual money.', { dailyLimit: minorToMoney(DAILY_TOP_UP_LIMIT), usedToday: minorToMoney(used), requested: body.amount }, true);
    }
  } else {
    const available = moneyToMinor(trading.cash(accountId, run.paperRunId).withdrawableCash);
    if (amountMinor > available) {
      return refuse('INSUFFICIENT_FUNDS', 'The withdrawable virtual cash is not enough for this withdrawal.', { requested: body.amount, available: minorToMoney(available < 0n ? 0n : available) }, true);
    }
  }

  const done = row('COMPLETED', { completedAt: at });
  recordTransfer(run.paperRunId, done);
  const answer = { ...done, accountId, paperRunId: run.paperRunId };
  outcomes.set(slot, { fingerprint, direction: body.direction, at, status: 201, body: answer });
  return jsonResponse(answer, { status: 201 });
}

/** GET /requests/{key}?operation=TOP_UP|WITHDRAW: the stored outcome of that POST. */
export function transferOutcomeAnswer(key, operation, trading) {
  const found = outcomes.get(trading.slot(key));
  if (found?.direction !== operation) return notFound('REQUEST_NOT_FOUND', 'No finished request with this key yet.');
  const done = found.status === 201;
  return jsonResponse({
    operation, idempotencyKey: key, outcome: done ? 'COMPLETED' : 'REJECTED', httpStatus: found.status, response: found.body,
    resourceType: done ? 'paper_transfer' : null, resourceKey: done ? String(found.body.transferId) : null, completedAt: found.at,
  });
}
