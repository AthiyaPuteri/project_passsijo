import { useId, useState } from 'react';
import { FormField, ModalFrame, TextInput } from '../../components/index.js';
import { sentences, useLanguage, useT } from '../../i18n/index.js';
import { Alert, AREA, DialogActions, FIELD, RefusalAlert } from '../staff/StaffParts.jsx';
import { CONSOLE_MESSAGES } from './consoleMessages.js';
import { OPS_MESSAGES } from './messages.js';
import { switchWord } from './staffOpsModel.js';

/**
 * The confirmation before a service is switched (FigCraft s61/s62): it names the ONE service and the ONE action that were chosen, says what the switch does, asks for the reason (10 to 400 characters) and, for "Matikan", an optional
 * end time (Jakarta time) at which the server switches the service on again. It sends nothing itself: the confirmation button only calls `onSubmit`, once per press (it is disabled while the write is on the wire). When the person
 * no longer holds a grant that allows this switch, the confirmation is off and says so.
 *
 * @param {{ serviceCode: string, action: 'ENABLE' | 'DISABLE', incidents?: object[], allowed: boolean, submitting: boolean, problems: object, refusal: object | null, onSubmit: (values: { reason: string, expiresLocal: string, incidentId?: number }) => void, onClose: () => void, returnFocusId?: string }} props
 */
export function ServiceChangeDialog({ serviceCode, action, incidents = [], allowed, submitting, problems, refusal, onSubmit, onClose, returnFocusId }) {
  const t = useT(OPS_MESSAGES);
  const say = useT(CONSOLE_MESSAGES);
  const language = useLanguage();
  const titleId = useId();
  const descriptionId = useId();
  const label = switchWord(serviceCode, action, language);
  const [reason, setReason] = useState('');
  const [expiresLocal, setExpiresLocal] = useState('');
  const [incidentId, setIncidentId] = useState('');
  const submit = (event) => {
    event.preventDefault();
    onSubmit({ reason, expiresLocal, ...(incidentId === '' ? {} : { incidentId: Number(incidentId) }) });
  };
  return (
    <ModalFrame labelledBy={titleId} describedBy={descriptionId} returnFocusId={returnFocusId} onClose={onClose}>
      <h2 id={titleId} tabIndex={-1} className="outline-none text-section font-bold text-ink">{label}?</h2>
      <p id={descriptionId} className="text-body text-ink-2">{sentences(t(action === 'DISABLE' ? `effect.${serviceCode}` : 'effect.on'), t('dialog.logged'))}</p>
      {!allowed ? <Alert>{t('dialog.notAllowed')}</Alert> : null}
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <FormField label={t('dialog.reason')} required error={problems.reason} hint={t('dialog.reasonHint')}>
          {({ invalid, ...control }) => <textarea {...control} value={reason} onChange={(event) => setReason(event.target.value)} rows={3} disabled={submitting} autoComplete="off" aria-invalid={invalid ? 'true' : undefined} className={AREA} />}
        </FormField>
        {action === 'DISABLE' ? (
          <FormField label={t('dialog.expiry')} error={problems.expiresAt} hint={t('dialog.expiryHint')}>
            {(control) => <TextInput {...control} type="datetime-local" value={expiresLocal} onChange={(event) => setExpiresLocal(event.target.value)} disabled={submitting} />}
          </FormField>
        ) : null}
        {incidents.length > 0 ? (
          <FormField label={say('dialog.incident')}>
            {({ invalid, ...control }) => (
              <select {...control} aria-invalid={invalid ? 'true' : undefined} value={incidentId} onChange={(event) => setIncidentId(event.target.value)} disabled={submitting} className={FIELD}>
                <option value="">{say('dialog.noIncident')}</option>
                {incidents.map((incident) => <option key={incident.incidentId} value={incident.incidentId}>{incident.incidentNumber}</option>)}
              </select>
            )}
          </FormField>
        ) : null}
        <RefusalAlert refusal={refusal} />
        <DialogActions onClose={onClose} confirmLabel={label} submitting={submitting} disabled={!allowed} />
      </form>
    </ModalFrame>
  );
}
