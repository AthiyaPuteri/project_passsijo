import { useState } from 'react';
import { Disclosure, FormField, TextInput } from '../../components/index.js';
import { useLanguage, useT } from '../../i18n/index.js';
import { formatInstant } from '../../utils/dates.js';
import { dayEnd, dayStart } from '../../utils/staffConsoleContract.js';
import { canUseStaffPage } from '../../utils/staffPermissions.js';
import { STAFF_MESSAGES } from '../staff/messages.js';
import { formatCount, pagesOf } from '../staff/staffModel.js';
import { CARD, EmptyList, FactRows, FIELD, LIST, ListCard, PAGE, Pager, PageTop, ReadState } from '../staff/StaffParts.jsx';
import { CONSOLE_MESSAGES } from './consoleMessages.js';
import { AUDIT_ACTIONS, auditActionWord } from './staffOpsModel.js';
import { useAuditEvents } from './useStaffOpsReads.js';

/**
 * "Log Audit": who did what, to which object, and when, newest first. Read only: a record can not be changed or removed. The details are what the server stored (it redacts them when it writes them), shown as plain text one press away.
 * shortcut: filters by action and day only, add the actor and the object when somebody has to follow one person or one record.
 * @param {{ user: object | null }} props
 */
export function AuditLogScreen({ user }) {
  const t = useT(CONSOLE_MESSAGES);
  const shared = useT(STAFF_MESSAGES);
  const language = useLanguage();
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState({ action: '', from: '', to: '' });
  const { action, from, to } = filter;
  const read = useAuditEvents({ enabled: canUseStaffPage(user, 'auditLog'), page, filter: { action, from: from && dayStart(from), to: to && dayEnd(to) } });
  const change = (patch) => {
    const next = { ...filter, ...patch };
    if (next.from && next.to && next.from > next.to) next[patch.from ? 'to' : 'from'] = patch.from ?? patch.to; // the server refuses a range that ends before it starts
    setFilter(next);
    setPage(1);
  };
  const ready = read.status === 'ready';
  return (
    <div className={PAGE}>
      <PageTop title={t('audit.title')} lead={t('audit.lead')} read={ready ? read : null} />
      <form role="search" aria-label={t('audit.filter')} onSubmit={(event) => event.preventDefault()} className={`${CARD} grid gap-4 sm:grid-cols-2 lg:grid-cols-[1.618fr_1fr_1fr]`}>
        <FormField label={t('audit.action')} className="sm:max-lg:col-span-2">
          {({ invalid, ...control }) => (
            <select {...control} aria-invalid={invalid ? 'true' : undefined} value={action} onChange={(event) => change({ action: event.target.value })} className={FIELD}>
              <option value="">{t('audit.all')}</option>
              {AUDIT_ACTIONS.map((code) => <option key={code} value={code}>{auditActionWord(code, language)}</option>)}
            </select>
          )}
        </FormField>
        <FormField label={t('audit.from')}>{(control) => <TextInput {...control} type="date" value={from} onChange={(event) => change({ from: event.target.value })} />}</FormField>
        <FormField label={t('audit.to')}>{(control) => <TextInput {...control} type="date" value={to} onChange={(event) => change({ to: event.target.value })} />}</FormField>
      </form>
      <ReadState read={read} loadingLabel={t('audit.loading')} title={t('audit.error')} rows={6} />
      {ready && read.data.items.length === 0 ? <EmptyList page={page} onPage={setPage} title={t('audit.none')} description={t('audit.noneText')} /> : null}
      {ready && read.data.items.length > 0 ? (
        <>
          <ul aria-label={t('audit.list')} className={LIST}>
            {read.data.items.map((event) => (
              <ListCard
                key={event.auditEventId}
                icon="receipt-long"
                tone="quiet"
                title={auditActionWord(event.action, language)}
                meta={[
                  { icon: 'person', label: t('audit.actor'), value: event.actor?.username ?? t('audit.system') },
                  { icon: 'schedule', label: t('audit.time'), value: formatInstant(event.occurredAt, { language }) },
                ]}
              >
                <Disclosure label={shared('details')}>
                  <FactRows rows={[
                    { label: t('audit.resource'), value: <span className="break-all">{event.resourceType} {event.resourceKey}</span> },
                    { label: t('audit.code'), value: <span className="break-all">{event.action}</span> },
                    ...event.details.map(([label, value]) => ({ label, value })),
                  ]} />
                </Disclosure>
              </ListCard>
            ))}
          </ul>
          <Pager label={t('audit.pages')} summary={t('audit.summary', { page: read.data.page, pages: pagesOf(read.data.total), count: formatCount(read.data.total, language) })} page={page} total={read.data.total} busy={read.refreshing} onPage={setPage} />
        </>
      ) : null}
    </div>
  );
}
