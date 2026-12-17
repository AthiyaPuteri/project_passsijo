import { cx } from '../../utils/cx.js';
import { initialsOf } from './profileModel.js';

const SIZES = { post: 'size-10 text-label', card: 'size-16 border-4 text-sub', page: 'size-24 border-[6px] text-section sm:size-28' };

/** Round badge with the initials of a profile, lying half over the cover (or small, beside the name on a post). Decorative: the name is next to it. The contract has no profile photo. */
export function ProfileAvatar({ name, size = 'page' }) {
  return (
    <span aria-hidden="true" className={cx('relative inline-flex shrink-0 items-center justify-center rounded-pill border-panel bg-teal-deep font-bold text-panel', SIZES[size])}>
      {initialsOf(name)}
    </span>
  );
}
