import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useReadResource } from '../../hooks/useReadResource.js';
import { useLanguage } from '../../i18n/index.js';
import { translate } from '../../i18n/translate.js';
import { getAccountWriteApi, getDeviceApi } from '../../services/accountWriteSetup.js';
import { ERROR_CODES } from '../../services/appError.js';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { describeSectionError } from '../dashboard/dashboardModel.js';
import { SETTINGS_MESSAGES } from './messages.js';
import { describeChangeError, describeCurrentDevice, describeDevices, describeRevokeError, deviceStateIn } from './settingsModel.js';

const generationNow = () => useAuthStore.getState().generation;
const authContextNow = () => `auth:${generationNow()}`;

/**
 * The data and actions of the "Perangkat & sesi" tab (Batch 17d; FigCraft s31): GET /me/devices, the name of a device (PATCH /me/devices/{id}), and the removal of a device that is NOT this session's (K4), through the non-trading write API of Batch 17a
 * (services/accountWriteApi.js revokeDevice: it reads the list again right before and refuses unless exactly one device says `current: true` and the target is another; allowlist unchanged, generation mandatory,
 * sent once, no replay, no Idempotency-Key, and it does not touch the authentication state). The screen rules on top of it:
 *
 *  - Nothing is offered unless the list this screen shows proves it (describeDevices); the confirmation dialog is the customer's explicit action.
 *  - ONE write at a time: a second call while one runs is ignored (a double click is one write).
 *  - A timeout or a lost answer is NOT a failure: the list is read again. A device that is no longer listed proves the removal ("verified"); otherwise it stays "belum pasti" with a manual "Periksa lagi" (a READ). Nothing is repeated for the user.
 *  - The server saying the CURRENT session ended (which the check before the write rules out) is not shown as a normal success: it says the session may be over. This hook does not sign anybody out and starts no refresh: the next
 *    authenticated call is handled by the existing session lifecycle.
 *  - A session that changed while the write was on the wire is silent: its answer is not applied to the new session. The read is keyed by the authentication generation, so devices of the old session are never shown to the new one.
 *  - Unmounting does not undo anything: the request is not aborted (that would only make its outcome unknown); its result is simply not drawn.
 */
export function useDeviceManagement() {
  const readApi = getDeviceApi();
  const writeApi = getAccountWriteApi();
  const language = useLanguage(); // a notice is written in the language of the moment it is made
  const say = useCallback((key) => translate(SETTINGS_MESSAGES, language, key), [language]);
  const authContext = useAuthStore((state) => `auth:${state.generation}`);
  const read = useReadResource(({ signal }) => readApi.listDevices({ signal }), { key: 'settings:devices', context: authContext, getContext: authContextNow });
  const [busy, setBusy] = useState(null);
  const [notice, setNotice] = useState(null);
  const busyRef = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const { refresh } = read;

  const settleFailure = useCallback(async (error, kind, deviceId, generation) => {
    if (error?.code === ERROR_CODES.REQUEST_ABORTED) return { notice: null };
    // the list is read again after every change, so it shows the name the server has
    if (kind === 'rename') return { notice: error?.outcomeUncertain ? { tone: 'uncertain', recheck: true, text: say('change.unsure') } : { tone: 'error', recheck: false, text: describeChangeError(error, language) } };
    // 200 with currentSessionEnded: the server ended THIS session, which the check before the write did not expect
    if (error?.outcomeUncertain === true && error?.status === 200) {
      return { notice: { tone: 'uncertain', recheck: false, text: say('notice.sessionEnded') } };
    }
    if (error?.outcomeUncertain === true) {
      let fresh;
      try {
        fresh = await readApi.listDevices();
      } catch {
        fresh = null; // the read-back failed too: the outcome stays unknown
      }
      if (generationNow() !== generation) return { notice: null };
      if (deviceStateIn(fresh, deviceId) === 'gone') return { notice: { tone: 'success', recheck: false, text: say('notice.gone') } };
      return { notice: { tone: 'uncertain', recheck: true, text: say('notice.unsure') } };
    }
    return { notice: { tone: 'error', recheck: false, text: describeRevokeError(error, language) } };
  }, [readApi, say, language]);

  const perform = useCallback(async (kind, deviceId, write, done) => {
    if (busyRef.current) return;
    busyRef.current = true;
    const generation = generationNow();
    setBusy({ kind, deviceId });
    setNotice(null);
    let result;
    try {
      await write(generation);
      result = { notice: { tone: 'success', recheck: false, text: say(done) } };
    } catch (error) {
      result = await settleFailure(error, kind, deviceId, generation);
    } finally {
      busyRef.current = false;
    }
    if (generationNow() === generation) refresh(); // the list the server has now
    if (mounted.current && generationNow() === generation) {
      setBusy(null);
      if (result.notice) setNotice(result.notice);
    }
  }, [settleFailure, refresh, say]);
  const revoke = useCallback((deviceId) => perform('revoke', deviceId, (generation) => writeApi.revokeDevice({ deviceId, generation }), 'notice.done'), [perform, writeApi]);
  const rename = useCallback((deviceId, label) => perform('rename', deviceId, (generation) => writeApi.renameDevice({ deviceId, label, generation }), 'notice.renamed'), [perform, writeApi]);

  const view = useMemo(() => {
    const base = { stale: false, error: null, retry: read.refresh, retrying: read.isLoading };
    if (read.error && !read.hasLoaded) return { ...base, status: 'error', error: read.error, errorMessage: describeSectionError(read.error, language), data: null };
    if (!read.hasLoaded) return { ...base, status: 'loading', data: null };
    const devices = read.data;
    if (devices.length === 0) return { ...base, status: 'empty', stale: read.isStale, data: { rows: [], currentNotice: null } };
    return { ...base, status: 'ready', stale: read.isStale, data: { rows: describeDevices(devices, { stale: read.isStale, writing: busy !== null }, language), currentNotice: describeCurrentDevice(devices, language) } };
  }, [read, busy, language]);

  return { list: view, busy, notice, onDismissNotice: () => setNotice(null), onRecheck: refresh, onRevoke: revoke, onRename: rename };
}
