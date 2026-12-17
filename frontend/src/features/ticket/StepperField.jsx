import { Button, FormField, TextInput } from '../../components/index.js';

/**
 * A number field with a minus and a plus beside it (molecule; FigCraft "Harga limit per lembar" and "Jumlah (lot)"): the shared FormField (label, hint, "(wajib)"), the shared TextInput and two shared
 * Buttons. In Batch 13a it is the SHAPE only: stepping needs the price step and the lot rules, which no read gives yet, and typing is checked by rules that come with the form (Batch 13b), so the input
 * and both buttons are disabled, say why (`reason`, read out with the field) and do nothing. The value is a STRING shown as given (money and lots stay strings); an empty one shows the placeholder.
 *
 * @param {object} props
 * @param {string} props.label
 * @param {string} [props.hint]
 * @param {string} props.value the text to show ("" = nothing entered)
 * @param {string} props.placeholder
 * @param {string} props.decrementLabel accessible name of the minus button
 * @param {string} props.incrementLabel accessible name of the plus button
 * @param {string} props.reasonId id of the sentence that says why the field is disabled (read with the field)
 * @param {'decimal' | 'numeric'} [props.inputMode='decimal']
 * @param {string} [props.error] why the text is not accepted (replaces the hint)
 * @param {(text: string) => void} [props.onChange] Batch 13b: the text as typed; without it the field is the 13a shape
 * @param {boolean} [props.disabled=true] the input only; the minus and plus stay disabled until the step rules are in the contract (TKT-01)
 */
export function StepperField({ label, hint, error, value, onChange, placeholder, decrementLabel, incrementLabel, reasonId, inputMode = 'decimal', disabled = true }) {
  return (
    <FormField label={label} hint={hint} error={error} required>
      {(control) => (
        <div className="flex items-center gap-1 sm:gap-2">
          <Button variant="secondary" disabled aria-label={decrementLabel} aria-describedby={reasonId} className="!size-11 shrink-0 !px-0 sm:!size-12">−</Button>
          <TextInput {...control} aria-describedby={[control['aria-describedby'], reasonId].filter(Boolean).join(' ')} value={value} onChange={onChange ? (event) => onChange(event.target.value) : undefined} placeholder={placeholder} inputMode={inputMode} autoComplete="off" disabled={disabled} className="min-w-0 flex-1" style={{ textAlign: 'center' }} />
          <Button variant="secondary" disabled aria-label={incrementLabel} aria-describedby={reasonId} className="!size-11 shrink-0 !px-0 sm:!size-12">+</Button>
        </div>
      )}
    </FormField>
  );
}
