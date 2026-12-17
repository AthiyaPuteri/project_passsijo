import { useLayoutEffect, useRef } from 'react';
import { cx } from '../../utils/cx.js';

/** The light over a placeholder starts after 160 ms (motion.css): an answer that comes sooner is drawn without an entrance. */
const PLACEHOLDER_SEEN_MS = 160;

/**
 * The region of one read. It stays mounted while the read goes from loading to ready, and brings the first result in once, as ONE group (motion guide O03, O13, P02-P04). A refresh or a poll never
 * replays it, because `status` stays 'ready'; an error, an empty answer and a result that was already there are drawn without movement. It delays nothing: the content is in the page at once.
 *
 * @param {object} props
 * @param {string} props.status the state of the read; only 'loading' followed by 'ready' moves
 * @param {string} [props.className]
 * @param {React.ReactNode} props.children
 */
export function Reveal({ status, className, children }) {
  const region = useRef(null);
  const waitingSince = useRef(null);

  useLayoutEffect(() => {
    if (status === 'loading') {
      waitingSince.current ??= performance.now();
      region.current.removeAttribute('data-revealed');
      return;
    }
    const waited = waitingSince.current !== null && performance.now() - waitingSince.current >= PLACEHOLDER_SEEN_MS;
    waitingSince.current = null;
    if (status === 'ready' && waited) region.current.setAttribute('data-revealed', '');
  }, [status]);

  return <div ref={region} className={cx('mo-reveal', className)}>{children}</div>;
}
