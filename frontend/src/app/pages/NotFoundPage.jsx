import { Link } from 'react-router';

/**
 * 404. A safe way back, and no hint about whether a resource exists for somebody else (FE guide §6):
 * the same message is shown for an address that never existed and for an invalid ID.
 */
export function NotFoundPage() {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-start gap-3 rounded-card bg-panel p-6 shadow-card md:p-8">
      <h1 className="text-page font-bold text-ink">Halaman tidak ditemukan</h1>
      <p className="text-body text-ink-2">Alamat yang Anda buka tidak tersedia atau sudah dipindahkan.</p>
      <Link to="/" className="focus-ring inline-flex min-h-11 items-center rounded-sm font-bold text-ink underline">
        Kembali ke halaman awal
      </Link>
    </div>
  );
}
