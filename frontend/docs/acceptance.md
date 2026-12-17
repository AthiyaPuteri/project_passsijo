# Acceptance Matrix — FE-BIONS (Batch 16a, evidence-based, initial)

> **Ini BUKAN klaim bahwa acceptance penuh tercapai.** Dokumen ini memetakan 40 ID acceptance
> (Developer Guide §23.3) ke bukti yang benar-benar ada. Semua bukti otomatis memakai **mock**
> (MSW / fixture). **Backend nyata hanya dicoba manual (PASSSIJO_TEST, 2026-12-17; lihat §7), tidak dalam tes otomatis.** Tidak ada screen reader nyata yang diuji.
> Status "VERIFIED BY TEST" berarti ada tes otomatis yang menegaskan perilaku itu pada mock/komponen,
> bukan bahwa perilaku itu benar di production.

## 1. Sumber

| Sumber | Peran |
|---|---|
| `docs/BIONS-Frontend-Developer-Guide.md` §23.3 (40 ID unik), §23.1–23.2, §24, §25.3, §26.3 | Daftar acceptance (DOCUMENTED REQUIREMENT) |
| `BIONS-Frontend-Batch-Plan.md` §5 Batch 16 (tidak ada di repo) | Lingkup Batch 16 (DOCUMENTED REQUIREMENT) |
| Keputusan user untuk Batch 16 | Funding = DEFERRED; lebar 375/768/1280 wajib + 320/390/1440 regresi + teks 150%; flaky F-17/25/26 prioritas QA (APPROVED SCOPE DECISION) |

## 2. Kelas bukti

PURE UNIT · COMPONENT · MOCK INTEGRATION (MSW + app penuh di jsdom) · BROWSER MOCK (preview manual di batch lama) ·
PRODUCTION BUILD · REAL BACKEND (**hanya manual**, lihat §7) · MANUAL USER ACCEPTANCE (**belum ada**).

Baseline otomatis (2026-12-17): 214 file / 5.924 tes, lint 0 error. Stabilitas: lihat §5 (tidak stabil di bawah beban).

## 3. Matriks 40 ID

Legenda status: VERIFIED BY TEST · PARTIALLY VERIFIED · MANUAL VERIFICATION REQUIRED · BLOCKED BY CONTRACT ·
BLOCKED BY REAL BACKEND · DEFERRED · NOT COVERED.
Cakupan: CM = in scope current mock; CU = in scope current UI; DF = deferred; BC = blocked backend contract; BR = blocked real integration.

| ID | Cakupan | Status | Bukti (path di `src/`) | Gap / catatan |
|---|---|---|---|---|
| FE-SETUP-01 | CU | PARTIALLY VERIFIED | lint 0, `vitest run`, `vite build` dijalankan lokal | Belum ada "fresh clone" (`npm ci`) yang direkam; README root masih basi (16d) |
| FE-UI-01 | CU | PARTIALLY VERIFIED | Pemeriksaan browser manual batch lama di 1440/1280/768/390/320 | **375 px dan teks 1.5× BELUM diuji untuk fitur lama.** (Batch 17b: halaman Pantauan, Dokumen, dan Detail saham diukur di 320/375/768/1280/1440 pada dev server mock: tanpa overflow horizontal; target sentuh ≥44 px setelah satu perbaikan; teks 150% belum diuji.) Tidak ada tes otomatis overflow |
| FE-UI-02 | CU | PARTIALLY VERIFIED | 27 file tes memakai `toHaveFocus`/`role=alert`/dialog; mis. `features/orders/ordersA11y.test.jsx`, `LoginPage.test.jsx` (tab order, fokus ke field salah) | Hanya keyboard di jsdom + Chromium manual lama. **REAL SCREEN READER — NOT TESTED.** Tidak ada axe |
| FE-UI-03 | CU | VERIFIED BY TEST (komponen/mock) | `app/guards.test.jsx` ("the simulation notice stays visible"), `app/guardMatrix.test.jsx`, `app/layouts/layouts.test.jsx` | Layar loading/error khusus tiap fitur dicakup sebagian |
| FE-ROUTE-01 | CU | PARTIALLY VERIFIED | `app/routes.test.jsx`, `app/pages/*Route.test.jsx` (deep link via MemoryRouter) | Refresh nyata pada build/preview **belum diuji** (jsdom ≠ server) |
| FE-ROUTE-02 | CU | VERIFIED BY TEST | `app/pages/orderTicketRoute.test.jsx` ("invalid instrument id is the 404 page: no ticket, no request"), `app/routes.test.jsx` (404 identik) | — |
| FE-AUTH-01 | CM | VERIFIED BY TEST | `app/guards.test.jsx` (status checking, tanpa layout/privat) | — |
| FE-AUTH-02 | CM | VERIFIED BY TEST (mock) | `app/guardMatrix.test.jsx` (verificationRequired → layar kode, staff juga), `features/auth/authFlow.integration.test.jsx` | Kebijakan backend sesungguhnya BLOCKED BY REAL BACKEND |
| FE-AUTH-03 | CM | PARTIALLY VERIFIED | `features/auth/authFlow.integration.test.jsx` (GET /me gagal: tanpa retry/refresh) | Refresh tunggal + replay terbatas tidak ada di lifecycle; kontrak refresh BLOCKED BY CONTRACT |
| FE-AUTH-04 | CM | VERIFIED BY TEST | `features/orders/ordersList.integration.test.jsx` (I3 logout saat order di jalan), `app/sessionEnded.test.jsx` | — |
| FE-AUTH-05 | CM | VERIFIED BY TEST (mock) | `features/orders/ordersList.integration.test.jsx` (tak ada sisa privat), `features/auth/exit.integration.test.jsx` | Draft/unduhan: draft hanya preview, unduhan DEFERRED |
| FE-AUTH-06 | BR | BLOCKED BY REAL BACKEND | — | Butuh kebijakan rotasi refresh backend + dua tab nyata |
| FE-API-01 | CM | PARTIALLY VERIFIED | `features/auth/exit.integration.test.jsx` (204), `features/ticket/submissionModel.test.js`, `mocks/authMe.test.js` | Matriks non-JSON/array details tidak diaudit penuh |
| FE-API-02 | CM | VERIFIED BY TEST | `features/auth/authFlow.integration.test.jsx` (429+Retry-After), `hooks/createPoller.test.js`, `features/orders/ordersPolling.integration.test.jsx` | Tanggal/missing Retry-After: cek per-kasus belum dipetakan |
| FE-DATA-01 | CM | VERIFIED BY TEST (flaky) | `features/dashboard/dashboardContext.integration.test.jsx` (jawaban lambat akun A tak tampil di B) | **Tes ini tercatat flaky (F-26)** |
| FE-DATA-02 | CM | VERIFIED BY TEST | `ordersList.integration` (error ≠ kosong, "Coba lagi"), `dashboardData`, `portfolio`, `marketData` integration | — |
| FE-DATA-03 | CM | PARTIALLY VERIFIED | `features/orders/ordersPolling.integration.test.jsx` | Label stale per fitur belum dipetakan |
| FE-DATA-04 | CM | VERIFIED BY TEST | `hooks/createPoller.test.js`, `hooks/usePolling.test.jsx`, `ordersPolling.integration` (fake timers) | Tab tersembunyi di browser nyata: manual |
| FE-MONEY-01 | CM | VERIFIED BY TEST (unit) | `features/dashboard/dashboardFormat.test.js`, `features/ticket/reviewModel.test.js`, `components/atoms/MoneyText.test.jsx` | Angka desimal sangat besar: dicek sebagian |
| FE-MONEY-02 | CM | VERIFIED BY TEST | `portfolioModel.test.js`, `PortfolioPage.test.jsx`, `DashboardPage.test.jsx` (null ≠ nol) | — |
| FE-TEXT-01 | CU | VERIFIED BY TEST (unit) | `utils/textLimits.test.js` | Dipakai form postingan, balasan, dan profil (`utils/postContract.js`, `utils/profileContract.js`) |
| FE-ORDER-01 | BC | PARTIALLY VERIFIED (mock) | `features/ticket/submissionModel.test.js`, `submissionRecovery.test.jsx` | Submit aktif sejak Batch 14e (`features/ticket/orderSend.integration.test.jsx`); dicoba dengan backend nyata (PASSSIJO_TEST, 2026-12-17): order beli diterima, klik ganda mengirim satu kali |
| FE-ORDER-02 | BC | PARTIALLY VERIFIED (mock) | `features/ticket/submissionRecovery.test.jsx` | Butuh kontrak receipt backend |
| FE-ORDER-03 | BC | PARTIALLY VERIFIED (mock) | `features/ticket/*` (review/submission) | idem |
| FE-ORDER-04 | CM | NOT COVERED | — | Partial fill + DAY expiry: belum ada tes eksplisit (belum diaudit) |
| FE-ORDER-05 | BC | PARTIALLY VERIFIED (terisolasi) | `features/cancellation/cancelController.test.jsx` | Cancel dinonaktifkan; CAN-03 OPEN |
| FE-ORDER-06 | CM | VERIFIED BY TEST | `features/orders/orderDetail.integration.test.jsx`, `OrderDetailPage.test.jsx`, `cancelModel.test.js` (UNKNOWN jujur) | — |
| FE-RUN-01 | BC | PARTIALLY VERIFIED (terisolasi) | `features/runCreation/newRunController.test.jsx`, `newRunModel.test.js` | "Mulai run baru" dinonaktifkan; RUN-02/11 OPEN |
| FE-RUN-02 | BC | PARTIALLY VERIFIED (terisolasi) | `features/runCreation/*`, `features/ticket/submissionModel.test.js` | idem |
| FE-FUND-01 | DF | DEFERRED | — | Keputusan user: ditunda; `/app/funding` hanya placeholder. Bukan gagal |
| FE-VALUE-01 | BC | BLOCKED BY CONTRACT | — | Fixture akuntansi dari server belum ada |
| FE-VALUE-02 | CM | VERIFIED BY TEST | `portfolioModel.test.js`, `portfolio.integration.test.jsx` (flaky F-26) | — |
| FE-CONTENT-01 | CM | VERIFIED BY TEST | `app/pages/communityRoutes.test.jsx` (konflik edit: dua isi tampil, tidak ada yang ditimpa tanpa pilihan pelanggan; laporan menyebut revisi yang dilihat), `app/pages/profileRoutes.test.jsx` | Dicoba manual dengan backend nyata (PASSSIJO_TEST, 2026-12-17): konflik, laporan, edit |
| FE-CONTENT-02 | CM | VERIFIED BY TEST | `app/pages/communityRoutes.test.jsx` (ditahan, diturunkan saat terbuka, teks berisi markup), `features/community/communityModel.test.js` | Lampiran dan riset belum dibangun; dicoba manual dengan backend nyata (PASSSIJO_TEST, 2026-12-17): tulisan ditahan dan diturunkan |
| FE-FILE-01 | DF | DEFERRED | — | Upload belum dibangun |
| FE-FILE-02 | CM | PARTIALLY VERIFIED (mock; Batch 17b) | `services/documentApi.test.js`, `features/documents/documents.integration.test.jsx` (HTML/JSON/kosong/bukan-PDF/hash beda ditolak; nama file aman; 404/409/503; token tidak di halaman; unduhan tidak disimpan setelah sesi berganti atau halaman ditinggal), `services/download.test.js` | Simpan berkas nyata di jsdom diganti perekam (jsdom tak punya object URL); satu pemeriksaan browser manual (dev server mock) berhasil menyimpan `BIONS-SIM-document-4-v1.pdf`. Kontrak backend nyata (hash berkas, 503) **BLOCKED BY REAL BACKEND**; `POST /statements` DEFERRED (K7) |
| FE-CSV-01 | DF | DEFERRED | — | Ekspor belum dibangun |
| FE-STAFF-01 | DF | DEFERRED | `app/guardMatrix.test.jsx` hanya menolak customer di area staff | Konsol staf Batch 21 |
| FE-NOTICE-01 | DF | DEFERRED | — | Notifikasi/pengaturan: Batch 17c/17d (17b tidak menyentuhnya) |
| FE-RELEASE-01 | CU | PARTIALLY VERIFIED | `vite build` sukses; `productionIsolation.test.js` membangun in-process | Preview + refresh rute bersarang + SPA fallback vs `/api/*` **belum diuji** |

**Hitungan** (40 ID, dihitung dari tabel di atas): VERIFIED BY TEST 17 · PARTIALLY VERIFIED 14 · NOT COVERED 1 · BLOCKED BY CONTRACT 1 · BLOCKED BY REAL BACKEND 1 · DEFERRED 6 · MANUAL VERIFICATION REQUIRED 0 (butuh audit 16b). Ini klasifikasi awal, bukan skor kelulusan; "VERIFIED BY TEST" hanya berarti bukti mock/komponen.

## 4. Empat tes kursus (Developer Guide §23.2)

Dipetakan dari tes yang sudah ada (tidak dibuat tes duplikat):

| ID | Bukti | Jenis | Catatan |
|---|---|---|---|
| COURSE-01 status/jumlah | `components/atoms/StatusBadge.test.jsx` (4 tes: tone, tone tak dikenal, label panjang, className); `ordersList.integration` (9 baris) | COMPONENT + MOCK INTEGRATION | StatusBadge render-level; jumlah baris di integration |
| COURSE-02 form tidak valid | `features/auth/LoginPage.test.jsx` ("names both missing fields, focuses the first and does not call onSubmit") | COMPONENT (perilaku) | Perilaku, bukan shallow |
| COURSE-03 gagal baca + retry | `features/orders/ordersList.integration.test.jsx` (pesan aman, klik "Coba lagi", request ke-2, 9 baris) | MOCK INTEGRATION (MSW) | Backend nyata tidak dijalankan |
| COURSE-04 redirect protected route | `app/guards.test.jsx`, `app/guardMatrix.test.jsx`, `features/auth/authFlow.integration.test.jsx` | COMPONENT + MOCK INTEGRATION | — |

## 5. Flaky tests (F-17 / F-25 / F-26) — status OPEN

Eksperimen 16a (hanya membaca, memakai flag CLI, tanpa mengubah konfigurasi):

| Kondisi | Hasil |
|---|---|
| 6 run penuh berurutan, mesin tanpa pekerjaan lain | 6/6 lulus (194 file / 5.640 tes) |
| 2 run penuh dengan 24 proses beban CPU sintetis | Run 1 lulus; run 2 **gagal 2 tes**, keduanya tes **pertama** di file-nya dengan durasi ±2 s: `orderDetail.integration` "shows the order the mock API answered…" (`Unable to find role="heading" and name "Order / 0007"`) dan `portfolio.integration` "Total ekuitas: equity and profit/loss…" (`Unable to find role="region" and name "Total ekuitas"`) |
| Sesi sebelumnya (ada pekerjaan lain berjalan) | 1 lulus / 2 gagal dari 3 run |

Kesimpulan yang didukung bukti: kegagalan **bisa direproduksi di bawah beban CPU**, selalu di render dingin pertama
suatu file, konsisten dengan batas `findBy` bawaan 1000 ms. Status tetap **OPEN**: fix belum dibuktikan dan tidak
diterapkan di 16a. Detail rencana: laporan 16a bagian H/N.

## 6. Isolasi produksi

Kontrol yang dinonaktifkan: "Batalkan sisa" dan "Mulai run baru" (diverifikasi oleh `features/activationGuard.test.jsx`)
dan "Tarik dana". Rute `/app/funding` hanyalah placeholder. Implementasi terisolasi cancellation dan new run **bukan**
active user journey.

Sejak Batch 14e "Tinjau order" dan "Kirim order" aktif. Tes yang sama membuktikan keduanya tetap nonaktif selama tiket
belum terisi atau server belum memberi perkiraan biaya.

## 7. Yang belum diuji (jujur)

- REAL SCREEN READER — NOT TESTED. Tidak ada axe/otomasi a11y; tidak ada klaim WCAG.
- Lebar 375 px dan teks 150%: belum diuji. (Zoom ≠ font scaling.)
- Preview production, refresh rute bersarang, SPA fallback vs `/api/*`: belum diuji.
- Backend nyata: hanya dicoba manual (2026-12-17): masuk dengan kode email, keluar, order beli, tinjauan order jual, dan komunitas. Tidak ada tes otomatis terhadap backend nyata; order yang terisi dan area staf belum dicoba.
- Console: 21 file tes memakai `spyOn(console)`; tidak ada guard global (sengaja tidak diubah di 16a).
