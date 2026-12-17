# Batch 7 — Layout, Routing, dan Komponen State

**Status:** DONE / APPROVED (disetujui pengguna). Penyesuaian guard oleh Batch 8a: lihat [batch-08-auth-session.md](batch-08-auth-session.md).

## Keputusan pengguna yang berlaku
- **Prototype acuan:** `BIONS Prototype Visual Enhancement.html` saja. Prototype lama tidak dipakai.
- **Bahasa:** Indonesia saja. Tidak ada sakelar ID | EN, library i18n, atau mekanisme pergantian bahasa.
- **Router:** `react-router` **7.18.7** (dipin; disetujui, dicatat di ADR 0001). Satu `BrowserRouter`.
- **Preview customer/staf sebelum Batch 8:** lewat Vitest, React Testing Library, dan harness visual sementara (sudah dihapus). Tidak ada autentikasi palsu atau bypass guard di aplikasi.

## Struktur
```
src/app/
  App.jsx                  BrowserRouter + providers + route tree
  routes.jsx               route tree (FE guide §6)
  providers.jsx            ErrorBoundary yang reset saat alamat berubah
  routePolicy.js           allowlist redirect, ?next=, canAccess (fungsi murni)
  guards.jsx               RequireSession (kerangka guard)
  navigation.js            data navigasi dan teks disclaimer
  StandaloneScreen.jsx     bingkai minimal (cek sesi, akses ditolak) dengan label simulasi
  ConfigErrorScreen.jsx    layar galat konfigurasi
  useRouteFocus.js         fokus ke konten utama setelah navigasi
  layouts/                 PublicLayout, CustomerLayout, StaffLayout, AccountMenu, BrandLogo, UserAvatar
  pages/                   PlaceholderPage, NotFoundPage, ResourcePlaceholderPage, ResearchPlaceholderPage, SimulationExplainerPage
src/components/organisms/  StateViews (LoadingState, ErrorState, EmptyState, StaleNotice, UnavailableState), ComingSoon, ErrorBoundary
public/assets/brand/       logo_bions_teal.png, logo_bions_white.png, logo_bnisek_white.png (salinan tak berubah dari FigCraft)
public/assets/icons/       + 12 ikon navigasi (salinan tak berubah)
src/test/                  routerHelpers.jsx, LocationProbe.jsx (hanya untuk test)
```

## Route tree
| Route | Layout | Akses |
|---|---|---|
| `/`, `/login`, `/register`, `/verify-device` | PublicLayout | semua |
| `/onboarding` | PublicLayout | customer (guard) |
| `/app`, `/app/market`, `/app/market/:instrumentId`, `/app/watchlists`, `/app/orders`, `/app/orders/:orderId`, `/app/portfolio`, `/app/funding`, `/app/documents`, `/app/research`, `/app/research/:researchId`, `/app/community`, `/app/community/posts/:postId`, `/app/notifications`, `/app/support`, `/app/support/:caseId`, `/app/settings` | CustomerLayout | customer (guard) |
| `/app/simulasi-dan-akun-asli` | CustomerLayout | customer; **di luar FE guide §6**, dibutuhkan prototype (tujuan "Apa bedanya dengan akun asli?") |
| `/staff`, `/staff/moderasi`, `/staff/dukungan`, `/staff/riset`, `/staff/kontrol-simulasi`, `/staff/status-layanan`, `/staff/log-audit`, `/staff/peran-akses`, `/staff/panduan`, `/staff/pengaturan` | StaffLayout | staf (guard); **path `/staff/*` mengikuti sidebar prototype**, guide hanya menyebut `/staff/*` |
| `*` (juga di dalam `/app` dan `/staff`) | — / layout | 404 |

Semua halaman adalah placeholder ("Halaman ini sedang disiapkan."). ID di route divalidasi dengan `parseRouteId` sebelum apa pun dimuat: ID tidak valid menampilkan 404 yang sama dengan alamat tak dikenal.

## Layout
- **PublicLayout:** logo, "Belum punya akun? Daftar" (di `/register`: "Sudah punya akun? Masuk"), SimulationBanner varian `public`, konten, disclaimer, skip link.
- **CustomerLayout:** logo, navigasi (Beranda, Pasar, Portofolio, Order, Riset, Komunitas), ModeSwitch, notifikasi, menu akun (Pantauan, Dana virtual, Dokumen, Bantuan, Pengaturan), SimulationBanner varian `app` dengan aksi ke halaman penjelas, strip Pantauan (hanya kerangka, tanpa data pasar), disclaimer. `MockDataBadge` hanya tampil saat API mock dipakai dan terpisah dari SimulationBanner.
- **StaffLayout:** sidebar teal gelap (Operasional, Kepatuhan, Keamanan; Panduan staf, Pengaturan, Keluar), identitas BNI Sekuritas, header dengan chip "Simulasi — uang virtual". "Keluar" tampil tetapi nonaktif sampai sign-out ada.

## Guard (kerangka)
`RequireSession` membaca `useAuthStore` dan tidak pernah membuat atau mengasumsikan sesi:
- `unknown` → "Memeriksa sesi…" (tanpa layout, label simulasi tetap tampil).
- `anonymous` (atau status tak dikenal) → `/login?next=<tujuan>`; tujuan hanya diingat bila ada di allowlist.
- `authenticated` → halaman bila peran cocok; jika tidak, "Anda tidak memiliki akses" (tanpa bocoran apa pun tentang halaman itu).

Karena login belum ada (Batch 8), store tetap `unknown` sehingga halaman privat di aplikasi menampilkan keadaan "Memeriksa sesi…". Itu disengaja.

**Allowlist redirect** (`routePolicy.js`): hanya path internal `/app/...` dan `/staff/...` dari FE guide §6, ID harus bilangan bulat positif. Ditolak: URL eksternal atau ber-protokol, `//host`, `javascript:`, `data:`, backslash, karakter kontrol/spasi/tab/newline, slash ter-encode, dot segment, path di luar allowlist, `/login`, `/register`, `/onboarding`. Parameter query sensitif (`token`, `otp`, `code`, `password`, dan sejenisnya) dan hash dibuang.

## Komponen state
`LoadingState`, `ErrorState` (menerima `onRetry`, tidak memanggil API; tidak pernah menampilkan teks error mentah), `EmptyState`, `StaleNotice` (dengan waktu WIB), `UnavailableState`, serta `ComingSoon` ("Segera hadir", tanpa tombol, tautan, atau form). `ErrorBoundary` menampilkan pesan aman dan reset saat alamat berubah.

## Validasi konfigurasi saat startup (temuan m5 Batch 4)
`src/main.jsx` memanggil `getConfig()` yang sudah ada (tanpa validator baru) sebelum mock dimulai dan sebelum render. Jika tidak valid, `ConfigErrorScreen` menampilkan daftar masalah. Aturan Batch 5 tetap: build produksi dengan mode `mock` ditolak, dan MSW hanya di dev.

## Responsif (cek Chrome, 375 / 768 / 1280)
Header customer: dari 1280 px (`xl`) navigasi dan ModeSwitch ada di baris header; di bawahnya tersedia lewat tombol "Menu" (satu panel, tanpa tumpukan). Sidebar staf: dari 1024 px (`lg`) tetap di kiri; di bawahnya menjadi bilah atas dengan tombol "Menu" yang membuka navigasi, sehingga tidak ada navigasi yang hilang. Konten memakai pembatas `max-w-[1440px]` dan padding `px-4 / md:px-6 / xl:px-20` dari Batch 3.

Hasil pengukuran dengan Chrome headless (harness sementara, sudah dihapus): pada 375, 768, dan 1280 px untuk halaman publik, customer (juga menu terbuka dan menu akun terbuka), staf (juga menu terbuka), dan semua komponen state, `scrollWidth == innerWidth` (tidak ada overflow horizontal), tidak ada elemen di luar viewport, dan label simulasi terlihat di setiap layar. Pemeriksaan visual: header tidak menumpuk, tidak memotong konten.

## Perubahan pada file lama
- `src/main.jsx`: validasi konfigurasi sebelum start.
- `src/components/atoms/icons.js`, `Icon.jsx` (hanya komentar): 12 ikon navigasi didaftarkan.
- `src/components/atoms/Icon.test.jsx`: daftar ikon kini `toMatchObject` (bukan `toEqual` dengan dua ikon), karena registry bertambah; test per ikon tetap memeriksa tiap file aset.
- `src/components/index.test.js`: daftar organisms diperbarui untuk komponen baru.
- `src/styles/index.css`: dua token warna sidebar staf dari FigCraft (`nav/ink` `#C7D7D8`, `nav/active-bg` `#1A5D5E`; design-system.md §2). Token lain tidak berubah.
- `package.json` / `package-lock.json`: hanya `react-router` 7.18.7.
- `docs/decisions/0001-frontend-stack.md`: React Router 7.18.7 APPROVED.

## Batasan dan catatan untuk Batch 8
- Tidak ada login, register, verifikasi, bootstrap sesi, refresh token, logout, `authTransport.js`, AccountSelector, atau data pasar/portofolio.
- **ASUMSI peran:** customer = `role === 'CUSTOMER'`; staf = punya minimal satu `staffRoles`. Verifikasi dengan Profile asli di Batch 8/22. Peran spesifik per halaman staf belum dipetakan (guide meminta verifikasi respons peran asli); `RequireSession` sudah menerima `staffRoles`.
- Halaman `/onboarding` memakai PublicLayout dengan guard customer (prototype tidak menunjukkan header app pada layar onboarding yang dianalisis). Batch onboarding dapat mengubahnya.
- Aplikasi produksi butuh fallback `index.html` di server untuk deep link (dev server Vite sudah menanganinya).
- Strip Pantauan, hero Beranda, dan halaman penjelas akan diisi pada batch pasar/dashboard.
- Hook `usePolling` dan `useReadResource` (Batch 6) belum dipakai layout.

## Final review: kontras sidebar staf dan guard

### Kontras (WCAG 2.2: teks 4,5:1; ikon dan grafik bermakna 3:1)
Dihitung dari token asli di `index.css`; dikunci oleh `src/app/layouts/staffContrast.test.jsx`.

| Elemen | Warna | Rasio | Syarat | Hasil |
|---|---|---|---|---|
| Teks dan ikon item biasa | `nav-ink` #C7D7D8 di atas sidebar `teal-deep` #004B4C | 6,70:1 | 4,5 / 3 | lulus |
| Teks dan ikon item di-hover | `nav-ink` di atas `nav-active` #1A5D5E | 5,10:1 | 4,5 / 3 | lulus |
| Teks dan ikon item aktif | putih di atas `nav-active` | 7,58:1 | 4,5 / 3 | lulus |
| Label tombol "Menu" | putih di atas sidebar | 9,95:1 | 4,5 | lulus |
| Batas tombol "Menu" | `nav-ink` di atas sidebar | 6,70:1 | 3 | lulus |
| Logo BIONS putih | putih di atas sidebar | 9,95:1 | 3 | lulus |
| Chip simulasi | `ink` di atas `sim` | 12,29:1 | 4,5 | lulus |
| Indikator aktif (garis oranye kiri) | oranye #F26522 di atas sidebar / `nav-active` | 3,16 / 2,40 | 3 | informasional: tidak wajib, karena keadaan aktif sudah ditandai teks tebal, teks putih, latar, dan `aria-current="page"` (bukan warna saja) |
| "Keluar" nonaktif | `nav-ink` 70% di atas sidebar | 4,12:1 | tidak berlaku (kontrol nonaktif) | informasional |
| **Cincin fokus (sebelum)** | `primary` #0B7A70 di atas sidebar / `nav-active` | **1,91 / 1,45** | 3 | **tidak lulus** |
| **Cincin fokus (sesudah)** | putih di atas sidebar / `nav-active` | **9,95 / 7,58** | 3 | lulus |

Token `nav-ink` dan `nav-active` **tidak diubah** (sudah memenuhi). Yang tidak memenuhi adalah cincin fokus bawaan (`primary`) di atas sidebar gelap. Perbaikan minimum: utilitas `focus-ring-light` (cincin putih 3 px, memakai token `--color-panel`, tanpa warna baru) untuk semua kontrol di dalam sidebar dan skip link staf. Cincin bawaan tetap dipakai di latar terang.

### Guard
Matriks `src/app/guardMatrix.test.jsx` (30 kasus) menguji siapa yang membuka `/app/orders`, `/staff/log-audit`, dan `/onboarding` lewat route tree asli:

| Pengguna | Customer | Staf | Onboarding |
|---|---|---|---|
| status `unknown` | "Memeriksa sesi…" | "Memeriksa sesi…" | "Memeriksa sesi…" |
| `anonymous` | ke `/login` | ke `/login` | ke `/login` |
| CUSTOMER | boleh | ditolak | boleh |
| staf (`staffRoles` terisi) | ditolak | boleh | ditolak |
| customer + staf | boleh | boleh | boleh |
| peran tak dikenal, tanpa peran, `staffRoles` bukan daftar atau kosong, `customer` huruf kecil | ditolak | ditolak | ditolak |

Tes tambahan: guard dengan `staffRoles` spesifik (diterima/ditolak), status tak dikenal diperlakukan sebagai belum masuk, dan sign-out mengalihkan ke login. Cek mutasi (menghapus pemeriksaan peran, penanganan `unknown`, redirect anonymous, atau cincin gelap) membuat tes gagal, jadi tes benar-benar menjaga perilaku.

**Temuan yang diperbaiki saat review:** guard `/onboarding` berada di dalam PublicLayout, sehingga pengunjung `unknown` atau ditolak melihat header publik (termasuk tautan "Daftar") dan dua strip simulasi. Guard dipindah ke luar layout di `routes.jsx`.

Tidak ada autentikasi palsu atau bypass di aplikasi: sesi hanya diisi oleh test lewat `routerHelpers.jsx`.

## Perubahan oleh Batch 8a
`canAccess` dan `RequireSession` mengikuti kontrak backend: `staffRoles` berupa objek `{ code, expiresAt }`, role kedaluwarsa tidak aktif, `SYSTEM` ditolak dari kedua area, lima status sesi. Fixture `CUSTOMER_AND_STAFF` dihapus (kombinasi tidak valid menurut backend) dan matriks guard diperluas. Asumsi peran pada bagian "Batasan" di atas sudah diverifikasi terhadap backend. Rinciannya di [batch-08-auth-session.md](batch-08-auth-session.md).
