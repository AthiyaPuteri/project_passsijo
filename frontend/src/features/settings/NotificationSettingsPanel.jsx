import { EmptyState, ErrorState, LoadingState, StatusBadge, Timestamp } from '../../components/index.js';
import { SettingsCard } from './SettingsCard.jsx';

function Section({ title, titleId, section, loadingLabel, errorTitle, empty, children }) {
  return (
    <SettingsCard labelledBy={titleId}>
      <h2 id={titleId} className="text-section font-bold text-ink">{title}</h2>
      {section.status === 'loading' ? <LoadingState embedded label={loadingLabel} shape="text" rows={3} className="mt-6 min-h-[160px]" /> : null}
      {section.status === 'error' ? (
        <ErrorState embedded className="mt-6" title={errorTitle} message={section.errorMessage} requestId={section.error?.requestId ?? null} onRetry={section.retry} retrying={section.retrying} />
      ) : null}
      {section.status === 'ready' && empty ? <EmptyState embedded className="mt-6" title={empty.title} description={empty.description} /> : null}
      {section.status === 'ready' && !empty ? (
        <>
          {section.stale ? <p role="status" className="mt-4 rounded-md bg-warning-soft px-4 py-3 text-label text-warning">Pembaruan terakhir gagal. Data di bawah mungkin sudah tidak terbaru.</p> : null}
          {children}
        </>
      ) : null}
    </SettingsCard>
  );
}

/**
 * The "Notifikasi & izin" tab (FigCraft s32), READ-ONLY (Batch 17d, decisions K6 and K5): where notifications are delivered (Di BIONS, Email, Push: the state the server reports, nothing promised), the sentence of the design that choices
 * per kind of notification are not available in this version, and the policies the customer has decided on (what the server says, no way to change them). No switch, no Save, no browser permission request and no push subscription.
 * It draws the sections it is given and fetches nothing.
 *
 * @param {{ view: { preferences: object, consents: object } }} props
 */
export function NotificationSettingsPanel({ view }) {
  const { preferences, consents } = view;
  const channels = preferences.data?.channels ?? [];
  const noPreferences = preferences.status === 'ready' && !preferences.data.offered;
  return (
    <div className="flex flex-col gap-6">
      <Section title="Notifikasi" titleId="notifikasi-saluran-title" section={preferences} loadingLabel="Memuat pengaturan notifikasi…" errorTitle="Pengaturan notifikasi tidak dapat dimuat"
        empty={noPreferences ? { title: 'Pengaturan notifikasi belum tersedia.', description: 'Server belum melaporkan saluran notifikasi untuk akun Anda.' } : null}>
        <ul aria-label="Saluran notifikasi" className="mt-6 divide-y divide-line">
          {channels.map((channel) => (
            <li key={channel.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3">
              <div className="min-w-0">
                <p className="text-body font-bold text-ink">{channel.label}</p>
                {channel.locked > 0 ? <p className="text-caption text-ink-2">{channel.locked} jenis notifikasi wajib dan tidak dapat dimatikan.</p> : null}
              </div>
              <StatusBadge tone={channel.tone}>{channel.status}</StatusBadge>
            </li>
          ))}
        </ul>
        <p className="mt-4 rounded-md bg-bg px-4 py-3 text-label text-ink-2">Pilihan per jenis notifikasi belum bisa diatur di versi ini.</p>
      </Section>

      <Section title="Kebijakan yang Anda setujui" titleId="kebijakan-title" section={consents} loadingLabel="Memuat kebijakan…" errorTitle="Kebijakan tidak dapat dimuat"
        empty={consents.status === 'ready' && consents.data.rows.length === 0 ? { title: 'Belum ada kebijakan.', description: 'Kebijakan yang berlaku akan tampil di sini.' } : null}>
        <ul aria-label="Kebijakan" className="mt-6 divide-y divide-line">
          {consents.data?.rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3">
              <div className="min-w-0">
                <p className="break-words text-body font-bold text-ink">{row.label}</p>
                <p className="text-caption text-ink-2">
                  Versi {row.version}
                  {row.decidedAt ? <> · Keputusan <Timestamp value={row.decidedAt} /></> : null}
                </p>
              </div>
              <StatusBadge tone={row.status.tone}>{row.status.label}</StatusBadge>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-label text-ink-2">Daftar ini hanya untuk dibaca. Mengubah persetujuan belum tersedia di versi ini.</p>
      </Section>
    </div>
  );
}
