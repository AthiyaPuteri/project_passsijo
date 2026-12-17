import { parseUtcInstant } from './dates.js';
import { isValidId } from './identifiers.js';
import { isCanonicalMoney } from './money.js';

/**
 * The request and the answer of POST /accounts/{accountId}/runs as the contract states them (Batch 15c). Source: backend/docs/openapi.yaml (read only): summary "Reset the simulation (start a fresh run)", "Archives the current run (its history stays) and
 * starts a new run with fresh starting cash"; path parameter `accountId`; header `Idempotency-Key` (UUID, required); body `{ currentPaperRunId }` REQUIRED, `additionalProperties: false`, "The run being reset. A different active run gives 409 PAPER_RUN_CLOSED";
 * 201 = `{ accountId, previousPaperRunId, paperRunId, startedAt, rulesVersion, startingCash }`; 409 `Conflict` (RUN_RESET_BLOCKED while the run has open orders, reservations, unsettled trades or pending transfers). The Batch 15a audit
 * (docs/batches/batch-15-cancellation-reset.md §7) holds the evidence; there is ONE operation: no in-place reset, no separate "close", no "switch".
 *
 * Words: this is "Mulai run baru". The old run is ARCHIVED and its history stays; nothing is deleted. Nothing here (or in the screens built on it) may say otherwise.
 *
 * `currentPaperRunId` is the run the USER sees and means to replace. It is never read from "the latest run" at send time, never chosen by this code and never changed after the intent is made: a second intent against a run that is already archived is refused
 * by the server (PAPER_RUN_CLOSED), and that protection only works while the request carries the run that was on screen (finding RUN-07).
 *
 * The new run id and every figure of the answer come from the SERVER. This file makes no id, no cash, no position and no performance; a figure the answer does not give is null (never 0).
 * No React, no store, no network, no clock, no key.
 */
const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value));

/**
 * @param {object} input
 * @param {unknown} input.accountId the account the run belongs to
 * @param {unknown} input.currentPaperRunId the run the user means to replace (the one on screen)
 * @returns {{ ok: true, request: Readonly<{ accountId: number, currentPaperRunId: number }> } | { ok: false, field: string, reason: string }}
 */
export function buildNewRunRequest(input) {
  if (!isPlainObject(input)) return { ok: false, field: 'input', reason: 'NOT_AN_OBJECT' };
  for (const field of ['accountId', 'currentPaperRunId']) {
    if (!isValidId(input[field])) return { ok: false, field, reason: 'NOT_A_POSITIVE_ID' };
  }
  return { ok: true, request: Object.freeze({ accountId: input.accountId, currentPaperRunId: input.currentPaperRunId }) };
}

/** Whether a value is exactly a new-run request as buildNewRunRequest makes it: these two fields, no other, each a positive whole number. A service refuses anything else before it sends. */
export function isNewRunRequest(value) {
  if (!isPlainObject(value)) return false;
  const keys = Object.keys(value);
  return keys.length === 2 && keys.includes('accountId') && keys.includes('currentPaperRunId') && isValidId(value.accountId) && isValidId(value.currentPaperRunId);
}

/** The JSON body that goes on the wire: only `currentPaperRunId` (the account is in the path). A new object each time, so nothing can change an intent through it. */
export const newRunBodyOf = (request) => ({ currentPaperRunId: request.currentPaperRunId });

/** The path of the new-run request of an account. The id is a verified whole number and still goes through encodeURIComponent. */
export const newRunPathOf = (accountId) => `/accounts/${encodeURIComponent(String(accountId))}/runs`;

/**
 * The same intent gives the same text, whatever the order of the keys: it tells "the same intent" from "another one". Text only; it is not a hash.
 * Payload equality does NOT make two intents the same intent (SUB-15): two confirmations against the same run are two intents with two keys.
 */
export const newRunFingerprintOf = (request) => JSON.stringify([['accountId', request.accountId], ['currentPaperRunId', request.currentPaperRunId]]);

function fail(message) {
  throw new TypeError(`Invalid new-run answer: ${message}`);
}

/**
 * The 201 answer of POST /accounts/{accountId}/runs, checked. The three identities (`accountId`, `previousPaperRunId`, `paperRunId`) are REQUIRED and must be positive whole numbers; the new run must not be the run it replaces. `startedAt` (UTC instant),
 * `rulesVersion` (text) and `startingCash` (canonical Money, not negative) are not listed as required by the OpenAPI, so when absent they are `null`: never made up, and `startingCash` null is never zero. A present one must be well formed.
 * Anything else the body carries is dropped. An answer that is not well formed throws TypeError: the caller must then treat the outcome as UNCERTAIN (the server answered 201, so a run may well have been created), never as failed.
 * @param {unknown} body
 */
export function normalizeNewRun(body) {
  if (!isPlainObject(body)) fail('not an object');
  for (const field of ['accountId', 'previousPaperRunId', 'paperRunId']) if (!isValidId(body[field])) fail(`${field} must be a positive whole number`);
  if (body.paperRunId === body.previousPaperRunId) fail('the new run is the run it replaces');
  const given = (value) => value !== undefined && value !== null;
  if (given(body.startedAt) && (typeof body.startedAt !== 'string' || parseUtcInstant(body.startedAt) === null)) fail('startedAt must be a UTC instant');
  if (given(body.rulesVersion) && (typeof body.rulesVersion !== 'string' || body.rulesVersion === '' || body.rulesVersion.length > 40)) fail('rulesVersion must be text');
  if (given(body.startingCash) && (!isCanonicalMoney(body.startingCash) || body.startingCash.startsWith('-'))) fail('startingCash must be money');
  return {
    accountId: body.accountId,
    previousPaperRunId: body.previousPaperRunId,
    paperRunId: body.paperRunId,
    startedAt: given(body.startedAt) ? body.startedAt : null,
    rulesVersion: given(body.rulesVersion) ? body.rulesVersion : null,
    startingCash: given(body.startingCash) ? body.startingCash : null,
  };
}

/** The path of an account (GET: the account with all its runs). Written here, next to the path of the new run, so the recovery service names no endpoint but the receipt. */
export const accountPathOf = (accountId) => `/accounts/${encodeURIComponent(String(accountId))}`;

/**
 * The runs of an account as GET /accounts/{accountId} gives them (OpenAPI: the Account with `runs`, each Run `{ paperRunId, status ACTIVE | ARCHIVED, startedAt, endedAt, ... }`), checked and reduced to what the recovery reads: the identities and the statuses. Anything else is dropped.
 * It is a SMALL COPY of the reader the Portofolio has (utils/portfolioContract.js normalizeAccountRuns) and not an import of it: the Portofolio's architecture test (Batch 12) allows nothing outside the Portofolio to know it, and this check is stricter on purpose
 * (a run listed twice, a status that is not ACTIVE or ARCHIVED, or an id that is not a positive whole number refuses the whole answer; finding RUN-13 keeps the duplication visible).
 * @param {unknown} body
 * `startedAt` and `endedAt` (UTC instants) are kept when given and well formed, so that handing the runs to the workspace does not lose what the Portofolio shows; a present one that is not an instant refuses the answer.
 * @returns {{ accountId: number, runs: { paperRunId: number, status: 'ACTIVE' | 'ARCHIVED', startedAt: string | null, endedAt: string | null }[] }}
 */
export function normalizeAccountRunsView(body) {
  if (!isPlainObject(body)) fail('the account is not an object');
  if (!isValidId(body.accountId)) fail('accountId must be a positive whole number');
  if (!Array.isArray(body.runs)) fail('runs must be a list');
  const seen = new Set();
  const runs = body.runs.map((item) => {
    if (!isPlainObject(item) || !isValidId(item.paperRunId)) fail('a run needs a positive whole paperRunId');
    if (item.status !== 'ACTIVE' && item.status !== 'ARCHIVED') fail('a run is ACTIVE or ARCHIVED');
    if (seen.has(item.paperRunId)) fail('a run is listed twice');
    seen.add(item.paperRunId);
    const instant = (value, name) => {
      if (value === undefined || value === null) return null;
      if (typeof value !== 'string' || parseUtcInstant(value) === null) fail(`${name} must be a UTC instant`);
      return value;
    };
    return { paperRunId: item.paperRunId, status: item.status, startedAt: instant(item.startedAt, 'startedAt'), endedAt: instant(item.endedAt, 'endedAt') };
  });
  return { accountId: body.accountId, runs };
}
