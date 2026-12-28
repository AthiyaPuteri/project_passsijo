import { useSearchParams } from 'react-router';
import { directionOf } from '../../features/funding/fundingModel.js';
import { FundingPage } from '../../features/funding/FundingPage.jsx';
import { useFundingPage } from '../../features/funding/useFundingPage.js';
import { useTransfer } from '../../features/funding/useTransfer.js';
import { BalancePrivacy } from '../BalancePrivacy.jsx';

const pageOf = (raw) => (/^[1-9]\d{0,5}$/.test(raw ?? '') ? Number(raw) : 1);

/**
 * Route element of /app/funding: "Dana virtual" with its data. The direction and the history page are part of the address (`?direction=WITHDRAW&page=2`), so the Portfolio's "Tarik dana" opens the form on a
 * withdrawal and a reload keeps what was shown. Anything else in them is ignored (a top-up, page 1). Once it is known what became of a transfer, the balance and the history are read again.
 */
export function FundingRoute() {
  const [params, setParams] = useSearchParams();
  const direction = directionOf(params.get('direction'));
  const page = pageOf(params.get('page'));
  const data = useFundingPage({ page });
  const transfer = useTransfer({ target: data.target, onSettled: data.reload });
  const go = (next) => {
    const search = new URLSearchParams();
    if (next.direction === 'WITHDRAW') search.set('direction', 'WITHDRAW');
    if (next.page > 1) search.set('page', String(next.page));
    setParams(search, { replace: true });
  };
  return (
    <BalancePrivacy>
      <FundingPage
        hero={data.hero}
        balance={data.balance}
        list={data.list}
        canMove={data.canMove}
        noRun={data.noRun}
        target={data.target}
        direction={direction}
        onDirectionChange={(next) => go({ direction: next, page })}
        page={page}
        onPageChange={(next) => go({ direction, page: next })}
        transfer={transfer}
      />
    </BalancePrivacy>
  );
}
