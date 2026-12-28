import { useId, useState } from 'react';
import { FormField, InlineNotice, ModalFrame } from '../../components/index.js';
import { useLanguage, useT } from '../../i18n/index.js';
import { INCIDENT_SEVERITIES, INCIDENT_STEPS } from '../../utils/staffConsoleContract.js';
import { SERVICE_CODES } from '../../utils/staffOpsContract.js';
import { describeGrant } from '../../utils/staffPermissions.js';
import { Alert, AREA, DialogActions, FIELD, RefusalAlert, UncertainNotice } from '../staff/StaffParts.jsx';
import { STAFF_MESSAGES } from '../staff/messages.js';
import { CONSOLE_MESSAGES } from './consoleMessages.js';
import { serviceWord } from './staffOpsModel.js';

/** The fields of each form; every other write asks only for a reason. */
const FORMS = Object.freeze({ openIncident: ['severity', 'serviceCode', 'summary'], addIncidentStep: ['eventType', 'detail'] });
const CHOICES = Object.freeze({ severity: INCIDENT_SEVERITIES, serviceCode: SERVICE_CODES, eventType: INCIDENT_STEPS });
const START = Object.freeze({ severity: 'SEV3', serviceCode: SERVICE_CODES[0], eventType: INCIDENT_STEPS[0], summary: '', detail: '', reason: '' });

/** The key of the words of a write; a switch and a status have their own for each direction. */
const wordsOf = ({ name, subject }) => ['act', name, { switchAssistant: subject?.action, setUserStatus: subject?.status }[name]].filter(Boolean).join('.');

/**
 * The confirmation of one write of useStaffAction: what it does, its fields, and ONE button that names it. It sends nothing itself: the button calls `action.submit`.
 * @param {{ action: object, allowed: boolean, onRefresh: () => void, returnFocusId: string }} props `action`: see useStaffAction; `allowed` false: the grant is gone since the dialog opened
 */
export function StaffActionDialog({ action, allowed, onRefresh, returnFocusId }) {
  const t = useT(CONSOLE_MESSAGES);
  const shared = useT(STAFF_MESSAGES);
  const language = useLanguage();
  const titleId = useId();
  const descriptionId = useId();
  const [values, setValues] = useState(START);
  const { target, submitting, problems } = action;
  const words = wordsOf(target);
  const optionWord = { severity: (code) => t(`severity.${code}`), serviceCode: (code) => serviceWord(code, language), eventType: (code) => t(`step.${code}`) };
  const about = target.name === 'revokeRole' ? { role: describeGrant(target.subject.code, language), name: target.subject.user.username } : { number: target.subject?.incidentNumber, name: target.subject?.username ?? target.subject?.name };
  const submit = (event) => {
    event.preventDefault();
    action.submit(values);
  };
  return (
    <ModalFrame labelledBy={titleId} describedBy={descriptionId} returnFocusId={returnFocusId} onClose={action.close}>
      <h2 id={titleId} tabIndex={-1} className="outline-none text-section font-bold text-ink">{t(words)}</h2>
      <p id={descriptionId} className="break-words text-body text-ink-2">{t(`${words}.text`, about)}</p>
      {!allowed ? <Alert>{shared('notAllowed')}</Alert> : null}
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        {(FORMS[target.name] ?? ['reason']).map((name) => (
          <FormField key={name} label={t(`field.${name}`)} required error={problems[name]} hint={CHOICES[name] ? undefined : t(`hint.${name}`)}>
            {({ invalid, ...control }) => {
              const props = { ...control, value: values[name], onChange: (event) => setValues({ ...values, [name]: event.target.value }), disabled: submitting, 'aria-invalid': invalid ? 'true' : undefined };
              return CHOICES[name]
                ? <select {...props} className={FIELD}>{CHOICES[name].map((code) => <option key={code} value={code}>{optionWord[name](code)}</option>)}</select>
                : <textarea {...props} rows={3} autoComplete="off" className={AREA} />;
            }}
          </FormField>
        ))}
        <RefusalAlert refusal={action.refusal} onRefresh={() => { action.close(); onRefresh(); }} />
        <DialogActions onClose={action.close} confirmLabel={t(words)} submitting={submitting} disabled={!allowed} />
      </form>
    </ModalFrame>
  );
}

/** What came of the write: done only after the server confirmed it; otherwise "belum pasti", with the one safe step (read again). */
export function StaffActionNotice({ action, onRefresh, refreshing }) {
  const t = useT(CONSOLE_MESSAGES);
  if (!action.notice) return null;
  const words = wordsOf(action.notice);
  if (action.notice.kind === 'success') return <InlineNotice tone="success" onDismiss={action.dismissNotice}>{t(`${words}.done`)}</InlineNotice>;
  return <UncertainNotice onRefresh={onRefresh} refreshing={refreshing} onDismiss={action.dismissNotice}>{t('act.uncertain', { action: t(words) })}</UncertainNotice>;
}
