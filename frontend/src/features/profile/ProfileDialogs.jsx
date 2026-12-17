import { useState } from 'react';
import { Button, FormField, ModalFrame } from '../../components/index.js';
import { REPORT_DETAIL_MAX } from '../../utils/profileContract.js';
import { REASON_WORDS } from './profileModel.js';
import { TextArea } from './TextArea.jsx';

const PAGE_TITLE = 'profil-title'; // of the profile page; another page names its own
const stay = () => {};

/** Asks before a block: it ends follows both ways, and opening the block again does not bring them back. */
export function BlockDialog({ name, pending, message, onConfirm, onClose }) {
  return (
    <ModalFrame labelledBy="blokir-title" describedBy="blokir-text" returnFocusId={PAGE_TITLE} onClose={pending ? stay : onClose}>
      <h2 id="blokir-title" tabIndex={-1} className="break-words text-section text-ink outline-none">Blokir {name}?</h2>
      <p id="blokir-text" className="text-body text-ink-2">Anda dan orang ini tidak akan melihat postingan satu sama lain. Jika salah satu dari Anda mengikuti yang lain, itu juga berakhir dan tidak kembali saat blokir dibuka.</p>
      {message ? <p role="alert" className="text-label text-loss">{message}</p> : null}
      <div className="flex flex-wrap gap-3">
        <Button onClick={onConfirm} loading={pending} loadingLabel="Memblokir…">Blokir</Button>
        <Button variant="secondary" onClick={onClose} disabled={pending}>Batal</Button>
      </div>
    </ModalFrame>
  );
}

/**
 * Report one post or reply. The report names the revision that was on the screen when the dialog opened, so a later edit does not change what was reported.
 *
 * @param {object} props
 * @param {{ postId: number, revisionNo: number, parentPostId: number | null }} props.post
 * @param {boolean} props.pending
 * @param {string | undefined} props.message why it failed
 * @param {(report: { postId: number, revisionNo: number, reasonCode: string, detail: string | null }) => Promise<{ ok: boolean }>} props.onReport
 * @param {() => void} props.onClose
 * @param {string} [props.returnFocusId] the heading of the page it is on
 */
export function ReportDialog({ post, pending, message, onReport, onClose, returnFocusId = PAGE_TITLE }) {
  const noun = post.parentPostId === null ? 'postingan' : 'balasan';
  const [reasonCode, setReasonCode] = useState(null);
  const [detail, setDetail] = useState('');
  const [problems, setProblems] = useState({});
  const [sent, setSent] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    if (pending) return;
    const text = detail.trim();
    const found = {};
    if (reasonCode === null) found.reason = 'Pilih satu alasan.';
    if (text.length > REPORT_DETAIL_MAX) found.detail = `Penjelasan terlalu panjang. Paling banyak ${REPORT_DETAIL_MAX} karakter.`;
    setProblems(found);
    if (found.reason || found.detail) return;
    const result = await onReport({ postId: post.postId, revisionNo: post.revisionNo, reasonCode, detail: text || null });
    if (result.ok) setSent(true);
  };

  return (
    <ModalFrame labelledBy="lapor-title" returnFocusId={returnFocusId} onClose={pending ? stay : onClose}>
      <h2 id="lapor-title" tabIndex={-1} className="text-section text-ink outline-none">{sent ? 'Laporan terkirim' : `Laporkan ${noun}`}</h2>
      {sent ? (
        <>
          <p role="status" className="text-body text-ink-2">Tim moderasi akan memeriksa versi {noun} yang Anda lihat. {noun === 'balasan' ? 'Balasan' : 'Postingan'} tetap tampil sampai ada keputusan.</p>
          <div><Button onClick={onClose}>Tutup</Button></div>
        </>
      ) : (
        <form noValidate onSubmit={submit} className="flex flex-col gap-5">
          <fieldset aria-describedby={problems.reason ? 'lapor-alasan' : undefined}>
            <legend className="text-label text-ink">Alasan <span className="text-ink-2">(wajib)</span></legend>
            <div className="mt-2 flex flex-col">
              {Object.entries(REASON_WORDS).map(([code, words]) => (
                <label key={code} className="flex min-h-11 cursor-pointer items-center gap-3 text-body text-ink">
                  <input type="radio" name="reasonCode" value={code} checked={reasonCode === code} onChange={() => setReasonCode(code)} className="focus-ring size-5 shrink-0 rounded-pill accent-primary" />
                  {words}
                </label>
              ))}
            </div>
            {problems.reason ? <p id="lapor-alasan" role="alert" className="mt-1 text-label text-loss">{problems.reason}</p> : null}
          </fieldset>
          <FormField label="Penjelasan" error={problems.detail} hint="Boleh dikosongkan.">
            {(control) => <TextArea {...control} name="detail" rows={3} value={detail} onChange={(event) => setDetail(event.target.value)} />}
          </FormField>
          {message ? <p role="alert" className="text-label text-loss">{message}</p> : null}
          <div className="flex flex-wrap gap-3">
            <Button type="submit" loading={pending} loadingLabel="Mengirim…">Kirim laporan</Button>
            <Button variant="secondary" onClick={onClose} disabled={pending}>Batal</Button>
          </div>
        </form>
      )}
    </ModalFrame>
  );
}
