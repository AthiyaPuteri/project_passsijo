import { useRef } from 'react';
import { Button, EmptyState, ErrorState, InlineNotice, LoadingState, QuoteSummary, Reveal, StatusBadge } from '../../components/index.js';
import { formatIDR } from '../../utils/money.js';
import { priceStepAt } from '../../utils/priceSteps.js';
import { describeSectionError } from '../dashboard/dashboardModel.js';
import { formatAge } from './format.js';
import { LearnDiscussCard } from './LearnDiscussCard.jsx';
import { MarketLink } from './MarketLink.jsx';
import { OrderTicket } from '../ticket/OrderTicket.jsx';
import { PositionCard } from './PositionCard.jsx';
import { StockChartPanel } from './StockChartPanel.jsx';
import { TradingInfoCard } from './TradingInfoCard.jsx';
import { WatchlistAction } from './WatchlistAction.jsx';

// Where the customer can read more: the research and community areas (the contract has no per-instrument research or discussion, so these are the areas, not items).
const LEARN_ITEMS = Object.freeze([
  Object.freeze({ pillar: 'learn', label: 'LEARN', title: 'Baca riset terbaru', to: '/app/research' }),
  Object.freeze({ pillar: 'connect', label: 'CONNECT', title: 'Lihat diskusi komunitas', to: '/app/community' }),
]);

const BACK = <MarketLink to="/app/market" className="focus-ring inline-flex min-h-11 items-center rounded-sm text-ink underline">Kembali ke Pasar</MarketLink>;

/** The trading state in words: the instrument's own status first (a suspended or delisted instrument is not tradable whatever the quote says), then the quote's. */
function sessionBadge(instrument, quote) {
  if (instrument.status === 'SUSPENDED') return <StatusBadge tone="menunggu" className="text-label">Dihentikan sementara</StatusBadge>;
  if (instrument.status === 'DELISTED') return <StatusBadge tone="netral" className="text-label">Tidak diperdagangkan</StatusBadge>;
  if (quote.status !== 'ready') return null;
  const state = quote.data.tradingStatus;
  if (state === 'TRADING') return <StatusBadge tone="aktif" className="text-label">Sesi simulasi buka</StatusBadge>;
  if (state === 'CLOSED') return <StatusBadge tone="netral" className="text-label">Sesi simulasi tutup</StatusBadge>;
  return <StatusBadge tone="menunggu" className="text-label">{state === 'HALTED' ? 'Dihentikan sementara' : 'Ditangguhkan'}</StatusBadge>;
}

/** How old the price was when the server read it (the contract's ageSeconds, and its limit when it has one). Never "real-time": it says what the server said. */
function freshnessOf(quote) {
  if (quote.status !== 'ready') return null;
  const age = formatAge(quote.data.ageSeconds);
  if (age === null) return null;
  const limit = quote.data.maxQuoteAgeSeconds === null ? null : formatAge(quote.data.maxQuoteAgeSeconds);
  return `Umur harga saat dibaca server: ${age}${limit ? `, batas ${limit}` : ''}.`;
}

/** The rules of the instrument as the contract gives them: the price step at the last price (it changes with the price level), and today's lowest and highest price from today's bar. */
function rulesOf(instrument, price, today) {
  const step = price ? priceStepAt(price.lastPrice, instrument.priceSteps) : null;
  return {
    lotSize: instrument.lotSize === null ? null : `${instrument.lotSize} lembar`,
    tick: step === null ? null : `${formatIDR(step)} (di harga terakhir)`,
    range: today?.lowerLimit && today?.upperLimit ? `${formatIDR(today.lowerLimit)} sampai ${formatIDR(today.upperLimit)}` : null,
    orderType: 'Limit, berlaku hari ini',
    settlement: instrument.settlementDays === null ? null : `T+${instrument.settlementDays}`,
  };
}

/**
 * The customer Detail saham (FigCraft "Detail saham"), as presentation: the path back to Pasar, the identity and price (the QuoteSummary of the design system), the
 * chart of the daily history, the order ticket (its dialogs are the route's: OrderDialogs.jsx), today's figures and rules, the position, and research and
 * discussion. It draws the state of each read it is given; it fetches and sends nothing itself.
 *
 * The identity decides the page: while it loads there is a heading and a loading state, an unknown instrument says so (and is never another instrument), a failure offers a retry.
 * The price is its own read: while it loads the price card says so; when it fails or is not found the identity stays and the price is "Belum tersedia". The price change
 * is shown only when the quote and the latest session are the same trading day (sessionReference.js); otherwise it says "Perubahan belum tersedia". "Hapus dari pantauan" is the button of the Pantauan controller (Batch 17b, `watchlist`); without it the old disabled button is drawn.
 *
 * @param {object} props
 * @param {{ status: 'loading' | 'error' | 'notFound' | 'ready', data?: object, error?: any, retry?: () => void, retrying?: boolean }} props.instrument
 * @param {{ status: 'loading' | 'error' | 'missing' | 'ready', data?: object, stale?: boolean, error?: any, retry?: () => void, retrying?: boolean }} props.quote
 * @param {object} props.position see PositionCard
 * @param {object} props.chart the daily bars of the chosen range (see StockChartPanel)
 * @param {object} props.range the chart range switch (see StockChartPanel)
 * @param {boolean | null} [props.watched] whether the instrument is on the Pantauan (null = not known); it only words the old disabled button
 * @param {object | null} [props.watchlist] the Pantauan controller (features/watchlists/useWatchlistToggle): state, busy, notice and the toggle; null = the old disabled button
 * @param {{ change: object | null, today: object | null }} props.reference what the quote and the latest session may say together (sessionReference.js)
 * @param {object | null} [props.ticket] the data and form of the order ticket (Batch 13b, from useOrderTicket); null = the static ticket
 * @param {((args: { symbol: string, lotSize: number | null }) => React.ReactNode) | null} [props.renderTicket] draws the order ticket in its place (the development preview only; by default the ticket without figures)
 */
export function StockDetailPage(props) {
  return <Reveal status={props.instrument.status}><DetailBody {...props} /></Reveal>;
}

function DetailBody({ instrument, quote, position, chart, range, reference, watched = null, watchlist = null, renderTicket = null, ticket = null }) {
  const ticketRow = useRef(null);
  /** "Jual" of the position: the ticket turns to Jual (what was typed for a sale stays) and gets the focus, which also brings it into view on a small screen. */
  const sell = () => {
    if (ticket.side !== 'SELL') ticket.onSideChange('SELL');
    ticketRow.current?.querySelector('input[type="radio"][value="SELL"]')?.focus();
  };
  if (instrument.status === 'loading') {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-page font-bold text-ink">Detail saham</h1>
        <LoadingState label="Memuat detail saham…" shape="figure" rows={6} />
      </div>
    );
  }
  if (instrument.status === 'notFound') {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-page font-bold text-ink">Saham tidak ditemukan</h1>
        <EmptyState title="Saham ini tidak ada di pasar simulasi." description="Periksa kembali alamatnya, atau pilih saham dari daftar." action={BACK} />
      </div>
    );
  }
  if (instrument.status === 'error') {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-page font-bold text-ink">Detail saham</h1>
        <ErrorState title="Detail saham tidak dapat dimuat" message={describeSectionError(instrument.error)} requestId={instrument.error?.requestId ?? null} onRetry={instrument.retry} retrying={instrument.retrying === true} />
        <div>{BACK}</div>
      </div>
    );
  }

  const stock = instrument.data;
  const price = quote.status === 'ready' ? quote.data : null;
  return (
    <div className="flex flex-col gap-8">
      <h1 className="sr-only">Detail saham {stock.symbol}</h1>
      <nav aria-label="Jalur halaman" className="text-label text-ink-2">
        <ol className="flex flex-wrap items-center gap-x-2">
          <li><MarketLink to="/app/market" className="focus-ring inline-flex min-h-11 min-w-11 items-center justify-center rounded-sm text-ink underline">Pasar</MarketLink></li>
          <li aria-hidden="true">/</li>
          <li aria-current="page" className="text-ink">{stock.symbol}</li>
        </ol>
      </nav>

      <div className="flex flex-col gap-3">
        <QuoteSummary
          symbol={stock.symbol}
          name={stock.name}
          price={price ? price.lastPrice : null}
          change={reference.change ? { amount: reference.change.amount, percent: reference.change.percent } : null}
          asOf={price ? price.observedAt : null}
          caption={reference.change ? 'dari penutupan sebelumnya, harga sintetis' : 'harga sintetis'}
          loading={quote.status === 'loading'}
          stale={price ? price.isStale : false}
          status={sessionBadge(stock, quote)}
          actions={<WatchlistAction watchlist={watchlist} watched={watched} />}
        />
        {watchlist?.notice ? (
          <InlineNotice tone={watchlist.notice.tone} onDismiss={watchlist.onDismissNotice} action={watchlist.notice.recheck ? { label: 'Periksa lagi', onClick: watchlist.onRecheck } : undefined}>{watchlist.notice.text}</InlineNotice>
        ) : null}
        {freshnessOf(quote) ? <p className="px-2 text-caption text-ink-3">{freshnessOf(quote)}</p> : null}
        {quote.status === 'error' ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-md bg-warning-soft px-4 py-3 text-label text-warning">
            <span>Harga {stock.symbol} belum dapat dimuat.</span>
            <Button variant="secondary" onClick={quote.retry} disabled={quote.retrying === true}>Coba lagi</Button>
          </div>
        ) : null}
        {quote.status === 'missing' ? <p role="status" className="rounded-md bg-bg px-4 py-3 text-label text-ink-2">Belum ada harga untuk saham ini.</p> : null}
      </div>

      <div ref={ticketRow} className="grid gap-6 lg:grid-cols-[minmax(0,776fr)_minmax(0,480fr)]">
        <StockChartPanel symbol={stock.symbol} section={chart} lastPrice={price ? price.lastPrice : null} range={range} />
        {renderTicket ? renderTicket({ symbol: stock.symbol, lotSize: stock.lotSize }) : <OrderTicket symbol={stock.symbol} lotSize={stock.lotSize} ticket={ticket} />}
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,776fr)_minmax(0,480fr)]">
        <TradingInfoCard today={reference.today ?? { open: null, high: null, low: null, previousClose: null, volume: null }} rules={rulesOf(stock, price, reference.today)} />
        <PositionCard section={position} lotSize={stock.lotSize} onSell={ticket ? sell : null} />
      </div>
      <LearnDiscussCard items={LEARN_ITEMS} />
    </div>
  );
}
