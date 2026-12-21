import { newIdempotencyKey } from '../../utils/idempotencyKey.js';
import { isPlaceOrderRequest } from '../../utils/placeOrderContract.js';
import { classifyLookupFailure, createAttempt, decideRecovery, INITIAL_SUBMISSION, restoredSubmission, SUBMISSION_STATUS, transition } from './submissionModel.js';

/**
 * Who owns an attempt, and what the screen may show (Batch 14b). Plain JavaScript: no React, no store, no router, no storage. What it needs it is GIVEN:
 *  - `api.placeOrder` (services/orderSubmissionApi.js), the only thing that sends;
 *  - `readContext()` that reads the context NOW: `{ key, authGeneration, accountId, runId, userId }` (useOrderSubmission.js builds it from the stores; tests build it by hand). `key` says which place the screen is in.
 *  - `unresolved` (services/unresolvedOrderStore.js), which remembers across a reload what was sent and has no answer.
 *
 * The attempts live in a Map in memory, one per context key. An attempt is also noted in `unresolved` BEFORE it is sent and removed when its outcome is known, so after a reload (or a new sign-in of the same user in the same
 * tab) it comes back as OUTCOME_UNCERTAIN with the same key (SUB-04).
 *
 * Rules:
 *  - one request at a time per context: `submit`, `retry` and `recover` while one is running do nothing (the state is set before anything is awaited, so two clicks in the same tick send once);
 *  - `submit(request)` is ALWAYS a new intent with a new key, whatever the payload (the same instrument, side, quantity and price can be two orders on purpose); `retry()` is the SAME intent: it takes no payload, reuses the attempt it
 *    holds, and exists only after a request that never left, a 503 that made nothing, or a 401 (the model says which), or when a check found no receipt of an uncertain attempt (a resend: the server makes at most one order per key); after ACCEPTED the screen must DISMISS first;
 *  - an OUTCOME_UNCERTAIN attempt blocks every new submit in its context: no automatic retry and no new key (the old key is the only handle on the order that may exist). `recover()` is the first way forward: an explicit,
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
 * @param {{ save: (record: object) => boolean, remove: (key: string) => void, lookup?: (context: object) => { record: object | null, expired: object | null }, find?: (context: object) => object | null } | null} [options.unresolved]
 * @param {() => boolean} [options.isEnabled] whether order submission is switched on (Batch 17b-PM; src/config.js). `submit` and `retry` send NOTHING while it is off (reason SUBMISSION_DISABLED); `recover` is a read and stays possible, so an order that
 *   was sent before can still be looked up. The default is "on": the pure controller knows no configuration, the hook gives it the real switch.
 */
export function createSubmissionController({ api, recovery, readContext, newKey = newIdempotencyKey, unresolved = null, isEnabled = () => true }) {
  if (!api || typeof api.placeOrder !== 'function') throw new TypeError('createSubmissionController needs an api with placeOrder.');
  if (typeof readContext !== 'function') throw new TypeError('createSubmissionController needs readContext.');

  const entries = new Map(); // contextKey -> state
  const listeners = new Set();
  const restored = new Set(); // the context keys whose noted order was already looked up
  const notes = new Map(); // contextKey -> { label }: a noted order of THIS place that EXPIRED on this device (it is not restored, nothing is sent for it; the customer is pointed at the order list)
  let lost = 0;

  const notify = () => { for (const listener of [...listeners]) listener(); };

  /** Drops every attempt of another authentication generation. Silent: it only runs as part of a read or an action, and the change of session that caused it is announced by the session itself. */
  function prune() {
    const { authGeneration } = readContext();
    for (const [key, state] of entries) {
      if (state.attempt !== null && state.attempt.authGeneration !== authGeneration) {
        if ([SUBMISSION_STATUS.SUBMITTING, SUBMISSION_STATUS.OUTCOME_UNCERTAIN, SUBMISSION_STATUS.RECOVERING].includes(state.status)) lost += 1;
        entries.delete(key);
      }
    }
  }

  const currentState = (context) => entries.get(context.key) ?? restore(context);

  /** The order this user sent from this account and run before the page was loaded again, if its outcome is still not known. Looked up once per context. */
  function restore(context) {
    if (unresolved === null || !context.userId || context.accountId === null || context.runId === null || restored.has(context.key)) return INITIAL_SUBMISSION;
    restored.add(context.key);
    const found = typeof unresolved.lookup === 'function' ? unresolved.lookup(context) : { record: unresolved.find(context), expired: null };
    if (found.expired !== null) notes.set(context.key, Object.freeze({ label: found.expired.label }));
    const record = found.record;
    if (record === null) return INITIAL_SUBMISSION;
    const state = restoredSubmission(createAttempt({ key: record.key, request: record.request, context, label: record.label }));
    entries.set(context.key, state);
    return state;
  }

  /** The note of an attempt is kept only while its outcome is not known. */
  function forgetIfKnown(state) {
    if (![SUBMISSION_STATUS.SUBMITTING, SUBMISSION_STATUS.OUTCOME_UNCERTAIN, SUBMISSION_STATUS.RECOVERING].includes(state.status)) unresolved?.remove(state.attempt.key);
  }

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
    if (next.ok) {
      entries.set(attempt.contextKey, next.state);
      forgetIfKnown(next.state);
    }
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

    /** The note of an order of THIS place that expired on this device (or null). The same object until it is dismissed or a new order is sent, so a screen can subscribe to it. */
    getNote() {
      prune();
      const context = readContext();
      currentState(context); // a reload looks the noted order up here, which is also where an expired one is found
      return notes.get(context.key) ?? null;
    },

    /** The customer has read the note. */
    dismissNote() {
      const context = readContext();
      if (notes.delete(context.key)) notify();
    },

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

    /** Lets go of an OUTCOME_UNCERTAIN attempt that was checked at least once: the customer's decision, after looking in the order list. Nothing is sent; the order, if there is one, stays on the server. */
    abandon() {
      prune();
      const context = readContext();
      const state = currentState(context);
      const next = transition(state, { type: 'ABANDON' });
      if (!next.ok) return { done: false, reason: next.reason };
      unresolved?.remove(state.attempt.key);
      entries.delete(context.key);
      notify();
      return { done: true };
    },

    /**
     * A NEW intent: a new key, whatever the payload. Allowed from IDLE, REJECTED and AUTH_REQUIRED.
     * @param {object} request a PlaceOrderRequest (utils/placeOrderContract.js)
     * @param {{ label?: string }} [options] the symbol, for the screen
     * @returns {Promise<{ started: boolean, reason?: string }>} resolves when the attempt has an answer (the state is in `getState()` of its context)
     */
    async submit(request, { label = '' } = {}) {
      if (!isEnabled()) return { started: false, reason: 'SUBMISSION_DISABLED' };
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
        attempt = createAttempt({ key, request, context, label });
      } catch {
        return { started: false, reason: 'INVALID_ATTEMPT' };
      }
      return send(context, state, { type: 'BEGIN', attempt }, attempt);
    },

    /** The SAME intent again, with the same key and the same request (no payload is taken). Only where the model allows it: AUTH_REQUIRED, a rejection that made nothing (NOT_SENT, UNAVAILABLE_NOW), or an uncertain attempt the server has no receipt for. */
    async retry() {
      if (!isEnabled()) return { started: false, reason: 'SUBMISSION_DISABLED' };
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
    if (!isEnabled()) return { started: false, reason: 'SUBMISSION_DISABLED' };
    const allowed = transition(state, event);
    if (!allowed.ok) return { started: false, reason: allowed.reason };
    // The note is written BEFORE the request leaves: after this line the order may exist. When it could not be written, the attempt says so (`reloadProtected: false`), so the screen can tell the customer that a reload
    // would lose the handle on this order; nothing is hidden and nothing is sent twice because of it.
    const kept = unresolved === null ? true : unresolved.save({ key: attempt.key, request: attempt.request, label: attempt.label, userId: context.userId }) === true;
    if (!kept && attempt.reloadProtected !== false) attempt = Object.freeze({ ...attempt, reloadProtected: false });
    const begun = transition(state, { ...event, attempt });
    notes.delete(context.key);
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
