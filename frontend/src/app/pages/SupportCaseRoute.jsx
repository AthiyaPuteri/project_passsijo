import { useParams } from 'react-router';
import { SupportCasePage } from '../../features/support/SupportCasePage.jsx';
import { SupportLinkContext } from '../../features/support/supportLinks.js';
import { useReplySupportCase } from '../../features/support/useReplySupportCase.js';
import { useSupportCase } from '../../features/support/useSupportCase.js';
import { parseRouteId } from '../../utils/identifiers.js';
import { ReturnLink } from '../ReturnLink.jsx';
import { NotFoundPage } from './NotFoundPage.jsx';

const renderLink = (props) => <ReturnLink {...props} />;

function Case({ caseId }) {
  const view = useSupportCase(caseId);
  const reply = useReplySupportCase({ caseId, reload: view.retry });
  return (
    <SupportLinkContext.Provider value={renderLink}>
      <SupportCasePage view={view} reply={reply} />
    </SupportLinkContext.Provider>
  );
}

/**
 * Route element of /app/support/:caseId (Batch 19b): one case with its messages. The id is validated BEFORE anything is read (a malformed, zero, negative, fractional or unsafe id is the 404 page and no request is sent). The
 * page is keyed by the id, so going from one case to another starts clean. Who owns the case is the server's decision: the page shows whatever the server answers, and a case that is not found and the case of another customer look the same.
 */
export function SupportCaseRoute() {
  const { caseId } = useParams();
  const id = parseRouteId(caseId);
  if (id === null) return <NotFoundPage />;
  return <Case key={id} caseId={id} />;
}
