import { ErrorState, LoadingState } from '../../components/index.js';

/**
 * What a card of the Portofolio says while it has no data of its own (molecule, from the shared state views): a loading status, a safe failure with ITS retry, or that the contract has no source for it
 * ("unavailable", in words, never an empty card or a zero). The card keeps its heading, so the layout does not jump.
 *
 * @param {{ section: { status: 'loading' | 'error' | 'unavailable', errorMessage?: string, requestId?: string | null, retry?: () => void, retrying?: boolean }, loadingLabel: string, unavailableText: string, title: string, skeleton?: { shape: string, rows?: number, columns?: number } }} props (skeleton: the placeholder bars while loading, see Skeleton)
 */
export function CardState({ section, loadingLabel, unavailableText, title, skeleton }) {
  if (section.status === 'loading') return <LoadingState embedded label={loadingLabel} {...skeleton} className="mt-6 min-h-[160px]" />;
  if (section.status === 'error') return <ErrorState embedded className="mt-6 justify-center" title={title} message={section.errorMessage} requestId={section.requestId ?? null} onRetry={section.retry} retrying={section.retrying === true} />;
  return <p className="mt-4 text-body text-ink-2">{unavailableText}</p>;
}
