import { Button, Disclosure, Timestamp } from '../../components/index.js';
import { useT } from '../../i18n/index.js';
import { canApproveLegalText } from '../../utils/staffOpsPermissions.js';
import { CARD, CardHead, FactRows, ReadState } from '../staff/StaffParts.jsx';
import { CONSOLE_MESSAGES } from './consoleMessages.js';
import { StaffActionDialog, StaffActionNotice } from './StaffActionDialog.jsx';
import { useStaffLegalText } from './useStaffOpsReads.js';
import { useStaffAction } from './useStaffOpsWrites.js';

const HEADING_ID = 'staff-legal-heading';

/**
 * The terms and the privacy policy on Kontrol simulasi, for ADMIN only (nothing is drawn or read for anybody else): which version customers see now and the newer text that waits. Customers see a text only after it is approved here;
 * new customers accept it before they open an account. The whole waiting text can be read in both languages before the button.
 * @param {{ user: object | null }} props
 */
export function LegalTextSection({ user }) {
  const t = useT(CONSOLE_MESSAGES);
  const allowed = canApproveLegalText(user);
  const read = useStaffLegalText({ enabled: allowed });
  const action = useStaffAction({ onApplied: read.retry });
  if (read.status === 'off') return null;
  const { published = null, waiting = null } = read.data ?? {};
  return (
    <section aria-labelledby={HEADING_ID} className={`${CARD} flex max-w-2xl flex-col gap-3`}>
      <CardHead icon="description" id={HEADING_ID} title={t('legal.title')} />
      <p className="text-label text-ink-2">{t('legal.lead')}</p>
      <StaffActionNotice action={action} onRefresh={read.retry} refreshing={read.refreshing} />
      <ReadState read={read} loadingLabel={t('legal.loading')} title={t('legal.error')} rows={2} />
      {read.status === 'ready' ? (
        <>
          <FactRows rows={[
            { label: t('legal.published'), value: published ? <>{t('legal.version', { version: published.version })}, <Timestamp value={published.publishedAt} /></> : t('legal.none') },
            { label: t('legal.waiting'), value: waiting ? waiting.name : t('legal.nothing') },
          ]} />
          {waiting ? (
            <>
              {['terms', 'privacy'].flatMap((name) => ['id', 'en'].map((language) => (
                <Disclosure key={`${name}-${language}`} label={waiting[name][language].title}>
                  <p lang={language} className="whitespace-pre-line text-body text-ink">{waiting[name][language].text}</p>
                </Disclosure>
              )))}
              <Disclosure label={t('legal.consents')}>
                {Object.entries(waiting.consents).flatMap(([purpose, text]) => ['id', 'en'].map((language) => <p key={`${purpose}-${language}`} lang={language} className="text-body text-ink">{text[language]}</p>))}
              </Disclosure>
              <div><Button disabled={action.submitting} onClick={() => action.open('approveLegalText', waiting)}>{t('act.approveLegalText')}</Button></div>
            </>
          ) : null}
        </>
      ) : null}
      {action.target ? <StaffActionDialog action={action} allowed={allowed} onRefresh={read.retry} returnFocusId={HEADING_ID} /> : null}
    </section>
  );
}
