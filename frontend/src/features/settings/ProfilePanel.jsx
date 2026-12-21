import { DetailRow, ErrorState, InlineNotice, LoadingState, StatusBadge } from '../../components/index.js';
import { SettingsCard } from './SettingsCard.jsx';

/**
 * The "Profil" tab (FigCraft s30), READ-ONLY (Batch 17d, decision K3): the account as GET /me says it. There is NO Save or Cancel and no field to type in, because the contract has no endpoint that changes the account's name
 * (PUT /me/profile belongs to the Community profile and is not used here). The panel says so in words. It draws the section it is given and fetches nothing.
 *
 * @param {{ section: { status: 'loading' | 'error' | 'ready', data: object | null, errorMessage?: string, error?: object | null, retry: () => void, retrying: boolean, stale: boolean } }} props
 */
export function ProfilePanel({ section }) {
  return (
    <SettingsCard labelledBy="profil-akun-title">
      <h2 id="profil-akun-title" className="text-section font-bold text-ink">Profil akun</h2>
      {section.status === 'loading' ? <LoadingState embedded label="Memuat profil akun…" shape="text" rows={3} className="mt-6 min-h-[160px]" /> : null}
      {section.status === 'error' ? (
        <ErrorState embedded className="mt-6" title="Profil akun tidak dapat dimuat" message={section.errorMessage} requestId={section.error?.requestId ?? null} onRetry={section.retry} retrying={section.retrying} />
      ) : null}
      {section.status === 'ready' ? (
        <>
          {section.stale ? <p role="status" className="mt-4 rounded-md bg-warning-soft px-4 py-3 text-label text-warning">Pembaruan terakhir gagal. Data di bawah mungkin sudah tidak terbaru.</p> : null}
          <dl className="mt-6 flex flex-col gap-4 text-body">
            <DetailRow label="Nama pengguna">{section.data.username}</DetailRow>
            <DetailRow label="Email">
              <span className="break-all">{section.data.emailLabel}</span>
              {section.data.emailVerifiedLabel ? <StatusBadge tone={section.data.emailVerifiedLabel === 'Terverifikasi' ? 'aktif' : 'menunggu'} className="ml-2 align-middle">{section.data.emailVerifiedLabel}</StatusBadge> : null}
            </DetailRow>
            <DetailRow label="Status akun">{section.data.statusLabel}</DetailRow>
          </dl>
          <InlineNotice tone="info" className="mt-6">
            Data akun hanya dapat dilihat di versi ini. Mengubah nama tampilan akun belum tersedia. Nama dan bio yang dilihat orang lain di Komunitas diatur terpisah di Profil Komunitas.
          </InlineNotice>
        </>
      ) : null}
    </SettingsCard>
  );
}
