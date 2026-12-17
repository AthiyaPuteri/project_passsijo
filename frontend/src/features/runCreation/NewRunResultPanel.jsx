import { useEffect, useId, useRef } from 'react';
import { Button, DetailRow, MoneyText, Timestamp } from '../../components/index.js';

const UNCERTAIN_TEXT = Object.freeze({
  NETWORK: 'Koneksi terputus setelah permintaan dikirim. Run baru mungkin sudah dimulai, mungkin belum.',
  TIMEOUT: 'Server terlalu lama menjawab setelah permintaan dikirim. Run baru mungkin sudah dimulai, mungkin belum.',
  ABORTED: 'Pengiriman terhenti sebelum ada jawaban. Run baru mungkin sudah dimulai, mungkin belum.',
  UNREADABLE_RESPONSE: 'Jawaban server tidak dapat dibaca. Run baru mungkin sudah dimulai.',
  OUTCOME_UNCONFIRMED: 'Server sendiri belum memastikan hasilnya.',
  IN_PROGRESS: 'Server masih memproses permintaan ini.',
  UNRECOGNIZED: 'Server menjawab dengan sesuatu yang belum dikenali, jadi hasilnya belum dapat dipastikan.',
  RECEIPT_NOT_FOUND: 'Pemeriksaan belum menemukan hasil. Itu belum berarti run baru tidak dimulai: mungkin belum sampai, mungkin masih diproses.',
  RECEIPT_UNREADABLE: 'Jawaban pemeriksaan tidak dapat dipercaya, jadi hasilnya tetap belum pasti.',
  RECEIPT_ACCOUNT_MISSING: 'Catatan permintaan ada, tetapi akunnya belum dapat ditemukan. Hasilnya tetap belum pasti.',
  RECEIPT_ACCOUNT_MISMATCH: 'Catatan permintaan menunjuk ke akun yang tidak cocok. Hasilnya tetap belum pasti.',
  RECEIPT_ACCOUNT_CONTRADICTS: 'Catatan permintaan dan daftar run akun saat ini tidak sejalan, jadi hasilnya tetap belum pasti.',
  RECOVERY_AUTH_REQUIRED: 'Pemeriksaan butuh masuk (login) yang masih berlaku. Run baru mungkin sudah dimulai.',
  SERVER_UNAVAILABLE: 'Server sedang tidak tersedia untuk pemeriksaan. Run baru mungkin sudah dimulai.',
});

const REJECTED_TEXT = Object.freeze({
  // The server's own sentence (OpenAPI): the run has open orders, reservations, unsettled trades or pending transfers. The details (how many, which) are not readable by the app (RUN-11), so none is shown.
  BLOCKED: 'Server belum bisa memulai run baru: run ini masih punya order terbuka, dana yang masih ditahan, transaksi yang belum diselesaikan, atau transfer yang menunggu. Rincian jumlahnya belum dapat ditampilkan di sini. Selesaikan atau batalkan yang masih berjalan, lalu mulai lagi.',
  RUN_CLOSED: 'Run ini sudah berakhir karena sudah diganti run lain. Tidak ada run baru yang dibuat dari permintaan ini. Muat ulang halaman untuk melihat run yang aktif.',
  ACCOUNT_NOT_ACTIVE: 'Akun ini sedang tidak bisa dipakai untuk memulai run baru.',
  KEY_CONFLICT: 'Permintaan ini bentrok dengan permintaan sebelumnya. Muat ulang halaman untuk melihat run yang aktif.',
  NOT_FOUND: 'Akun atau run ini tidak ditemukan.',
  INPUT: 'Server menolak permintaan run baru. Muat ulang halaman, lalu coba lagi.',
  UNAVAILABLE_NOW: 'Layanan sedang tidak tersedia. Run baru belum dimulai.',
  NOT_SENT: 'Permintaan tidak sempat dikirim. Run baru belum dimulai.',
});

const runWord = (id) => `Run ${id}`;

/** What the server said about the new run, exactly as given; a figure it did not give is not shown. Nothing is computed, and nothing about cash, positions or performance of the new run is said but the server's own starting cash. */
function CreatedRows({ run }) {
  return (
    <>
      <DetailRow label="Run yang ditutup">{runWord(run.previousPaperRunId)}</DetailRow>
      <DetailRow label="Run baru">{runWord(run.paperRunId)}</DetailRow>
      {run.startedAt ? <DetailRow label="Dimulai"><Timestamp value={run.startedAt} kind="datetime" /></DetailRow> : null}
      {run.startingCash ? <DetailRow label="Modal awal (menurut server)"><MoneyText value={run.startingCash} /></DetailRow> : null}
      {run.rulesVersion ? <DetailRow label="Versi aturan">{run.rulesVersion}</DetailRow> : null}
    </>
  );
}

/** What was asked, as the request states it: only which run was to be replaced. */
function AskedRows({ request }) {
  if (!request) return null;
  return <DetailRow label="Run yang akan ditutup">{runWord(request.currentPaperRunId)}</DetailRow>;
}

/** What the account's runs said when they were read without a receipt: a fact about the account, never the result of this request. */
function observationText(observation) {
  const active = Number.isSafeInteger(observation.activeRunId) ? `run aktif akun ini adalah ${runWord(observation.activeRunId)}` : 'akun ini tidak punya run aktif';
  return `Saat diperiksa, ${active}. Itu belum menunjukkan apakah permintaan ini yang memulainya.`;
}

/**
 * What became of a "Mulai run baru" (organism; FigCraft s42 for the blocked state, and the states the design does not have), Batch 15c. It draws the state it is given (newRunController.getState()) and calls the callbacks it is given; it has no request, no store, no router,
 * no clock, no key and no arithmetic. It is NOT shown anywhere in the customer application: there is no customer result route. It exists for tests and for the development preview.
 *
 * Words it keeps to:
 *  - CREATED says the server confirmed a new run, that the old run is CLOSED and its history stays. It shows the figures the server gave (a start time, a starting cash "menurut server", a rules version) and no other: nothing about the cash, positions or performance of the new run is
 *    made up, and nothing is said to be deleted. (FigCraft's deleted-order count, released funds and reset fee do not exist in the contract.)
 *  - REJECTED says the new run was not started, only for a refusal the contract establishes. BLOCKED lists the server's own reasons in general words, with no count and no order number (RUN-11), and offers "Lihat order terbuka" (a navigation, not a check).
 *  - OUTCOME_UNCERTAIN says it is "belum pasti": the old run is neither still running nor replaced as far as this screen knows. What the account's runs say, read without a receipt, is shown as a fact about the account. Its one action is "Periksa status".
 *  - AUTH_REQUIRED says the sign-in ended before the request was processed. `unavailable` (the attempt is gone, for example after the session changed) says the status can not be checked from here and points to the portfolio: no key is made.
 *
 * Accessibility: the heading takes keyboard focus when the panel appears or its state changes (the control the user pressed is gone), except between OUTCOME_UNCERTAIN and RECOVERING, where the check button stays and keeps the focus. ONE live region (`role=status`, atomic)
 * holds the message and what changes when a check ends. While RECOVERING the check button is `aria-disabled` and `aria-busy`, NOT `disabled`, and its click does nothing. Every state is told in words: no meaning rests on colour alone.
 *
 * @param {object} props
 * @param {{ status: string, attempt: object | null, outcome: object | null, recoveries?: number } | null} props.runState
 * @param {boolean} [props.unavailable] the attempt of this context is gone (see newRunController `lostOnSessionChange`)
 * @param {boolean} [props.canRetry] whether the SAME intent may be sent again (the model says: a request that never left, a 503 that made nothing, a 401)
 * @param {() => void} [props.onRecover] "Periksa status"
 * @param {() => void} [props.onRetry] "Coba lagi" (same intent)
 * @param {() => void} [props.onClose] "Kembali"
 * @param {() => void} [props.onOpenOrders] "Lihat order terbuka" (BLOCKED) / "Buka Portofolio" (unavailable)
 */
export function NewRunResultPanel({ runState, unavailable = false, canRetry = false, onRecover, onRetry, onClose, onOpenOrders }) {
  const id = useId();
  const heading = useRef(null);
  const previous = useRef(null);
  const status = unavailable ? 'UNAVAILABLE' : runState?.status ?? 'IDLE';
  const outcome = runState?.outcome ?? null;
  const request = runState?.attempt?.request ?? null;

  useEffect(() => {
    const before = previous.current;
    previous.current = status;
    const staysOnButton = (before === 'OUTCOME_UNCERTAIN' && status === 'RECOVERING') || (before === 'RECOVERING' && status === 'OUTCOME_UNCERTAIN');
    if (!staysOnButton) heading.current?.focus();
  }, [status]);

  const back = <Button variant="secondary" onClick={onClose}>Kembali</Button>;

  let title;
  let message;
  let detail = null; // inside the live region: what changes when a check ends, so a screen reader hears each new result
  let body = null;
  let actions;
  let warning = null;
  let note = null; // a neutral pointer, not a warning

  if (status === 'CREATED' && outcome?.run) {
    title = 'Run baru dikonfirmasi server.';
    message = `${runWord(outcome.run.previousPaperRunId)} sudah ditutup dan riwayatnya tetap tersimpan. ${runWord(outcome.run.paperRunId)} dimulai.`;
    detail = (
      <>
        {outcome.recovered ? <span className="block">Status ini dipastikan lewat pemeriksaan ulang.</span> : null}
        {outcome.replayed ? <span className="block">Ini jawaban tersimpan dari permintaan yang sama; tidak ada run ketiga.</span> : null}
      </>
    );
    body = <dl className="flex flex-col gap-3 rounded-md bg-bg px-4 py-3 text-body"><CreatedRows run={outcome.run} /></dl>;
    note = 'Kas, posisi, dan kinerja run baru dibaca dari server; angkanya tidak dihitung di layar ini.';
    actions = back;
  } else if (status === 'OUTCOME_UNCERTAIN') {
    title = 'Hasil run baru belum pasti';
    message = 'Belum dapat dipastikan apakah run baru sudah dimulai.';
    detail = (
      <>
        <span className="block">{UNCERTAIN_TEXT[outcome?.reason] ?? UNCERTAIN_TEXT.UNRECOGNIZED}</span>
        {outcome?.observation ? <span className="block">{observationText(outcome.observation)}</span> : null}
        {outcome?.retryAfterSeconds ? <span className="block">Server meminta menunggu sekitar {outcome.retryAfterSeconds} detik.</span> : null}
        {outcome?.recoveryAttempts ? <span className="block">Sudah diperiksa {outcome.recoveryAttempts} kali.</span> : null}
      </>
    );
    body = <dl className="flex flex-col gap-3 rounded-md bg-bg px-4 py-3 text-body"><AskedRows request={request} /></dl>;
    warning = 'Jangan anggap run lama masih berjalan atau run baru sudah ada. Periksa status dulu.';
    actions = (
      <>
        {back}
        <Button onClick={onRecover} aria-describedby={`${id}-warning`}>Periksa status</Button>
      </>
    );
  } else if (status === 'RECOVERING') {
    title = 'Memeriksa status run baru…';
    message = 'Sedang memeriksa ke server. Tidak ada permintaan run baru yang dikirim.';
    body = <dl className="flex flex-col gap-3 rounded-md bg-bg px-4 py-3 text-body"><AskedRows request={request} /></dl>;
    actions = (
      <>
        {back}
        <Button aria-disabled="true" aria-busy="true" className="!bg-action-disabled !text-ink-2 cursor-progress hover:!bg-action-disabled">Memeriksa…</Button>
      </>
    );
  } else if (status === 'CREATING') {
    title = 'Memulai run baru…';
    message = 'Permintaan sedang dikirim. Tunggu jawaban server.';
    body = <dl className="flex flex-col gap-3 rounded-md bg-bg px-4 py-3 text-body"><AskedRows request={request} /></dl>;
    actions = <Button aria-disabled="true" aria-busy="true" className="!bg-action-disabled !text-ink-2 cursor-progress hover:!bg-action-disabled">Memulai…</Button>;
  } else if (status === 'REJECTED') {
    title = 'Run baru tidak dimulai';
    message = `${REJECTED_TEXT[outcome?.category] ?? 'Server menolak permintaan run baru.'}${outcome?.recovered ? ' Ini dipastikan lewat pemeriksaan ulang.' : ''}`;
    body = <dl className="flex flex-col gap-3 rounded-md bg-bg px-4 py-3 text-body"><AskedRows request={request} /></dl>;
    actions = (
      <>
        {back}
        {outcome?.category === 'BLOCKED' ? <Button onClick={onOpenOrders}>Lihat order terbuka</Button> : null}
        {canRetry ? <Button onClick={onRetry}>Coba lagi</Button> : null}
      </>
    );
  } else if (status === 'AUTH_REQUIRED') {
    title = 'Perlu masuk lagi';
    message = 'Sesi masuk berakhir sebelum permintaan diproses.';
    actions = (
      <>
        {back}
        {canRetry ? <Button onClick={onRetry}>Coba lagi</Button> : null}
      </>
    );
  } else if (status === 'UNAVAILABLE') {
    title = 'Status run baru sebelumnya tidak dapat diperiksa';
    message = 'Sesi atau akun berubah, sehingga catatan permintaan terakhir tidak lagi tersimpan di aplikasi ini. Run baru mungkin sudah dimulai.';
    warning = 'Periksa Portofolio untuk run yang aktif sebelum memulai run baru lagi.';
    actions = (
      <>
        {back}
        <Button onClick={onOpenOrders}>Buka Portofolio</Button>
      </>
    );
  } else {
    return null; // IDLE, CONFIRMING (the dialog draws that), or a CREATED state without a run: nothing to say
  }

  return (
    <section aria-labelledby={`${id}-title`} aria-busy={status === 'RECOVERING' || status === 'CREATING' ? 'true' : undefined} className="flex w-full min-w-0 flex-col gap-4">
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
