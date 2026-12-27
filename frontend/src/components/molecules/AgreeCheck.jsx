/**
 * The second consent before an order or funds are sent (molecule): a checkbox that says exactly what is agreed to. Never ticked by itself.
 *
 * @param {object} props
 * @param {string} props.label
 * @param {boolean} props.checked
 * @param {(checked: boolean) => void} props.onChange
 * @param {boolean} [props.disabled]
 */
export function AgreeCheck({ label, checked, onChange, disabled }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-label text-ink">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} className="focus-ring size-5 shrink-0 cursor-pointer rounded-sm accent-[var(--color-primary)]" />
      <span>{label}</span>
    </label>
  );
}
