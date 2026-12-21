import { useId } from 'react';
import { cx } from '../../utils/cx.js';

/**
 * ONE question of the risk questionnaire (molecule; prototype s11): a radio group with the question as its legend. The text, the options and their codes are the SERVER's; nothing is written here. Exactly one answer: native radios, so the arrow keys move
 * and choose within the group and Tab leaves it. The answer is shown by the radio itself and by a heavier border, never by colour alone.
 *
 * @param {object} props
 * @param {{ id: string, text: string, options: Array<{ code: string, text: string }> }} props.question
 * @param {string | undefined} props.value the chosen option code, if any
 * @param {(code: string) => void} props.onChange
 * @param {string} [props.describedBy] the id of a message about this group (for example "choose one")
 * @param {React.Ref<HTMLHeadingElement>} [props.headingRef] the question's own heading, so the step can move focus to it when the question changes
 */
export function RiskQuestion({ question, value, onChange, describedBy, headingRef }) {
  const groupName = useId();
  const headingId = useId();
  return (
    <fieldset aria-describedby={describedBy} aria-labelledby={headingId} className="min-w-0 border-0 p-0">
      <h2 id={headingId} ref={headingRef} tabIndex={-1} className="text-section text-ink focus:outline-none">{question.text}</h2>
      <div className="mt-4 flex flex-col gap-3">
        {question.options.map((option) => {
          const checked = value === option.code;
          return (
            <label
              key={option.code}
              className={cx('mo-tint focus-within:ring-2 focus-within:ring-ink flex min-h-12 cursor-pointer items-center gap-3 rounded-md border px-4 py-3 text-body text-ink', checked ? 'border-2 border-primary bg-primary-soft' : 'border-line bg-bg')}
            >
              <input
                type="radio"
                name={groupName}
                value={option.code}
                checked={checked}
                onChange={() => onChange(option.code)}
                className="size-5 shrink-0 accent-[var(--color-primary)]"
              />
              <span className="min-w-0">{option.text}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
