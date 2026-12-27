import { useEffect, useId, useState, useSyncExternalStore } from 'react';
import { useBlocker } from 'react-router';
import { Button, ModalFrame } from '../components/index.js';
import { hasOpenTransfer } from '../features/funding/useTransfer.js';
import { backStep, onLossChange, worstLoss } from '../hooks/leaveGuard.js';
import { useT } from '../i18n/index.js';
import { useAuthStore } from '../stores/useAuthStore.js';
import { SHELL_MESSAGES } from './layouts/messages.js';
import { EDIT_PARAM, POPUP_PARAM } from './pages/PostPopupHost.jsx';

/** What closes on the same page: the popups of the address and the form of `?edit=1` (GuardScope). That form replaces the address when it closes itself, on "Batal" or after a save: nothing to ask then. */
const closing = (from, to, action) => {
  const [before, after] = [from, to].map(({ search }) => new URLSearchParams(search));
  return [POPUP_PARAM, EDIT_PARAM, ...(action === 'REPLACE' ? [] : ['edit'])].filter((name) => before.has(name) && before.get(name) !== after.get(name));
};

/**
 * The one place that holds back a change of address (hooks/leaveGuard.js says why it should). The back button first does the step of the screen (close the dialog, previous question); leaving with unsent text asks first; a reload
 * or closing the tab gets the browser's own question. While something is being sent nothing leaves: a link says why, until the answer is there. A session that ended is never held back.
 */
export function LeaveGuard() {
  const t = useT(SHELL_MESSAGES);
  const id = useId();
  const [held, setHeld] = useState(null); // { step } or { loss, scopes }
  const isSignedIn = useAuthStore((state) => state.status === 'authenticated');
  const stake = useSyncExternalStore(onLossChange, () => (held?.loss ? worstLoss(held.scopes) : null));
  if (held?.loss && stake !== held.loss) setHeld(null); // a question lasts as long as what it is about: not after the answer came or the session ended
  const blocker = useBlocker(({ currentLocation, nextLocation, historyAction }) => {
    if (useAuthStore.getState().status !== 'authenticated') return false;
    const isAsking = blocker.state === 'blocked' && Boolean(held?.loss) && worstLoss(held.scopes) === held.loss;
    const step = historyAction !== 'POP' ? null : isAsking ? () => {} : backStep(); // back while being asked: stay
    const scopes = currentLocation.pathname === nextLocation.pathname ? closing(currentLocation, nextLocation, historyAction) : undefined;
    const loss = worstLoss(scopes);
    const asks = loss === 'sending' || loss === 'lost' || (loss === 'kept' && scopes === undefined);
    const next = step ? { step } : asks ? { loss, scopes } : null;
    setHeld(next);
    return next !== null;
  });

  useEffect(() => {
    if (blocker.state !== 'blocked' || !held?.step) return;
    blocker.reset();
    held.step();
  }, [blocker, held]);

  useEffect(() => {
    const ask = (event) => {
      if (worstLoss() !== null || hasOpenTransfer()) event.preventDefault();
    };
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, []);

  if (!isSignedIn || blocker.state !== 'blocked' || !held?.loss) return null; // isSignedIn: gone together with the page, so the session-ended dialog can take the focus
  const isSending = held.loss === 'sending';
  return (
    <ModalFrame inAddress labelledBy={`${id}-title`} describedBy={`${id}-text`} onClose={() => blocker.reset()}>
      <h2 id={`${id}-title`} tabIndex={-1} className="text-section text-ink outline-none">{t(`leave.${held.loss}.title`)}</h2>
      <p id={`${id}-text`} className="text-body text-ink-2">{t(`leave.${held.loss}.text`)}</p>
      <div className="flex flex-wrap justify-end gap-3">
        {isSending ? null : <Button variant="secondary" onClick={() => blocker.proceed()}>{t(`leave.${held.loss}.go`)}</Button>}
        <Button onClick={() => blocker.reset()}>{t(isSending ? 'leave.sending.stay' : 'leave.stay')}</Button>
      </div>
    </ModalFrame>
  );
}
