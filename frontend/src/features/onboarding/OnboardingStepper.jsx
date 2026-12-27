import { useT } from '../../i18n/index.js';
import { ONBOARDING_MESSAGES } from './messages.js';
import { cx } from '../../utils/cx.js';

const MARK = {
  done: 'bg-primary-soft text-primary-ink',
  current: 'bg-teal-deep text-on-deep',
  next: 'border border-ink-3 bg-panel text-ink-2',
  todo: 'border border-ink-3 bg-panel text-ink-2',
};

/**
 * The four steps of "Siapkan akun simulasi" (molecule; prototype s9-s13). Each step says its state in WORDS ("Sedang diisi", "Selesai", "Belum dimulai"), never by colour alone; the step being filled is `aria-current="step"`. It is a list, not a set of
 * buttons: the steps are not links, because only the first one exists in 18c and a later one must not be reachable by skipping the one before it.
 *
 * @param {object} props
 * @param {Array<{ id: string, label: string, status: 'done' | 'current' | 'next' | 'todo', text: string }>} props.steps
 */
export function OnboardingStepper({ steps }) {
  const t = useT(ONBOARDING_MESSAGES);
  return (
    <ol aria-label={t('stepper.label')} className="flex flex-col gap-2">
      {steps.map((step, index) => (
        <li
          key={step.id}
          aria-current={step.status === 'current' ? 'step' : undefined}
          data-done={step.status === 'done' ? '' : undefined}
          className={cx(index < steps.length - 1 && 'mo-join', 'flex items-center gap-3 rounded-pill px-3 py-3', step.status === 'current' ? 'bg-panel' : '')}
        >
          <span aria-hidden="true" className={cx('flex size-9 shrink-0 items-center justify-center rounded-pill text-label font-bold', MARK[step.status])}>{index + 1}</span>
          <span className="min-w-0">
            <span className="block text-body text-ink">{step.label}</span>
            <span className={cx('block text-label', step.status === 'current' ? 'text-primary-ink' : 'text-ink-2')}>{step.text}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
