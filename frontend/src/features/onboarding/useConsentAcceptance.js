import { useCallback, useEffect, useRef, useState } from 'react';
import { useLanguage } from '../../i18n/index.js';
import { translate } from '../../i18n/translate.js';
import { ERROR_CODES } from '../../services/appError.js';
import { getOnboardingWriteApi } from '../../services/onboardingWriteSetup.js';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { ONBOARDING_MESSAGES } from './messages.js';
import { describeAcceptError } from './onboardingModel.js';

const generationNow = () => useAuthStore.getState().generation;

// the words are notice.terms.<name> of messages.js, written in the language of the moment the notice is made
const NOTICES = Object.freeze({
  recorded: { tone: 'success', recheck: false },
  recordedAfterUncertain: { tone: 'success', recheck: false },
  unverified: { tone: 'uncertain', recheck: true },
  mismatch: { tone: 'uncertain', recheck: true },
  uncertain: { tone: 'uncertain', recheck: true },
  stillNotRecorded: { tone: 'uncertain', recheck: true },
});

/**
 * The ONE write of the first onboarding step (Batch 18c): accepting the terms, through the onboarding write API (services/onboardingWriteApi.js; its own allowlist, generation mandatory, sent once, no replay,
 * no Idempotency-Key, read-back of GET /me/consents). This is the only file of the feature that imports the write setup.
 *
 * Rules on top of the service:
 *  - It does NOTHING unless `contentAvailable` is true: while there is no terms text to read (features/legal/useLegalText.js) a call is refused here, so no button, shortcut or second component can record a consent for text nobody could read.
 *  - ONE request at a time (a double click is one request), and only on the user's explicit call.
 *  - The version sent is the version of the policy the SERVER listed and the screen showed (`terms.version`), never another.
 *  - An uncertain outcome is read back; "Periksa lagi" is a READ. Nothing is sent again for the user.
 *  - A version conflict (409), a missing policy (404) or a mismatch reloads the policy list, so the next decision is about the newest metadata.
 *  - A session that changed is silent: its answer is not drawn, and nothing here touches the authentication state.
 *
 * @param {{ terms: object | null, contentAvailable: boolean, refresh: () => Promise<void> | void, onRecorded?: () => void }} options
 */
export function useConsentAcceptance({ terms, contentAvailable, refresh, onRecorded }) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const language = useLanguage();
  const noticeOf = useCallback((name) => ({ ...NOTICES[name], text: translate(ONBOARDING_MESSAGES, language, `notice.terms.${name}`) }), [language]);
  const busyRef = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const settle = useCallback((generation, next, { reload = false, recorded = false } = {}) => {
    if (generationNow() !== generation) return;
    if (reload || recorded) refresh();
    if (recorded && onRecorded) onRecorded();
    if (mounted.current) setNotice(next);
  }, [refresh, onRecorded]);

  const accept = useCallback(async () => {
    if (contentAvailable !== true || terms === null || busyRef.current) return;
    if (!Array.isArray(terms.allowedActions) || !terms.allowedActions.includes('ACCEPT')) return;
    busyRef.current = true;
    const generation = generationNow();
    const version = terms.version;
    setBusy(true);
    setNotice(null);
    try {
      const result = await getOnboardingWriteApi().acceptTerms({ version, generation });
      if (result.outcome === 'recorded') settle(generation, noticeOf('recorded'), { recorded: true });
      else if (result.outcome === 'recorded-after-uncertain') settle(generation, noticeOf('recordedAfterUncertain'), { recorded: true });
      else if (result.outcome === 'recorded-unverified') settle(generation, noticeOf('unverified'), { reload: true });
      else settle(generation, noticeOf('mismatch'), { reload: true });
    } catch (error) {
      if (error?.code === ERROR_CODES.REQUEST_ABORTED && error.outcomeUncertain !== true) {
        // refused before it left (the session is not the one that started it): nothing to draw
      } else if (error?.code === ERROR_CODES.REQUEST_ABORTED) {
        // the session changed while it was on the wire: its answer is not applied to the new session
      } else if (error?.outcomeUncertain === true) settle(generation, noticeOf('uncertain'));
      else settle(generation, { tone: 'error', recheck: false, text: describeAcceptError(error, language) }, { reload: error?.status === 409 || error?.status === 404 });
    } finally {
      busyRef.current = false;
      if (mounted.current && generationNow() === generation) setBusy(false);
    }
  }, [contentAvailable, terms, settle, noticeOf, language]);

  /** "Periksa lagi": a READ of GET /me/consents. It sends no decision. */
  const recheck = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    const generation = generationNow();
    setBusy(true);
    try {
      const { consent } = await getOnboardingWriteApi().checkTerms({ generation });
      const recorded = consent !== null && consent.permitted === true && consent.lastDecision?.action === 'ACCEPT' && consent.lastDecision.version === consent.version;
      if (recorded) settle(generation, noticeOf('recorded'), { recorded: true });
      else settle(generation, noticeOf('stillNotRecorded'), { reload: true });
    } catch (error) {
      if (error?.code !== ERROR_CODES.REQUEST_ABORTED) settle(generation, noticeOf('stillNotRecorded'));
    } finally {
      busyRef.current = false;
      if (mounted.current && generationNow() === generation) setBusy(false);
    }
  }, [settle, noticeOf]);

  return { busy, notice, accept, recheck, dismissNotice: () => setNotice(null) };
}
