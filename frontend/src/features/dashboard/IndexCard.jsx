import { Icon, StaleNotice } from '../../components/index.js';
import { formatBusinessDate } from '../../utils/dates.js';
import { cx } from '../../utils/cx.js';
import { formatIndexChange, formatIndexValue } from './dashboardFormat.js';
import { Missing } from './Missing.jsx';
import { Panel } from './Panel.jsx';
import { SectionView } from './SectionView.jsx';

const RANGES = ['1 bln', '3 bln', '6 bln', '1 thn'];
const HISTORY_NOTE_ID = 'indeks-riwayat-note';
const BREADTH = ['Naik', 'Turun', 'Tetap', 'Volume', 'Nilai transaksi', 'Frekuensi'];

function Triangle({ direction }) {
  if (direction === 'flat') return <span aria-hidden="true">—</span>;
  const points = direction === 'up' ? '0,8 5,0 10,8' : '0,0 10,0 5,8';
  return (
    <svg width="10" height="8" viewBox="0 0 10 8" aria-hidden="true" className="self-center"><polygon points={points} fill="currentColor" /></svg>
  );
}

/**
 * Range switch (FigCraft: 1 bln / 3 bln / 6 bln / 1 thn). The contract has no index history, so there is no range to choose: all four are
 * drawn muted and disabled, none looks or claims to be selected, and the group points to the sentence that says why.
 */
function RangeSwitch() {
  return (
    <div role="group" aria-label="Rentang grafik" aria-describedby={HISTORY_NOTE_ID} className="inline-flex rounded-pill bg-bg">
      {RANGES.map((range) => (
        <button
          key={range}
          type="button"
          disabled
          title="Riwayat indeks belum tersedia"
          className="focus-ring min-h-11 min-w-14 cursor-not-allowed rounded-pill px-4 text-label text-ink-3"
        >
          {range}
        </button>
      ))}
    </div>
  );
}

function Content({ index }) {
  const direction = index.change === null || index.change === 0 ? 'flat' : index.change > 0 ? 'up' : 'down';
  const tone = { up: 'text-gain', down: 'text-loss', flat: 'text-ink' }[direction];
  const closeDate = index.sessionDate ? formatBusinessDate(index.sessionDate) : null;
  return (
    <>
      {index.close === null ? (
        <p className="mt-7 text-body text-ink-2">Level indeks belum tersedia.</p>
      ) : (
        <div className="mt-7 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
          <p className="flex flex-wrap items-baseline gap-x-3">
            <span className="text-page font-bold text-ink">{formatIndexValue(index.close)}</span>
            {index.change === null ? (
              <span className="text-sub text-ink-2">Perubahan belum tersedia</span>
            ) : (
              <span className={cx('inline-flex items-baseline gap-1 text-sub font-bold', tone)}>
                <Triangle direction={direction} />
                <span className="sr-only">{{ up: 'naik', down: 'turun', flat: 'tetap' }[direction]} </span>
                {formatIndexChange(index.change)} ({formatIndexChange(index.percent, { percent: true })})
              </span>
            )}
          </p>
          {closeDate ? <p className="text-label text-ink-2">Penutupan {closeDate}</p> : null}
        </div>
      )}

      {index.isStale ? (
        <StaleNotice
          className="mt-6 py-4"
          message={`Data indeks terakhir per ${closeDate ?? 'penutupan terakhir'}. Angka ini bisa berbeda dengan kondisi simulasi hari ini.`}
        />
      ) : null}

      <p className="mt-6 text-label text-ink-2">Penutupan harian</p>
      <div id={HISTORY_NOTE_ID} role="status" className="mt-2 flex h-[200px] flex-col items-center justify-center gap-2 rounded-md border border-dashed border-line bg-bg px-6 text-center sm:h-[254px]">
        <Icon name="info" size={24} className="text-ink-3" />
        <p className="text-sub font-bold text-ink">Riwayat harian indeks belum tersedia</p>
        <p className="max-w-md text-label text-ink-2">Layanan belum menyediakan data penutupan harian indeks, jadi grafik belum dapat ditampilkan.</p>
      </div>

      <hr className="my-5 border-line" />
      <dl className="grid grid-cols-3 gap-x-3 gap-y-4 text-label sm:grid-cols-6">
        {BREADTH.map((label) => (
          <div key={label}>
            <dt className="text-ink-2">{label}</dt>
            <dd className="mt-1 text-sub font-bold text-ink"><Missing /></dd>
          </div>
        ))}
      </dl>
      <p className="mt-5 text-label text-ink-2">Jumlah saham naik, turun, dan tetap, serta volume, nilai transaksi, dan frekuensi belum tersedia dari layanan.</p>
    </>
  );
}

/**
 * "Indeks komposit simulasi" card (FigCraft Beranda, right column), from GET /market/indices: the newest level of the index, its change
 * from the previous close, and whether the level is older than the newest stock prices (the contract's isStale).
 *
 * Not available from the contract (docs/backend-dependencies.md DASH-06, DASH-07), so said so and not drawn or estimated: the daily
 * history (the chart area keeps its place), and how many shares rose, fell or stayed, the volume, the value and the frequency.
 *
 * @param {{ section: object }} props the state of the indices read; `section.data` is built by dashboardModel.buildIndex
 */
export function IndexCard({ section }) {
  const title = section.data?.title ?? 'Indeks komposit simulasi';
  return (
    <Panel labelledBy="indeks-title" busy={section.status === 'loading'}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <h2 id="indeks-title" className="text-section text-ink">{title}</h2>
          {section.data ? <p className="mt-1 text-label text-ink-3">{section.data.code}{section.data.isComposite ? ', pengganti IHSG di pasar simulasi BIONS' : ', indeks pasar simulasi BIONS'}</p> : null}
        </div>
        <RangeSwitch />
      </div>
      <SectionView section={section} loadingLabel="Memuat indeks…" emptyTitle="Indeks belum tersedia." placeholderClass="min-h-[560px]" skeleton={{ shape: 'chart' }}>
        {(index) => <Content index={index} />}
      </SectionView>
    </Panel>
  );
}
