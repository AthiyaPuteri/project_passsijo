import { EmptyState, ErrorState, LoadingState, Reveal } from '../../components/index.js';
import { formatBusinessDate } from '../../utils/dates.js';
import { computeLevelChange } from '../../utils/priceChange.js';
import { cx } from '../../utils/cx.js';
import { DIRECTION_TONE_CLASS } from '../../components/atoms/direction.js';
import { describeSectionError } from '../dashboard/dashboardModel.js';

const INDEX_FORMAT = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const MINUS = '\u2212';
const WORDS = { up: 'naik', down: 'turun', flat: 'tetap' };

function Triangle({ direction }) {
  if (direction === 'flat') return <span aria-hidden="true">—</span>;
  const points = direction === 'up' ? '0,8 5,0 10,8' : '0,0 10,0 5,8';
  return <svg width="10" height="8" viewBox="0 0 10 8" aria-hidden="true" className="self-center"><polygon points={points} fill="currentColor" /></svg>;
}

function signed(number) {
  const text = INDEX_FORMAT.format(Math.abs(number));
  return number > 0 ? `+${text}` : number < 0 ? `${MINUS}${text}` : text;
}

/**
 * The index cards (FigCraft "Pasar": name and code, level, change and percent, and the date of the close with "data belum diperbarui" when the level is
 * older than the newest prices). It draws as many cards as the service lists (the contract gives the newest level of each index). A change is computed only from
 * two levels the contract gives (utils/priceChange.js); without them it says so. While the read is loading, failed or empty it says that, in one panel.
 *
 * @param {{ section: { status: 'loading' | 'error' | 'empty' | 'ready', data: { indices: { code: string, name: string, close: string | null, previousClose: string | null, sessionDate: string | null, isStale: boolean }[] } | null, error?: any, retry?: () => void, retrying?: boolean } }} props
 */
export function IndexSummaryCards({ section }) {
  return <Reveal status={section.status}><Cards section={section} /></Reveal>;
}

function Cards({ section }) {
  if (section.status !== 'ready') {
    return (
      <section aria-label="Indeks pasar simulasi" className="rounded-card bg-panel p-5 sm:px-8 sm:py-6">
        {section.status === 'loading' ? <LoadingState embedded label="Memuat indeks…" shape="text" rows={1} className="min-h-24" /> : null}
        {section.status === 'error' ? (
          <ErrorState embedded title="Indeks tidak dapat dimuat" message={describeSectionError(section.error)} requestId={section.error?.requestId ?? null} onRetry={section.retry} retrying={section.retrying === true} />
        ) : null}
        {section.status === 'empty' ? <EmptyState embedded title="Belum ada indeks untuk ditampilkan." /> : null}
      </section>
    );
  }
  const { indices } = section.data;
  return (
    <section aria-label="Indeks pasar simulasi">
      <ul className="grid gap-6 md:grid-cols-3">
        {indices.map((index) => {
          const change = computeLevelChange(index.close, index.previousClose);
          const date = index.sessionDate ? formatBusinessDate(index.sessionDate) : null;
          return (
            <li key={index.code} className="min-w-0 rounded-card bg-panel p-5 sm:px-8 sm:py-6">
              <h2 className="text-body font-normal text-ink-2">{index.name} ({index.code})</h2>
              {index.close === null ? (
                <p className="mt-2 text-body text-ink-2">Level belum tersedia.</p>
              ) : (
                <p className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="text-section font-bold text-ink">{INDEX_FORMAT.format(Number(index.close))}</span>
                  {change ? (
                    <span className={cx('inline-flex items-baseline gap-1 text-label font-bold', DIRECTION_TONE_CLASS[change.direction])}>
                      <Triangle direction={change.direction} />
                      <span className="sr-only">{WORDS[change.direction]} </span>
                      {signed(change.change)} ({change.percent})
                    </span>
                  ) : (
                    <span className="text-label text-ink-2">Perubahan belum tersedia</span>
                  )}
                </p>
              )}
              {date ? <p className={cx('mt-2 text-label', index.isStale ? 'text-warning' : 'text-ink-2')}>Penutupan {date}{index.isStale ? ', data belum diperbarui' : ''}</p> : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
