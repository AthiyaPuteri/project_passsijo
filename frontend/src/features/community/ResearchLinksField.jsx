import { useId } from 'react';
import { Button, IconButton } from '../../components/index.js';
import { useLanguage, useT } from '../../i18n/index.js';
import { cx } from '../../utils/cx.js';
import { MAX_RESEARCH_LINKS } from '../../utils/postContract.js';
import { RELATIONSHIPS } from '../../utils/profileContract.js';
import { researchWord } from '../profile/profileModel.js';
import { COMMUNITY_MESSAGES } from './messages.js';
import { useCitableResearch } from './useCitableResearch.js';

const SELECT = 'mo-tint focus-ring min-h-11 min-w-0 max-w-full rounded-pill border border-line bg-panel px-4 text-label text-ink hover:border-ink-3 disabled:text-ink-3';

/** The research a post cites (at most 3), and what the post does with each: it supports, discusses or disputes it. @param {{ draft: ReturnType<import('./useDraft.js').useDraft> }} props */
export function ResearchLinksField({ draft }) {
  const t = useT(COMMUNITY_MESSAGES);
  const language = useLanguage();
  const research = useCitableResearch();
  const messageId = useId();
  const links = draft.input.researchLinks;
  const set = (next) => draft.change('researchLinks', next);
  const free = research.list.filter((item) => !links.some((link) => link.documentId === item.documentId));
  const error = draft.problems.researchLinks;
  return (
    <fieldset aria-describedby={messageId}>
      <legend className="text-label text-ink">{t('cite.title')}</legend>
      <ul className="flex flex-col">
        {links.map((link) => (
          <li key={link.documentId} className="mt-2 flex min-w-0 flex-wrap items-center gap-2">
            <select aria-label={t('cite.how', { title: link.title })} value={link.relationship} onChange={(event) => set(links.map((item) => (item === link ? { ...item, relationship: event.target.value } : item)))} className={SELECT}>
              {RELATIONSHIPS.map((value) => <option key={value} value={value}>{researchWord(value, language)}</option>)}
            </select>
            <span className="min-w-40 flex-1 break-words text-label text-ink">{link.title}</span>
            <IconButton icon="close" size={20} label={t('cite.remove', { title: link.title })} onClick={() => set(links.filter((item) => item !== link))} />
          </li>
        ))}
      </ul>
      {research.failed ? (
        <p className="mt-1 flex flex-wrap items-center gap-x-3 text-label text-ink-2">
          {t('cite.failed')}
          <Button variant="link" onClick={research.retry} loading={research.retrying} loadingLabel={t('reloading')}>{t('cite.retry')}</Button>
        </p>
      ) : links.length < MAX_RESEARCH_LINKS ? (
        <select
          name="researchLinks"
          aria-label={t('cite.add')}
          value=""
          disabled={free.length === 0}
          onChange={(event) => set([...links, { ...free.find((item) => String(item.documentId) === event.target.value), relationship: 'DISCUSSES' }])}
          className={cx(SELECT, 'mt-2 w-full')}
        >
          <option value="">{t('cite.add')}</option>
          {free.map((item) => <option key={item.documentId} value={item.documentId}>{item.title}</option>)}
        </select>
      ) : null}
      {error ? <p id={messageId} role="alert" className="mt-1 text-label text-loss">{error}</p> : <p id={messageId} className="mt-1 text-caption text-ink-2">{t('cite.hint', { max: MAX_RESEARCH_LINKS })}</p>}
    </fieldset>
  );
}
