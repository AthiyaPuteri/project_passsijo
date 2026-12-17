import { useEffect, useId, useRef } from 'react';
import { Button, DetailRow, StatusBadge } from '../../components/index.js';
import { formatFilledOf, formatOrderNumber, formatQuantity, remainingQuantity } from '../orders/orderFormat.js';
import { describeOrderStatus } from '../orders/orderStatus.js';

const SIDES = Object.freeze({ BUY: 'Beli', SELL: 'Jual' });

const UNCERTAIN_TEXT = Object.freeze({
  NETWORK: 'Koneksi terputus setelah pembatalan dikirim. Pembatalan mungkin sudah diproses, mungkin belum.',
  TIMEOUT: 'Server terlalu lama menjawab setelah pembatalan dikirim. Pembatalan mungkin sudah diproses, mungkin belum.',
  ABORTED: 'Pengiriman terhenti sebelum ada jawaban. Pembatalan mungkin sudah diproses, mungkin belum.',
  UNREADABLE_RESPONSE: 'Jawaban server tidak dapat dibaca. Pembatalan mungkin sudah diproses.',
  OUTCOME_UNCONFIRMED: 'Server sendiri belum memastikan hasilnya.',
  IN_PROGRESS: 'Server masih memproses permintaan ini.',
  UNRECOGNIZED: 'Server menjawab dengan sesuatu yang belum dikenali, jadi hasilnya belum dapat dipastikan.',
  RECEIPT_NOT_FOUND: 'Pemeriksaan belum menemukan hasil. Itu belum berarti pembatalan tidak terjadi: mungkin belum sampai, mungkin masih diproses.',
  RECEIPT_UNREADABLE: 'Jawaban pemeriksaan tidak dapat dipercaya, jadi hasilnya tetap belum pasti.',
  RECEIPT_ORDER_MISSING: 'Catatan pembatalan ada, tetapi ordernya belum dapat ditemukan. Hasilnya tetap belum pasti.',
  RECEIPT_ORDER_MISMATCH: 'Catatan pembatalan menunjuk ke order yang tidak cocok. Hasilnya tetap belum pasti.',
  RECEIPT_ORDER_CONTRADICTS: 'Catatan pembatalan dan keadaan order saat ini tidak sejalan, jadi hasilnya tetap belum pasti.',
  RECOVERY_AUTH_REQUIRED: 'Pemeriksaan butuh masuk (login) yang masih berlaku. Pembatalan mungkin sudah diproses.',
  SERVER_UNAVAILABLE: 'Server sedang tidak tersedia untuk pemeriksaan. Pembatalan mungkin sudah diproses.',
});

const REJECTED_TEXT = Object.freeze({
  ALREADY_FINAL: 'Order ini sudah selesai atau sudah dibatalkan, jadi server tidak memproses pembatalan ini.',
  STALE_VERSION: 'Order berubah sebelum pembatalan diproses, misalnya sebagian terisi. Pembatalan ini tidak diproses. Periksa order lagi, lalu putuskan.',
  KEY_CONFLICT: 'Permintaan ini bentrok dengan permintaan sebelumnya. Periksa order di Daftar order.',
  NOT_FOUND: 'Order ini tidak ditemukan di akun ini.',
  INPUT: 'Server menolak permintaan pembatalan. Muat ulang halaman, lalu coba lagi.',
  UNAVAILABLE_NOW: 'Layanan sedang tidak tersedia, atau server masih memastikan order ini. Pembatalan belum diproses.',
  NOT_SENT: 'Pembatalan tidak sempat dikirim.',
});

/** What the order itself said when it was read without a receipt: shown as a fact about the order, never as the result of this request. */
function observationText(observation) {
  const word = describeOrderStatus(observation.status).label;
  return `Saat diperiksa, order berstatus "${word}"${Number.isSafeInteger(observation.version) ? ` (versi ${observation.version})` : ''}. Itu belum menunjukkan apa yang terjadi pada permintaan ini.`;
}

/** The figures of a cancelled order exactly as the server gave them (the answer of the cancel, or the order read again); a figure it did not give is not shown. Nothing about money. */
function CanceledRows({ order, lotSize }) {
  const status = describeOrderStatus(order.status);
  const filledOf = order.filledQuantity === null ? null : formatFilledOf(order.filledQuantity, order.quantity, lotSize);
  return (
    <>
      <DetailRow label="Nomor order">{formatOrderNumber(order.orderId)}</DetailRow>
      <DetailRow label="Order">{SIDES[order.side] ?? order.side} {order.symbol}</DetailRow>
      <DetailRow label="Status"><StatusBadge tone={status.tone} className="text-label">{status.label}</StatusBadge></DetailRow>
      {filledOf !== null ? <DetailRow label="Terisi">{filledOf}</DetailRow> : null}
      {order.version !== null ? <DetailRow label="Versi order">{order.version}</DetailRow> : null}
    </>
  );
}

/** What was asked, as the cancel request states it (the order number only: the quantity and price of the order are not part of the request). */
function AskedRows({ request, label }) {
  if (!request) return null;
  return <DetailRow label="Order yang dibatalkan">{formatOrderNumber(request.orderId)}{label ? `, ${label}` : ''}</DetailRow>;
}

/** The sentence of a cancelled order: what was cancelled and that the fills stay, from the order the server answered with. No money, no settlement, no claim about fees. */
function canceledSentence(order, lotSize) {
  const left = remainingQuantity(order.filledQuantity, order.quantity);
  if (order.filledQuantity === null || left === null) return 'Order ini sudah dibatalkan.';
  if (order.filledQuantity > 0 && left > 0) return `Sisa ${formatQuantity(left, lotSize)} sudah dibatalkan. ${formatQuantity(order.filledQuantity, lotSize)} yang sudah terisi tetap berlaku.`;
  if (order.filledQuantity === 0) return 'Order ini sudah dibatalkan. Tidak ada bagian yang terisi.';
  return 'Order ini sudah dibatalkan.';
}

/**
 * What became of a cancellation (organism; FigCraft s40 "Detail order 1042 · Sisa dibatalkan", and the states the design does not have), Batch 15b. It draws the state it is given (cancelController.getState()) and calls the callbacks it is given;
 * it has no request, no store, no router, no clock, no key and no arithmetic on money. It is NOT shown anywhere in the customer application: there is no customer result route. It exists for tests and for the development preview.
 *
 * Words it keeps to:
 *  - CANCELED says the order (or its remainder) was cancelled, from the order the server answered with, and that what was already filled stays. It says nothing about money released, settlement or fees (the contract has no such figure: CAN-05).
 *  - REJECTED says the cancellation was not processed, only for a refusal the contract establishes, and for STALE_VERSION offers "Periksa order lagi" (a read, then a new confirmation: never an automatic second cancel).
 *  - OUTCOME_UNCERTAIN says the result "belum dapat dipastikan": not cancelled, not still active. What the order itself says, when it was read without a receipt, is shown as a fact about the order and not as the result. Its one action is "Periksa status".
 *  - AUTH_REQUIRED says the sign-in ended before the cancellation was processed. `unavailable` (the attempt is gone, for example after the session changed) says the status can not be checked from here and points to the order list: no key is made.
 *
 * Accessibility: the heading takes keyboard focus when the panel appears or its state changes (the control the user pressed is gone, so focus would otherwise fall back to the page); the one exception is the step between OUTCOME_UNCERTAIN and RECOVERING,
 * where the check button stays and keeps the focus. ONE live region (`role=status`, atomic) holds the message and what changes when a check ends. While RECOVERING the check button is `aria-disabled` and `aria-busy`, NOT `disabled`, and its click does nothing.
 * Every state is told in words: no meaning rests on colour alone.
 *
 * @param {object} props
 * @param {{ status: string, attempt: object | null, outcome: object | null, recoveries?: number } | null} props.cancellation
 * @param {boolean} [props.unavailable] the attempt of this context is gone (see cancelController `lostOnSessionChange`)
 * @param {boolean} [props.canRetry] whether the SAME intent may be sent again (the model says: a request that never left, a 503 or a temporary refusal that made nothing, a 401)
 * @param {string} [props.label] the symbol the order is for ("DEMO-A")
 * @param {number | null} [props.lotSize]
 * @param {() => void} [props.onRecover] "Periksa status"
 * @param {() => void} [props.onRetry] "Coba lagi" (same intent)
 * @param {() => void} [props.onReview] "Periksa order lagi" (reads the order again, then asks for a new confirmation)
 * @param {() => void} [props.onClose] "Kembali"
 * @param {() => void} [props.onOpenOrders] "Buka Daftar order"
 */
export function CancelResultPanel({ cancellation, unavailable = false, canRetry = false, label = '', lotSize = null, onRecover, onRetry, onReview, onClose, onOpenOrders }) {
  const id = useId();
  const heading = useRef(null);
  const previous = useRef(null);
  const status = unavailable ? 'UNAVAILABLE' : cancellation?.status ?? 'IDLE';
  const outcome = cancellation?.outcome ?? null;
  const request = cancellation?.attempt?.request ?? null;

  useEffect(() => {
    const before = previous.current;
    previous.current = status;
    const staysOnButton = (before === 'OUTCOME_UNCERTAIN' && status === 'RECOVERING') || (before === 'RECOVERING' && status === 'OUTCOME_UNCERTAIN');
    if (!staysOnButton) heading.current?.focus();
  }, [status]);

  const back = <Button variant="secondary" onClick={onClose}>{label ? `Kembali ke ${label}` : 'Kembali'}</Button>;

  let title;
  let message;
  let detail = null; // inside the live region: what changes when a check ends, so a screen reader hears each new result
  let body = null;
  let actions;
  let warning = null;
  let note = null; // a neutral pointer, not a warning

  if (status === 'CANCELED' && outcome?.order) {
    title = 'Pembatalan berhasil dikonfirmasi server.';
    message = canceledSentence(outcome.order, lotSize);
    detail = (
      <>
        {outcome.recovered ? <span className="block">Status ini dipastikan lewat pemeriksaan ulang.</span> : null}
        {outcome.replayed ? <span className="block">Ini jawaban tersimpan dari permintaan yang sama; tidak ada pembatalan kedua.</span> : null}
      </>
    );
    body = <dl className="flex flex-col gap-3 rounded-md bg-bg px-4 py-3 text-body"><CanceledRows order={outcome.order} lotSize={lotSize} /></dl>;
    note = 'Kas dan daya beli terbaru dapat dilihat di Portofolio.';
    actions = back;
  } else if (status === 'OUTCOME_UNCERTAIN') {
    title = 'Hasil pembatalan belum pasti';
    message = 'Status pembatalan belum dapat dipastikan.';
    detail = (
      <>
        <span className="block">{UNCERTAIN_TEXT[outcome?.reason] ?? UNCERTAIN_TEXT.UNRECOGNIZED}</span>
        {outcome?.observation ? <span className="block">{observationText(outcome.observation)}</span> : null}
        {outcome?.retryAfterSeconds ? <span className="block">Server meminta menunggu sekitar {outcome.retryAfterSeconds} detik.</span> : null}
        {outcome?.recoveryAttempts ? <span className="block">Sudah diperiksa {outcome.recoveryAttempts} kali.</span> : null}
      </>
    );
    body = <dl className="flex flex-col gap-3 rounded-md bg-bg px-4 py-3 text-body"><AskedRows request={request} label={label} /></dl>;
    warning = 'Jangan anggap order sudah dibatalkan atau masih aktif. Periksa status dulu.';
    actions = (
      <>
        {back}
        <Button onClick={onRecover} aria-describedby={`${id}-warning`}>Periksa status</Button>
      </>
    );
  } else if (status === 'RECOVERING') {
    title = 'Memeriksa status pembatalan…';
    message = 'Sedang memeriksa ke server. Tidak ada pembatalan baru yang dikirim.';
    body = <dl className="flex flex-col gap-3 rounded-md bg-bg px-4 py-3 text-body"><AskedRows request={request} label={label} /></dl>;
    actions = (
      <>
        {back}
        <Button aria-disabled="true" aria-busy="true" className="!bg-action-disabled !text-ink-2 cursor-progress hover:!bg-action-disabled">Memeriksa…</Button>
      </>
    );
  } else if (status === 'CANCELLING') {
    title = 'Membatalkan sisa order…';
    message = 'Permintaan sedang dikirim. Tunggu jawaban server.';
    body = <dl className="flex flex-col gap-3 rounded-md bg-bg px-4 py-3 text-body"><AskedRows request={request} label={label} /></dl>;
    actions = <Button aria-disabled="true" aria-busy="true" className="!bg-action-disabled !text-ink-2 cursor-progress hover:!bg-action-disabled">Membatalkan…</Button>;
  } else if (status === 'REJECTED') {
    title = 'Pembatalan tidak diproses';
    message = `${REJECTED_TEXT[outcome?.category] ?? 'Server menolak pembatalan ini.'}${outcome?.recovered ? ' Ini dipastikan lewat pemeriksaan ulang.' : ''}`;
    body = <dl className="flex flex-col gap-3 rounded-md bg-bg px-4 py-3 text-body"><AskedRows request={request} label={label} /></dl>;
    actions = (
      <>
        {back}
        {outcome?.category === 'STALE_VERSION' ? <Button onClick={onReview}>Periksa order lagi</Button> : null}
        {canRetry ? <Button onClick={onRetry}>Coba lagi</Button> : null}
      </>
    );
  } else if (status === 'AUTH_REQUIRED') {
    title = 'Perlu masuk lagi';
    message = 'Sesi masuk berakhir sebelum pembatalan diproses.';
    actions = (
      <>
        {back}
        {canRetry ? <Button onClick={onRetry}>Coba lagi</Button> : null}
      </>
    );
  } else if (status === 'UNAVAILABLE') {
    title = 'Status pembatalan sebelumnya tidak dapat diperiksa';
    message = 'Sesi atau akun berubah, sehingga catatan pembatalan terakhir tidak lagi tersimpan di aplikasi ini. Pembatalan mungkin sudah diproses.';
    warning = 'Periksa status order di Daftar order sebelum membatalkan lagi.';
    actions = (
      <>
        {back}
        <Button onClick={onOpenOrders}>Buka Daftar order</Button>
      </>
    );
  } else {
    return null; // IDLE, CONFIRMING (the dialog draws that), or a CANCELED state without an order: nothing to say
  }

  return (
    <section aria-labelledby={`${id}-title`} aria-busy={status === 'RECOVERING' || status === 'CANCELLING' ? 'true' : undefined} className="flex w-full min-w-0 flex-col gap-4">
      <h2 ref={heading} id={`${id}-title`} tabIndex={-1} className="text-section text-ink outline-none">{title}</h2>
      <div role="status" aria-atomic="true" className="flex flex-col gap-1 text-body text-ink-2">
        <span className="block">{message}</span>
        {detail}
      </div>
      {body}
      {note ? <p className="text-label text-ink-2">{note}</p> : null}
      {warning ? <p id={`${id}-warning`} className="rounded-md bg-warning-soft px-4 py-3 text-label text-warning">{warning}</p> : null}
      <div className="flex flex-wrap justify-end gap-3">{actions}</div>
    </section>
  );
}
