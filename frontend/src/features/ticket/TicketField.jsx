import { FormField, IconButton, TextInput } from '../../components/index.js';

/**
 * A number field of the ticket (molecule; FigCraft "Harga limit per lembar" and "Jumlah (lot)"): the shared FormField (label, hint, "(wajib)") and the shared TextInput. The value is a STRING shown as given
 * (money and lots stay strings); an empty one shows the placeholder.
 *
 * @param {object} props
 * @param {string} props.label
 * @param {string} [props.hint]
 * @param {string} props.value the text to show ("" = nothing entered)
 * @param {string} props.placeholder
 * @param {string} [props.reasonId] id of the sentence that says why the field is disabled or what is still needed (read with the field)
 * @param {'decimal' | 'numeric'} [props.inputMode='decimal']
 * @param {string} [props.error] why the text is not accepted (replaces the hint)
 * @param {(text: string) => void} [props.onChange] Batch 13b: the text as typed; without it the field is the 13a shape
 * @param {boolean} [props.disabled=true]
 * @param {{ label: string, icon: string, text: string | null }[]} [props.steps] the − and + at the end of the field: what each would write (null = nothing, so it is off)
 */
export function TicketField({ label, hint, error, value, onChange, placeholder, reasonId, inputMode = 'decimal', disabled = true, steps }) {
  return (
    <FormField label={label} hint={hint} error={error} required more={Boolean(reasonId)}>
      {(control) => (
        <TextInput {...control} aria-describedby={[control['aria-describedby'], reasonId].filter(Boolean).join(' ') || undefined} value={value} onChange={onChange ? (event) => onChange(event.target.value) : undefined} placeholder={placeholder} inputMode={inputMode} autoComplete="off" disabled={disabled}
          endAdornment={steps ? <span className="-mr-3 flex">{steps.map((step) => <IconButton key={step.icon} icon={step.icon} label={step.label} tip={null} size={20} disabled={disabled || step.text === null} onClick={() => onChange(step.text)} />)}</span> : undefined} />
      )}
    </FormField>
  );
}
