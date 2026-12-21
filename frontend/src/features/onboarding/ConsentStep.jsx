import { useId, useState } from 'react';
import { Button, InlineNotice, StatusBadge, Timestamp } from '../../components/index.js';

/**
 * Step 1 of the onboarding: "Baca dan setujui ketentuan" (organism; prototype s9/s10, as far as the contract and the legal-content rule allow).
 *
 * It shows what the SERVER lists for the terms (version, publication time, the customer's standing) and nothing else about them: no legal wording is written here (D-04).
 *   - `content` is the authoritative terms text (termsContent.js) or null. While it is null the step says so, has NO acceptance checkbox and a DISABLED button with the reason written next to it. There is no other control that records a decision.
 *   - With `content`, the customer reads it, ticks "Saya sudah membaca dan menyetujui…" (about THAT title and version) and presses "Setujui dan lanjutkan": the only moment a decision is sent.
 * The checkbox belongs to one version: when the server lists another version the box is a new one (key), so a decision is never sent for a version that was not read.
 * Not here: the privacy policy (no purpose code in the contract) and the weekly research e-mail (D-11): neither is a decision this step can record.
 *
 * @param {object} props
 * @param {ReturnType<typeof import('./onboardingModel.js').describeTerms>} props.terms
 * @param {{ title: string, text: string } | null} props.content authoritative text, or null (unavailable)
 * @param {boolean} props.busy a request is on the wire
 * @param {{ tone: 'success' | 'uncertain' | 'error', recheck: boolean, text: string } | null} props.notice
 * @param {() => void} props.onAccept
 * @param {() => void} props.onRecheck a READ
 * @param {() => void} props.onDismissNotice
 */
export function ConsentStep({ terms, content, busy, notice, onAccept, onRecheck, onDismissNotice }) {
  const headingId = useId();
  const reasonId = useId();
  return (
    <section aria-labelledby={headingId} className="mo-enter rounded-[40px] border border-line bg-panel p-6 sm:p-10">
      <h2 id={headingId} className="text-section text-ink">Baca dan setujui ketentuan</h2>
      <p className="mt-2 text-body text-ink-2">Ketentuan ini berlaku untuk akun simulasi BIONS. Versi yang Anda setujui dicatat bersama persetujuan Anda.</p>

      <h3 className="mt-6 text-sub text-ink">Wajib untuk memakai BIONS</h3>
      <div className="mt-3 flex flex-col gap-2 rounded-md bg-bg px-4 py-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <p className="text-body text-ink">Syarat penggunaan simulasi</p>
          <StatusBadge tone={terms.standingTone}>{terms.standingLabel}</StatusBadge>
        </div>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-label text-ink-2">
          <dt>Versi</dt>
          <dd className="text-ink">{terms.version}</dd>
          <dt>Diterbitkan</dt>
          <dd className="text-ink"><Timestamp value={terms.publishedAt} /></dd>
          {terms.decidedAt ? (
            <>
              <dt>Keputusan terakhir</dt>
              <dd className="text-ink"><Timestamp value={terms.decidedAt} /></dd>
            </>
          ) : null}
        </dl>
        {terms.outdated ? <p className="text-label text-ink-2">Keputusan Anda sebelumnya untuk versi yang lebih lama. Versi ini perlu diputuskan ulang.</p> : null}
      </div>

      {notice ? (
        <InlineNotice
          className="mt-4"
          tone={notice.tone}
          action={notice.recheck ? { label: 'Periksa lagi', onClick: onRecheck, disabled: busy } : undefined}
          onDismiss={notice.recheck ? undefined : onDismissNotice}
        >
          {notice.text}
        </InlineNotice>
      ) : null}

      {content ? (
        <AcceptForm key={terms.version} terms={terms} content={content} busy={busy} onAccept={onAccept} reasonId={reasonId} />
      ) : (
        <>
          <InlineNotice className="mt-4" tone="info">
            Isi ketentuan belum tersedia di versi ini, sehingga persetujuan belum dapat dicatat. Langkah ini belum bisa dilanjutkan.
          </InlineNotice>
          <div className="mt-6 flex flex-col gap-2">
            <div>
              <Button disabled aria-describedby={reasonId}>Setujui dan lanjutkan</Button>
            </div>
            <p id={reasonId} className="text-label text-ink-2">Belum bisa dilanjutkan: teks ketentuan yang resmi belum tersedia, jadi tidak ada yang dapat Anda baca dan setujui.</p>
          </div>
        </>
      )}
    </section>
  );
}

function AcceptForm({ terms, content, busy, onAccept, reasonId }) {
  const [read, setRead] = useState(false);
  const checkId = useId();
  const textId = useId();
  const canSubmit = read && terms.canAccept && !terms.permitted && !busy;
  return (
    <form
      noValidate
      className="mt-6 flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (canSubmit) onAccept();
      }}
    >
      <div>
        <h3 id={textId} className="text-sub text-ink">{content.title}</h3>
        <div tabIndex={0} role="region" aria-labelledby={textId} className="focus-ring mt-2 max-h-64 overflow-y-auto whitespace-pre-line rounded-md border border-line px-4 py-3 text-body text-ink">{content.text}</div>
      </div>
      <label htmlFor={checkId} className="flex min-h-11 items-start gap-3 text-body text-ink">
        <input id={checkId} type="checkbox" checked={read} onChange={(event) => setRead(event.target.checked)} className="focus-ring mt-1 size-5" />
        <span>Saya sudah membaca dan menyetujui {content.title} versi {terms.version}.</span>
      </label>
      <div className="flex flex-col gap-2">
        <div>
          <Button type="submit" loading={busy} loadingLabel="Mencatat…" disabled={!canSubmit} aria-describedby={canSubmit ? undefined : reasonId}>Setujui dan lanjutkan</Button>
        </div>
        {!canSubmit && !busy ? (
          <p id={reasonId} className="text-label text-ink-2">
            {terms.permitted ? 'Versi ini sudah Anda setujui.' : !terms.canAccept ? 'Server tidak mengizinkan persetujuan untuk ketentuan ini.' : 'Centang kotak di atas untuk melanjutkan.'}
          </p>
        ) : null}
      </div>
    </form>
  );
}
