import { useId, useState } from 'react';
import { Button, InlineNotice, StatusBadge, Timestamp } from '../../components/index.js';
import { useT } from '../../i18n/index.js';
import { ONBOARDING_MESSAGES } from './messages.js';

/**
 * Step 1 of the onboarding: "Baca dan setujui ketentuan" (organism; prototype s9/s10, as far as the contract and the legal-content rule allow).
 *
 * It shows what the SERVER lists for the terms (version, publication time, the customer's standing) and nothing else about them: no legal wording is written here (D-04).
 *   - `content` is the approved terms text of this version that the route supplies (features/legal/useLegalText.js) or null. While it is null the step says so, has NO acceptance checkbox and a DISABLED button with the reason written next to it. There is no other control that records a decision.
 *   - With `content`, the customer reads it, ticks "Saya sudah membaca dan menyetujui…" (about THAT title and version) and presses "Setujui dan lanjutkan": the only moment a decision is sent.
 *   - A draft (`content.draft`, the demo only) is announced as one above the text; its title says it too, so the tick is about a draft.
 * The checkbox belongs to one version: when the server lists another version the box is a new one (key), so a decision is never sent for a version that was not read.
 * Not here: the privacy policy (no purpose code in the contract) and the weekly research e-mail (D-11): neither is a decision this step can record.
 *
 * @param {object} props
 * @param {ReturnType<typeof import('./onboardingModel.js').describeTerms>} props.terms
 * @param {{ title: string, text: string, draft?: boolean } | null} props.content the terms text, or null (unavailable)
 * @param {boolean} props.busy a request is on the wire
 * @param {{ tone: 'success' | 'uncertain' | 'error', recheck: boolean, text: string } | null} props.notice
 * @param {() => void} props.onAccept
 * @param {() => void} props.onRecheck a READ
 * @param {() => void} props.onDismissNotice
 */
export function ConsentStep({ terms, content, busy, notice, onAccept, onRecheck, onDismissNotice }) {
  const headingId = useId();
  const reasonId = useId();
  const t = useT(ONBOARDING_MESSAGES);
  return (
    <section aria-labelledby={headingId} className="mo-enter rounded-card border border-line bg-panel p-6 sm:p-10">
      <h2 id={headingId} className="text-section text-ink">{t('terms.title')}</h2>
      <p className="mt-2 text-body text-ink-2">{t('terms.lead')}</p>

      <h3 className="mt-6 text-sub text-ink">{t('terms.required')}</h3>
      <div className="mt-3 flex flex-col gap-2 rounded-md bg-bg px-4 py-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <p className="text-body text-ink">{t('terms.name')}</p>
          <StatusBadge tone={terms.standingTone}>{terms.standingLabel}</StatusBadge>
        </div>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-label text-ink-2">
          <dt>{t('terms.version')}</dt>
          <dd className="text-ink">{terms.version}</dd>
          <dt>{t('terms.published')}</dt>
          <dd className="text-ink"><Timestamp value={terms.publishedAt} /></dd>
          {terms.decidedAt ? (
            <>
              <dt>{t('terms.lastDecision')}</dt>
              <dd className="text-ink"><Timestamp value={terms.decidedAt} /></dd>
            </>
          ) : null}
        </dl>
        {terms.outdated ? <p className="text-label text-ink-2">{t('terms.outdated')}</p> : null}
      </div>

      {notice ? (
        <InlineNotice
          className="mt-4"
          tone={notice.tone}
          action={notice.recheck ? { label: t('recheck'), onClick: onRecheck, disabled: busy } : undefined}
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
            {t('terms.noContent')}
          </InlineNotice>
          <div className="mt-6 flex flex-col gap-2">
            <div>
              <Button disabled aria-describedby={reasonId}>{t('terms.accept')}</Button>
            </div>
            <p id={reasonId} className="text-label text-ink-2">{t('terms.noContentReason')}</p>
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
  const t = useT(ONBOARDING_MESSAGES);
  return (
    <form
      noValidate
      className="mt-6 flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (canSubmit) onAccept();
      }}
    >
      {content.draft ? <InlineNotice tone="info">{t('terms.draft')}</InlineNotice> : null}
      <div>
        <h3 id={textId} className="text-sub text-ink">{content.title}</h3>
        <div tabIndex={0} role="region" aria-labelledby={textId} className="focus-ring mt-2 max-h-64 overflow-y-auto whitespace-pre-line rounded-md border border-line px-4 py-3 text-body text-ink">{content.text}</div>
      </div>
      <label htmlFor={checkId} className="flex min-h-11 items-start gap-3 text-body text-ink">
        <input id={checkId} type="checkbox" checked={read} onChange={(event) => setRead(event.target.checked)} className="focus-ring mt-1 size-5" />
        <span>{t('terms.confirm', { title: content.title, version: terms.version })}</span>
      </label>
      <div className="flex flex-col gap-2">
        <div>
          <Button type="submit" loading={busy} loadingLabel={t('terms.recording')} disabled={!canSubmit} aria-describedby={canSubmit ? undefined : reasonId}>{t('terms.accept')}</Button>
        </div>
        {!canSubmit && !busy ? (
          <p id={reasonId} className="text-label text-ink-2">
            {t(terms.permitted ? 'terms.alreadyAccepted' : !terms.canAccept ? 'terms.notAllowed' : 'terms.tick')}
          </p>
        ) : null}
      </div>
    </form>
  );
}
