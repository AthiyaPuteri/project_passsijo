import { cx } from '../../utils/cx.js';
import { coverOf } from './profileCover.js';

const BASE = import.meta.env.BASE_URL;
const SIZES = { card: 'h-24', page: 'h-32 sm:h-44 lg:h-56', thumb: 'h-14 rounded-sm' };

/**
 * The cover picture of a profile: the ONE component both the profile card and the profile pages draw, so they always show the same cover. Decorative. Without a handle (still loading, or no profile yet) it is
 * a plain surface of the same height.
 *
 * @param {{ handle?: string | null, coverCode?: string | null, size?: 'card' | 'page' | 'thumb' }} props
 */
export function ProfileCover({ handle = null, coverCode = null, size = 'page' }) {
  const cover = handle === null ? null : coverOf(handle, coverCode);
  return (
    <div data-cover={cover?.name ?? 'none'} className={cx('relative isolate overflow-hidden', SIZES[size], cover ? cover.surface : 'bg-primary-soft')}>
      {cover ? (
        <img src={`${BASE}assets/illustrations/${cover.file}`} alt="" width={cover.width} height={cover.height} className="pointer-events-none absolute bottom-0 right-0 h-full w-auto max-w-none object-contain object-right-bottom" />
      ) : null}
    </div>
  );
}
