import { MoneyText } from '../../components/index.js';
import { TicketRow } from './TicketRow.jsx';

const UNAVAILABLE = <span className="font-normal text-ink-2">Belum tersedia</span>;

/**
 * The lines of an order review (molecule; FigCraft s18/s36): the instrument, the side, the order type, the limit price, the quantity, and then the estimate and the side's own figure. It draws the review model it is
 * given (see reviewModel.js) and decides, computes and fetches nothing: a value that is null is "Belum tersedia", never zero, and the three estimates are shown only when the model carries them.
 * The latest market price is its own, labelled line, apart from the limit price the customer typed.
 *
 * @param {object} props
 * @param {object} props.review the review model
 */
export function ReviewSummary({ review }) {
  const { instrument, estimates, funds, price, lots, sharesText } = review;
  return (
    <dl className="flex flex-col gap-3 rounded-md bg-bg p-4 text-body sm:p-5">
      <TicketRow label="Saham">{instrument ? instrument.symbol : UNAVAILABLE}</TicketRow>
      <TicketRow label="Sisi">{review.sideLabel ?? UNAVAILABLE}</TicketRow>
      <TicketRow label="Jenis order">{review.orderTypeLabel}</TicketRow>
      <TicketRow label="Harga limit">{price === null ? UNAVAILABLE : <MoneyText value={price} className="font-bold" />}</TicketRow>
      <TicketRow label="Jumlah">{lots === null ? UNAVAILABLE : `${lots} lot (${sharesText} lembar)`}</TicketRow>
      {review.lastPrice !== null ? <TicketRow label="Harga terakhir (acuan, bukan harga limit)"><MoneyText value={review.lastPrice} className="font-normal" /></TicketRow> : null}
      <hr className="border-line" />
      <TicketRow label="Perkiraan nilai order">{estimates.value === null ? UNAVAILABLE : <MoneyText value={estimates.value} className="font-bold" />}</TicketRow>
      <TicketRow label="Biaya">{estimates.fees === null ? UNAVAILABLE : <MoneyText value={estimates.fees} className="font-bold" />}</TicketRow>
      <TicketRow label="Total">{estimates.total === null ? UNAVAILABLE : <MoneyText value={estimates.total} className="font-bold" />}</TicketRow>
      <TicketRow label={review.fundsLabel ?? 'Dana'}>
        {funds === null ? UNAVAILABLE : funds.kind === 'money' ? <MoneyText value={funds.value} className="font-bold" /> : funds.value}
      </TicketRow>
    </dl>
  );
}
