import { useId, useMemo, useState } from 'react';
import { EmptyState, ErrorState, Icon, LoadingState, MoneyText } from '../../components/index.js';
import { cx } from '../../utils/cx.js';
import { formatBusinessDate } from '../../utils/dates.js';
import { describeSectionError } from '../dashboard/dashboardModel.js';
import { Card } from './Card.jsx';
import { NUMBER_ID as NUMBER } from './format.js';
import { Missing } from './Missing.jsx';
import { PriceChange } from './PriceChange.jsx';
import { buildChart, describeBar } from './chartModel.js';

const TICK = new Intl.NumberFormat('id-ID');
const yOf = (chart, price) => ((chart.axis.high - price) / (chart.axis.high - chart.axis.low)) * 100;

/** Range switch (FigCraft: 1 bln / 3 bln / 6 bln / 1 thn). Each is a real range of the contract; the chosen one is marked in words (aria-pressed) and by weight, not by colour alone. */
function RangeSwitch({ range }) {
  return (
    <div role="group" aria-label="Rentang grafik" className="inline-flex rounded-pill bg-disabled">
      {range.options.map((option) => {
        const active = option.id === range.id;
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={active}
            onClick={() => range.onChange(option.id)}
            className={cx('mo-tint focus-ring min-h-11 min-w-12 whitespace-nowrap rounded-pill px-3 text-label sm:min-w-14 sm:px-4', active ? 'bg-panel font-bold text-ink shadow-card' : 'text-ink-2 hover:text-ink')}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/** The same bars as a table: a real table, in a scroll region that can be reached with the keyboard. A day without a price says so; nothing is filled in. */
function BarsTable({ symbol, bars, id }) {
  const price = (value) => (value === null ? <Missing /> : <MoneyText value={value} symbol={false} />);
  return (
    <div role="region" id={id} aria-label={`Tabel harga harian ${symbol}, dapat digeser`} tabIndex={0} className="mo-enter focus-ring mt-4 max-h-80 overflow-auto rounded-sm">
      <table className="w-full min-w-[640px] border-collapse whitespace-nowrap text-label">
        <caption className="sr-only">Harga harian {symbol}: dibuka, tertinggi, terendah, ditutup, volume dan status sesi, dari yang paling lama</caption>
        <thead className="sticky top-0 bg-bg text-ink-2">
          <tr>
            <th scope="col" className="px-3 py-2 text-left font-normal">Tanggal</th>
            <th scope="col" className="px-3 py-2 text-right font-normal">Dibuka</th>
            <th scope="col" className="px-3 py-2 text-right font-normal">Tertinggi</th>
            <th scope="col" className="px-3 py-2 text-right font-normal">Terendah</th>
            <th scope="col" className="px-3 py-2 text-right font-normal">Ditutup</th>
            <th scope="col" className="px-3 py-2 text-right font-normal">Volume</th>
            <th scope="col" className="px-3 py-2 text-left font-normal">Status</th>
          </tr>
        </thead>
        <tbody>
          {bars.map((bar) => (
            <tr key={bar.sessionDate} className="border-b border-line last:border-b-0">
              <th scope="row" className="px-3 py-2 text-left font-normal text-ink">{formatBusinessDate(bar.sessionDate)}</th>
              <td className="px-3 py-2 text-right">{price(bar.open)}</td>
              <td className="px-3 py-2 text-right">{price(bar.high)}</td>
              <td className="px-3 py-2 text-right">{price(bar.low)}</td>
              <td className="px-3 py-2 text-right">{price(bar.close)}</td>
              <td className="px-3 py-2 text-right">{NUMBER.format(bar.volume)}</td>
              <td className="px-3 py-2 text-left text-ink-2">{bar.close === null ? 'Belum ada harga' : bar.isFinal ? 'Final' : 'Berjalan'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * The picture itself: candles over a volume strip, the price axis, the dates, the last price line, and a readout of one session. It can be read by pointer (hover) and
 * by keyboard (the plot takes focus; Left and Right move between sessions, Home and End go to the first and the last, Escape clears). Drawn with SVG on a stretched viewBox
 * (so it resizes with its card) and HTML labels (so text never scales). The figures are all in text too (the summary, the readout, and the table under the toggle).
 */
function Plot({ symbol, chart, range }) {
  const [active, setActive] = useState({ index: null, keyboard: false });
  const summaryId = useId();
  const count = chart.candles.length;
  const move = (index, keyboard) => setActive({ index: Math.max(0, Math.min(count - 1, index)), keyboard });
  const current = active.index === null ? null : chart.rows[active.index];
  const lastIndex = count - 1;

  const onKeyDown = (event) => {
    const at = active.index ?? lastIndex + (event.key === 'ArrowRight' ? 1 : 0);
    if (event.key === 'ArrowLeft') move(active.index === null ? lastIndex : at - 1, true);
    else if (event.key === 'ArrowRight') move(active.index === null ? lastIndex : at + 1, true);
    else if (event.key === 'Home') move(0, true);
    else if (event.key === 'End') move(lastIndex, true);
    else if (event.key === 'Escape') setActive({ index: null, keyboard: false });
    else return;
    event.preventDefault();
  };
  const onPointerMove = (event) => {
    const box = event.currentTarget.getBoundingClientRect();
    if (box.width > 0) move(Math.floor(((event.clientX - box.left) / box.width) * count), false);
  };

  return (
    <figure className="m-0 mt-6">
      <p id={summaryId} className="sr-only">{chart.text}</p>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3">
        <div
          role="group"
          tabIndex={0}
          aria-label={`Grafik harga ${symbol}, rentang ${range.long}. Gunakan tombol panah kiri dan kanan untuk membaca tiap sesi.`}
          aria-describedby={summaryId}
          onKeyDown={onKeyDown}
          onPointerMove={onPointerMove}
          onPointerLeave={() => setActive((previous) => (previous.keyboard ? previous : { index: null, keyboard: false }))}
          onBlur={() => setActive({ index: null, keyboard: false })}
          className="focus-ring relative h-[260px] rounded-sm"
        >
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 size-full overflow-visible">
            {chart.axis.ticks.map((tick) => (
              <line key={tick} x1="0" x2="100" y1={yOf(chart, tick)} y2={yOf(chart, tick)} stroke="var(--color-line)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
            ))}
            {chart.lastY !== null ? <line x1="0" x2="100" y1={chart.lastY} y2={chart.lastY} stroke="var(--color-gain)" strokeWidth="1" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" /> : null}
            {active.index !== null ? <line x1={chart.candles[active.index].x} x2={chart.candles[active.index].x} y1="0" y2="100" stroke="var(--color-ink-3)" strokeWidth="1" vectorEffect="non-scaling-stroke" /> : null}
            {chart.candles.map((candle) => {
              const color = candle.up ? 'var(--color-gain)' : 'var(--color-loss)';
              const top = Math.min(candle.open, candle.close);
              const height = Math.max(Math.abs(candle.open - candle.close), 0.6);
              return (
                <g key={candle.date}>
                  <line x1={candle.x} x2={candle.x} y1={candle.high} y2={candle.low} stroke={color} strokeWidth="1.5" vectorEffect="non-scaling-stroke" strokeDasharray={candle.inProgress ? '3 2' : undefined} />
                  <rect x={candle.x - candle.width / 2} y={top} width={candle.width} height={height} fill={candle.up ? 'var(--color-panel)' : color} stroke={color} strokeWidth="1.5" vectorEffect="non-scaling-stroke" strokeDasharray={candle.inProgress ? '3 2' : undefined} />
                </g>
              );
            })}
          </svg>
        </div>
        <div aria-hidden="true" className="relative h-[260px] w-16 text-label text-ink-2">
          {chart.axis.ticks.map((tick) => (
            <span key={tick} className="absolute right-0 -translate-y-1/2" style={{ top: `${yOf(chart, tick)}%` }}>{TICK.format(tick)}</span>
          ))}
          {chart.lastY !== null ? (
            <span className="absolute right-0 -translate-y-1/2 rounded-sm bg-gain px-2 py-0.5 text-caption font-bold text-panel" style={{ top: `${chart.lastY}%` }}>{TICK.format(Number(chart.lastPrice))}</span>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3">
        <div aria-hidden="true" className="relative mt-3 h-[64px]">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
            {chart.volumes.map((volume) => (
              <rect
                key={volume.date}
                x={volume.x - volume.width / 2}
                y={100 - volume.height}
                width={volume.width}
                height={volume.height}
                fill={volume.up ? 'var(--color-gain-soft)' : 'var(--color-loss-soft)'}
                stroke={volume.up ? 'var(--color-gain)' : 'var(--color-loss)'}
                strokeWidth="1"
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </svg>
        </div>
        <div className="w-16" aria-hidden="true" />
      </div>
      <div aria-hidden="true" className="relative mt-2 h-5 text-label text-ink-2" style={{ marginRight: 'calc(4rem + 0.75rem)' }}>
        {chart.xLabels.map((label) => (
          <span
            key={label.index}
            className={cx('absolute top-0 whitespace-nowrap', label.index !== 0 && label.index !== count - 1 && 'hidden sm:block', label.index === 0 ? 'translate-x-0' : label.index === count - 1 ? '-translate-x-full' : '-translate-x-1/2')}
            style={{ left: `${label.index === 0 ? 0 : label.index === count - 1 ? 100 : label.x}%` }}
          >
            {label.text}
          </span>
        ))}
      </div>
      <p aria-live={active.keyboard ? 'polite' : 'off'} className="mt-3 min-h-10 text-label text-ink-2">
        {current ? describeBar(current) : 'Arahkan kursor ke grafik, atau fokuskan lalu gunakan tombol panah, untuk membaca satu sesi.'}
      </p>
      <figcaption className="sr-only">Harga {symbol}, {chart.summary.sessions} sesi harian, rentang {range.long}</figcaption>
    </figure>
  );
}

/**
 * "Grafik harga harian" card (FigCraft "Detail saham"): the range switch, a candlestick chart over a volume strip, the price axis on the right, the dates below, and four
 * figures. A candle is hollow and green when the price rose in the session and filled and red when it fell (the legend says so in words); a candle of a session that is still
 * running has a dashed outline. The dashed line across is the last price of the QUOTE (its own time is on the price card), not a price of any bar. The volume strip
 * has no unit: the contract does not say which. Drawn with SVG, no library (Recharts is not in the project: a decision recorded in docs/backend-dependencies.md MKT-18).
 *
 * It draws the state of the read it is given: loading (the box keeps its height; nothing of another range or instrument), failed (a safe sentence and its own retry),
 * empty ("no history", never a flat line), or the chart. The chart is drawn at once in its final form: a series is never drawn in or morphed between ranges (motion guide O07). The same bars are also a table under a real toggle. Nothing is generated.
 *
 * @param {object} props
 * @param {string} props.symbol
 * @param {{ status: 'loading' | 'error' | 'unavailable' | 'empty' | 'ready', data?: object[], error?: any, retry?: () => void, retrying?: boolean }} props.section the daily bars, oldest first
 * @param {string | null} props.lastPrice last price of the quote of the SAME instrument
 * @param {{ id: string, long: string, options: { id: string, label: string }[], onChange: (id: string) => void }} props.range
 */
export function StockChartPanel({ symbol, section, lastPrice, range }) {
  const [tableShown, setTableShown] = useState(false);
  const tableId = useId();
  const bars = section.status === 'ready' ? section.data : null;
  const chart = useMemo(() => (bars ? buildChart(bars, { lastPrice }) : null), [bars, lastPrice]);
  const empty = section.status === 'empty' || (section.status === 'ready' && chart === null);

  return (
    <Card labelledBy="grafik-title" className="flex flex-col">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <h2 id="grafik-title" className="text-section text-ink">Grafik harga harian</h2>
          <p className="mt-1 text-label text-ink-2">
            Lilin terbuka = naik, lilin penuh = turun
            {lastPrice !== null && chart ? '. Garis putus-putus = harga terakhir' : ''}
            {chart?.summary.inProgress ? '. Sesi terakhir masih berjalan (garis putus-putus pada lilin)' : ''}
          </p>
        </div>
        <RangeSwitch range={range} />
      </div>

      {section.status === 'loading' ? <LoadingState embedded label="Memuat grafik…" shape="chart" className="mt-6 h-[260px]" /> : null}
      {section.status === 'error' ? (
        <ErrorState embedded className="mt-6 min-h-[260px] justify-center" title="Grafik tidak dapat dimuat" message={describeSectionError(section.error)} requestId={section.error?.requestId ?? null} onRetry={section.retry} retrying={section.retrying === true} />
      ) : null}
      {section.status === 'unavailable' ? (
        <ErrorState embedded className="mt-6 min-h-[260px] justify-center" title="Rentang ini belum dapat ditampilkan" message="Tanggal acuan dari server belum diterima, jadi rentang ini belum dapat dihitung. Coba lagi, atau pilih 1 bln." onRetry={section.retry} retrying={section.retrying === true} />
      ) : null}
      {empty ? (
        <EmptyState embedded className="mt-6 min-h-[260px] justify-center" title="Riwayat harga harian belum tersedia." description={`Belum ada sesi dengan harga pada rentang ${range.long}.`} />
      ) : null}

      {chart ? (
        <>
          <Plot key={`${range.id}:${chart.summary.from}:${chart.summary.to}`} symbol={symbol} chart={chart} range={range} />
          <button
            type="button"
            aria-expanded={tableShown}
            aria-controls={tableId}
            onClick={() => setTableShown((shown) => !shown)}
            className="focus-ring mt-3 inline-flex min-h-11 w-fit items-center gap-2 rounded-sm text-label font-bold text-ink underline"
          >
            {tableShown ? 'Sembunyikan tabel data' : 'Tampilkan tabel data'}
            <span className="mo-chevron"><Icon name="chevron-down" size={16} /></span>
          </button>
          {tableShown ? <BarsTable symbol={symbol} bars={bars} id={tableId} /> : null}

          <hr className="my-5 border-line" />
          <dl className="grid grid-cols-1 gap-x-4 gap-y-4 text-label min-[480px]:grid-cols-2 min-[1400px]:grid-cols-[1.3fr_1fr_1fr_1fr]">
            <div>
              <dt className="text-ink-2">Perubahan {range.long}</dt>
              <dd className="mt-1 text-sub">
                {chart.summary.change ? <PriceChange last={chart.rows.at(-1).close} previous={chart.rows[0].open} withAmount wrap /> : <span className="text-ink-2">Belum tersedia</span>}
              </dd>
            </div>
            <div><dt className="text-ink-2">Tertinggi {range.long}</dt><dd className="mt-1 text-sub font-bold text-ink"><MoneyText value={chart.summary.highest} symbol={false} className="font-bold" /></dd></div>
            <div><dt className="text-ink-2">Terendah {range.long}</dt><dd className="mt-1 text-sub font-bold text-ink"><MoneyText value={chart.summary.lowest} symbol={false} className="font-bold" /></dd></div>
            <div><dt className="text-ink-2">Rata-rata volume per sesi</dt><dd className="mt-1 text-sub text-ink">{NUMBER.format(chart.summary.averageVolume)}</dd></div>
          </dl>
        </>
      ) : null}
    </Card>
  );
}
