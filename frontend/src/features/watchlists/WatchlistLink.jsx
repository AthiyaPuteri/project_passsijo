import { useContext } from 'react';
import { cx } from '../../utils/cx.js';
import { WatchlistLinkContext } from './watchlistLinks.js';

export const LINK_CLASS = 'focus-ring inline-flex min-h-11 items-center rounded-sm px-1 text-label font-bold text-ink underline';

/** @param {{ to: string, className?: string, children: React.ReactNode }} props */
export function WatchlistLink({ to, className = LINK_CLASS, children, ...rest }) {
  const renderLink = useContext(WatchlistLinkContext);
  if (renderLink) return renderLink({ to, className: cx(className), children, ...rest });
  return (
    <a href={to} className={cx(className)} {...rest}>
      {children}
    </a>
  );
}
