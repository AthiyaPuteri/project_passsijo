import { useCallback, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { getOrderRecoveryApi, getOrderSubmissionApi } from '../../services/orderTransport.js';
import { getOrderApi } from '../../services/readTransport.js';
import { createUnresolvedOrderStore } from '../../services/unresolvedOrderStore.js';
import { useAuthStore } from '../../stores/useAuthStore.js';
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
function getController() {
  controller ??= createSubmissionController({ api: getOrderSubmissionApi(), recovery: getOrderRecoveryApi(), readContext, unresolved: createUnresolvedOrderStore() });
  return controller;
}

/** Tests only: forget every attempt in memory, as loading the page again does. */
export function resetOrderSubmissionForTests() {
  controller = null;
}

const subscribe = (listener) => {
  const stops = [getController().subscribe(listener), useAuthStore.subscribe(listener), useWorkspaceStore.subscribe(listener)];
  return () => stops.forEach((stop) => stop());
};
const getState = () => getController().getState();

/**
 * The submission of the account and run the screen is in (FE side of POST /orders): the state of submissionController.js as React state, and the actions the screen may take. It decides nothing itself: which action is
 * allowed is the model's (submissionModel.js).
 *
 * @param {{ onAccepted: () => void }} options called once for every order the server accepted (also when a check found it), to read the cash and the positions again
 */
export function useOrderSubmission({ onAccepted }) {
  const state = useSyncExternalStore(subscribe, getState);

  const acceptedId = state.status === SUBMISSION_STATUS.ACCEPTED ? state.outcome.order.orderId : null;
  const latest = useRef(onAccepted);
  useLayoutEffect(() => {
    latest.current = onAccepted;
  });
  useEffect(() => {
    if (acceptedId !== null) latest.current();
  }, [acceptedId]);

  /** Sends a NEW order. @returns {boolean} false when nothing was sent (no secure random generator, or another order is still open) */
  const submit = useCallback((request, label) => {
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
