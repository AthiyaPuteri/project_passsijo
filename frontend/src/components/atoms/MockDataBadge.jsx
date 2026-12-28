import { useT } from '../../i18n/index.js';
import { cx } from '../../utils/cx.js';
import { COMPONENT_MESSAGES } from '../messages.js';
import { Icon } from './Icon.jsx';

/**
 * Marks data that comes from local sample (mock) data instead of the server.
 * Unrelated to SimulationNote: real server data is still simulation data.
 *
 * `visible` defaults to "the app runs in mock mode" (VITE_API_MODE=mock). Batch 4 will
 * replace that env read with the shared config module; callers may always pass `visible`.
 *
 * @param {object} props
 * @param {string} [props.label] defaults to "Data contoh" / "Sample data" (components/messages.js, mockData)
 * @param {boolean} [props.visible] defaults to VITE_API_MODE === 'mock'
 * @param {string} [props.className]
 */
export function MockDataBadge({
  label,
  visible = import.meta.env.VITE_API_MODE === 'mock',
  className,
}) {
  const t = useT(COMPONENT_MESSAGES);
  if (!visible) return null;
  return (
    <span
      className={cx(
        'inline-flex min-h-6 max-w-full items-center gap-1 rounded-badge border border-dashed border-ink-3 bg-disabled px-2 py-0.5 text-caption font-bold text-ink-2',
        className,
      )}
    >
      <Icon name="info" size={16} />
      {label ?? t('mockData')}
    </span>
  );
}
