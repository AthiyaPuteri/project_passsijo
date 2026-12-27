import { Link, useNavigate } from 'react-router';
import { BalancePrivacy } from '../BalancePrivacy.jsx';
import { PORTFOLIO_MESSAGES } from '../../features/portfolio/messages.js';
import { PortfolioLinkContext } from '../../features/portfolio/portfolioLinks.js';
import { PortfolioPage } from '../../features/portfolio/PortfolioPage.jsx';
import { usePortfolio } from '../../features/portfolio/usePortfolio.js';
import { NewRunDialogs } from '../../features/runCreation/NewRunDialogs.jsx';
import { useNewRun } from '../../features/runCreation/useNewRun.js';
import { useT } from '../../i18n/index.js';

const renderLink = (props) => <Link {...props} />;
const REFUSAL_WORDS = Object.freeze({ stale: 'run.stale', archived: 'run.replaced', notNow: 'run.notNow' });

/**
 * Route element of /app/portfolio (Batch 12b): the Portofolio with its data. It starts the reads (usePortfolio: one per endpoint of the contract, through the authenticated read transport) and hands the
 * state of each to the page, which only draws it. The route guard has already decided that a signed-in customer is here; when the session ends the layout, and with it every read, goes away. There is no sample
 * data on this route in any mode: in mock mode the figures come from the mock API (MSW) through the same service.
 */
export function PortfolioRoute() {
  const t = useT(PORTFOLIO_MESSAGES);
  const navigate = useNavigate();
  const view = usePortfolio();
  const newRun = useNewRun();
  // The Portfolio page and "Mulai run baru" (features/runCreation, behind VITE_ENABLE_RUN_RESET) do not know each other: the run card only gets a plain `runAction`; switched off, it gets none and keeps its disabled button.
  const note = newRun.pending ? t('run.pending') : newRun.refusal ? t(REFUSAL_WORDS[newRun.refusal] ?? 'run.notNow') : null;
  const runAction = newRun.enabled && view.status === 'ready'
    ? { onStart: () => newRun.start({ stale: view.run.status !== 'ready' }), onStatus: newRun.showStatus, pending: newRun.pending, checking: newRun.checking, note }
    : null;
  return (
    <PortfolioLinkContext.Provider value={renderLink}>
      <BalancePrivacy>
        <PortfolioPage view={view} runAction={runAction} />
        {runAction ? <NewRunDialogs newRun={newRun} returnFocusId="run-title" onOpenOrders={() => navigate('/app/orders')} /> : null}
      </BalancePrivacy>
    </PortfolioLinkContext.Provider>
  );
}
