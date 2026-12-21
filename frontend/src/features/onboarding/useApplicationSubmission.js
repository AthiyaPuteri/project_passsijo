import { useCallback, useEffect, useRef, useState } from 'react';
import { ERROR_CODES } from '../../services/appError.js';
import { getOnboardingWriteApi } from '../../services/onboardingWriteSetup.js';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { createApplicationIntent } from './applicationIntent.js';
import { describeApplicationError } from './applicationModel.js';

const generationNow = () => useAuthStore.getState().generation;

const NOTICES = Object.freeze({
  uncertain: { tone: 'uncertain', recheck: true, text: 'Belum dapat dipastikan apakah pengajuan Anda diterima. Jawaban server tidak sampai dan pembacaan ulang belum memastikannya. Periksa lagi; pengajuan tidak dikirim lagi dengan sendirinya.' },
  createdUnverified: { tone: 'uncertain', recheck: true, text: 'Server menjawab bahwa pengajuan diterima, tetapi daftar pengajuan dan akun belum terbaca ulang untuk memastikannya. Periksa lagi.' },
  mismatch: { tone: 'uncertain', recheck: true, text: 'Daftar pengajuan di server tidak menunjukkan pengajuan yang baru dikirim. Periksa lagi sebelum melakukan hal lain.' },
  accountPending: { tone: 'uncertain', recheck: true, text: 'Pengajuan Anda disetujui, tetapi akun simulasinya belum terbaca. Periksa lagi.' },
  pending: { tone: 'info', recheck: true, text: 'Pengajuan Anda sudah diterima server, tetapi belum diputuskan. Akun belum dibuat. Periksa lagi nanti.' },
  notApproved: { tone: 'error', recheck: false, text: 'Server memutuskan bahwa pengajuan ini tidak disetujui. Akun belum dibuat.' },
  stillNone: { tone: 'uncertain', recheck: true, text: 'Server belum menunjukkan pengajuan atau akun Anda. Periksa lagi sebentar lagi.' },
});

/**
 * The application step (Batch 18d): "Ajukan akun simulasi" through the onboarding write API (POST /applications with ONE Idempotency-Key; generation mandatory; sent once; no replay; reconciliation by GET /applications and GET /accounts).
 *
 *  - ONE INTENT per explicit press (D-08): the key is made when the customer presses the button and kept in MEMORY (applicationIntent.js) while the outcome is unclear; it is not stored, and a reload ends the intent. A NEW key is never made while the outcome of
 *    the previous intent is unknown: there is no "send again" here at all, only "Periksa lagi", which READS. When the server's lists settle the intent (confirmed, pending, rejected) or the server answers a definite refusal, the intent ends.
 *  - ONE request at a time; the screen's button is also disabled while it is on the wire.
 *  - What is shown comes from the server: `outcome.application` and `outcome.account` are what the lists said, never the answer alone, and a 201 is not "active" until the account is readable.
 *  - A session that changed is silent: its answer is not drawn, and the intent stays unused for it.
 *
 * @param {{ refresh: () => Promise<void> | void, onSettled?: () => void }} options
 */
export function useApplicationSubmission({ refresh }) {
  const [status, setStatus] = useState('idle'); // idle | submitting | uncertain | confirmed | pending
  const [outcome, setOutcome] = useState(null); // { kind, application, account }
  const [notice, setNotice] = useState(null);
  const intent = useRef(null);
  const busyRef = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const apply = useCallback((generation, result) => {
    if (generationNow() !== generation || !mounted.current) return;
    const { outcome: kind, application, account } = result;
    if (kind === 'confirmed' || kind === 'confirmed-after-uncertain') {
      intent.current = null;
      setOutcome({ kind: 'confirmed', application, account });
      setStatus('confirmed');
      setNotice(null);
      refresh();
    } else if (kind === 'pending') {
      intent.current = null;
      setOutcome({ kind: 'pending', application, account: null });
      setStatus('pending');
      setNotice(NOTICES.pending);
      refresh();
    } else if (kind === 'not-approved') {
      intent.current = null;
      setOutcome(null);
      setStatus('idle');
      setNotice(NOTICES.notApproved);
      refresh();
    } else if (kind === 'account-pending') {
      setOutcome({ kind: 'account-pending', application, account: null });
      setStatus('uncertain');
      setNotice(NOTICES.accountPending);
    } else if (kind === 'created-unverified') {
      setOutcome({ kind: 'unverified', application, account: result.account });
      setStatus('uncertain');
      setNotice(NOTICES.createdUnverified);
    } else {
      setStatus('uncertain');
      setNotice(kind === 'mismatch' ? NOTICES.mismatch : NOTICES.stillNone);
    }
  }, [refresh]);

  /** @param {{ accountLabel?: string, allowed: boolean }} input `allowed`: the eligibility of the screen (applicationModel.describeEligibility); nothing is sent when it is false */
  const submit = useCallback(async ({ accountLabel, allowed }) => {
    if (allowed !== true || busyRef.current || status === 'uncertain' || status === 'submitting') return;
    busyRef.current = true;
    const generation = generationNow();
    intent.current ??= createApplicationIntent(accountLabel ?? null);
    const { key, label } = intent.current;
    setStatus('submitting');
    setNotice(null);
    try {
      const result = await getOnboardingWriteApi().submitApplication({ ...(label === null ? {} : { accountLabel: label }), idempotencyKey: key, generation });
      apply(generation, result);
    } catch (error) {
      if (generationNow() !== generation) {
        // the session changed while it was on the wire: its answer is not applied to the new session, and its key is not carried over
        intent.current = null;
      } else if (error?.code === ERROR_CODES.REQUEST_ABORTED) {
        intent.current = null;
        if (mounted.current) setStatus('idle');
      } else if (error?.outcomeUncertain === true) {
        if (mounted.current) {
          setStatus('uncertain');
          setNotice(NOTICES.uncertain);
        }
      } else {
        intent.current = null; // a definite refusal ends the intent; the key can not be used for anything else
        if (mounted.current) {
          setStatus('idle');
          setNotice({ tone: 'error', recheck: false, text: describeApplicationError(error) });
        }
        if (error?.status === 409 || error?.status === 403) refresh();
      }
    } finally {
      busyRef.current = false;
    }
  }, [status, apply, refresh]);

  /** "Periksa lagi": READS GET /applications and GET /accounts. It sends nothing and makes no key. */
  const recheck = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    const generation = generationNow();
    try {
      const result = await getOnboardingWriteApi().checkApplication({ generation });
      if (result.outcome === 'none') {
        if (generationNow() === generation && mounted.current) {
          setStatus('uncertain');
          setNotice(NOTICES.stillNone);
        }
      } else apply(generation, result);
    } catch (error) {
      if (error?.code !== ERROR_CODES.REQUEST_ABORTED && generationNow() === generation && mounted.current) setNotice(NOTICES.stillNone);
    } finally {
      busyRef.current = false;
    }
  }, [apply]);

  return { status, outcome, notice, submit, recheck, dismissNotice: () => setNotice(null) };
}
