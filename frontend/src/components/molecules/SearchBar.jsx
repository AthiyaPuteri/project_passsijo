import { useId } from 'react';
import { cx } from '../../utils/cx.js';
import { Icon } from '../atoms/Icon.jsx';

/**
 * Search / filter box (pill, 44px). Controlled; pressing Enter calls `onSubmit(value)`.
 * Debounce and server search are the caller's job. The label is visually hidden but required.
 *
 * @param {object} props
 * @param {string} props.value
 * @param {(value: string) => void} [props.onValueChange]
 * @param {(value: string) => void} [props.onSubmit]
 * @param {string} props.label accessible name, e.g. "Cari saham"
 * @param {string} [props.placeholder]
 * @param {string} [props.hint] caption under the box
 * @param {boolean} [props.disabled=false]
 * @param {string} [props.className]
 */
export function SearchBar({
  value,
  onValueChange,
  onSubmit,
  label,
  placeholder,
  hint,
  disabled = false,
  className,
}) {
  const inputId = useId();
  const hintId = `${inputId}-hint`;

  return (
    <form
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit?.(value);
      }}
      className={cx('flex w-full flex-col gap-2 md:max-w-[360px]', className)}
    >
      <label htmlFor={inputId} className="sr-only">
        {label}
      </label>
      <div
        className={cx(
          'focus-box flex h-11 items-center gap-2 rounded-pill border px-4',
          disabled ? 'cursor-not-allowed border-line bg-disabled' : 'border-ink-3 bg-panel',
        )}
      >
        <Icon name="search" size={24} className="text-ink" />
        <input
          id={inputId}
          type="search"
          value={value}
          onChange={(event) => onValueChange?.(event.target.value)}
          placeholder={placeholder}
          disabled={disabled}
          aria-describedby={hint ? hintId : undefined}
          className="h-full min-w-0 flex-1 bg-transparent text-body text-ink outline-none placeholder:text-ink-3 disabled:cursor-not-allowed disabled:text-ink-3"
        />
      </div>
      {hint ? (
        <p id={hintId} className="text-caption text-ink-2">
          {hint}
        </p>
      ) : null}
    </form>
  );
}
