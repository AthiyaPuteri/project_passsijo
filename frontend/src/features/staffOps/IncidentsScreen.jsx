import { useState } from 'react';
import { Button, StatusBadge } from '../../components/index.js';
import { useLanguage, useT } from '../../i18n/index.js';
import { formatInstant } from '../../utils/dates.js';
import { canUseStaffPage } from '../../utils/staffPermissions.js';
import { EmptyList, LIST, ListCard, PAGE, PageTop, ReadState, TabBar } from '../staff/StaffParts.jsx';
import { CONSOLE_MESSAGES } from './consoleMessages.js';
import { serviceWord, switchWord } from './staffOpsModel.js';
import { StaffActionDialog, StaffActionNotice } from './StaffActionDialog.jsx';
import { useIncident, useIncidents } from './useStaffOpsReads.js';
import { useStaffAction } from './useStaffOpsWrites.js';

const HEADING_ID = 'staff-incidents-heading';
const PANEL_ID = 'staff-incidents-panel';
const TONES = Object.freeze({ OPEN: 'menunggu', MITIGATED: 'aktif', RESOLVED: 'naik', CLOSED: 'netral' });

/** The steps of one incident and the service switches made for it, oldest first. It reads the incident when it is drawn. */
function IncidentSteps({ incident, onAdd, busy }) {
  const t = useT(CONSOLE_MESSAGES);
  const language = useLanguage();
  const read = useIncident(incident.incidentId);
  const lines = read.status !== 'ready' ? [] : [
    // The server's own lines are plain English and say nothing new: the first step repeats the card, a switch is in `switches`.
    ...read.data.events.filter((event) => !(event.eventType === 'NOTE' && /^Service switch \d+: /.test(event.detail ?? '')))
      .map((event) => ({ key: `e${event.id}`, at: event.occurredAt, title: t(`step.${event.eventType}`), detail: event.eventType === 'DETECTED' ? null : event.detail })),
    ...read.data.switches.map((change) => ({ key: `s${change.id}`, at: change.effectiveAt, title: switchWord(change.serviceCode, change.action, language), detail: null })),
  ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  return (
    <div className="flex flex-col gap-3 border-t border-line pt-3">
      <ReadState read={read} loadingLabel={t('incidents.stepsLoading')} title={t('incidents.stepsError')} rows={2} />
      {lines.length > 0 ? (
        <ol aria-label={t('incidents.stepsList', { number: incident.incidentNumber })} className="flex flex-col gap-3">
          {lines.map((line) => (
            <li key={line.key} className="min-w-0 border-l-2 border-line pl-3">
              <p className="text-label font-bold text-ink">{line.title}</p>
              {line.detail ? <p dir="auto" className="whitespace-pre-wrap break-words text-label text-ink">{line.detail}</p> : null}
              <p className="text-caption text-ink-2">{formatInstant(line.at, { language })}</p>
            </li>
          ))}
        </ol>
      ) : null}
      {read.status === 'ready' && read.data.status !== 'CLOSED' ? <Button variant="secondary" disabled={busy} onClick={onAdd} className="self-start">{t('act.addIncidentStep')}</Button> : null}
    </div>
  );
}

/**
 * "Insiden": the problems of the services that staff recorded, what was done about each, and two writes: record one, and add a step. A service is switched off or on in Kontrol simulasi, where the switch can name the incident.
 * @param {{ user: object | null }} props
 */
export function IncidentsScreen({ user }) {
  const t = useT(CONSOLE_MESSAGES);
  const language = useLanguage();
  const [tab, setTab] = useState('open');
  const [openId, setOpenId] = useState(null);
  const [version, setVersion] = useState(0); // a confirmed step reads the open incident again
  const allowed = canUseStaffPage(user, 'incidents');
  const read = useIncidents({ enabled: allowed, openOnly: tab === 'open' });
  const refresh = () => {
    read.retry();
    setVersion((now) => now + 1);
  };
  const action = useStaffAction({ onApplied: refresh });
  const ready = read.status === 'ready';
  return (
    <div className={PAGE}>
      <PageTop headingId={HEADING_ID} title={t('incidents.title')} lead={t('incidents.lead')} read={ready ? { ...read, retry: refresh } : null}>
        <Button disabled={!allowed || action.submitting} onClick={() => action.open('openIncident')}>{t('act.openIncident')}</Button>
      </PageTop>
      <TabBar label={t('incidents.show')} idBase="staff-incidents" panelId={PANEL_ID} active={tab} onChange={setTab} tabs={[{ key: 'open', label: t('incidents.open'), icon: 'priority-high' }, { key: 'all', label: t('incidents.all'), icon: 'menu-book' }]} />
      <StaffActionNotice action={action} onRefresh={refresh} refreshing={read.refreshing} />
      <div role="tabpanel" id={PANEL_ID} aria-labelledby={`staff-incidents-tab-${tab}`} className="flex flex-col gap-3">
        <ReadState read={read} loadingLabel={t('incidents.loading')} title={t('incidents.error')} rows={3} />
        {ready && read.data.length === 0 ? <EmptyList page={1} title={t('incidents.none')} description={t('incidents.noneText')} /> : null}
        {ready && read.data.length > 0 ? (
          <ul aria-label={t('incidents.list')} className={`${LIST} items-start`}>
            {read.data.map((incident) => {
              const shown = openId === incident.incidentId;
              const number = incident.incidentNumber;
              return (
                <ListCard
                  key={incident.incidentId}
                  icon="monitor-heart"
                  tone={incident.status === 'OPEN' ? 'attention' : 'quiet'}
                  title={number}
                  badge={<StatusBadge tone={TONES[incident.status]}>{t(`status.${incident.status}`)}</StatusBadge>}
                  meta={[
                    { icon: 'warning', label: t('field.severity'), value: t(`severity.${incident.severity}`) },
                    { icon: 'toggle-on', label: t('incidents.service'), value: serviceWord(incident.serviceCode, language) },
                    { icon: 'schedule', label: t('incidents.detected'), value: formatInstant(incident.detectedAt, { language }) },
                  ]}
                >
                  <p dir="auto" className="break-words text-label text-ink">{incident.summary}</p>
                  <Button variant="link" aria-expanded={shown} aria-label={t(shown ? 'incidents.hide' : 'incidents.steps', { number })} onClick={() => setOpenId(shown ? null : incident.incidentId)} className="self-start">{t(shown ? 'incidents.hideShort' : 'incidents.stepsShort')}</Button>
                  {shown ? <IncidentSteps key={version} incident={incident} busy={action.submitting} onAdd={() => action.open('addIncidentStep', incident)} /> : null}
                </ListCard>
              );
            })}
          </ul>
        ) : null}
      </div>
      {action.target ? <StaffActionDialog action={action} allowed={allowed} onRefresh={refresh} returnFocusId={HEADING_ID} /> : null}
    </div>
  );
}
