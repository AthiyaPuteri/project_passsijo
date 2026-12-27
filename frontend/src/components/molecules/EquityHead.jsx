import { useContext, useState } from 'react';
import { useT } from '../../i18n/index.js';
import { asOfKind } from '../../utils/dates.js';
import { moneyDirection } from '../../utils/money.js';
import { MoneyText, TrendMark } from '../atoms/MoneyText.jsx';
import { Timestamp } from '../atoms/Timestamp.jsx';
import { COMPONENT_MESSAGES } from '../messages.js';
import { MoneyPrivacyContext } from '../moneyPrivacy.js';
import { BalanceToggle } from './BalanceToggle.jsx';

const TONES = { up: 'gain', down: 'loss', flat: 'default' };

/**
 * The deep-teal top of a "Total ekuitas" card (Beranda and Portofolio): the total, the profit or loss of the run in a pill, and when it was valued. It covers the padding of the white card it stands in
 * (Panel and PortfolioCard: 20px, 32px from 640px). While balances are hidden the pill does not say whether it is a profit or a loss either.
 *
 * @param {{ id: string, equity: { totalEquity: string | null, netProfitLoss: string | null, asOf: string | null } | null }} props null (loading, failed): only the title and the eye button
 */
export function EquityHead({ id, equity }) {
  const t = useT(COMPONENT_MESSAGES);
  const [now] = useState(() => new Date());
  const isHidden = useContext(MoneyPrivacyContext)?.hidden ?? false;
  const direction = equity?.netProfitLoss && !isHidden ? moneyDirection(equity.netProfitLoss) : 'flat';
  return (
    <div className="deep-surface -mx-5 -mt-5 mb-5 rounded-t-card p-5 sm:-mx-8 sm:-mt-8 sm:mb-6 sm:px-8 sm:py-6">
      <div className="flex items-center justify-between gap-3">
        <h2 id={id} className="text-body font-normal text-ink-2">{t('equity.title')}</h2>
        <BalanceToggle />
      </div>
      {equity ? (
        <>
          {/* From 360px the Display/Amount step of MoneyText fits; below it (320px) "Rp10.494.128,00" is wider than the card, so it steps down once more. The same from 1280 to 1365px, where the card of the
              Beranda is the narrow column of the page and "Rp100.000.000,00" would leave it. */}
          <p className="mt-1"><MoneyText value={equity.totalEquity} size="display" className="max-[359px]:text-[22px] max-[359px]:leading-8 xl:max-[1365px]:text-display-sm" /></p>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-label text-ink-2">
            {equity.netProfitLoss === null ? null : (
              <p className="inline-flex items-center gap-2 rounded-pill bg-bg px-3 py-1">
                {direction === 'flat' ? null : <TrendMark direction={direction} />}
                {t(`equity.${direction}`)}
                <MoneyText value={equity.netProfitLoss} size="label" tone={TONES[direction]} signed />
              </p>
            )}
            {equity.asOf ? <p>{t('equity.asOf')} <Timestamp value={equity.asOf} kind={asOfKind(equity.asOf, now)} /></p> : null}
          </div>
        </>
      ) : null}
    </div>
  );
}
