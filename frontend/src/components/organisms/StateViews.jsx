import { cx } from '../../utils/cx.js';
import { Button } from '../atoms/Button.jsx';
import { Icon } from '../atoms/Icon.jsx';
import { Timestamp } from '../atoms/Timestamp.jsx';
import { Skeleton } from '../molecules/Skeleton.jsx';

/**
 * The reusable screen states of FE guide §10.1: loading, error with retry, empty, stale and unavailable.
 * They are presentational only: they never call an API. A retry is a callback the caller provides.
 * Colours and sizes come from the design tokens; nothing here knows what data it stands in for.
 */

const PANEL = 'rounded-card bg-panel p-6 shadow-card md:p-8';

/**
 * Loading: a readable label (announced politely to assistive technology) over placeholder bars in the places of the content. The label stays for as long as the read takes; the light over the bars does not.
 * @param {object} props
 * @param {string} [props.label='Memuat…']
 * @param {boolean} [props.embedded=false] inside a card that already has its own panel: no panel of its own (Batch 9c)
 * @param {'table' | 'facts' | 'text' | 'figure' | 'chart'} [props.shape='facts'] what the finished content looks like (see Skeleton)
 * @param {number} [props.rows]
 * @param {number} [props.columns]
 * @param {string} [props.className]
 */
export function LoadingState({ label = 'Memuat…', embedded = false, shape, rows, columns, className }) {
  return (
    <div className={cx(!embedded && PANEL, !embedded && 'min-h-40', 'flex flex-col gap-4 text-ink-2', className)}>
      <p role="status" className="text-label">{label}</p>
      <Skeleton shape={shape} rows={rows} columns={columns} className="flex-1" />
    </div>
  );
}

/**
 * Error without usable data: a safe message, an optional request reference, and a retry action.
 * The message is written by the caller (user-facing Indonesian text): raw error text is never shown here.
 * The retry button is rendered only when `onRetry` is given; it only calls that callback.
 *
 * @param {object} props
 * @param {string} [props.title='Data tidak dapat dimuat']
 * @param {string} [props.message='Terjadi kesalahan. Coba lagi sebentar lagi.']
 * @param {string | null} [props.requestId] reference to quote to support
 * @param {() => void} [props.onRetry]
 * @param {string} [props.retryLabel='Coba lagi']
 * @param {boolean} [props.retrying=false]
 * @param {boolean} [props.embedded=false] inside a card: no panel of its own, a level-3 heading (Batch 9c)
 * @param {string} [props.className]
 */
export function ErrorState({
  title = 'Data tidak dapat dimuat',
  message = 'Terjadi kesalahan. Coba lagi sebentar lagi.',
  requestId = null,
  onRetry,
  retryLabel = 'Coba lagi',
  retrying = false,
  embedded = false,
  className,
}) {
  const Heading = embedded ? 'h3' : 'h2';
  return (
    <div role="alert" className={cx(embedded ? 'flex flex-col items-start gap-3' : cx(PANEL, 'flex flex-col items-start gap-3'), className)}>
      <Heading className={embedded ? 'text-sub font-bold text-ink' : 'text-section text-ink'}>{title}</Heading>
      <p className="text-body text-ink-2">{message}</p>
      {requestId ? <p className="text-caption text-ink-3">Kode referensi: {requestId}</p> : null}
      {typeof onRetry === 'function' ? (
        <Button variant="secondary" onClick={onRetry} loading={retrying} loadingLabel="Memuat ulang…">
          {retryLabel}
        </Button>
      ) : null}
    </div>
  );
}

/**
 * Empty: the request succeeded and there is nothing to show (not the same as an error or "not loaded yet").
 * @param {object} props
 * @param {string} props.title e.g. "Belum ada order pada simulasi ini."
 * @param {string} [props.description]
 * @param {React.ReactNode} [props.action] an optional link or button supplied by the caller
 * @param {boolean} [props.embedded=false] inside a card: no panel of its own, a level-3 heading (Batch 9c)
 * @param {string} [props.className]
 */
export function EmptyState({ title, description, action, embedded = false, className }) {
  const Heading = embedded ? 'h3' : 'h2';
  return (
    <div className={cx(embedded ? 'flex flex-col items-start gap-2' : cx(PANEL, 'flex flex-col items-start gap-2'), className)}>
      <Heading className={embedded ? 'text-sub font-bold text-ink' : 'text-section text-ink'}>{title}</Heading>
      {description ? <p className="text-body text-ink-2">{description}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

/**
 * Stale: a refresh failed, so the data below is older but still valid for the same context. Say so, with its time.
 * @param {object} props
 * @param {string | null} [props.asOf] UTC instant of the data shown (ends in Z)
 * @param {string} [props.message='Pembaruan terakhir gagal. Data di bawah mungkin sudah tidak terbaru.']
 * @param {() => void} [props.onRefresh]
 * @param {boolean} [props.refreshing=false]
 * @param {string} [props.className]
 */
export function StaleNotice({
  asOf = null,
  message = 'Pembaruan terakhir gagal. Data di bawah mungkin sudah tidak terbaru.',
  onRefresh,
  refreshing = false,
  className,
}) {
  return (
    <div role="status" className={cx('flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md bg-warning-soft px-4 py-3 text-label text-warning', className)}>
      <Icon name="info" size={20} />
      <p className="min-w-0 flex-1">
        {message}
        {asOf ? (
          <>
            {' '}
            Data per <Timestamp value={asOf} />.
          </>
        ) : null}
      </p>
      {typeof onRefresh === 'function' ? (
        <Button variant="link" onClick={onRefresh} loading={refreshing} loadingLabel="Memuat ulang…">
          Muat ulang
        </Button>
      ) : null}
    </div>
  );
}

/**
 * Unavailable: the capability is paused or not offered right now. No fake success, and no action.
 * @param {object} props
 * @param {string} [props.title='Layanan belum tersedia']
 * @param {string} [props.message='Fitur ini sedang tidak tersedia. Coba lagi nanti.']
 * @param {string} [props.className]
 */
export function UnavailableState({ title = 'Layanan belum tersedia', message = 'Fitur ini sedang tidak tersedia. Coba lagi nanti.', className }) {
  return (
    <div role="status" className={cx(PANEL, 'flex flex-col items-start gap-2', className)}>
      <h2 className="text-section text-ink">{title}</h2>
      <p className="text-body text-ink-2">{message}</p>
    </div>
  );
}
