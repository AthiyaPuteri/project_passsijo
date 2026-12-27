import { useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { SupportLinkContext } from '../../features/support/supportLinks.js';
import { SupportPage } from '../../features/support/SupportPage.jsx';
import { useOpenSupportCase } from '../../features/support/useOpenSupportCase.js';
import { useSupportCases } from '../../features/support/useSupportCases.js';
import { parsePageParam } from '../../utils/pageParam.js';
import { ListLink } from '../ReturnLink.jsx';

const renderLink = (props) => <ListLink {...props} />;

/**
 * Route element of /app/support (Batch 19b): "Bantuan" with the list of the customer's cases. The page is part of the address (`?page=2`), so a reload, the back button and a shared link all give the same list; changing it asks the
 * server and nothing of the old page is kept. A page that is not a plain positive number is page 1. The route guard has already decided that a signed-in customer is here; when the session ends the layout, and with it every read,
 * goes away. The form sends one question (useOpenSupportCase) and, once the server has made the case, goes to its page. There is no sample data on this route in any mode (in mock mode the cases come from the mock API through the same service).
 */
export function SupportRoute() {
  const [params, setParams] = useSearchParams();
  const page = parsePageParam(params.get('page'));
  const list = useSupportCases({ page });
  const navigate = useNavigate();
  const create = useOpenSupportCase({ onCreated: useCallback((caseId) => navigate(`/app/support/${caseId}`), [navigate]) });
  return (
    <SupportLinkContext.Provider value={renderLink}>
      <SupportPage view={{ list, create }} onPageChange={(next) => setParams(next > 1 ? { page: String(next) } : {})} />
    </SupportLinkContext.Provider>
  );
}
