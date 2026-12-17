import { useContext } from 'react';
import { cx } from '../../utils/cx.js';
import { DashboardLinkContext } from './dashboardLinks.js';

/** Text link of a dashboard card (FigCraft "Button" link style: bold, underlined, 44px touch height). */
export const LINK_CLASS = 'focus-ring inline-flex min-h-11 items-center rounded-sm px-1 text-label font-bold text-ink underline';
/** Primary pill that is a link (same look as Button variant "primary"). Its words go in a `mo-face`, which answers a press. */
export const PILL_LINK_CLASS = 'mo-control mo-tint focus-ring inline-flex min-h-11 w-full items-center justify-center rounded-pill bg-action px-5 text-body font-bold text-ink hover:bg-action-hover';

/**
 * @param {object} props
 * @param {string} props.to internal path
 * @param {string} [props.className]
 * @param {React.ReactNode} props.children
 */
export function DashboardLink({ to, className = LINK_CLASS, children, ...rest }) {
  const renderLink = useContext(DashboardLinkContext);
  if (renderLink) return renderLink({ to, className: cx(className), children, ...rest });
  return (
    <a href={to} className={cx(className)} {...rest}>
      {children}
    </a>
  );
}
