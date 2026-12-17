import { useId } from 'react';
import { FILTER_STATUSES } from '../../utils/orderFilters.js';
import { describeOrderStatus } from './orderStatus.js';

/**
 * The status filter of the order list: ONE status of the contract at a time (the contract's `status` parameter takes one value; "open" and "finished" groups are not in it, ORD-09).
 * It is a native select, so the keyboard and a screen reader work as they do everywhere. The choice goes to the address (the caller does that); this draws it and says which one is chosen.
 *
 * @param {{ value: string | null, onChange: (status: string | null) => void }} props
 */
export function OrderFilter({ value, onChange }) {
  const id = useId();
  return (
    <div className="flex min-w-0 max-w-full items-center gap-2">
      <label htmlFor={id} className="text-label text-ink-2">Status</label>
      <select
        id={id}
        value={value ?? ''}
        onChange={(event) => onChange(event.target.value === '' ? null : event.target.value)}
        className="focus-ring min-h-11 min-w-0 max-w-full flex-1 rounded-pill border border-line bg-panel px-4 text-label text-ink"
      >
        <option value="">Semua status</option>
        {FILTER_STATUSES.map((status) => (
          <option key={status} value={status}>{describeOrderStatus(status).label}</option>
        ))}
      </select>
    </div>
  );
}
