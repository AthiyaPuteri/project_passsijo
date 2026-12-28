import { useId, useRef, useState } from 'react';
import { Button, InlineNotice, ModalFrame } from '../../components/index.js';
import { useLanguage, useT } from '../../i18n/index.js';
import { PASSWORD_MAX_CHARACTERS, passwordProblem } from '../../utils/registerContract.js';
import { PasswordChecklist } from '../auth/PasswordChecklist.jsx';
import { PasswordField } from '../auth/PasswordField.jsx';
import { isStrongPassword } from '../auth/passwordRules.js';
import { describePasswordIssue } from '../auth/registerModel.js';
import { SETTINGS_MESSAGES } from './messages.js';
import { SettingsCard } from './SettingsCard.jsx';

/** The two passwords live here only: closing the window forgets them. */
function PasswordDialog({ view }) {
  const { busy, failure } = view;
  const id = useId();
  const t = useT(SETTINGS_MESSAGES);
  const language = useLanguage();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const currentRef = useRef(null);
  const newRef = useRef(null);
  const errorOf = (field) => (failure?.field === field ? failure.text : undefined);
  const tooLong = passwordProblem(newPassword) === 'tooLong';
  const same = newPassword !== '' && newPassword === currentPassword;
  const wrong = tooLong ? describePasswordIssue('TOO_LONG', language) : same ? t('password.same') : undefined;
  const ready = currentPassword !== '' && isStrongPassword(newPassword) && wrong === undefined;
  const close = busy ? () => {} : view.onClose; // its answer is still on the way
  const edit = (set) => (event) => {
    set(event.target.value);
    view.onEdit();
  };
  const submit = async (event) => {
    event.preventDefault();
    if (!ready) return;
    const refused = await view.onSubmit({ currentPassword, newPassword });
    if (refused?.field) (refused.field === 'currentPassword' ? currentRef : newRef).current?.focus();
  };

  return (
    <ModalFrame labelledBy={`${id}-title`} onClose={close}>
      <h2 id={`${id}-title`} tabIndex={-1} className="outline-none text-section text-ink">{t('password.change')}</h2>
      <form noValidate onSubmit={submit} aria-busy={busy ? 'true' : undefined} className="flex flex-col gap-5">
        {failure && failure.field === null ? <InlineNotice tone={failure.tone}>{failure.text}</InlineNotice> : null}
        <PasswordField label={t('password.current')} name="currentPassword" autoComplete="current-password" maxLength={PASSWORD_MAX_CHARACTERS} value={currentPassword} onChange={edit(setCurrentPassword)} error={errorOf('currentPassword')} inputRef={currentRef} />
        <div className="flex flex-col gap-2">
          <PasswordField label={t('password.new')} name="newPassword" value={newPassword} onChange={edit(setNewPassword)} error={errorOf('newPassword') ?? wrong} inputRef={newRef} describedBy={`${id}-rules`} />
          <PasswordChecklist id={`${id}-rules`} value={newPassword} />
        </div>
        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="secondary" disabled={busy} onClick={close}>{t('dialog.cancel')}</Button>
          <Button type="submit" disabled={!ready} loading={busy} loadingLabel={t('password.changing')}>{t('password.change')}</Button>
        </div>
      </form>
    </ModalFrame>
  );
}

/**
 * The password of the account: a card with one button, which opens the form. The result is said on the card. It sends nothing itself: `view` comes from usePasswordChange.
 * @param {{ view: object, className?: string }} props
 */
export function PasswordPanel({ view, className }) {
  const t = useT(SETTINGS_MESSAGES);
  return (
    <SettingsCard labelledBy="sandi-title" className={className}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 id="sandi-title" className="text-section text-ink">{t('password.title')}</h2>
          <p className="mt-1 text-body text-ink-2">{t('password.lead')}</p>
        </div>
        <Button variant="secondary" onClick={view.onOpen}>{t('password.change')}</Button>
      </div>
      {view.notice ? <InlineNotice className="mt-4" tone={view.notice.tone} onDismiss={view.onDismissNotice}>{view.notice.text}</InlineNotice> : null}
      {view.open ? <PasswordDialog view={view} /> : null}
    </SettingsCard>
  );
}
