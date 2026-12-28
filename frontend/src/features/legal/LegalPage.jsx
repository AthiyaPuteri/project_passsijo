import { ErrorState, InlineNotice, LoadingState, Reveal } from '../../components/index.js';
import { useLanguage, useT } from '../../i18n/index.js';
import { describeSectionError } from '../dashboard/dashboardModel.js';
import { LEGAL_MESSAGES } from './messages.js';

const OTHER = Object.freeze({ terms: '/privacy', privacy: '/terms' });

/** A plain link, for when no router link is given (tests, a page drawn on its own). */
function PlainLink({ to, className, children }) {
  return <a href={to} className={className}>{children}</a>;
}

/**
 * /terms and /privacy (organism): the approved document of the server, or the plain statement that the official text is not published yet. A draft (the demo) says so first. It records nothing: an acceptance is given in the onboarding only.
 *
 * @param {object} props
 * @param {'terms' | 'privacy'} props.name
 * @param {ReturnType<typeof import('./useLegalText.js').useLegalText>} props.legal
 * @param {(props: { to: string, className?: string, children: React.ReactNode }) => React.ReactNode} [props.Link] the router's link, from the route
 */
export function LegalPage({ name, legal, Link = PlainLink }) {
  const t = useT(LEGAL_MESSAGES);
  const language = useLanguage();
  const { content, status } = legal;
  return (
    <article className="mx-auto flex w-full max-w-[760px] flex-col gap-6">
      <div>
        <h1 className="text-page font-bold text-ink">{content?.title ?? t(`${name}.title`)}</h1>
        {status === 'ready' && content === null ? <p className="mt-1 text-body text-ink-2">{t('pending')}</p> : null}
        {content && !content.draft ? <p className="mt-1 text-body text-ink-2">{content.intro}</p> : null}
      </div>
      <Reveal status={status === 'loading' ? 'loading' : 'ready'}>
        {status === 'loading' ? <LoadingState label={t('loading')} shape="text" rows={8} /> : null}
        {status === 'error' ? <ErrorState title={t('error')} message={describeSectionError(legal.error, language)} onRetry={legal.refresh} retrying={legal.retrying} /> : null}
        {content ? (
          <div className="flex flex-col gap-6 rounded-card border border-line bg-panel p-6 sm:p-10">
            {content.draft ? <InlineNotice tone="info">{content.intro}</InlineNotice> : null}
            <ol className="flex flex-col gap-6">
              {content.sections.map((section, index) => (
                <li key={section.title}>
                  <h2 className="text-sub font-bold text-ink">{`${index + 1}. ${section.title}`}</h2>
                  <p className="mt-1 text-body text-ink-2">{section.text}</p>
                </li>
              ))}
            </ol>
          </div>
        ) : null}
      </Reveal>
      <p>
        <Link to={OTHER[name]} className="mo-ulink focus-ring inline-flex min-h-11 items-center rounded-sm text-body text-ink underline">{t(`${name}.other`)}</Link>
      </p>
    </article>
  );
}
