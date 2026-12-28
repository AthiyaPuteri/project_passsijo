import { useT } from '../../i18n/index.js';
import { AUTH_MESSAGES } from './messages.js';
import { checkPassword, PASSWORD_MIN_LENGTH, PASSWORD_RULES } from './passwordRules.js';

/** A tick, or an empty ring, in front of a password rule. */
function RuleMark({ met }) {
  return met ? (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="mo-fade size-4 shrink-0 text-gain"><circle cx="8" cy="8" r="8" fill="currentColor" /><path d="M4.5 8.2l2.3 2.3 4.7-4.9" fill="none" stroke="var(--color-panel)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
  ) : (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4 shrink-0 text-ink-2"><circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
  );
}

/** The rules of a new password, each one ticked as `value` meets it. @param {{ id: string, value: string }} props `id`: for the field's `describedBy` */
export function PasswordChecklist({ id, value }) {
  const t = useT(AUTH_MESSAGES);
  const rules = checkPassword(value);
  return (
    <div id={id} className="rounded-md bg-bg p-3 text-caption">
      <p className="text-ink-2">{t('register.rules')}</p>
      <ul className="mt-2 grid grid-cols-1 gap-x-3 gap-y-1.5 sm:grid-cols-[auto_auto]">
        {PASSWORD_RULES.map((rule) => (
          <li key={rule.id} className={`mo-tint flex items-start gap-1.5 ${rules[rule.id] ? 'text-ink' : 'text-ink-2'}`}>
            <RuleMark met={rules[rule.id]} />
            <span>{t(`register.rule.${rule.id}`, { min: PASSWORD_MIN_LENGTH })}</span>
            <span className="sr-only">({t(rules[rule.id] ? 'register.rule.met' : 'register.rule.notMet')})</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
