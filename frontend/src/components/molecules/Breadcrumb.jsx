import { useT } from '../../i18n/index.js';
import { COMPONENT_MESSAGES } from '../messages.js';

/**
 * The way back above a detail page: the link to the list, and the name of the page itself.
 *
 * @param {{ children: React.ReactNode, current: React.ReactNode }} props `children` is the feature's own link
 */
export function Breadcrumb({ children, current }) {
  const t = useT(COMPONENT_MESSAGES);
  return (
    <nav aria-label={t('breadcrumb')} className="-my-3 text-label text-ink-2">
      <ol className="flex flex-wrap items-center gap-x-2">
        <li className="[&_a]:min-w-11 [&_a]:font-normal">{children}</li>
        <li aria-hidden="true">/</li>
        <li aria-current="page" className="min-w-0 text-ink [overflow-wrap:anywhere]">{current}</li>
      </ol>
    </nav>
  );
}
