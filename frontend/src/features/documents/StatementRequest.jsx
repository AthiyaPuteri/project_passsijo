import { useId, useState } from 'react';
import { Button } from '../../components/index.js';
import { useT } from '../../i18n/index.js';
import { DOCUMENT_MESSAGES } from './messages.js';

/**
 * Asks for the statement of one finished month: which month (and run), and the button. It only calls back.
 *
 * @param {{ months: { id: string, label: string, run: string }[], busy: boolean, onRequest: (month: object) => void }} props `months` is not empty
 */
export function StatementRequest({ months, busy, onRequest }) {
  const id = useId();
  const t = useT(DOCUMENT_MESSAGES);
  const [chosen, setChosen] = useState(null);
  const month = months.find((item) => item.id === chosen) ?? months[0];
  return (
    <div className="flex flex-wrap items-center gap-3">
      <label htmlFor={id} className="text-label text-ink-2">{t('request.label')}</label>
      <select id={id} value={month.id} disabled={busy} onChange={(event) => setChosen(event.target.value)} className="mo-tint focus-ring min-h-11 min-w-0 max-w-full rounded-pill border border-line bg-panel px-4 text-label text-ink hover:border-ink-3">
        {months.map((item) => <option key={item.id} value={item.id}>{`${item.label}, ${item.run}`}</option>)}
      </select>
      <Button variant="secondary" loading={busy} loadingLabel={t('request.sending')} onClick={() => onRequest(month)}>{t('request.send')}</Button>
    </div>
  );
}
