import { useState } from 'react';
import { AgreeCheck, Button, Disclosure, EmptyState, ErrorState, InlineNotice, LoadingState, ModalFrame, Reveal, StatusBadge, Timestamp } from '../../components/index.js';
import { useT } from '../../i18n/index.js';
import { SETTINGS_MESSAGES } from './messages.js';
import { SettingsCard } from './SettingsCard.jsx';

function Section({ title, titleId, section, loadingLabel, errorTitle, empty, children }) {
  const t = useT(SETTINGS_MESSAGES);
  return (
    <SettingsCard labelledBy={titleId}>
      <h2 id={titleId} className="text-section text-ink">{title}</h2>
      <Reveal status={section.status}>
      {section.status === 'loading' ? <LoadingState embedded label={loadingLabel} shape="text" rows={3} className="mt-6 min-h-[160px]" /> : null}
      {section.status === 'error' ? (
        <ErrorState embedded className="mt-6" title={errorTitle} message={section.errorMessage} requestId={section.error?.requestId ?? null} onRetry={section.retry} retrying={section.retrying} />
      ) : null}
      {section.status === 'ready' && empty ? <EmptyState embedded className="mt-6" title={empty.title} description={empty.description} /> : null}
      {section.status === 'ready' && !empty ? (
        <>
          {section.stale ? <p role="status" className="mt-4 rounded-md bg-warning-soft px-4 py-3 text-label text-warning">{t('stale')}</p> : null}
          {children}
        </>
      ) : null}
      </Reveal>
    </SettingsCard>
  );
}

/**
 * The "Notifikasi & izin" tab (FigCraft s32): per channel whether it is on, and behind "Pilih jenis" a switch per kind of notice; then the policies with the customer's standing, and a button to give or withdraw an optional
 * consent. A consent without a text can not be given again here, so withdrawing it asks first. A channel that is not delivered yet has no switches. It draws what it is given and fetches nothing; the switches and buttons only call callbacks.
 *
 * @param {{ view: { preferences: object, consents: object, changes: ReturnType<typeof import('./useSettingChanges.js').useSettingChanges> } }} props
 */
export function NotificationSettingsPanel({ view }) {
  const { preferences, consents, changes } = view;
  const { busy, notice } = changes;
  const channels = preferences.data?.channels ?? [];
  const noPreferences = preferences.status === 'ready' && !preferences.data.offered;
  const [asked, setAsked] = useState(null); // the consent whose withdrawal is being confirmed
  const t = useT(SETTINGS_MESSAGES);
  return (
    <div className="flex flex-col gap-6">
      {notice ? <InlineNotice tone={notice.tone} onDismiss={changes.onDismissNotice}>{notice.text}</InlineNotice> : null}
      <Section title={t('prefs.title')} titleId="notifikasi-saluran-title" section={preferences} loadingLabel={t('prefs.loading')} errorTitle={t('prefs.error')}
        empty={noPreferences ? { title: t('prefs.emptyTitle'), description: t('prefs.emptyText') } : null}>
        <ul aria-label={t('prefs.list')} className="mt-6 divide-y divide-line">
          {channels.map((channel) => (
            <li key={channel.id} className="py-3">
              <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
                <p className="text-body font-bold text-ink">{channel.label}</p>
                <StatusBadge tone={channel.tone}>{channel.status}</StatusBadge>
              </div>
              {channel.rows.length > 0 ? (
                <Disclosure label={<><span aria-hidden="true">{t('prefs.choose')}</span><span className="sr-only">{t('prefs.chooseFor', { name: channel.label })}</span></>}>
                  <div role="group" aria-label={channel.label} className="grid gap-x-6 sm:grid-cols-2">
                  {channel.rows.map((row) => {
                    const pressed = busy?.id === `${row.category}:${channel.id}`;
                    return <AgreeCheck key={row.category} label={row.label} checked={pressed ? busy.enabled : row.enabled} disabled={row.locked || preferences.stale || (busy !== null && !pressed)} onChange={(enabled) => changes.onSwitch(channel.id, row.category, enabled)} />;
                  })}
                  </div>
                </Disclosure>
              ) : null}
            </li>
          ))}
        </ul>
      </Section>

      <Section title={t('consents.title')} titleId="kebijakan-title" section={consents} loadingLabel={t('consents.loading')} errorTitle={t('consents.error')}
        empty={consents.status === 'ready' && consents.data.rows.length === 0 ? { title: t('consents.emptyTitle'), description: t('consents.emptyText') } : null}>
        <ul aria-label={t('consents.list')} className="mt-6 divide-y divide-line">
          {consents.data?.rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3">
              <div className="min-w-0">
                <p className="break-words text-body font-bold text-ink">{row.label}</p>
                {row.text ? <p className="max-w-prose text-label text-ink-2">{row.text}</p> : null}
                <p className="text-caption text-ink-2">
                  {t('consents.version', { no: row.version })}
                  {row.decidedAt ? <>{t('consents.decided')}<Timestamp value={row.decidedAt} /></> : null}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <StatusBadge tone={row.status.tone}>{row.status.label}</StatusBadge>
                {row.change ? (
                  <Button variant="secondary" loading={busy?.id === row.id} disabled={consents.stale || (busy !== null && busy.id !== row.id)} aria-label={t('consents.of', { action: t(`consents.${row.change}`), name: row.label })} onClick={() => (row.change === 'REVOKE' && row.text === null ? setAsked(row) : changes.onConsent(row))}>
                    {t(`consents.${row.change}`)}
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      </Section>

      {asked ? (
        <ModalFrame labelledBy="cabut-izin-title" describedBy="cabut-izin-text" returnFocusId="settings-title" onClose={() => setAsked(null)}>
          <h2 id="cabut-izin-title" tabIndex={-1} className="outline-none text-section text-ink">{t('consents.of', { action: t('consents.REVOKE'), name: asked.label })}</h2>
          <p id="cabut-izin-text" className="text-body text-ink-2">{t('consents.askText')}</p>
          <div className="flex flex-wrap justify-end gap-3">
            <Button variant="secondary" onClick={() => setAsked(null)}>{t('dialog.cancel')}</Button>
            <Button onClick={() => { setAsked(null); changes.onConsent(asked); }}>{t('consents.REVOKE')}</Button>
          </div>
        </ModalFrame>
      ) : null}
    </div>
  );
}
