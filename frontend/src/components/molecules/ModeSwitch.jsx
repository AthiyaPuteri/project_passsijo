import { useT } from '../../i18n/index.js';
import { cx } from '../../utils/cx.js';
import { COMPONENT_MESSAGES } from '../messages.js';

const SEGMENT = 'flex min-h-11 items-center justify-center rounded-sm px-4 text-center text-body';

/**
 * Account mode display (FigCraft "Mode switch"): "Simulasi" is the active mode and
 * "Akun asli" is a disabled button labelled "(segera hadir)". It has no state, no props
 * for changing the mode, and no handlers: the real account does not exist yet.
 *
 * Not the same as SimulationNote (product notice) or MockDataBadge (data source).
 *
 * @param {object} props
 * @param {string} [props.className]
 */
export function ModeSwitch({ className }) {
  const t = useT(COMPONENT_MESSAGES);
  return (
    <div
      role="group"
      aria-label={t('mode.group')}
      className={cx('inline-flex gap-1 rounded-md border border-line bg-bg p-1', className)}
    >
      <span aria-current="true" className={cx(SEGMENT, 'bg-sim font-bold text-on-bright')}>
        {t('mode.simulation')}
      </span>
      <button type="button" disabled className={cx(SEGMENT, 'cursor-not-allowed bg-transparent text-ink-3')}>
        {t('mode.real')}
      </button>
    </div>
  );
}
