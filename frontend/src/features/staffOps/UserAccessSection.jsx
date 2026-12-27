import { useState } from 'react';
import { Button, EmptyState, TextInput } from '../../components/index.js';
import { useLanguage, useT } from '../../i18n/index.js';
import { canChangeAccount, canReadRoleGrants } from '../../utils/staffOpsPermissions.js';
import { describeGrant } from '../../utils/staffPermissions.js';
import { STAFF_MESSAGES } from '../staff/messages.js';
import { CARD, CardHead, FactRows, ReadState } from '../staff/StaffParts.jsx';
import { CONSOLE_MESSAGES } from './consoleMessages.js';
import { StaffActionDialog, StaffActionNotice } from './StaffActionDialog.jsx';
import { useStaffUser } from './useStaffOpsReads.js';
import { useStaffAction } from './useStaffOpsWrites.js';

const HEADING_ID = 'staff-account-heading';

/**
 * One account, opened by its EXACT user name, on "Peran dan Akses", for SECURITY_OPS and ADMIN: suspend it, reinstate it, or sign it out everywhere. It is not a search: the server knows no part of a name, and shows no other personal data.
 * @param {{ user: object | null }} props
 */
export function UserAccessSection({ user }) {
  const t = useT(CONSOLE_MESSAGES);
  const shared = useT(STAFF_MESSAGES);
  const language = useLanguage();
  const [text, setText] = useState('');
  const [username, setUsername] = useState('');
  const allowed = canReadRoleGrants(user);
  const read = useStaffUser({ enabled: allowed && username !== '', username });
  const action = useStaffAction({ onApplied: read.retry });
  if (!allowed) return null;
  const found = read.status === 'ready' ? read.data : null;
  const missing = read.status === 'error' && read.error.status === 404;
  const change = found && canChangeAccount(user, found);
  const status = found?.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
  return (
    <section aria-labelledby={HEADING_ID} className={`${CARD} flex max-w-2xl flex-col gap-3`}>
      <CardHead icon="person" id={HEADING_ID} title={t('account.title')} />
      <p className="text-label text-ink-2">{t('account.lead')}</p>
      <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(event) => { event.preventDefault(); setUsername(text.trim()); }}>
        <TextInput aria-label={t('account.name')} placeholder={t('account.name')} autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={50} value={text} onChange={(event) => setText(event.target.value)} />
        <Button type="submit" variant="secondary" disabled={text.trim() === '' || action.submitting} className="min-w-24">{shared('open')}</Button>
      </form>
      <StaffActionNotice action={action} onRefresh={read.retry} refreshing={read.refreshing} />
      {missing ? <EmptyState embedded title={t('account.missing')} description={t('account.missingText')} /> : <ReadState read={read} loadingLabel={t('account.loading')} title={t('account.error')} rows={3} />}
      {found ? (
        <>
          <FactRows rows={[
            { label: t('account.name'), value: found.username },
            { label: t('account.kind'), value: t(`kind.${found.role}`) },
            { label: t('account.status'), value: t(`userStatus.${found.status}`) },
            { label: t('account.sessions'), value: found.activeSessions },
            found.role === 'STAFF' && { label: t('grants.role'), value: found.roleCodes.map((code) => describeGrant(code, language)).join(', ') || '—' },
          ].filter(Boolean)} />
          {change ? (
            <div className="flex flex-wrap gap-3">
              {found.status === 'CLOSED' ? null : <Button variant="secondary" disabled={action.submitting} onClick={() => action.open('setUserStatus', { ...found, status })}>{t(`act.setUserStatus.${status}`)}</Button>}
              {found.activeSessions > 0 ? <Button variant="secondary" disabled={action.submitting} onClick={() => action.open('endSessions', found)}>{t('act.endSessions')}</Button> : null}
            </div>
          ) : <p className="text-label text-ink-2">{t('account.readOnly')}</p>}
        </>
      ) : null}
      {action.target ? <StaffActionDialog action={action} allowed={canChangeAccount(user, action.target.subject)} onRefresh={read.retry} returnFocusId={HEADING_ID} /> : null}
    </section>
  );
}
