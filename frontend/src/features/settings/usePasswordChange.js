import { useRef, useState } from 'react';
import { useLanguage } from '../../i18n/index.js';
import { translate } from '../../i18n/translate.js';
import { getAccountWriteApi, getDeviceApi } from '../../services/accountWriteSetup.js';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { SETTINGS_MESSAGES } from './messages.js';
import { describePasswordError } from './settingsModel.js';

const CLOSED = Object.freeze({ open: false, busy: false, failure: null, notice: null });

/**
 * The change of the password (POST /auth/password), for a customer and for staff. One request at a time, never repeated by itself. A refusal stays in the window (`failure`), next to its field when it has one. A success, and an answer
 * that was lost, close the window (the passwords go with it) and are said on the card (`notice`). This session goes on; the server ends the others. Nothing is kept or logged, and what one session opened is closed for the next.
 */
export function usePasswordChange() {
  const language = useLanguage();
  const generation = useAuthStore((state) => state.generation);
  const [state, setState] = useState(CLOSED);
  const running = useRef(false);
  const show = (next) => setState({ ...CLOSED, ...next, generation });

  /** @returns {Promise<object | null>} why it was refused, or null */
  async function onSubmit({ currentPassword, newPassword }) {
    if (running.current) return null;
    running.current = true;
    show({ open: true, busy: true });
    let problem = null;
    try {
      await getAccountWriteApi().changePassword({ currentPassword, newPassword, generation });
    } catch (error) {
      problem = describePasswordError(error, Date.now(), language);
      if (error?.code === 'TOKEN_EXPIRED') await getDeviceApi().listDevices().catch(() => {}); // a write never renews the session, a read does: then trying again works
    }
    running.current = false;
    if (problem?.tone === 'error') {
      show({ open: true, failure: problem });
      return problem;
    }
    show({ notice: problem ?? { tone: 'success', text: translate(SETTINGS_MESSAGES, language, 'password.done') } });
    return null;
  }

  const { open, busy, failure, notice } = state.generation === generation ? state : CLOSED;
  return { open, busy, failure, notice, onOpen: () => show({ open: true }), onClose: () => show({}), onEdit: () => failure && show({ open: true }), onSubmit, onDismissNotice: () => show({}) };
}
