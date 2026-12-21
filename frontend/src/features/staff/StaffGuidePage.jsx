import { describeGrant, STAFF_GRANTS, STAFF_PAGES } from '../../utils/staffPermissions.js';
import { InlineNotice } from '../../components/index.js';

const CARD = 'min-w-0 rounded-card bg-panel p-5 shadow-card sm:p-8';

/** The five domain menus, in the order of the sidebar, with what each is for (FigCraft "Staf · Panduan staf"). The roles are read from the same table the menu and the route guard use, so this page cannot drift from them. */
const MENUS = Object.freeze([
  { page: 'moderation', label: 'Moderasi', about: 'Meninjau antrean postingan, memutuskan tindak lanjut, dan mencabut pembatasan pengguna.' },
  { page: 'support', label: 'Dukungan', about: 'Mengambil kasus dari antrean, menanggapi nasabah, dan menyelesaikan kasus yang Anda tangani.' },
  { page: 'research', label: 'Penerbitan riset', about: 'Mengelola dokumen riset, mengunggah PDF, mengajukan versi, dan menerbitkan setelah disetujui.' },
  { page: 'serviceControls', label: 'Kontrol simulasi', about: 'Menjeda atau melanjutkan pengiriman order dan data pasar simulasi.' },
  { page: 'serviceStatus', label: 'Status layanan', about: 'Melihat kondisi layanan. Halaman ini hanya untuk dibaca.' },
]);

const rolesOf = (page) => STAFF_GRANTS.filter((code) => STAFF_PAGES[page].grants.includes(code)).map(describeGrant).join(', ');

const RULES = Object.freeze([
  { title: 'Admin bukan akses penuh', text: 'Peran Admin hanya membuka Dukungan, Status layanan, dan Kontrol simulasi. Moderasi dan Penerbitan riset tetap memerlukan peran masing-masing.' },
  { title: 'Riset diperiksa dua orang', text: 'Versi riset harus disetujui orang lain, bukan pengaju. File PDF harus berstatus Bersih sebelum diajukan, disetujui, atau diterbitkan.' },
  { title: 'Jika akses ditolak', text: 'Pesan peran tidak cukup tidak mengeluarkan Anda dari sesi. Jika peran Anda berakhir atau perlu ditambah, hubungi administrator.' },
]);

/**
 * "Panduan staf" (FigCraft "Staf · Panduan staf"): a read-only explanation of the console: which menu each role opens, and the three rules that most often surprise a new staff member. Plain text from constants and the permission
 * table; it fetches nothing, offers no button and invents no figure or feature.
 */
export function StaffGuidePage() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <div>
        <h1 className="text-page font-bold text-ink">Panduan staf</h1>
        <p className="mt-1 text-body text-ink-2">Cara memakai konsol staf sesuai peran, aturan keamanan, dan batas yang berlaku.</p>
      </div>
      <InlineNotice tone="info">Konsol ini memakai data simulasi dan uang virtual. Tidak ada perdagangan atau dana nyata yang diproses di sini.</InlineNotice>
      <section aria-labelledby="menu-peran" className={CARD}>
        <h2 id="menu-peran" className="text-body font-bold text-ink">Menu mengikuti peran Anda</h2>
        <p className="mt-1 text-label text-ink-2">Menu yang tidak sesuai peran tidak ditampilkan. Server tetap memeriksa peran pada setiap permintaan.</p>
        <ul aria-label="Menu dan peran yang membukanya" className="mt-4 flex flex-col divide-y divide-line border-t border-line">
          {MENUS.map((menu) => (
            <li key={menu.page} className="grid gap-1 py-4 lg:grid-cols-[200px_minmax(0,300px)_minmax(0,1fr)] lg:gap-6">
              <p className="text-body font-bold text-ink">{menu.label}</p>
              <p className="text-body text-ink"><span className="text-label text-ink-2 lg:sr-only">Peran: </span>{rolesOf(menu.page)}</p>
              <p className="text-body text-ink-2">{menu.about}</p>
            </li>
          ))}
        </ul>
      </section>
      <ul aria-label="Aturan penting" className="grid gap-6 lg:grid-cols-3">
        {RULES.map((rule) => (
          <li key={rule.title} className="min-w-0 rounded-card bg-panel p-5 shadow-card sm:p-7">
            <h2 className="text-body font-bold text-ink">{rule.title}</h2>
            <p className="mt-2 text-body text-ink-2">{rule.text}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
