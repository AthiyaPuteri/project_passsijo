import { useState } from 'react';
import { Button, IconButton } from '../../components/index.js';
import { useLanguage, useT } from '../../i18n/index.js';
import { formatInstant } from '../../utils/dates.js';
import { canReadRoleGrants, canRevokeRole } from '../../utils/staffOpsPermissions.js';
import { describeGrant } from '../../utils/staffPermissions.js';
import { formatCount, pagesOf } from '../staff/staffModel.js';
import { EmptyList, LIST, ListCard, Pager, ReadState } from '../staff/StaffParts.jsx';
import { CONSOLE_MESSAGES } from './consoleMessages.js';
import { StaffActionDialog, StaffActionNotice } from './StaffActionDialog.jsx';
import { useRoleGrants } from './useStaffOpsReads.js';
import { useStaffAction } from './useStaffOpsWrites.js';

const HEADING_ID = 'staff-role-grants-heading';

/**
 * Who holds which staff role now, on "Peran dan Akses", for SECURITY_OPS and ADMIN (nothing is drawn or read for anybody else). An ADMIN may revoke the role of ANOTHER person. Giving a role is not offered by the server.
 * @param {{ user: object | null }} props
 */
export function RoleGrantsSection({ user }) {
  const t = useT(CONSOLE_MESSAGES);
  const language = useLanguage();
  const [page, setPage] = useState(1);
  const read = useRoleGrants({ enabled: canReadRoleGrants(user), page });
  const action = useStaffAction({ onApplied: read.retry });
  if (read.status === 'off') return null;
  const ready = read.status === 'ready';
  return (
    <section aria-labelledby={HEADING_ID} className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 id={HEADING_ID} tabIndex={-1} className="text-section font-bold text-ink focus:outline-none">{t('grants.title')}</h2>
          <p className="text-label text-ink-2">{t('grants.lead')}</p>
        </div>
        {ready ? <IconButton variant="outline" icon="refresh" label={t('grants.reload')} busy={read.refreshing} onClick={read.retry} /> : null}
      </div>
      <StaffActionNotice action={action} onRefresh={read.retry} refreshing={read.refreshing} />
      <ReadState read={read} loadingLabel={t('grants.loading')} title={t('grants.error')} rows={3} />
      {ready && read.data.items.length === 0 ? <EmptyList page={page} onPage={setPage} title={t('grants.none')} /> : null}
      {ready && read.data.items.length > 0 ? (
        <>
          <ul aria-label={t('grants.list')} className={LIST}>
            {read.data.items.map((grant) => (
              <ListCard
                key={grant.userRoleId}
                icon="person"
                title={grant.user.username}
                badge={canRevokeRole(user, grant.user.userId) ? <Button variant="secondary" aria-label={t('grants.revoke', { role: describeGrant(grant.code, language), name: grant.user.username })} disabled={action.submitting} onClick={() => action.open('revokeRole', grant)}>{t('grants.revokeShort')}</Button> : null}
                meta={[
                  { icon: 'admin-panel-settings', label: t('grants.role'), value: describeGrant(grant.code, language) },
                  { icon: 'schedule', label: t('grants.since'), value: formatInstant(grant.validFrom, { language }) },
                  grant.expiresAt && { icon: 'lock', label: t('grants.until'), value: `${t('grants.until')} ${formatInstant(grant.expiresAt, { language })}` },
                  grant.grantReason && { icon: 'info', label: t('grants.why'), value: grant.grantReason },
                ]}
              />
            ))}
          </ul>
          <Pager label={t('grants.pages')} summary={t('grants.summary', { page: read.data.page, pages: pagesOf(read.data.total), count: formatCount(read.data.total, language) })} page={page} total={read.data.total} busy={read.refreshing} onPage={setPage} />
        </>
      ) : null}
      {action.target ? <StaffActionDialog action={action} allowed={canRevokeRole(user, action.target.subject.user.userId)} onRefresh={read.retry} returnFocusId={HEADING_ID} /> : null}
    </section>
  );
}
