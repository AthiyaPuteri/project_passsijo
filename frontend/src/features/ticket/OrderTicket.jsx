import { useId, useState } from 'react';
import { Button, FormField, MoneyText, TextInput } from '../../components/index.js';
import { SideSelector } from './SideSelector.jsx';
import { StepperField } from './StepperField.jsx';
import { TicketRow } from './TicketRow.jsx';

const REASON = 'Tiket order belum dapat diisi.';
const GATED_REASON = 'Pengiriman order dinonaktifkan di lingkungan ini (VITE_ENABLE_ORDER_SUBMISSION). Order belum dapat ditinjau atau dikirim dari sini.';
const ACTIVE_REASON = 'Tulis harga dan jumlah langsung di kolomnya. Order baru dikirim setelah Anda meninjau dan menekan "Kirim order".';
const ON_REVIEW = <span className="font-normal text-ink-2">Dihitung saat ditinjau</span>;

/** The side's own figure: money (buying power), a text (sellable shares), or why it is not known, with a retry of that one read when it failed. */
function FundsFigure({ funds }) {
  if (funds.status === 'ready') return funds.kind === 'money' ? <MoneyText value={funds.value} className="font-bold" /> : <span>{funds.value}</span>;
  if (funds.status === 'loading') return <span className="font-normal text-ink-2">Memuat…</span>;
  return (
    <span className="flex flex-col items-end gap-2 font-normal text-ink-2">
      <span>Belum tersedia</span>
      {funds.message ? <span className="text-caption">{funds.message}</span> : null}
      {funds.retry ? <Button variant="secondary" onClick={funds.retry} disabled={funds.retrying === true}>Coba lagi</Button> : null}
    </span>
  );
}

/**
 * The order ticket of Detail saham (FigCraft "Order DEMO-A": Beli | Jual, "Jenis order", "Harga limit per lembar", "Jumlah (lot)", the estimate, and the review button). It only draws: every rule, figure and step comes
 * from its `ticket` (useOrderTicket.js). The − and + buttons beside the fields stay disabled (TKT-16).
 *
 * What it shows comes from its props, and what the caller does not give is "Belum tersedia" (never zero, never a made-up amount):
 * - "Jenis order" is the contract's only order: a LIMIT order for the DAY (the order request admits nothing else).
 * - "1 lot = N lembar" is the instrument's own lot size, when the caller has it (a figure given, not a product of anything).
 * - `figures` is illustrative data for visual tests ONLY (nothing in the application gives it since Batch 13b removed the preview): the shown price, lots, estimate, fee note, buying power, sellable
 *   quantity, the price-rule hint, and the two footnotes. Every one is a string shown as given.
 *
 * With `ticket` the two fields accept text; a field shows its own error or the server's refusal of its value; the value and the fees are the server's, after a review of exactly these values ("Dihitung saat ditinjau" before it);
 * the third line is the side's own figure (buying power for BUY, sellable shares for SELL; "Belum tersedia" when it is not known, never zero). The button at the end opens the review, or, while an earlier order of this account
 * and run is not closed, the state of THAT order: no second order can be started before it.
 * Without `ticket` it is the static 13a look (disabled), which the page uses when it is given no ticket.
 *
 * @param {object} props
 * @param {object | null} [props.ticket] the data and form of the ticket (see useOrderTicket); null = the static 13a ticket
 * @param {string} props.symbol
 * @param {number | null} [props.lotSize] shares per lot, as the instrument gives it
 * @param {null | { price?: string, lots?: string, priceRule?: string, lotExample?: string, estimate?: string | null, feeNote?: string, buyingPower?: string | null, sellable?: string | null, footnote?: { BUY?: string, SELL?: string } }} [props.figures]
 */
export function OrderTicket({ symbol, lotSize = null, figures = null, ticket = null }) {
  const [localSide, setSide] = useState('BUY');
  const side = ticket ? ticket.side : localSide;
  const onSideChange = ticket ? ticket.onSideChange : setSide;
  const reasonId = useId();
  const pendingId = useId();
  const buy = side === 'BUY';
  const word = buy ? 'beli' : 'jual';
  const lotHint = lotSize === null ? 'Ukuran lot belum tersedia.' : `1 lot = ${lotSize} lembar.${figures?.lotExample ? ` ${figures.lotExample}` : ''}`;

  return (
    <section aria-labelledby="order-panel-title" className="min-w-0 rounded-card bg-panel p-5 sm:p-8">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="order-panel-title" tabIndex={-1} className="text-section text-ink outline-none">Order {symbol}</h2>
        <span className="text-label text-ink-2">Uang virtual</span>
      </div>
      <SideSelector value={side} onChange={onSideChange} />
      {ticket?.notice ? <p role="status" className="mt-4 rounded-md bg-warning-soft px-4 py-3 text-label text-warning">{ticket.notice}</p> : null}
      <div id={reasonId} className="mt-4 rounded-md bg-bg px-4 py-3 text-label text-ink-2">
        <p>{ticket ? (ticket.review.gated ? GATED_REASON : ACTIVE_REASON) : REASON}</p>
        {ticket && ticket.requirements.length > 0 ? (
          <>
            <p className="mt-2 font-bold text-ink">Yang belum terpenuhi:</p>
            <ul className="mt-1 list-disc pl-5">
              {ticket.requirements.map((item) => <li key={item}>{item}</li>)}
            </ul>
          </>
        ) : null}
        {ticket ? ticket.notes.map((note) => <p key={note} className="mt-2">{note}</p>) : null}
      </div>

      <div className="mt-6 flex flex-col gap-6">
        <FormField label="Jenis order" hint="Simulasi hanya menerima order limit harian.">
          {(control) => <TextInput {...control} value="Limit, berlaku hari ini" readOnly />}
        </FormField>
        <StepperField
          label="Harga limit per lembar"
          hint={ticket ? ticket.price.hint : figures?.priceRule ?? 'Kelipatan dan rentang harga belum tersedia.'}
          error={ticket?.price.error ?? undefined}
          value={ticket ? ticket.price.text : figures?.price ?? ''}
          onChange={ticket?.price.onChange}
          disabled={ticket ? ticket.price.disabled : true}
          placeholder="Belum diisi"
          decrementLabel="Kurangi harga limit"
          incrementLabel="Tambah harga limit"
          reasonId={reasonId}
        />
        <StepperField
          label="Jumlah (lot)"
          hint={ticket ? ticket.lots.reading ?? lotHint : lotHint}
          error={ticket?.lots.error ?? undefined}
          value={ticket ? ticket.lots.text : figures?.lots ?? ''}
          onChange={ticket?.lots.onChange}
          disabled={ticket ? ticket.lots.disabled : true}
          placeholder="Belum diisi"
          decrementLabel="Kurangi jumlah lot"
          incrementLabel="Tambah jumlah lot"
          reasonId={reasonId}
          inputMode="numeric"
        />
      </div>

      <hr className="my-6 border-line" />
      <dl className="flex flex-col gap-3 text-body">
        <TicketRow label="Perkiraan nilai order">{ticket && !ticket.figures ? ON_REVIEW : <MoneyText value={(ticket ? ticket.figures.value : figures?.estimate) ?? null} className="font-bold" />}</TicketRow>
        <TicketRow label="Biaya">{ticket ? (ticket.figures ? <MoneyText value={ticket.figures.fees} className="font-bold" /> : ON_REVIEW) : figures?.feeNote ?? <span className="font-normal text-ink-2">Belum tersedia</span>}</TicketRow>
        {ticket ? (
          <TicketRow label={buy ? 'Daya beli' : 'Bisa dijual'}>
            <FundsFigure funds={ticket.funds} />
          </TicketRow>
        ) : buy ? (
          <TicketRow label="Daya beli"><MoneyText value={figures?.buyingPower ?? null} className="font-bold" /></TicketRow>
        ) : (
          <TicketRow label="Bisa dijual">{figures?.sellable ?? <span className="font-normal text-ink-2">Belum tersedia</span>}</TicketRow>
        )}
      </dl>

      {ticket?.expiredNote ? (
        <p role="status" className="mt-6 rounded-md bg-warning-soft px-4 py-3 text-label text-warning">
          {ticket.expiredNote.message}{' '}
          <button type="button" onClick={ticket.expiredNote.onDismiss} className="focus-ring inline-flex min-h-11 items-center rounded-sm font-bold underline">Mengerti</button>
        </p>
      ) : null}
      {ticket?.pending ? <p id={pendingId} role="status" className="mt-6 rounded-md bg-warning-soft px-4 py-3 text-label text-warning">{ticket.pending.message}</p> : null}
      <Button
        fullWidth
        disabled={ticket ? !ticket.pending && !ticket.review.available : true}
        aria-describedby={ticket?.pending ? pendingId : reasonId}
        onClick={ticket?.pending ? ticket.pending.onOpen : ticket?.review.onOpen}
        className="mt-6"
      >
        {ticket?.pending ? 'Lihat status order' : `Tinjau order ${word}`}
      </Button>
      {figures?.footnote?.[side] ? <p className="mt-4 text-label text-ink-2">{figures.footnote[side]}</p> : null}
    </section>
  );
}
