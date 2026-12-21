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

Baseline otomatis (2026-12-18, setelah Batch 18e): 275 file / 7.256 tes (satu lari `--maxWorkers=8`, 191 s, tanpa peringatan runner), lint 0 error. Stabilitas: lihat §5 (tidak stabil di bawah beban; F-17, F-25, F-26 tetap OPEN; satu lari bukan bukti stabil). **Registrasi dan onboarding oleh pelanggan baru: BLOCKED — AUTHORITATIVE LEGAL CONTENT REQUIRED (D-04, OPEN).** Perjalanan A (UI biasa) berakhir di keadaan teks hukum tidak tersedia; perjalanan B (fixture consent sintetis per pengguna uji) hanya cakupan integrasi. Semua bukti Batch 18 adalah mock/jsdom/browser mock; verifikasi backend nyata ditunda (Batch 22); ONB-06 OPEN; mock trading akun baru tidak didukung; batas kepemilikan lama (A40) tidak diselesaikan; Batch 18 BELUM production-ready. Tidak ada kriteria acceptance yang ditandai selesai.
Baseline sebelumnya (setelah Batch 18d): 271 file / 7.203 tes (satu lari `--maxWorkers=8`, 216 s; lari kedua pada kode akhir lulus dengan peringatan runner `[vitest-pool] Timeout terminating forks worker` untuk `profileRoutes.test.jsx`, kelas beban/sumber daya), lint 0 error. Stabilitas: lihat §5 (tidak stabil di bawah beban; lari subset dengan worker default sempat menggagalkan puluhan tes lama kelas F-26 yang lulus bila dijalankan sendiri atau dengan `--maxWorkers=8`). Bukti 18d hanya mock/jsdom dan browser mock: profil risiko, pengajuan, aktivasi (batch-18-plan.md §7); pelanggan baru belum dapat menyelesaikan onboarding lewat UI biasa selama teks hukum belum ada (D-04); tidak ada kriteria acceptance yang ditandai selesai.
Baseline sebelumnya (setelah Batch 18c): 267 file / 7.006 tes (satu lari `--maxWorkers=8`, 164 s), lint 0 error. Stabilitas: lihat §5 (tidak stabil di bawah beban; satu lari subset yang lebih kecil sempat menggagalkan lima tes lama kelas F-26 yang lulus bila dijalankan sendiri). Bukti 18c hanya mock/jsdom: gerbang onboarding, consent (penerimaan UI nonaktif: teks resmi belum ada), isolasi pengguna mock (batch-18-plan.md §6); tidak ada kriteria acceptance yang ditandai selesai.
Baseline sebelumnya (setelah Batch 18b): 260 file / 6.781 tes (satu lari `--maxWorkers=8`, 156 s), lint 0 error. Stabilitas: lihat §5 (tidak stabil di bawah beban). Bukti 18b hanya mock/jsdom: registrasi `/register` (batch-18-plan.md §5); tidak ada kriteria acceptance yang ditandai selesai karena registrasi.
Baseline sebelumnya (setelah Batch 17d): 253 file / 6.573 tes (satu lari `--maxWorkers=8`), lint 0 error. Stabilitas: lihat §5 (tidak stabil di bawah beban).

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
| FE-ORDER-01 | BC | PARTIALLY VERIFIED (mock) | `features/ticket/submissionModel.test.js`, `submissionRecovery.test.jsx` | Submit aktif sejak Batch 14e, **digerbangkan sejak 17b-PM: mati kecuali `VITE_ENABLE_ORDER_SUBMISSION=true`** (`features/ticket/orderSubmissionGate.integration.test.jsx`) (`features/ticket/orderSend.integration.test.jsx`); dicoba dengan backend nyata (PASSSIJO_TEST, 2026-12-17): order beli diterima, klik ganda mengirim satu kali |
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
| FE-NOTICE-01 | CM | PARTIALLY VERIFIED (mock; Batch 17c) | `features/notifications/notifications.integration.test.jsx` (bel, jumlah dari server, tandai satu/semua dibaca, hasil tak pasti, isolasi sesi, tanpa polling/izin browser), `utils/deepLink.test.js`, `notifications.architecture.test.js`; Batch 17d: `features/settings/settings.integration.test.jsx` (preferensi notifikasi baca saja, tautan `/settings/devices` ke tab Perangkat), `settings.architecture.test.js` | Hanya bagian notifikasi: tanpa push, tanpa izin browser, tanpa pengaturan per kategori yang menjanjikan hal tidak didukung (preferensi baca saja sejak 17d, K6; Pengaturan: perangkat dan profil akun PARTIALLY VERIFIED (mock), lihat batch-17-plan §13). Backend nyata BLOCKED BY REAL BACKEND |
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

Baseline otomatis (2026-12-18, setelah Batch 19b): 281 file / 7.399 tes (satu lari `--maxWorkers=8`, 179 s, tanpa peringatan runner), ESLint 0 masalah, build real dan demo lulus (bundel real tanpa fixture Support dan tanpa POST Support). **Batch 19b: READY FOR REVIEW. Batch 19a APPROVED; 19c–19d NOT STARTED.** Belum production-ready; bukti adalah mock dan jsdom, verifikasi backend nyata ditunda ke Batch 22. D-04, ONB-06, A40, ONB-12, F-17/F-25/F-26 tetap OPEN.

Baseline otomatis (2026-12-18, setelah Batch 19c): 283 file / 7.490 tes (satu lari `--maxWorkers=8`, 192 s, tanpa peringatan runner), ESLint 0 masalah, build real dan demo lulus (bundel real tanpa fixture atau hook Support). **Batch 19c: READY FOR REVIEW. 19b APPROVED FOR FRONTEND MOCK SCOPE; 19d NOT STARTED.** Support tidak punya idempotensi (SUP-06); belum production-ready; bukti adalah mock dan jsdom, verifikasi backend nyata ditunda ke Batch 22. D-04, ONB-06, A40, ONB-12, F-17/F-25/F-26 tetap OPEN.

Baseline otomatis (2026-12-18, setelah Batch 19d): 285 file / 7.536 tes (satu lari `--maxWorkers=8`, 208 s, tanpa peringatan runner), ESLint 0 masalah, build real dan demo lulus (bundel real tanpa fixture, hook uji, atau Idempotency-Key Support; dua path tulis Support saja). Satu lari sebelumnya macet pada mesin yang kehabisan memori (proses dev-server sisa milik saya) dan diulang setelah dibersihkan; itu bukan hasil yang disembunyikan dan bukan perubahan perilaku kode. **Batch 19d: READY FOR REVIEW. 19a, 19b APPROVED; 19c APPROVED FOR FRONTEND MOCK SCOPE.** Batch 19 BELUM production-ready: SUP-06 (tanpa idempotensi) OPEN, bukti adalah mock dan jsdom, verifikasi backend nyata ditunda ke Batch 22. D-04, ONB-06, A40, ONB-12, F-17/F-25/F-26 tetap OPEN.

Batch 20b (Research, READY FOR REVIEW): angka akhir dicatat di bagian bawah setelah lari penuh. Batch 20 BELUM selesai; Community dan Profile tidak diubah. Belum production-ready; bukti mock dan jsdom; verifikasi backend nyata ditunda ke Batch 22.

### Batch 20b — angka akhir (Research, read only)
- Full suite (`npx vitest run --maxWorkers=8`), run terakhir penuh: 290 berkas / 7.689 tes; 7.688 lulus, 1 gagal (`research.architecture.test.js`, menyematkan jumlah pengecualian lama). Diperbaiki dan dijalankan ulang bersama `dashboardRoute.test.jsx` (23/23 lulus); full suite TIDAK diulang setelah perbaikan terakhir itu.
- Run sebelumnya menemukan `dashboardRoute.test.jsx` gagal secara deterministik: pengecualian token sentinel diperluas dari daftar ke detail dan versi (PDF tetap fail-closed). Tes tidak dilemahkan.
- ESLint `npx eslint .`: 0 temuan (sebelum perluasan pengecualian); `src/mocks`, `src/app`, `src/features/research` ditinjau ulang: 0.
- Build real: 0 `mockServiceWorker`, 0 penanda fixture Research; build demo: `mockServiceWorker` ada. `dist` dihapus.
- Inventori: 871 → 899 berkas (+29 baru, −1 `ResearchPlaceholderPage.jsx`); 58 berkas terlindungi identik byte per byte.

### Batch 20b-R — angka akhir (RES-02)
- Full suite pada kode final (`npx vitest run --maxWorkers=6`): **290 berkas / 7.690 tes, semua lulus**. ESLint `npx eslint .`: 0. Build real: 0 `mockServiceWorker`, 0 penanda fixture/sentinel; build demo: ada `mockServiceWorker`. `dist` dihapus.
- Run-run sebelumnya pada sesi ini: dua run terganggu kehabisan memori mesin (worker gagal berhenti, tidak ada ringkasan) dan tidak dihitung; satu run menemukan 2 kegagalan deterministik (daftar importir `mocks/auth/architecture.test.js` dan token pemilik tanda terima di `orderSend`), keduanya diperbaiki.
- Inventori tetap 899 berkas; 58 berkas Community/Profile terlindungi identik byte per byte.

### Batch 20c — angka akhir (dikoreksi di 20d: laporan 20c belum mencatatnya di sini)
- Full suite pada kode final (`npx vitest run --maxWorkers=6`): **294 berkas / 7.726 tes, semua lulus**. ESLint `npx eslint .`: 0. Build real: 0 `mockServiceWorker`, 0 penanda mock Community; build demo: ada `mockServiceWorker`. Inventori 899 → 907 berkas.
- Cakupan: mock Community fail-closed (COM-01), pelanggan terdaftar dan CUSTOMERS_ONLY (COM-02), hasil tulis tak pasti hanya kandidat (COM-03), riwayat revisi hanya-baca.

### Batch 20d — angka akhir (integrasi dan hardening Riset dan Komunitas)
- Full suite pada kode final (`npx vitest run --maxWorkers=6`): **295 berkas / 7.742 tes, semua lulus**. ESLint `npx eslint .`: 0. Build real: 0 `mockServiceWorker`, 0 penanda mock (fixture Riset, `pastRevisions`, `refuseInvalidWrite`, sentinel); build demo: ada `mockServiceWorker`. `dist` dihapus.
- Inventori 907 → 908 berkas (+1 `integration20d.test.jsx`); tidak ada yang dihapus. Branch `dev`. Hash hook Profile tidak berubah.
- Pengukuran browser (320, 375, 768, 1280, 1440 dan 320 dengan teks 150%) pada Komunitas (feed, detail, riwayat, profil) dan Riset (daftar, detail versi): tidak ada elemen `main` yang melebihi layar dan tidak ada target sentuh di bawah 44 px. ONB-12 tetap terbuka: pada 320 px dengan teks 150% hanya header bersama (tombol Menu) dan strip pasar yang melebihi layar. Tidak ada tes dengan pembaca layar dan tidak ada klaim WCAG.

### Batch 21b — angka akhir (fondasi konsol staf)
- Full suite pada kode final (`npx vitest run --maxWorkers=6`): **301 berkas / 7.832 tes, semua lulus**. ESLint `npx eslint .`: 0. Build real: 0 `mockServiceWorker`, 0 penanda mock staf (pengguna sintetis, `STAFF_FIXTURES`, `authenticateStaff`, hook grant, status ops); jalur `/staff/ops/status` ada di bundle real sebagai layanan produksi. Build demo: ada `mockServiceWorker`. `dist` dihapus.
- Inventori 908 → 934 berkas (+26 baru, tidak ada yang dihapus). Branch `dev`.
- Satu kegagalan sempat muncul pada run penuh pertama (`dashboard.architecture.test.js` menyematkan satu baris `readTransport.js`); diperbaiki dengan memindahkan penolakan path `/staff` ke pembungkus, baris yang dipatok tetap sama. Run penuh diulang pada kode final.
- Pengukuran browser (demo; masuk sebagai staf lewat kode 424242): 320, 375, 768, 1280, 1440 dan 320 dengan teks 150% pada Ringkasan, Peran dan akses, Log audit, halaman tanpa akses, dan Dukungan: tidak ada overflow, tidak ada target di bawah 44 px; menu Menu terbuka dengan 6 tautan untuk ADMIN. Tidak ada tes pembaca layar dan tidak ada klaim WCAG.
- Catatan: hash `docs/*` pada daftar perubahan 21b mencakup sunting dokumen 20d yang dibuat setelah snapshot 20d.

### Batch 21c — angka akhir (operasi staf)
- Full suite pada kode final (`npx vitest run --maxWorkers=6`): **307 berkas / 8.019 tes, semua lulus**. ESLint `npx eslint .`: 0. Build real (`VITE_API_MODE=real`): 0 `mockServiceWorker`, 0 penanda mock Ops/staf (fixture, hook tes, `commitServiceChange`, `commitReplay`, teks data contoh); path `/staff/ops/...` ada di bundle sebagai layanan produksi. Build demo: `mockServiceWorker` ada. `dist` dihapus setelah tiap build.
- Inventori 934 → 963 berkas (+29 baru, tidak ada yang dihapus). Branch `dev`.
- Run penuh pertama menemukan dua kegagalan: `mocks/architecture.test.js` (daftar metode handler: PUT/POST staf kini sah, dinamai persis) dan `onboarding.architecture.test.js` (sudah dekat batas 5 detik; berkas baru melewatinya; diperbaiki dengan membaca tiap berkas sekali, asersi sama, batas waktu tidak diubah). Run penuh diulang pada kode final.
- Browser (demo, masuk sebagai `admin_bayu` dengan kode 424242): Kontrol simulasi dan Status layanan (dengan antrean gagal) pada 320, 375, 768, 1280, 1440: tidak ada overflow, tidak ada target di bawah 44 px; dialog ubah saklar dan dialog kirim ulang pada 320 muat di layar, fokus pindah ke judul, Escape menutup. Tidak diukur: teks 150% pada halaman Ops, pembaca layar. Tidak ada klaim WCAG.
- Tidak ada mutasi staf nyata; semua tulis terhadap mock.

### Batch 21d — angka akhir (Dukungan staf)
- Full suite pada kode final (`npx vitest run --maxWorkers=6`): **312 berkas / 8.179 tes, semua lulus**. ESLint `npx eslint .`: 0. Build real (`VITE_API_MODE=real`): 0 `mockServiceWorker`, 0 penanda mock Dukungan staf (benih antrean, petugas demo, hook tes, fungsi state staf, nasabah sintetis, teks data contoh, teks catatan internal uji); path `/staff/support/cases` ada di bundle sebagai layanan produksi. Build demo: `mockServiceWorker` ada. `dist` dihapus setelah tiap build.
- Inventori 963 → 988 berkas (+25 baru, tidak ada yang dihapus). Branch `dev`.
- Kegagalan pada proses kerja yang diperbaiki: tes arsitektur daftar tertutup (lihat SUP-ST-07), dua tes UI (urutan elemen daftar dan penghitung POST yang ikut menghitung POST pembantu tes), dan satu perilaku nyata (SUP-ST-04: isi lama tetap tampil setelah 404).
- Browser (demo; masuk sebagai `sinta_ops` dengan kode 424242, navigasi sisi klien): Dukungan dan detail kasus pada 320, 375, 768, 1280 dan 1440; 320 dengan teks 150% pada daftar, detail (kasus panjang), composer, dan dialog selesai: tidak ada overflow dan tidak ada target di bawah 44 px setelah perbaikan tombol halaman (SUP-ST-05); dialog muat pada 320 dan fokus di judul; pilihan catatan internal menampilkan teksnya dan kotak putus-putus. Tidak diukur: halaman antrean outbox Ops pada teks 150%, pembaca layar, jebakan Tab (memakai `ModalFrame`). Tidak ada klaim WCAG.
- Tidak ada mutasi staf nyata; semua tulis terhadap mock.

### Batch 21e — angka akhir (Moderasi staf)
- Full suite pada kode final (`npx vitest run --maxWorkers=6`): **317 berkas / 8.350 tes, semua lulus** (baseline 21d: 312 / 8.179). ESLint `npx eslint .`: 0. Build real: 0 `mockServiceWorker`, 0 penanda mock moderasi; `/staff/moderation` hadir sebagai layanan produksi di 1 berkas. Build demo: `mockServiceWorker` ada.
- Inventori 988 → 1.020 berkas (+32 baru, tidak ada yang dihapus). Branch `dev`.
- Tes baru: mock (25), kontrak dan izin (16), tulis dan baca layanan (69), UI terpadu (44), arsitektur (17).
- Browser (demo; `moderator_dina`, kode 424242): antrean dan tinjau revisi pada 320, 375, 768, 1280 (hanya revisi), 1440; 320 dengan teks 150% pada formulir RESTRICT dan dialog konfirmasi. Formulir "ID persis" meluap pada 320 sebelum perbaikan. Tidak diukur: pembaca layar, perangkap Tab (memakai `ModalFrame`), gulir di dalam dialog. Tanpa klaim WCAG.
- Tidak ada mutasi staf nyata; semua tulis terhadap mock.

### Batch 21f — angka akhir (Penerbitan riset staf)
- Full suite pada kode final (`npx vitest run --maxWorkers=6`): **322 berkas / 8.556 tes, semua lulus** (baseline 21e: 317 / 8.350). ESLint `npx eslint .`: 0. Build real: 0 `mockServiceWorker` dan 0 penanda mock riset; `/staff/research` hadir di 1 berkas sebagai layanan produksi. Build demo: `mockServiceWorker` ada. Inventori 1.020 ke 1.053 berkas (+33 baru, tidak ada yang dihapus). Branch `dev`.
- Tes baru: mock (31), kontrak dan izin (20), tulis dan baca layanan (87), UI terpadu (51), arsitektur (17).
- Browser (demo; `penerbit_hadi`, kode 424242): daftar, dokumen, formulir versi baru pada 320, 375, 768, 1280 dan 1440 tanpa overflow; 320 dengan teks 150% pada dokumen, formulir versi dan dialog konfirmasi tanpa overflow (fokus pindah ke judul dialog, tombol 66 px). Tidak diukur: pembaca layar, jebakan Tab (memakai `ModalFrame`), judul dokumen sangat panjang di browser (kelas `break-words` ada dan diuji di tes), unggahan berkas sungguhan lewat pemilih berkas peramban. Tanpa klaim WCAG.
- Tidak ada mutasi staf nyata; semua tulis terhadap mock.

### Batch 21g — angka akhir (integrasi dan hardening)
- Full suite pada kode final (`npx vitest run --maxWorkers=6`): **325 berkas / 8.606 tes, semua lulus** (baseline 21f: 322 / 8.556). ESLint `npx eslint .`: 0. Build real: 0 `mockServiceWorker`, 0 penanda mock staf (state, fixture, identitas, hook uji, kode masuk mock); `/staff/` hadir di 1 berkas sebagai layanan produksi. Build demo: `mockServiceWorker` ada. Inventori 1.053 ke 1.056 berkas (+3 tes baru, tidak ada yang dihapus). Branch `dev`.
- Tes baru: matriks otorisasi dan perjalanan lintas domain (15), inventaris dan lapisan (15), konsol staf terpadu di UI (21). Tidak ada berkas bisnis baru.
- Browser (demo; `staf_semua_peran`, kode 424242, navigasi sisi klien): 10 halaman staf pada 1440, 1280, 768, 375, 320 dan 320 dengan teks 150%: tanpa overflow dan tanpa target di bawah 44 px (termasuk antrean mati Ops pada 320 dengan teks 150%, yang sebelumnya belum terukur). Dialog dibuka dengan keyboard: Tab tetap di dalam dialog, Escape menutup, fokus kembali ke tombol pemicu. Tidak ada uji pembaca layar (tidak tersedia); tidak ada klaim WCAG.
- Tidak ada mutasi staf nyata; semua tulis terhadap mock.

### Penyempurnaan Dasbor Staf — angka akhir
- Full suite (`npx vitest run --maxWorkers=6`): **326 berkas / 8.639 tes, semua lulus** (baseline 21g: 325 / 8.606). ESLint 0. Build real: 0 penanda mock; teks "sedang disiapkan" tersisa hanya di halaman placeholder pelanggan. Build demo: `mockServiceWorker` ada. Inventori 1.056 ke 1.058 (+WorkspaceCard.jsx, +staffDashboard.integration.test.jsx). Browser (demo): satu kartu (SUPPORT) dan lima kartu (semua grant) pada 1440, 1280, 768, 375, 320 dan 320 dengan teks 150%: tanpa overflow, tanpa target di bawah 44 px; grid 1, 3, 2, 1 kolom. Tidak ada uji pembaca layar.
