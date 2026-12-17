import { newIdempotencyKey } from '../../utils/idempotencyKey.js';
import { isPlaceOrderRequest } from '../../utils/placeOrderContract.js';
import { classifyLookupFailure, createAttempt, decideRecovery, INITIAL_SUBMISSION, SUBMISSION_STATUS, transition } from './submissionModel.js';

/**
 * Who owns an attempt, and what the screen may show (Batch 14b). Plain JavaScript: no React, no store, no router, no storage. What it needs it is GIVEN:
 *  - `api.placeOrder` (services/orderSubmissionApi.js), the only thing that sends;
 *  - `readContext()` that reads the context NOW: `{ key, authGeneration, accountId, runId }` (the app will build it from the stores; tests build it by hand). `key` says which place the screen is in.
 *
 * The attempts live in a Map in memory, one per context key. Nothing is persisted (SUB-04 stays open: a reload loses every attempt, and so the key of an uncertain one).
 *
 * Rules:
 *  - one request at a time per context: `submit`, `retry` and `recover` while one is running do nothing (the state is set before anything is awaited, so two clicks in the same tick send once);
 *  - `submit(request)` is ALWAYS a new intent with a new key, whatever the payload (the same instrument, side, quantity and price can be two orders on purpose); `retry()` is the SAME intent: it takes no payload, reuses the attempt it
 *    holds, and exists only after a request that never left, a 503 that made nothing, or a 401 (the model says which); after ACCEPTED the screen must DISMISS first;
 *  - an OUTCOME_UNCERTAIN attempt blocks every new submit in its context: no automatic retry and no new key (the old key is the only handle on the order that may exist). `recover()` is the ONLY way forward: an explicit,
 *    user-asked GET of the receipt of that key (and, when the receipt says an order was made, of that order). It never sends a POST, never makes a key, and never turns an unclear answer into a result;
 *  - a key is made only by the secure generator (utils/idempotencyKey.js); if there is none, nothing is sent (SECURE_KEY_UNAVAILABLE);
 *  - an answer is applied to the attempt's own context, never to the context the screen is in now. `getState()` reads the CURRENT context only, so an answer for account A can never appear on account B;
 *  - when the authentication generation changes (logout, another session) every attempt is dropped: a state of another session is never shown, and a dropped unresolved attempt is counted in `lostOnSessionChange()`
 *    (its order may still exist on the server: the client has lost its handle, which is stated, not hidden);
 *  - nothing is ever aborted or cancelled here: leaving the page, switching account or unsubscribing stops the SCREEN from listening, not the server from working, and nothing marks an attempt as failed because of it.
 *
 * @param {object} options
 * @param {{ placeOrder: (input: object) => Promise<{ order: object, replayed: boolean }> }} options.api
 * @param {{ getReceipt: (input: object) => Promise<object>, getOrder: (input: object) => Promise<object> }} [options.recovery] services/orderRecoveryApi.js; without it `recover()` does nothing (RECOVERY_NOT_CONFIGURED)
 * @param {() => { key: string, authGeneration: number, accountId: number | null, runId: number | null }} options.readContext
 * @param {() => string} [options.newKey] the key maker (tests give a fake one)
 */
export function createSubmissionController({ api, recovery, readContext, newKey = newIdempotencyKey }) {
  if (!api || typeof api.placeOrder !== 'function') throw new TypeError('createSubmissionController needs an api with placeOrder.');
  if (typeof readContext !== 'function') throw new TypeError('createSubmissionController needs readContext.');

  const entries = new Map(); // contextKey -> state
  const listeners = new Set();
  let lost = 0;

  const notify = () => { for (const listener of [...listeners]) listener(); };

  /** Drops every attempt of another authentication generation. */
  function prune() {
    const { authGeneration } = readContext();
    let changed = false;
    for (const [key, state] of entries) {
      if (state.attempt !== null && state.attempt.authGeneration !== authGeneration) {
        if ([SUBMISSION_STATUS.SUBMITTING, SUBMISSION_STATUS.OUTCOME_UNCERTAIN, SUBMISSION_STATUS.RECOVERING].includes(state.status)) lost += 1;
        entries.delete(key);
        changed = true;
      }
    }
    if (changed) notify();
  }

  const currentState = (context) => entries.get(context.key) ?? INITIAL_SUBMISSION;

  /** An answer for an attempt: it is applied to that attempt's own entry, if the entry is still the attempt's and the session is the same. */
  function settle(attempt, event) {
    const entry = entries.get(attempt.contextKey);
    if (!entry || entry.attempt?.key !== attempt.key) return; // the entry is gone (session changed): the answer is dropped
    if (readContext().authGeneration !== attempt.authGeneration) {
      entries.delete(attempt.contextKey);
      lost += 1;
      notify();
      return;
    }
    const next = transition(entry, event);
    if (next.ok) entries.set(attempt.contextKey, next.state);
    notify();
  }

  return Object.freeze({
    /** The state of the context the screen is in NOW. */
    getState() {
      prune();
      return currentState(readContext());
    },

    /** Calls `listener` after any change. Returns the function that stops listening (unmounting does exactly this and nothing else). */
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },

    /** How many unresolved attempts were dropped because the session changed. */
    lostOnSessionChange: () => lost,

    /** Leaves ACCEPTED, REJECTED or AUTH_REQUIRED. Refused for OUTCOME_UNCERTAIN and SUBMITTING. */
    dismiss() {
      prune();
      const context = readContext();
      const next = transition(currentState(context), { type: 'DISMISS' });
      if (!next.ok) return { done: false, reason: next.reason };
      entries.delete(context.key);
      notify();
      return { done: true };
    },

    /**
     * A NEW intent: a new key, whatever the payload. Allowed from IDLE, REJECTED and AUTH_REQUIRED.
     * @param {object} request a PlaceOrderRequest (utils/placeOrderContract.js)
     * @returns {Promise<{ started: boolean, reason?: string }>} resolves when the attempt has an answer (the state is in `getState()` of its context)
     */
    async submit(request) {
      prune();
      const context = readContext();
      const state = currentState(context);
      const blocked = refusalFor(state);
      if (blocked) return { started: false, reason: blocked };
      if (!isPlaceOrderRequest(request)) return { started: false, reason: 'INVALID_REQUEST' };
      if (request.accountId !== context.accountId || request.paperRunId !== context.runId) return { started: false, reason: 'CONTEXT_MISMATCH' };
      let key;
      try {
        key = newKey();
      } catch {
        return { started: false, reason: 'SECURE_KEY_UNAVAILABLE' };
      }
      let attempt;
      try {
        attempt = createAttempt({ key, request, context });
      } catch {
        return { started: false, reason: 'INVALID_ATTEMPT' };
      }
      return send(context, state, { type: 'BEGIN', attempt }, attempt);
    },

    /** The SAME intent again, with the same key and the same request (no payload is taken). Only where the model allows it: AUTH_REQUIRED, or a rejection that made nothing (NOT_SENT, UNAVAILABLE_NOW). */
    async retry() {
      prune();
      const context = readContext();
      const state = currentState(context);
      if (state.status === SUBMISSION_STATUS.SUBMITTING || state.status === SUBMISSION_STATUS.RECOVERING) return { started: false, reason: 'IN_FLIGHT' };
      const event = { type: 'RETRY', attempt: state.attempt };
      const allowed = transition(state, event);
      if (!allowed.ok) return { started: false, reason: allowed.reason };
      return send(context, state, event, state.attempt);
    },

    /**
     * Asks the server what became of an OUTCOME_UNCERTAIN attempt: GET /requests/{its key}?operation=PLACE_ORDER and, if the receipt says an order was made, GET of that order. Nothing is ever sent again and no key is made.
     * If the attempt (and so its key) is gone, there is nothing to ask and it fails closed (NO_ATTEMPT / NOT_UNCERTAIN): a replacement key is never made.
     * @returns {Promise<{ started: boolean, reason?: string }>}
     */
    async recover() {
      prune();
      if (!recovery) return { started: false, reason: 'RECOVERY_NOT_CONFIGURED' };
      const context = readContext();
      const state = currentState(context);
      if (state.status === SUBMISSION_STATUS.SUBMITTING || state.status === SUBMISSION_STATUS.RECOVERING) return { started: false, reason: 'IN_FLIGHT' };
      const begun = transition(state, { type: 'RECOVER' });
      if (!begun.ok) return { started: false, reason: state.attempt === null ? 'NO_ATTEMPT' : begun.reason };
      const { attempt } = state;
      entries.set(context.key, begun.state); // before the first await
      notify();

      let event;
      try {
        const receipt = await recovery.getReceipt({ key: attempt.key, request: attempt.request, generation: attempt.authGeneration });
        let lookup = null;
        if (receipt.outcome === 'COMPLETED') {
          try {
            lookup = { status: 'CONFIRMED', order: await recovery.getOrder({ orderId: receipt.orderId, request: attempt.request, generation: attempt.authGeneration }) };
          } catch (error) {
            lookup = { status: classifyLookupFailure(error) };
          }
        }
        event = { type: 'RECOVERED', result: decideRecovery({ receipt, lookup }) };
      } catch (error) {
        event = { type: 'RECOVERY_FAILED', error };
      }
      settle(attempt, event);
      return { started: true };
    },
  });

  /** Why a state does not accept a new intent, or null. */
  function refusalFor(state) {
    if (state.status === SUBMISSION_STATUS.SUBMITTING || state.status === SUBMISSION_STATUS.RECOVERING) return 'IN_FLIGHT';
    if (state.status === SUBMISSION_STATUS.OUTCOME_UNCERTAIN) return 'UNRESOLVED';
    if (state.status === SUBMISSION_STATUS.ACCEPTED) return 'ALREADY_ACCEPTED';
    return null;
  }

  /** BEGIN or RETRY: set SUBMITTING before the first await, then send once and settle on the attempt's own entry. */
  async function send(context, state, event, attempt) {
    const begun = transition(state, event);
    if (!begun.ok) return { started: false, reason: begun.reason };
    entries.set(context.key, begun.state);
    notify();
    let answer;
    try {
      const done = await api.placeOrder({ request: attempt.request, idempotencyKey: attempt.key, generation: context.authGeneration });
      answer = { type: 'SUCCEEDED', order: done.order, replayed: done.replayed };
    } catch (error) {
      answer = { type: 'FAILED', error };
    }
    settle(attempt, answer);
    return { started: true };
  }
}
