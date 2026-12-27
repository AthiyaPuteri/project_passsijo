import { ErrorState, LoadingState, Reveal } from '../../components/index.js';
import { useLanguage, useT } from '../../i18n/index.js';
import { ProfileLink } from '../profile/ProfileLink.jsx';
import { describeReadError, formatCount } from '../profile/profileModel.js';
import { COMMUNITY_MESSAGES } from './messages.js';
import { CARD } from './writingParts.jsx';

/** "Riset yang sering dirujuk" (FigCraft "Komunitas"): the research that posts link to most. Nothing is drawn while no post cites any. @param {{ read: ReturnType<typeof import('../../hooks/useReadResource.js').useReadResource> }} props */
export function CitedResearch({ read }) {
  const t = useT(COMMUNITY_MESSAGES);
  const language = useLanguage();
  if (read.data?.items.length === 0) return null;
  return (
    <section aria-labelledby="dirujuk-title" className={CARD}>
      <h2 id="dirujuk-title" className="text-section text-ink">{t('cited.title')}</h2>
      <Reveal status={read.data ? 'ready' : read.error ? 'error' : 'loading'}>
      {read.data ? (
        <ul className="mt-4 flex flex-col gap-3">
          {read.data.items.map((item) => (
            <li key={item.documentId}>
              <ProfileLink to={`/app/research/${item.documentId}`} className="mo-link focus-ring flex min-h-11 items-center rounded-sm text-body font-bold text-ink"><span className="mo-link-text min-w-0 [overflow-wrap:anywhere]">{item.title}</span></ProfileLink>
              <p className="text-caption text-ink-2">{t('cited.count', { count: formatCount(item.citations, language), days: read.data.days })}</p>
            </li>
          ))}
        </ul>
      ) : read.error ? (
        <ErrorState embedded className="mt-4" title={t('cited.error')} message={describeReadError(read.error, language)} requestId={read.error.requestId ?? null} onRetry={read.refresh} retrying={read.isLoading} />
      ) : (
        <LoadingState embedded label={t('cited.loading')} shape="text" rows={3} className="mt-4" />
      )}
      </Reveal>
    </section>
  );
}
