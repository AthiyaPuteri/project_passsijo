import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState } from 'react';

/**
 * What stands between the customer and another page, oldest first. A screen says it here, src/app/LeaveGuard.jsx acts on it when the address is about to change:
 *  - a STEP is what the browser's back button does instead of leaving: close the dialog, go to the previous question;
 *  - a LOSS is what leaving would cost: 'sending' (its answer: nothing leaves until it is there), 'lost' (changes that are kept nowhere), 'kept' (a draft that waits in memory, hooks/keptDrafts.js) or
 *    'reload' (safe in the app, gone after a reload). The worst one counts, in this order.
 */
const LOSSES = ['sending', 'lost', 'kept', 'reload'];
const steps = [];
const losses = [];
const listeners = new Set();
const tell = () => listeners.forEach((listener) => listener());

/** The query parameter that opens what a form stands in, so closing one thing asks only about what is in it. `edit` is the form that a page opens in itself. */
export const GuardScope = createContext('edit');

function useListed(list, value) {
  const scope = useContext(GuardScope);
  const entry = useRef({ value, scope });
  useLayoutEffect(() => {
    entry.current = { value, scope };
    tell();
  }, [value, scope]);
  useLayoutEffect(() => {
    list.push(entry);
    tell();
    return () => {
      list.splice(list.indexOf(entry), 1);
      tell();
    };
  }, [list]);
  return useCallback(() => {
    entry.current = { ...entry.current, value: null };
    tell();
  }, []);
}

/** @param {(() => void) | null} step null: the back button leaves as usual */
export function useBackStep(step) {
  useListed(steps, step);
}

/**
 * @param {'sending' | 'lost' | 'kept' | 'reload' | null} loss
 * @returns {() => void} call it right before moving on after a success, so nothing is asked
 */
export function useLeaveGuard(loss) {
  return useListed(losses, loss);
}

/** The guard of a draft that is kept in memory: leaving asks only about what was typed on this visit, a reload about any text. @param {string} text @param {string} [blank] an empty form */
export function useDraftGuard(text, blank = '') {
  const [found] = useState(text);
  return useLeaveGuard(text === blank ? null : text === found ? 'reload' : 'kept');
}

/** The newest step, or null. */
export const backStep = () => steps.findLast(({ current }) => current.value !== null)?.current.value ?? null;

/** The worst loss on screen, or null. @param {string[]} [scopes] only in these (GuardScope) */
export const worstLoss = (scopes) => LOSSES.find((loss) => losses.some(({ current }) => current.value === loss && (scopes?.includes(current.scope) ?? true))) ?? null;

/** For useSyncExternalStore. */
export const onLossChange = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
