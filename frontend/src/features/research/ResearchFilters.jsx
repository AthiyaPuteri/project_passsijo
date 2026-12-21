import { useState } from 'react';
import { Button, FormField, TextInput } from '../../components/index.js';
import { isResearchSymbol } from '../../utils/researchFilters.js';
import { TYPE_LABEL } from './researchModel.js';

const SELECT = 'mo-tint h-12 w-full rounded-md border border-ink-3 bg-panel px-4 text-body text-ink focus-box';

/**
 * The filters of the list: the contract's `documentType` and `symbol`, and nothing else (there is no search or sort). The values live in the ADDRESS (the route applies them); this form only edits a draft of them and calls `onApply` or `onReset`.
 * The draft starts from the filters of the address; the parent gives the form a `key` made of them, so a new address (back button, reset) starts a fresh draft. A stock code that is not valid is refused with words and NOT changed for the customer (no silent upper-casing); sending is a button ("Terapkan"), not every keystroke.
 *
 * @param {{ documentType: string | null, symbol: string | null, invalid: string[], onApply: (filters: { documentType: string | null, symbol: string | null }) => void, onReset: () => void }} props
 */
export function ResearchFilters({ documentType, symbol, invalid, onApply, onReset }) {
  const [type, setType] = useState(documentType ?? '');
  const [code, setCode] = useState(symbol ?? '');
  const [error, setError] = useState(null);

  const submit = (event) => {
    event.preventDefault();
    if (code !== '' && !isResearchSymbol(code)) {
      setError('Tulis kode saham dengan huruf besar dan angka, misalnya BNSA.');
      return;
    }
    setError(null);
    onApply({ documentType: type === '' ? null : type, symbol: code === '' ? null : code });
  };
  const active = documentType !== null || symbol !== null;

  return (
    <form aria-label="Saring riset" noValidate onSubmit={submit} className="flex flex-col gap-4">
      {invalid.length > 0 ? <p role="status" className="rounded-md bg-warning-soft px-4 py-3 text-label text-warning">Ada saringan pada alamat yang tidak dikenal, jadi diabaikan.</p> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Jenis riset">
          {(control) => (
            <select {...control} value={type} onChange={(event) => setType(event.target.value)} className={SELECT}>
              <option value="">Semua jenis</option>
              {Object.entries(TYPE_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          )}
        </FormField>
        <FormField label="Kode saham" error={error ?? undefined} hint="Contoh: BNSA. Kosongkan untuk semua saham.">
          {(control) => <TextInput {...control} value={code} onChange={(event) => setCode(event.target.value)} autoComplete="off" />}
        </FormField>
      </div>
      <div className="flex flex-wrap gap-3">
        <Button type="submit">Terapkan</Button>
        {active ? <Button variant="secondary" onClick={onReset}>Atur ulang</Button> : null}
      </div>
    </form>
  );
}
