import { useLanguage } from '../../i18n/index.js';
import { AssistantSection } from './AssistantSection.jsx';
import { LegalTextSection } from './LegalTextSection.jsx';
import { describeOpsRole } from './staffOpsModel.js';
import { ServiceChangeDialog } from './ServiceChangeDialog.jsx';
import { CONTROLS_HEADING_ID, ServiceControlsPage } from './ServiceControlsPage.jsx';
import { useServiceControlChange } from './useStaffOpsWrites.js';
import { useIncidents, useServiceControls } from './useStaffOpsReads.js';
import { canReadServiceControls, canSwitchService } from '../../utils/staffOpsPermissions.js';

/**
 * Kontrol simulasi, with its hooks: the six switches (one read, manual refresh) and the switch of a service (one explicit action, one confirmation, one PUT). `user` is the profile of the session; the grants are read from it on every
 * render, so a grant that was taken away turns the button of a service into plain text and switches the confirmation off.
 * @param {{ user: object | null }} props
 */
export function ServiceControlsScreen({ user }) {
  const language = useLanguage();
  const read = useServiceControls({ enabled: canReadServiceControls(user) });
  const change = useServiceControlChange({ onApplied: () => read.retry() });
  const incidents = useIncidents({ enabled: change.target !== null, openOnly: true }); // only for the choice in the dialog: without them the switch works as before
  return (
    <>
      <ServiceControlsPage roleText={describeOpsRole(user, 'controls', language)} read={read} canSwitch={(code) => canSwitchService(user, code)} writing={change.submitting} notice={change.notice} onSwitch={change.open} onDismissNotice={change.dismissNotice}>
        <AssistantSection user={user} />
        <LegalTextSection user={user} />
      </ServiceControlsPage>
      {change.target ? (
        <ServiceChangeDialog
          serviceCode={change.target.serviceCode}
          action={change.target.action}
          incidents={(incidents.data ?? []).filter((incident) => incident.serviceCode === change.target.serviceCode)}
          allowed={canSwitchService(user, change.target.serviceCode)}
          submitting={change.submitting}
          problems={change.problems}
          refusal={change.refusal}
          onSubmit={change.submit}
          onClose={change.close}
          returnFocusId={CONTROLS_HEADING_ID}
        />
      ) : null}
    </>
  );
}
