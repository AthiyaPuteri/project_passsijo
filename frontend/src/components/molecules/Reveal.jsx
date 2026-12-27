import { useLayoutEffect, useRef } from 'react';
import { cx } from '../../utils/cx.js';

/** The light over a placeholder starts after 160 ms (motion.css): an answer that comes sooner is drawn without an entrance. */
const PLACEHOLDER_SEEN_MS = 160;

/** Bars that just left, once more over the answer, so they fade into it instead of vanishing. Only drawn: they take no press, and are gone with their fade (at once when nothing moves). */
function fadeOut(bars, region) {
  const ghost = document.createElement('div');
  ghost.className = 'mo-ghost';
  ghost.setAttribute('aria-hidden', 'true');
  ghost.style.top = `${bars.top}px`;
  ghost.style.left = `${bars.left}px`;
  ghost.style.width = `${bars.width}px`;
  ghost.append(bars.node);
  region.append(ghost);
  Promise.allSettled((ghost.getAnimations?.() ?? []).map((animation) => animation.finished)).then(() => ghost.remove());
}

/**
 * The region of one read. It stays mounted while the read goes from loading to its answer, and lets the placeholder bars fade into the first answer once, as ONE group (motion guide O03, O13, P02-P04). A refresh or a poll never
 * replays it, because `status` stays 'ready'; an error and a result that was already there are drawn without movement. It delays nothing: the content is in the page at once.
 *
 * @param {object} props
 * @param {string} props.status the state of the read; only 'loading' followed by 'ready' or 'empty' moves
 * @param {string} [props.className]
 * @param {React.ReactNode} props.children
 */
export function Reveal({ status, className, children }) {
  const region = useRef(null);
  const waitingSince = useRef(null);
  const bars = useRef([]);

  useLayoutEffect(() => {
    if (status !== 'ready' && status !== 'empty') region.current.removeAttribute('data-revealed');
    if (status === 'loading') {
      waitingSince.current ??= performance.now();
      bars.current = [...region.current.querySelectorAll('[data-skeleton]')].map((node) => ({ node, top: node.offsetTop, left: node.offsetLeft, width: node.offsetWidth }));
      return;
    }
    const waited = waitingSince.current !== null && performance.now() - waitingSince.current >= PLACEHOLDER_SEEN_MS;
    waitingSince.current = null;
    if (!waited || (status !== 'ready' && status !== 'empty')) return;
    region.current.setAttribute('data-revealed', '');
    for (const group of bars.current) fadeOut(group, region.current);
    bars.current = [];
  }, [status]);

  return <div ref={region} className={cx('mo-reveal', className)}>{children}</div>;
}
