import { useId } from 'react';
import { Button, ChangeMark, MoneyText, PendingDots, StatusBadge, Timestamp } from '../../components/index.js';
import { describeOrderStatus } from '../orders/orderStatus.js';
import { TicketRow } from './TicketRow.jsx';

/** Batch 17b-PM: the note that lets a reload find this order again could not be kept in this tab. */
const UNPROTECTED_TEXT = 'Catatan order ini tidak dapat disimpan di perangkat. Jika halaman dimuat ulang, order ini tidak dapat diperiksa dari sini: periksa Daftar order.';

const UNCERTAIN_TEXT = Object.freeze({
  NETWORK: 'Koneksi terputus setelah order dikirim. Order mungkin sudah diterima, mungkin belum.',
  TIMEOUT: 'Server terlalu lama menjawab setelah order dikirim. Order mungkin sudah diterima, mungkin belum.',
  ABORTED: 'Pengiriman terhenti sebelum ada jawaban. Order mungkin sudah diterima, mungkin belum.',
  UNREADABLE_RESPONSE: 'Jawaban server tidak dapat dibaca. Order mungkin sudah diterima.',
  OUTCOME_UNCONFIRMED: 'Server sendiri belum memastikan hasilnya.',
  IN_PROGRESS: 'Server masih memproses permintaan ini.',
  UNRECOGNIZED: 'Server menjawab dengan sesuatu yang belum dikenali, jadi hasilnya belum dapat dipastikan.',
  PAGE_RELOADED: 'Halaman dimuat ulang sebelum ada jawaban dari server. Order mungkin sudah diterima, mungkin belum.',
  RESEND_NOT_SENT: 'Pengiriman ulang tidak sempat keluar. Order dari pengiriman pertama mungkin sudah diterima.',
  RECEIPT_NOT_FOUND: 'Server belum mencatat hasil untuk order ini. Itu belum berarti order tidak ada: mungkin tidak pernah sampai, mungkin masih diproses.',
  RECEIPT_UNREADABLE: 'Jawaban pemeriksaan tidak dapat dipercaya, jadi hasilnya tetap belum pasti.',
  RECEIPT_ORDER_MISSING: 'Catatan pengiriman ada, tetapi ordernya belum dapat ditemukan. Hasilnya tetap belum pasti.',
  RECEIPT_ORDER_MISMATCH: 'Catatan pengiriman menunjuk ke order yang tidak cocok. Hasilnya tetap belum pasti.',
  RECOVERY_AUTH_REQUIRED: 'Pemeriksaan butuh masuk (login) yang masih berlaku. Order mungkin sudah diterima.',
  SERVER_UNAVAILABLE: 'Server sedang tidak tersedia. Order mungkin sudah diterima.',
});

const REJECTED_TEXT = Object.freeze({
  INPUT: 'Server menolak isian order. Periksa harga dan jumlah, lalu coba lagi.',
  CONTEXT: 'Akun, periode simulasi, atau saham ini tidak dapat dipakai untuk order sekarang. Muat ulang halaman.',
  FUNDS: 'Daya beli atau saham yang bisa dijual tidak cukup untuk order ini.',
  KEY_CONFLICT: 'Permintaan ini bentrok dengan pengiriman sebelumnya. Periksa Daftar order.',
  TRADING: 'Saham ini tidak dapat diperdagangkan sekarang.',
  UNAVAILABLE_NOW: 'Layanan order sedang tidak tersedia. Tidak ada order yang dibuat.',
  NOT_SENT: 'Order tidak sempat dikirim. Tidak ada order yang dibuat.',
});

const sideWord = (side) => (side === 'SELL' ? 'Jual' : 'Beli');

/** What the attempt asked for, as the request states it (shares, not lots: no lot size is divided here) and nothing computed. */
function RequestRows({ request, label }) {
  if (!request) return null;
  return (
    <>
      <TicketRow label="Order">{sideWord(request.side)} {label}</TicketRow>
      <TicketRow label="Jumlah">{request.quantity} lembar di <MoneyText value={request.limitPrice} /></TicketRow>
    </>
  );
}

/** The figures of an accepted order exactly as the server gave them; a figure it did not give is not shown. */
function AcceptedRows({ order, label }) {
  const status = describeOrderStatus(order.status);
  return (
    <>
      <TicketRow label="Nomor order">{order.orderId}</TicketRow>
      <TicketRow label="Order">{sideWord(order.side)} {label}</TicketRow>
      <TicketRow label="Jumlah">{order.quantity} lembar di <MoneyText value={order.limitPrice} /></TicketRow>
      <TicketRow label="Status"><StatusBadge tone={status.tone} className="text-label">{status.label}</StatusBadge></TicketRow>
      {order.side === 'BUY' && order.reservedCash !== null && order.reservedCash !== undefined ? <TicketRow label="Dana ditahan (menurut server)"><MoneyText value={order.reservedCash} /></TicketRow> : null}
      {order.side === 'SELL' && order.reservedQuantity !== null && order.reservedQuantity !== undefined ? <TicketRow label="Saham ditahan (menurut server)">{order.reservedQuantity} lembar</TicketRow> : null}
      {order.estimatedFees !== null && order.estimatedFees !== undefined ? <TicketRow label="Biaya (menurut server)"><MoneyText value={order.estimatedFees} /></TicketRow> : null}
      {order.expiresAt ? <TicketRow label="Berlaku sampai"><Timestamp value={order.expiresAt} /></TicketRow> : null}
    </>
  );
}

/**
 * What became of an order submission (organism; FigCraft s19 "Order diterima", s37 "Order jual diterima", s38 "Hasil order belum pasti"), Batch 14c. It draws the state it is given (submissionController.getState()) and calls the callbacks it is
 * given; it has no request, no store, no router, no clock, no key and no arithmetic. OrderDialogs.jsx shows it in the dialog frame.
 *
 * Words it keeps to:
 *  - SUBMITTING says the order is on its way; leaving does not stop it.
 *  - ACCEPTED says "Order diterima untuk diproses" and that this is not yet filled: received, not executed and not settled. It shows the reservation figures only as "menurut server" and only when the server gave them.
 *  - OUTCOME_UNCERTAIN says the status "belum dapat dipastikan", never "gagal", and tells the user not to send the same order again; its first action is "Periksa status" (a check of the receipt, never a new order).
 *    When a check found no receipt, the SAME order may be sent again ("Kirim ulang order ini": same key, so at most one order). After a check the customer may also let go of it ("Lepaskan catatan").
 *  - REJECTED says no order was made, only for a rejection the contract establishes. AUTH_REQUIRED says the sign-in ended before anything was made.
 *  - `unavailable` (the attempt is gone, for example after the session changed) says the status can not be checked from here and sends the user to the order list: no key is made, no order is re-sent.
 *
 * Movement (motion guide M14, §4): three dots beside "Mengirim…" and "Memeriksa…" that stop by themselves, and one mark that fades when the server's receipt arrives while the panel is open. An unsure result moves nothing.
 *
 * Accessibility (Batch 14d): ONE live region (`role=status`, atomic) holds the message and what changes when a check ends (the reason, the wait the server asked for, the number of checks), so each new result is announced once and nothing else repeats. While
 * RECOVERING the check button is `aria-disabled` and `aria-busy`, NOT `disabled`: a disabled button drops keyboard focus, and the user would lose their place when the check starts. Its click does nothing then.
 *
 * @param {object} props
 * @param {{ status: string, attempt: object | null, outcome: object | null, recoveries?: number } | null} props.submission
 * @param {boolean} [props.unavailable] the attempt of this context is gone (see submissionController `lostOnSessionChange`)
 * @param {boolean} [props.canRetry] whether the SAME intent may be sent again (the model says: a request that never left, a 503 that made nothing, a 401)
 * @param {string} [props.label] the symbol the order is for ("DEMO-A")
 * @param {string} [props.backTo] the symbol of the page behind, for "Kembali ke ..." (default: `label`)
 * @param {string} [props.titleId] id for the heading, when something outside is named by it (the dialog)
 * @param {() => void} [props.onAbandon] "Lepaskan catatan"; without it the panel does not offer it
 * @param {() => void} [props.onRecover] "Periksa status"
 * @param {() => void} [props.onRetry] "Coba lagi" (same intent)
 * @param {() => void} [props.onClose] "Kembali ke ..."
 * @param {(orderId: number) => void} [props.onOpenOrder] "Lihat detail order"
 * @param {() => void} [props.onOpenOrders] "Buka Daftar order"
 */
export function SubmissionResultPanel({ submission, unavailable = false, canRetry = false, label = '', backTo = label, titleId, onRecover, onRetry, onAbandon, onClose, onOpenOrder, onOpenOrders }) {
  const id = useId();
  const headingId = titleId ?? `${id}-title`;
  const status = unavailable ? 'UNAVAILABLE' : submission?.status ?? 'IDLE';
  const outcome = submission?.outcome ?? null;
  const request = submission?.attempt?.request ?? null;
  const unprotected = submission?.attempt?.reloadProtected === false;
  const back = <Button variant="secondary" onClick={onClose}>{backTo ? `Kembali ke ${backTo}` : 'Kembali'}</Button>;

  let title;
  let message;
  let detail = null; // inside the live region: what changes when a check ends, so a screen reader hears each new result
  let body = null;
  let actions;
  let warning = null;
  let release = null;

  if (status === 'SUBMITTING') {
    title = 'Mengirim order…';
    message = `Menunggu jawaban server. Jangan kirim order yang sama dari tempat lain.${unprotected ? ` ${UNPROTECTED_TEXT}` : ''}`;
    body = <dl className="flex flex-col gap-3 rounded-md bg-bg px-4 py-3 text-body"><RequestRows request={request} label={label} /></dl>;
    actions = back;
  } else if (status === 'ACCEPTED' && outcome?.order) {
    title = 'Order diterima untuk diproses.';
    message = `Diterima berarti server sudah menerima order ini. Itu belum berarti order terisi atau selesai.${outcome.recovered ? ' Status ini dipastikan lewat pemeriksaan ulang.' : ''}`;
    body = <dl className="flex flex-col gap-3 rounded-md bg-bg px-4 py-3 text-body"><AcceptedRows order={outcome.order} label={label} /></dl>;
    actions = (
      <>
        {back}
        <Button onClick={() => onOpenOrder?.(outcome.order.orderId)}>Lihat detail order</Button>
      </>
    );
  } else if (status === 'OUTCOME_UNCERTAIN') {
    title = 'Hasil order belum pasti';
    message = 'Status pengiriman order belum dapat dipastikan.';
    detail = (
      <>
        <span className="block">{UNCERTAIN_TEXT[outcome?.reason] ?? UNCERTAIN_TEXT.UNRECOGNIZED}</span>
        {outcome?.retryAfterSeconds ? <span className="block">Server meminta menunggu sekitar {outcome.retryAfterSeconds} detik.</span> : null}
        {outcome?.recoveryAttempts ? <span className="block">Sudah diperiksa {outcome.recoveryAttempts} kali.</span> : null}
        {unprotected ? <span className="block">{UNPROTECTED_TEXT}</span> : null}
      </>
    );
    body = <dl className="flex flex-col gap-3 rounded-md bg-bg px-4 py-3 text-body"><RequestRows request={request} label={label} /></dl>;
    warning = canRetry
      ? 'Jangan mengisi order yang sama di tiket baru. "Kirim ulang order ini" memakai nomor permintaan yang sama, jadi order tidak akan tercatat dua kali.'
      : 'Jangan kirim order yang sama lagi. Periksa status dulu supaya order tidak terkirim dua kali.';
    release = onAbandon ? (
      <div className="flex flex-col gap-3 border-t border-line pt-4 text-label text-ink-2">
        <p>Sudah memeriksa Daftar order dan selesai dengan order ini? Lepaskan catatannya supaya Anda dapat mengisi order lain.</p>
        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="secondary" onClick={onOpenOrders}>Buka Daftar order</Button>
          <Button variant="secondary" onClick={onAbandon}>Lepaskan catatan</Button>
        </div>
      </div>
    ) : null;
    actions = (
      <>
        {back}
        <Button variant={canRetry ? 'secondary' : 'primary'} onClick={onRecover} aria-describedby={`${id}-warning`}>Periksa status</Button>
        {canRetry ? <Button onClick={onRetry} aria-describedby={`${id}-warning`}>Kirim ulang order ini</Button> : null}
      </>
    );
  } else if (status === 'RECOVERING') {
    title = 'Memeriksa status order…';
    message = 'Sedang memeriksa ke server. Tidak ada order baru yang dikirim.';
    body = <dl className="flex flex-col gap-3 rounded-md bg-bg px-4 py-3 text-body"><RequestRows request={request} label={label} /></dl>;
    actions = (
      <>
        {back}
        <Button aria-disabled="true" aria-busy="true" className="!bg-action-disabled !text-ink-2 cursor-progress hover:!bg-action-disabled">Memeriksa…</Button>
      </>
    );
  } else if (status === 'REJECTED') {
    title = 'Order tidak dibuat';
    message = `${REJECTED_TEXT[outcome?.category] ?? 'Server menolak order ini.'}${outcome?.recovered ? ' Ini dipastikan lewat pemeriksaan ulang.' : ''}`;
    body = <dl className="flex flex-col gap-3 rounded-md bg-bg px-4 py-3 text-body"><RequestRows request={request} label={label} /></dl>;
    actions = (
      <>
        {back}
        {canRetry ? <Button onClick={onRetry}>Coba lagi</Button> : null}
      </>
    );
  } else if (status === 'AUTH_REQUIRED') {
    title = 'Perlu masuk lagi';
    message = 'Sesi masuk berakhir sebelum order diproses. Tidak ada order yang dibuat.';
    actions = (
      <>
        {back}
        {canRetry ? <Button onClick={onRetry}>Coba lagi</Button> : null}
      </>
    );
  } else if (status === 'UNAVAILABLE') {
    title = 'Status order sebelumnya tidak dapat diperiksa';
    message = 'Sesi atau akun berubah, sehingga catatan pengiriman terakhir tidak lagi tersimpan di aplikasi ini. Order mungkin sudah tercatat.';
    warning = 'Periksa Daftar order sebelum mengirim order lagi, supaya order tidak terkirim dua kali.';
    actions = (
      <>
        {back}
        <Button onClick={onOpenOrders}>Buka Daftar order</Button>
      </>
    );
  } else {
    return null; // IDLE, or an ACCEPTED state without an order: nothing to say
  }

  const busy = status === 'SUBMITTING' || status === 'RECOVERING';
  return (
    <section aria-labelledby={headingId} aria-busy={busy ? 'true' : undefined} className="flex w-full min-w-0 flex-col gap-4">
      <h2 id={headingId} tabIndex={-1} className="relative flex flex-wrap items-center gap-x-3 text-section text-ink outline-none">
        {title}
        {busy ? <PendingDots key={status} /> : null}
        <ChangeMark value={status === 'ACCEPTED' ? 'accepted' : 'waiting'} className="inset-y-1 -left-3" />
      </h2>
      <div role="status" aria-atomic="true" className="flex flex-col gap-1 text-body text-ink-2">
        <span className="block">{message}</span>
        {detail}
      </div>
      {body}
      {warning ? <p id={`${id}-warning`} className="rounded-md bg-warning-soft px-4 py-3 text-label text-warning">{warning}</p> : null}
      <div className="flex flex-wrap justify-end gap-3">{actions}</div>
      {release}
    </section>
  );
}
