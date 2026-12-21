import { useCallback, useEffect, useRef, useState } from 'react';
import { getStaffModerationWriteApi } from '../../services/staffServices.js';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { classifyStaffWriteFailure } from '../../utils/staffWriteOutcome.js';
import { checkDuration, checkReason, GRANTABLE_SCOPES, MODERATION_ACTIONS } from '../../utils/staffModerationContract.js';
import { describeModerationRefusal } from './staffModerationModel.js';

/**
 * The three Staff Moderation writes, one at a time. A write starts only when the person confirms it, is sent ONCE (a second call while one is running is ignored: `busy` is a ref, so a double click or a second Enter can not start two), is
 * never retried and never undone, and nothing is changed on the screen before the server answers (no optimistic status, restriction or revocation). The answer of a write that arrives after the screen is gone (another session, another page)
 * is dropped. Each call returns what came of it, so the form that made it knows whether to keep its draft: 'success' (the server confirmed; the screen reads again), 'refused' (the contract's own refusal: nothing was done), 'uncertain' (it can
 * not be said: the draft stays, nothing more is sent, the person is offered a read), 'invalid' (the form is not valid: nothing was sent) or 'ignored' (another write is running). The reason lives only in the form and in this call: it is never
 * kept here, never logged and never put in browser storage.
 * @param {{ onApplied?: () => void }} options
 */
export function useModerationActions({ onApplied } = {}) {
  const [running, setRunning] = useState(null); // 'decide' | 'grant' | 'revoke'
  const [refusal, setRefusal] = useState(null); // { kind, message, refreshHelps, stale }
  const [problems, setProblems] = useState({});
  const [notice, setNotice] = useState(null); // { kind: 'success' | 'uncertain', action: 'decide' | 'grant' | 'revoke', detail? }
  const busy = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const run = useCallback(async (kind, send, detail) => {
    if (busy.current) return 'ignored';
    const generation = useAuthStore.getState().generation;
    busy.current = true;
    setRunning(kind);
    setRefusal(null);
    setProblems({});
    setNotice(null);
    const mine = () => alive.current && useAuthStore.getState().generation === generation;
    try {
      await send(generation);
      if (!mine()) return 'ignored';
      setNotice({ kind: 'success', action: kind, detail });
      onApplied?.();
      return 'success';
    } catch (error) {
      if (!mine()) return 'ignored';
      const outcome = classifyStaffWriteFailure(error);
      if (outcome === 'uncertain') {
        setNotice({ kind: 'uncertain', action: kind, detail });
        return 'uncertain';
      }
      setRefusal(outcome === 'not-sent' ? { kind, message: 'Permintaan tidak terkirim karena sesi berubah atau isian tidak valid. Tidak ada yang diubah.' } : { kind, ...describeModerationRefusal(error, kind) });
      return 'refused';
    } finally {
      busy.current = false;
      if (alive.current) setRunning(null);
    }
  }, [onApplied]);

  /** @param {{ postRevisionId: number, action: string, reason: string, reportId?: number, scope?: string, durationDays?: string | number | null }} input */
  const decide = useCallback(async ({ postRevisionId, action, reason, reportId, scope, durationDays }) => {
    if (busy.current) return 'ignored';
    const found = {};
    if (!MODERATION_ACTIONS.includes(action)) found.action = 'Pilih satu keputusan.';
    const checked = checkReason(reason);
    if (!checked.ok) found.reason = checked.problem;
    let restriction;
    if (action === 'RESTRICT') {
      const days = checkDuration(durationDays);
      if (!GRANTABLE_SCOPES.includes(scope)) found.scope = 'Pilih apa yang dibatasi.';
      if (!days.ok) found.durationDays = days.problem;
      if (found.scope === undefined && days.ok) restriction = { scope, ...(days.value === null ? {} : { durationDays: days.value }) };
    }
    if (Object.keys(found).length > 0) {
      setProblems(found);
      return 'invalid';
    }
    return run('decide', (generation) => getStaffModerationWriteApi().decide({ postRevisionId, action, reason: checked.value, ...(reportId === undefined ? {} : { reportId }), ...(restriction === undefined ? {} : { restriction }), generation }), { action });
  }, [run]);

  /** @param {{ userId: number, scope: string, reason: string, durationDays?: string | number | null }} input */
  const grant = useCallback(async ({ userId, scope, reason, durationDays }) => {
    if (busy.current) return 'ignored';
    const found = {};
    if (!GRANTABLE_SCOPES.includes(scope)) found.scope = 'Pilih apa yang dibatasi.';
    const checked = checkReason(reason);
    if (!checked.ok) found.reason = checked.problem;
    const days = checkDuration(durationDays);
    if (!days.ok) found.durationDays = days.problem;
    if (Object.keys(found).length > 0) {
      setProblems(found);
      return 'invalid';
    }
    return run('grant', (generation) => getStaffModerationWriteApi().grantRestriction({ userId, scope, reason: checked.value, ...(days.value === null ? {} : { durationDays: days.value }), generation }), { scope });
  }, [run]);

  /** @param {{ restrictionId: number, reason: string }} input */
  const revoke = useCallback(async ({ restrictionId, reason }) => {
    if (busy.current) return 'ignored';
    const checked = checkReason(reason);
    if (!checked.ok) {
      setProblems({ reason: checked.problem });
      return 'invalid';
    }
    return run('revoke', (generation) => getStaffModerationWriteApi().revokeRestriction({ restrictionId, reason: checked.value, generation }), { restrictionId });
  }, [run]);

  return { running, refusal, problems, notice, decide, grant, revoke, clearNotice: () => setNotice(null), clearRefusal: () => { setRefusal(null); setProblems({}); } };
}
