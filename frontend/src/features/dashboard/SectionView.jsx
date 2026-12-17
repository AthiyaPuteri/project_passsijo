import { EmptyState, ErrorState, LoadingState, Reveal, StaleNotice } from '../../components/index.js';
import { describeSectionError } from './dashboardModel.js';

// Why a card has no data to show although nothing failed: there is no account, or the account has no run to read.
const EMPTY_REASONS = { noAccount: 'Belum ada akun simulasi.', noRun: 'Belum ada run simulasi aktif.' };

/**
 * The body of a card for the state of its read (Batch 9b), so every card says the same things the same way:
 *
 *   loading   "Memuat…" (the card keeps its title; nothing of an earlier session is shown)
 *   error     a safe sentence and one "Coba lagi" (the server's own text is never shown); the other cards are not affected
 *   empty     the card's own empty state, never a row of zeros
 *   ready     the content; when a refresh failed after data was shown, "stale" says so
 *
 * @param {object} props
 * @param {{ status: string, data: any, stale: boolean, error: any, retry: () => void }} props.section
 * @param {string} props.loadingLabel
 * @param {string} [props.placeholderClass] minimum height of the LOADING body, about the height of the finished card
 * @param {{ shape: string, rows?: number, columns?: number }} [props.skeleton] the placeholder bars of the LOADING body: what the finished card looks like (see Skeleton)
 * @param {string} props.emptyTitle
 * @param {string} [props.emptyDescription]
 * @param {(data: any) => React.ReactNode} props.children
 */
export function SectionView(props) {
  return (
    <Reveal status={props.section.status} className="flex flex-1 flex-col">
      <SectionBody {...props} />
    </Reveal>
  );
}

function SectionBody({ section, loadingLabel, emptyTitle, emptyDescription, placeholderClass = 'min-h-32', skeleton, children }) {
  const place = 'mt-6 min-h-32';
  // Only the loading body holds the height of the finished card, so the page does not jump when the data arrives; an error or an empty body is as tall as its words.
  if (section.status === 'loading') return <LoadingState embedded label={loadingLabel} {...skeleton} className={`mt-6 ${placeholderClass}`} />;
  if (section.status === 'error') {
    return (
      <ErrorState
        embedded
        className={`${place} justify-center`}
        title="Data tidak dapat dimuat"
        message={describeSectionError(section.error)}
        requestId={section.error?.requestId ?? null}
        onRetry={section.retry}
        retrying={section.retrying === true}
      />
    );
  }
  if (section.status === 'empty') {
    const own = EMPTY_REASONS[section.reason];
    return <EmptyState embedded className={`${place} justify-center`} title={own ?? emptyTitle} description={own ? undefined : emptyDescription} />;
  }
  return (
    <>
      {section.stale ? <StaleNotice className="mt-4" onRefresh={section.retry} /> : null}
      {children(section.data)}
    </>
  );
}
