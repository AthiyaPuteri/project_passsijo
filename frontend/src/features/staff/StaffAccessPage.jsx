import { describeGrant, STAFF_GRANTS, STAFF_PAGES } from '../../utils/staffPermissions.js';
import { EmptyState } from '../../components/index.js';

const CARD = 'min-w-0 rounded-card bg-panel p-5 shadow-card sm:p-8';
const CHIP = 'inline-flex min-h-8 items-center rounded-pill bg-bg px-3 text-label text-ink';
const PAGE_WORDS = Object.freeze({ support: 'Dukungan', moderation: 'Moderasi', research: 'Penerbitan riset', serviceStatus: 'Status layanan', serviceControls: 'Kontrol simulasi' });

/** The pages a known grant opens (the words of the menu), from the same table the menu uses. */
const opensOf = (code) => Object.keys(PAGE_WORDS).filter((page) => STAFF_PAGES[page].grants.includes(code)).map((page) => PAGE_WORDS[page]);

/**
 * "Peran dan akses" (FigCraft s64): what THIS person can open now, from the profile of the session (GET /me): the user name and the ACTIVE grants. Read only, and nothing here changes a role: making, changing, giving or taking away a
 * role is not offered by the server to this console, and the page says so. A grant this app does not know is shown as "Peran lain" with its code as plain text; it opens no page. It fetches nothing.
 *
 * @param {object} props
 * @param {string} props.username
 * @param {{ known: string[], unknown: string[] }} props.grants see readStaffGrants
 */
export function StaffAccessPage({ username, grants }) {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-page font-bold text-ink">Peran dan akses</h1>
        <p className="mt-1 text-body text-ink-2">Peran yang Anda pegang sekarang. Pengelolaan peran belum tersedia.</p>
      </div>
      <section aria-labelledby="akses-saya" className={CARD}>
        <h2 id="akses-saya" className="text-section text-ink">Akses saya saat ini</h2>
        <p className="mt-1 text-label text-ink-2">Masuk sebagai <span className="break-words font-bold text-ink">{username}</span>.</p>
        {grants.known.length + grants.unknown.length === 0 ? (
          <div className="mt-4"><EmptyState embedded title="Tidak ada peran aktif." description="Akun ini tidak memiliki peran staf yang aktif." /></div>
        ) : (
          <ul aria-label="Peran aktif" className="mt-4 flex flex-col gap-4">
            {STAFF_GRANTS.filter((code) => grants.known.includes(code)).map((code) => (
              <li key={code} className="flex flex-col gap-1">
                <span className={`${CHIP} self-start font-bold`}>{describeGrant(code)}</span>
                <span className="text-label text-ink-2">{opensOf(code).length > 0 ? `Membuka: ${opensOf(code).join(', ')}.` : 'Tidak membuka halaman operasional di konsol ini.'}</span>
              </li>
            ))}
            {grants.unknown.map((code) => (
              <li key={code} className="flex flex-col gap-1">
                <span className={`${CHIP} self-start`}>Peran lain: <span className="ml-1 break-all">{code}</span></span>
                <span className="text-label text-ink-2">Peran ini tidak membuka halaman operasional di konsol ini.</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-4 text-label text-ink-2">Menu yang tampil mengikuti peran Anda. Setiap tindakan tetap diperiksa ulang oleh server saat dikirim.</p>
      </section>
      <section aria-labelledby="administrasi-peran" className={CARD}>
        <p className="inline-flex rounded-sm bg-bg px-2 py-1 text-caption text-ink-2">Belum tersedia</p>
        <h2 id="administrasi-peran" className="mt-2 text-section text-ink">Administrasi peran</h2>
        <p className="mt-1 text-body text-ink-2">Mencabut peran, menangguhkan staf, dan mengakhiri sesi staf belum bisa dilakukan dari konsol. Karena itu halaman ini tidak menampilkan formulir.</p>
        <p className="mt-3 text-body text-ink-2">Untuk mengubah peran seseorang, ikuti prosedur internal tim keamanan sampai fitur ini tersedia.</p>
      </section>
    </div>
  );
}
