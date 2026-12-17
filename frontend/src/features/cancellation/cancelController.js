import { AppError, ERROR_CODES } from '../../services/appError.js';
import { newIdempotencyKey } from '../../utils/idempotencyKey.js';
import { buildCancelRequest } from '../../utils/cancelOrderContract.js';
import {
  assessCancellation,
  CANCEL_STATUS,
  classifyCancelLookupFailure,
  createCancelAttempt,
  decideCancelRecovery,
  ELIGIBILITY,
  INITIAL_CANCELLATION,
  transitionCancellation,
} from './cancelModel.js';
import { reconcileOrder } from './orderReconcile.js';

/**
 * Who owns a cancellation attempt, and what the screen may show (Batch 15b). Plain JavaScript: no React, no store, no router, no storage. What it needs it is GIVEN:
 *  - `api.cancelOrder` (services/orderCancelApi.js), the only thing that sends;
 *  - `recovery` (services/orderCancelRecoveryApi.js), reads only;
 *  - `readContext()` that reads the context NOW: `{ key, authGeneration, accountId, runId, orderId }` (cancelContext.js; tests build it by hand). `key` says which place the screen is in.
 *
 * The attempts live in a Map in memory, one per context key (session, account, run and order). Nothing is persisted: a reload loses every attempt and so the key of an uncertain one (SUB-04 / SUB-12 stay open; a cancel is idempotent by the state of the
 * order, so a new intent after a lost key is not a second effect, but the controller still never makes one by itself).
 *
 * Rules (the same family as submissionController.js, for a different operation):
 *  - one request at a time per context: `confirm`, `retry` and `recover` while one is running do nothing (the state is set before anything is awaited, so two clicks in the same tick send once);
 *  - `open(order)` only builds a DRAFT (CONFIRMING): the order as the user sees it and a cancel request with the version of THAT order, frozen. It makes no key and sends nothing. `confirm()` makes ONE key for that intent and sends once;
 *  - `retry()` is the SAME intent (no payload; the attempt it holds, same key), and only where the model allows it (a request that never left, a 503 or a temporary refusal that made nothing, a 401). After a STALE_VERSION it is refused: `reread()` reads the
 *    order again and, if a cancel still makes sense, goes back to CONFIRMING with the version just read; the user confirms again, which makes a NEW key. Nothing is ever confirmed or sent by itself;
 *  - an OUTCOME_UNCERTAIN attempt blocks a new cancel of the same order in its context: no automatic retry and no new key. `recover()` is the ONLY way forward: an explicit, user-asked GET of the receipt of that key (and of the order). It never sends a
 *    POST, never makes a key, and decides success only from a receipt (the current status of the order alone is shown as an observation, never as the result);
 *  - an answer is applied to the attempt's own context, never to the context the screen is in now: `getState()` reads the CURRENT context only, so an answer for order A can never appear on order B, or on account B;
 *  - when the authentication generation changes (logout, another session) every attempt is dropped: a state of another session is never shown, and a dropped unresolved attempt is counted in `lostOnSessionChange()`;
 *  - nothing is ever aborted here: leaving the page, switching account or unsubscribing stops the SCREEN from listening, not the server from working, and nothing marks an attempt as failed (or cancelled) because of it. UI cleanup is not a cancellation.
 *
 * @param {object} options
 * @param {{ cancelOrder: (input: object) => Promise<{ order: object, replayed: boolean }> }} options.api
 * @param {{ getReceipt: (input: object) => Promise<object>, getOrder: (input: object) => Promise<object> }} [options.recovery] without it `recover()` and `reread()` do nothing (RECOVERY_NOT_CONFIGURED)
 * @param {() => { key: string, authGeneration: number, accountId: number | null, runId: number | null, orderId: number | null }} options.readContext
 * @param {() => string} [options.newKey] the key maker (tests give a fake one)
 */
export function createCancelController({ api, recovery, readContext, newKey = newIdempotencyKey }) {
  if (!api || typeof api.cancelOrder !== 'function') throw new TypeError('createCancelController needs an api with cancelOrder.');
  if (typeof readContext !== 'function') throw new TypeError('createCancelController needs readContext.');

  const entries = new Map(); // contextKey -> state
  const rereading = new Set(); // contextKeys with a read of the order in flight
  const listeners = new Set();
  let lost = 0;
  let listenerFailures = 0;

  // A listener (a screen) that throws must NEVER break the orchestration of a transaction: an exception here, before the first `await` of `send`, would leave the attempt in CANCELLING without a request ever sent. Each listener is isolated, and the failure is counted
  // (`listenerFailures()`), not hidden and not rethrown into the transaction (Batch 15d).
  const notify = () => {
    for (const listener of [...listeners]) {
      try {
        listener();
      } catch {
        listenerFailures += 1;
      }
    }
  };
  const ownerOf = (state) => state.draft ?? state.attempt;
  const UNRESOLVED = [CANCEL_STATUS.CANCELLING, CANCEL_STATUS.OUTCOME_UNCERTAIN, CANCEL_STATUS.RECOVERING];

  /** Drops every entry of another authentication generation. */
  function prune() {
    const { authGeneration } = readContext();
    let changed = false;
    for (const [key, state] of entries) {
      const owner = ownerOf(state);
      if (owner && owner.authGeneration !== authGeneration) {
        if (UNRESOLVED.includes(state.status)) lost += 1;
        entries.delete(key);
        changed = true;
      }
    }
    if (changed) notify();
  }

  const currentState = (context) => entries.get(context.key) ?? INITIAL_CANCELLATION;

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
    const next = transitionCancellation(entry, event);
    if (next.ok) {
      entries.set(attempt.contextKey, next.state);
    } else {
      // The model refused the answer (for example an "answer" that is not the order of this attempt). The attempt must not stay in flight for ever, with no way out: DISMISS and RETRY are refused there and RECOVER needs UNCERTAIN. What can not be
      // established is UNCERTAIN, so the attempt becomes that (an unreadable answer), and its key is kept for an explicit recovery (Batch 15d).
      const fallback = unestablishedEvent(entry);
      const forced = fallback ? transitionCancellation(entry, fallback) : null;
      if (forced?.ok) entries.set(attempt.contextKey, forced.state);
    }
    notify();
  }

  /** The event that moves an in-flight attempt to OUTCOME_UNCERTAIN when its answer was refused. */
  function unestablishedEvent(entry) {
    const error = new AppError('The answer could not be accepted.', { code: ERROR_CODES.INVALID_RESPONSE, outcomeUncertain: true });
    if (entry.status === CANCEL_STATUS.CANCELLING) return { type: 'FAILED', error };
    if (entry.status === CANCEL_STATUS.RECOVERING) return { type: 'RECOVERY_FAILED', error };
    return null;
  }

  /** Why a state does not accept a new intent, or null. */
  function refusalFor(state) {
    if (state.status === CANCEL_STATUS.CANCELLING || state.status === CANCEL_STATUS.RECOVERING) return 'IN_FLIGHT';
    if (state.status === CANCEL_STATUS.OUTCOME_UNCERTAIN) return 'UNRESOLVED';
    if (state.status === CANCEL_STATUS.CANCELED) return 'ALREADY_CANCELED';
    return null;
  }

  /** The draft of a new intent from an order the screen shows, or the reason there is none. */
  function draftFor(context, order, stale) {
    const assessment = assessCancellation({ order, context: { accountId: context.accountId, runId: context.runId }, stale });
    if (assessment.verdict !== ELIGIBILITY.ELIGIBLE) return { draft: null, assessment };
    if (order.orderId !== context.orderId) return { draft: null, assessment: { ...assessment, verdict: ELIGIBILITY.INELIGIBLE, reason: 'OTHER_ORDER' } };
    const built = buildCancelRequest({ orderId: order.orderId, accountId: order.accountId, paperRunId: order.paperRunId, expectedVersion: assessment.expectedVersion, observedFilledQuantity: order.filledQuantity });
    if (!built.ok) return { draft: null, assessment: { ...assessment, verdict: ELIGIBILITY.UNVERIFIED, reason: 'REQUEST_NOT_VALID' } };
    return { draft: Object.freeze({ request: built.request, order, assessment, authGeneration: context.authGeneration, contextKey: context.key }), assessment };
  }

  /** CONFIRM or RETRY: set CANCELLING before the first await, then send once and settle on the attempt's own entry. */
  async function send(context, state, event, attempt) {
    const begun = transitionCancellation(state, event);
    if (!begun.ok) return { started: false, reason: begun.reason };
    entries.set(context.key, begun.state);
    notify();
    let answer;
    try {
      const done = await api.cancelOrder({ request: attempt.request, idempotencyKey: attempt.key, generation: context.authGeneration });
      answer = { type: 'SUCCEEDED', order: done.order, replayed: done.replayed };
    } catch (error) {
      answer = { type: 'FAILED', error };
    }
    settle(attempt, answer);
    return { started: true };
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

    /** How many unresolved attempts were dropped because the session changed. Read AFTER a prune, so a session that has just changed is already counted (Batch 15d: it used to be counted only on the next call of another method). */
    lostOnSessionChange() {
      prune();
      return lost;
    },

    /** How many listeners threw while being told of a change (each was isolated: the transaction went on). */
    listenerFailures: () => listenerFailures,

    /**
     * The user asks to cancel the order on screen: builds the DRAFT of a NEW intent (CONFIRMING) from `order`, with the version of that order frozen. Nothing is sent and no key is made. Allowed from IDLE, REJECTED and AUTH_REQUIRED.
     * @param {object} order the order as the screen shows it (orderContract.normalizeOrder)
     * @param {{ stale?: boolean }} [options] `stale: true` when the reading is known not to be current: the cancel is then not offered
     * @returns {{ opened: boolean, reason?: string, assessment?: object }}
     */
    open(order, { stale = false } = {}) {
      prune();
      const context = readContext();
      const state = currentState(context);
      const blocked = refusalFor(state);
      if (blocked) return { opened: false, reason: blocked };
      if (state.status === CANCEL_STATUS.CONFIRMING) return { opened: false, reason: 'ALREADY_CONFIRMING' };
      const { draft, assessment } = draftFor(context, order, stale);
      if (draft === null) return { opened: false, reason: assessment.reason, assessment };
      const next = transitionCancellation(state, { type: 'OPEN', draft });
      if (!next.ok) return { opened: false, reason: next.reason, assessment };
      entries.set(context.key, next.state);
      notify();
      return { opened: true, assessment };
    },

    /** The user went back from the confirmation. Nothing was sent. */
    close() {
      prune();
      const context = readContext();
      const next = transitionCancellation(currentState(context), { type: 'CLOSE' });
      if (!next.ok) return { done: false, reason: next.reason };
      entries.delete(context.key);
      notify();
      return { done: true };
    },

    /**
     * The user CONFIRMED: ONE new key for this intent, then one POST. Only from CONFIRMING. Two confirms in the same tick send once (the state is CANCELLING before the first await).
     * @returns {Promise<{ started: boolean, reason?: string }>} resolves when the attempt has an answer (the state is in `getState()` of its context)
     */
    async confirm() {
      prune();
      const context = readContext();
      const state = currentState(context);
      if (state.status === CANCEL_STATUS.CANCELLING || state.status === CANCEL_STATUS.RECOVERING) return { started: false, reason: 'IN_FLIGHT' };
      if (state.status !== CANCEL_STATUS.CONFIRMING) return { started: false, reason: 'NOT_CONFIRMING' };
      if (state.draft.contextKey !== context.key) return { started: false, reason: 'CONTEXT_MISMATCH' };
      let key;
      try {
        key = newKey();
      } catch {
        return { started: false, reason: 'SECURE_KEY_UNAVAILABLE' };
      }
      let attempt;
      try {
        attempt = createCancelAttempt({ key, request: state.draft.request, context });
      } catch {
        return { started: false, reason: 'INVALID_ATTEMPT' };
      }
      return send(context, state, { type: 'CONFIRM', attempt }, attempt);
    },

    /** The SAME intent again, with the same key and the same request (no payload is taken). Only where the model allows it: AUTH_REQUIRED, or a rejection that made nothing (NOT_SENT, UNAVAILABLE_NOW). */
    async retry() {
      prune();
      const context = readContext();
      const state = currentState(context);
      if (state.status === CANCEL_STATUS.CANCELLING || state.status === CANCEL_STATUS.RECOVERING) return { started: false, reason: 'IN_FLIGHT' };
      const event = { type: 'RETRY', attempt: state.attempt };
      const allowed = transitionCancellation(state, event);
      if (!allowed.ok) return { started: false, reason: allowed.reason };
      return send(context, state, event, state.attempt);
    },

    /**
     * After a REJECTED (typically STALE_VERSION): reads the order AGAIN (GET only), and if a cancel still makes sense goes back to CONFIRMING with the version just read. It confirms nothing and sends nothing: the user must confirm again, which makes a NEW key.
     * A reading older than the version the user saw, another order, or one that is not eligible is refused, and the state stays REJECTED.
     * @returns {Promise<{ opened: boolean, reason?: string, assessment?: object, order?: object }>}
     */
    async reread() {
      prune();
      if (!recovery) return { opened: false, reason: 'RECOVERY_NOT_CONFIGURED' };
      const context = readContext();
      const state = currentState(context);
      if (state.status !== CANCEL_STATUS.REJECTED || !state.attempt) return { opened: false, reason: 'NOTHING_TO_READ_AGAIN' };
      if (rereading.has(context.key)) return { opened: false, reason: 'IN_FLIGHT' };
      rereading.add(context.key);
      const { attempt } = state;
      let order;
      try {
        order = await recovery.getOrder({ request: attempt.request, generation: attempt.authGeneration });
      } catch {
        return { opened: false, reason: 'READ_FAILED' };
      } finally {
        rereading.delete(context.key);
      }
      // The answer belongs to the attempt's context: if the screen moved (another order, account, run or session) in the meantime, it is not applied.
      prune();
      const now = readContext();
      const entry = entries.get(attempt.contextKey);
      if (now.key !== attempt.contextKey || !entry || entry.attempt?.key !== attempt.key || entry.status !== CANCEL_STATUS.REJECTED) return { opened: false, reason: 'CONTEXT_CHANGED' };
      if (Number.isSafeInteger(order.version) && Number.isSafeInteger(attempt.request.expectedVersion) && order.version < attempt.request.expectedVersion) return { opened: false, reason: 'OLDER_THAN_SEEN', order };
      const { draft, assessment } = draftFor(now, order, false);
      if (draft === null) return { opened: false, reason: assessment.reason, assessment, order };
      const next = transitionCancellation(entry, { type: 'OPEN', draft });
      if (!next.ok) return { opened: false, reason: next.reason, assessment, order };
      entries.set(attempt.contextKey, next.state);
      notify();
      return { opened: true, assessment, order };
    },

    /**
     * Asks the server what became of an OUTCOME_UNCERTAIN attempt: GET /requests/{its key}?operation=CANCEL_ORDER and, if the receipt says the cancel was done, GET of the order. Nothing is ever sent again and no key is made.
     * When there is NO receipt (404), the order is read once more and what it says is kept as an OBSERVATION: the state stays OUTCOME_UNCERTAIN.
     * If the attempt (and so its key) is gone, there is nothing to ask and it fails closed (NO_ATTEMPT / NOT_UNCERTAIN): a replacement key is never made.
     * @returns {Promise<{ started: boolean, reason?: string }>}
     */
    async recover() {
      prune();
      if (!recovery) return { started: false, reason: 'RECOVERY_NOT_CONFIGURED' };
      const context = readContext();
      const state = currentState(context);
      if (state.status === CANCEL_STATUS.CANCELLING || state.status === CANCEL_STATUS.RECOVERING) return { started: false, reason: 'IN_FLIGHT' };
      const begun = transitionCancellation(state, { type: 'RECOVER' });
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
            lookup = { status: 'CONFIRMED', order: await recovery.getOrder({ request: attempt.request, generation: attempt.authGeneration }) };
          } catch (error) {
            lookup = { status: classifyCancelLookupFailure(error) };
          }
        }
        event = { type: 'RECOVERED', result: decideCancelRecovery({ receipt, lookup }) };
      } catch (error) {
        let lookup = null;
        if (error?.status === 404 && error?.code === 'REQUEST_NOT_FOUND') {
          try {
            lookup = { status: 'CONFIRMED', order: await recovery.getOrder({ request: attempt.request, generation: attempt.authGeneration }) };
          } catch {
            lookup = null; // an observation that could not be made is simply not there
          }
        }
        event = { type: 'RECOVERY_FAILED', error, lookup };
      }
      settle(attempt, event);
      return { started: true };
    },

    /**
     * Which of two readings of the order is newer, against the order this controller has VERIFIED (a CANCELED outcome of the current context). Another order, account or run is never merged. See orderReconcile.js (CAN-08).
     * With nothing verified, any reading of this order is accepted as it is.
     */
    reconcile(incoming) {
      prune();
      const state = currentState(readContext());
      const known = state.status === CANCEL_STATUS.CANCELED ? state.outcome.order : null;
      return reconcileOrder(known, incoming);
    },

    /** Leaves CANCELED, REJECTED or AUTH_REQUIRED. Refused for CANCELLING, OUTCOME_UNCERTAIN and RECOVERING. */
    dismiss() {
      prune();
      const context = readContext();
      const next = transitionCancellation(currentState(context), { type: 'DISMISS' });
      if (!next.ok) return { done: false, reason: next.reason };
      entries.delete(context.key);
      notify();
      return { done: true };
    },
  });
}
