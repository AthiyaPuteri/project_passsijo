import { Button } from '../../components/index.js';
import { useT } from '../../i18n/index.js';
import { canRunAssistant } from '../../utils/staffOpsPermissions.js';
import { CARD, CardHead, FactRows, ReadState, SwitchState } from '../staff/StaffParts.jsx';
import { CONSOLE_MESSAGES } from './consoleMessages.js';
import { StaffActionDialog, StaffActionNotice } from './StaffActionDialog.jsx';
import { useAssistant } from './useStaffOpsReads.js';
import { useStaffAction } from './useStaffOpsWrites.js';

const HEADING_ID = 'staff-assistant-heading';

/**
 * The learning assistant on Kontrol simulasi, for AI_OPS and ADMIN (nothing is drawn or read for anybody else): on or off, which model with which prompts, and whether a person approved it. The switch "Asisten AI" above stops every AI
 * feature; this one stops the learning assistant only.
 * @param {{ user: object | null }} props
 */
export function AssistantSection({ user }) {
  const t = useT(CONSOLE_MESSAGES);
  const allowed = canRunAssistant(user);
  const read = useAssistant({ enabled: allowed });
  const action = useStaffAction({ onApplied: read.retry });
  if (read.status === 'off') return null;
  const assistant = read.data;
  const next = assistant?.enabled ? 'DISABLE' : 'ENABLE';
  return (
    <section aria-labelledby={HEADING_ID} className={`${CARD} flex max-w-2xl flex-col gap-3`}>
      <CardHead icon="menu-book" id={HEADING_ID} title={t('assistant.title')}>{assistant ? <SwitchState enabled={assistant.enabled} /> : null}</CardHead>
      <p className="text-label text-ink-2">{t('assistant.lead')}</p>
      <StaffActionNotice action={action} onRefresh={read.retry} refreshing={read.refreshing} />
      <ReadState read={read} loadingLabel={t('assistant.loading')} title={t('assistant.error')} rows={2} />
      {read.status === 'ready' ? (
        <>
          <FactRows rows={[
            { label: t('assistant.approval'), value: t(assistant.modelApproved ? 'assistant.approved' : 'assistant.waiting') },
            { label: t('assistant.model'), value: assistant.model },
            { label: t('assistant.version'), value: <span className="break-all">{assistant.promptVersion}</span> },
          ]} />
          <div className="flex flex-wrap gap-3">
            <Button variant="secondary" disabled={action.submitting} onClick={() => action.open('switchAssistant', { action: next })}>{t(`act.switchAssistant.${next}`)}</Button>
            {assistant.modelApproved ? null : <Button disabled={action.submitting} onClick={() => action.open('approveAssistant')}>{t('act.approveAssistant')}</Button>}
          </div>
        </>
      ) : null}
      {action.target ? <StaffActionDialog action={action} allowed={allowed} onRefresh={read.retry} returnFocusId={HEADING_ID} /> : null}
    </section>
  );
}
