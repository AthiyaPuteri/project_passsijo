import { useT } from '../../i18n/index.js';
import { cx } from '../../utils/cx.js';
import { COMPONENT_MESSAGES } from '../messages.js';

/** The quiet line in the header of every page: BIONS uses virtual money. It says nothing about where data comes from (MockDataBadge) and switches nothing (ModeSwitch). */
export function SimulationNote({ className }) {
  const t = useT(COMPONENT_MESSAGES);
  return <p role="note" className={cx('text-caption text-ink-2', className)}>{t('simulation.note')}</p>;
}
