import { useCallback, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { getOrderRecoveryApi, getOrderSubmissionApi, isOrderSubmissionEnabled } from '../../services/orderTransport.js';
import { getOrderApi } from '../../services/readTransport.js';
import { createUnresolvedOrderStore } from '../../services/unresolvedOrderStore.js';
import { onExplicitSignOut, useAuthStore } from '../../stores/useAuthStore.js';
import { useWorkspaceStore } from '../../stores/useWorkspaceStore.js';
import { submissionContextOf } from './submissionContext.js';
import { createSubmissionController } from './submissionController.js';
import { SUBMISSION_STATUS, canAbandon, canRetry } from './submissionModel.js';

function readContext() {
  const { generation, user } = useAuthStore.getState();
  const { accountId, runId } = useWorkspaceStore.getState();
  return submissionContextOf({ authGeneration: generation, accountId, runId, userId: user?.userId ?? null });
}

// ONE controller for the app: an order that is on its way keeps its state when the customer leaves the page and comes back. Built on first use, so importing this file reads no configuration.
let controller = null;
// The note of unresolved orders is shared by the controller and by the sign-out cleanup below (one tab, one note).
const unresolvedNotes = createUnresolvedOrderStore();
function getController() {
  controller ??= createSubmissionController({ api: getOrderSubmissionApi(), recovery: getOrderRecoveryApi(), readContext, unresolved: unresolvedNotes, isEnabled: isOrderSubmissionEnabled });
  return controller;
}

/**
 * An EXPLICIT sign-out clears what this tab remembered about unresolved orders. A session that merely ended (expired, refused) does not: the same customer may sign in again in this tab and still check the order. Another user
 * signing in removes the previous user's notes anyway (unresolvedOrderStore.js). Nothing is sent by this: it only forgets.
 */
onExplicitSignOut(() => unresolvedNotes.clear());

/** Tests only: forget every attempt in memory, as loading the page again does. */
export function resetOrderSubmissionForTests() {
  controller = null;
}

const subscribe = (listener) => {
  const stops = [getController().subscribe(listener), useAuthStore.subscribe(listener), useWorkspaceStore.subscribe(listener)];
  return () => stops.forEach((stop) => stop());
};
const getState = () => getController().getState();
const getNote = () => getController().getNote();

/**
 * The submission of the account and run the screen is in (FE side of POST /orders): the state of submissionController.js as React state, and the actions the screen may take. It decides nothing itself: which action is
 * allowed is the model's (submissionModel.js).
 *
 * @param {{ onSettled: () => void }} options called once for every order the server accepted (also when a check found it) or refused because of the state of the account (409), to read the cash and the positions again
 */
export function useOrderSubmission({ onSettled }) {
  const state = useSyncExternalStore(subscribe, getState);
  const note = useSyncExternalStore(subscribe, getNote);
  const enabled = isOrderSubmissionEnabled();

  let settled = null;
  if (state.status === SUBMISSION_STATUS.ACCEPTED) settled = state.outcome.order.orderId;
  else if (state.status === SUBMISSION_STATUS.REJECTED && state.outcome.status === 409) settled = state.attempt.key; // "saldo tidak cukup" beside the old buying power would look wrong
  const latest = useRef(onSettled);
  useLayoutEffect(() => {
    latest.current = onSettled;
  });
  useEffect(() => {
    if (settled !== null) latest.current();
  }, [settled]);

  /** Sends a NEW order. @returns {boolean} false when nothing was sent (no secure random generator, or another order is still open) */
  const submit = useCallback((request, label) => {
    if (!isOrderSubmissionEnabled()) return false; // switched off: nothing is made, not even a key (the controller and the transport refuse too)
    getController().submit(request, { label });
    return getState().status === SUBMISSION_STATUS.SUBMITTING; // set before the first await
  }, []);

  /** The same order again, with the same key. After an expired sign-in a READ goes first: the transport renews the sign-in for reads only, never for an order. */
  const retry = useCallback(async () => {
    const current = getState();
    if (current.status === SUBMISSION_STATUS.AUTH_REQUIRED) {
      try {
        await getOrderApi().estimateOrder({ request: current.attempt.request });
      } catch {
        // the answer does not matter here: the order itself is checked by the server when it arrives
      }
    }
    await getController().retry();
  }, []);

  return {
    state,
    /** Whether order submission is switched on (VITE_ENABLE_ORDER_SUBMISSION). */
    enabled,
    /** An order of this place that was noted before and has EXPIRED on this device: `{ label }`, or null. */
    note,
    dismissNote: useCallback(() => getController().dismissNote(), []),
    idle: state.status === SUBMISSION_STATUS.IDLE,
    canRetry: canRetry(state),
    canAbandon: canAbandon(state),
    submit,
    retry,
    recover: useCallback(() => { getController().recover(); }, []),
    abandon: useCallback(() => { getController().abandon(); }, []),
    dismiss: useCallback(() => getController().dismiss().done, []),
  };
}
