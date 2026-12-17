# Batch 12 — Portofolio (Portfolio)

**Status keseluruhan Batch 12: APPROVED FOR FRONTEND MOCK SCOPE.** 12a APPROVED · 12b APPROVED · 12c APPROVED · 12d APPROVED (persetujuan tercatat pada review proyek, bukan dari kode atau test). Temuan yang belum selesai tetap tercatat di `findings-audit.md` (PORT-02, 14, 16, 18, 20, F-17, F-25, dan lainnya); integrasi backend DEFERRED.
**Tanggal:** 12a, 12b, 12c, dan 12d dikerjakan 2026-12-16 | **Acuan:** BIONS-Frontend-Batch-Plan.md (Batch 12 — Portofolio; `PortfolioPage` di `/app/portfolio`), FE guide (komponen, Atomic Design §4.2, §5.2), FigCraft s22 dan s42, `backend-dependencies.md`, `findings-audit.md` (PORT-01..10)

Integrasi backend **DEFERRED** (backend nyata NOT EXECUTED / BLOCKED). 12a tidak membaca data apa pun; **12b (bagian 16) menghubungkan Portofolio ke data layer GET-only (dijawab MSW pada mode mock)**. Bagian 5, 7, 8, dan 10 di bawah menjelaskan keadaan 12a dan sebagian digantikan oleh 12b (pratinjau dev dan fixture di runtime dihapus; fixture kini file test).

## 1. Tujuan
Layar Portofolio customer (`/app/portfolio`) secara visual mengikuti FigCraft s22, dibangun dengan hierarki Atomic Design yang sudah dipakai repositori, dengan atom bersama yang dipakai ulang. Data hanya ada pada pratinjau pengembangan (mock); produksi menampilkan keadaan "belum tersedia" yang jujur.

## 2. Cakupan dan yang sengaja tidak dikerjakan
**Dikerjakan (12a):** rute, template, halaman, enam bagian visual, tabel posisi semantik, cincin komposisi (SVG tanpa dependency), keadaan loading/unavailable/error/kosong, pratinjau dev berfixture, test komponen/rute/arsitektur, dokumentasi.
**Tidak dikerjakan (lihat PORT-01..10 di `findings-audit.md`):** data layer dan pemetaan field (12b), perhitungan nilai/laba/imbal hasil/komposisi, polling, "Tarik dana", "Jual"/tiket order, "Mulai run baru" (dialog s42 dan reset run), "Lihat semua mutasi", Account Selector, tautan baris ke Detail Saham, Watchlist Management, Batch 13.
Batch plan hanya menyebut "12 — Portofolio" (Holdings total/settled/sellable, equity, P&L terpisah; angka sesuai contoh akuntansi FE §14.5); rincian 12b, 12c, 12d belum tertulis di sana, jadi tidak dikarang di dokumen ini.

## 3. Pemetaan layar FigCraft (dibaca dari `BIONS Prototype Visual Enhancement.html`; bagian `s*` diurai dari berkas, ID tidak diasumsikan)
| ID | Layar | Dimensi | Komponen utama | Interaksi (hotspot) | Rute | Lingkup |
|---|---|---|---|---|---|---|
| s22 | Portofolio · Desktop 1440 | 1440×1583 | hero butter + kotak akun; Total ekuitas (3 kolom: Kas, Saham, Laba/rugi); Komposisi aset (cincin + legenda + 2 tombol); Posisi saham (tabel 8 kolom); Run simulasi; Mutasi kas; disclaimer | nav; "Apa bedanya…" (s51); "Kelola pantauan" (s43); "Tambah dana virtual" → s23; "Jual" → s35; "Mulai run baru" → s42 | `/app/portfolio` | **IN SCOPE 12a (visual)** |
| s42 | Portofolio · Mulai run baru (dialog) | 1440×1583 | dialog konfirmasi (teks tombol tidak dibaca) | dua tombol: satu ke s22, satu ke s21 | — | **DEFERRED** (dialog dan reset run adalah mutasi; batch setelah 12a, belum dirinci) |
| s23 | Dana virtual | 1440×892 | Tambah dana | dari "Tambah dana virtual" | `/app/funding` (placeholder yang ada) | OUT OF SCOPE (batch Dana virtual); 12a hanya menaut ke rute yang ada, seperti Beranda |
| s41 | Dana virtual · Tarik dana | 1440×838 | tarik dana | tidak ada hotspot dari s22 | — | OUT OF SCOPE (batch Dana virtual) |
| s35 | Detail saham · Tiket jual | 1440×1817 | tiket order | dari "Jual" | — | OUT OF SCOPE (Batch 13+) |
| s43 | Kelola pantauan | 1440×903 | manajemen pantauan | dari strip layout | — | OUT OF SCOPE (Batch 17; dimiliki layout) |
Tidak ada layar rincian portofolio atau keadaan kosong terpisah di prototipe; keadaan kosong/unavailable/loading/error dibuat dengan komponen status bersama. Tidak ada hotspot di prototipe untuk "Tarik dana" dan "Lihat semua mutasi".
Bukti visual: tangkapan s22 diekstrak dari berkas prototipe (hanya dibaca; berkas sumber tidak diubah) ke direktori sementara dan dibandingkan dengan tangkapan browser mock.

## 4. Arsitektur Atomic Design (konvensi repositori yang ADA dipertahankan)
Struktur aktual (diverifikasi): atom/molekul/organisme **bersama** di `src/components/{atoms,molecules,organisms}` (diekspor lewat `components/index.js`); layout di `src/app/layouts`; rute di `src/app/pages`; setiap fitur menyimpan molekul, organisme, template, dan halamannya sebagai berkas datar di `src/features/<fitur>/` (seperti `dashboard` dan `orders`), dengan pembungkus tautan berkonteks karena router hanya boleh di `src/app`. 12a mengikuti pola itu dan TIDAK membuat folder paralel `components/molecules` di dalam fitur; pemetaan level ada di tabel dan dijaga test arsitektur.

### Inventaris komponen
| Komponen | Level | Ada/Baru | Lokasi | Tanggung jawab | Bergantung pada |
|---|---|---|---|---|---|
| `MoneyText`, `Button`, `Timestamp` | Atom | Ada (dipakai ulang) | `src/components/atoms` | uang berpresisi + tanda + kata arah, tombol, waktu WIB | - |
| `EmptyState`, `ErrorState`, `LoadingState`, `UnavailableState` | Organisme bersama | Ada (dipakai ulang) | `src/components/organisms/StateViews.jsx` | keadaan layar/kartu | atom |
| `PortfolioMetric` | Molekul | Baru (fitur) | `features/portfolio` | satu istilah + jumlah (`dt`/`dd`); null → "Belum tersedia"; tanda untuk laba/rugi | `MoneyText` |
| `AllocationLegendItem` | Molekul | Baru | idem | swatch + nama + persen + jumlah | `MoneyText`, `portfolioFormat` |
| `AllocationDonut` | Molekul | Baru | idem | menggambar persen yang DIBERI sebagai cincin SVG; menolak total ≠ 100 | `portfolioFormat` |
| `DeferredAction` | Molekul | Baru | idem | `Button` bersama, nonaktif, dengan alasan terbaca (`aria-describedby`) | `Button` |
| `PortfolioCard` | Molekul (pembungkus gaya) | Baru | idem | kartu putih radius 24, dinamai oleh headingnya | - |
| `PortfolioLink` + `portfolioLinks.js` | Molekul + konteks | Baru (pola `DashboardLink`/`OrderLink`) | idem | tautan internal lewat konteks dari rute | - |
| `PortfolioHero` | Organisme | Baru | idem | judul, kalimat, kotak akun (info saja), ilustrasi | - |
| `EquitySummaryCard` | Organisme | Baru | idem | Total ekuitas + tiga grup angka | `PortfolioMetric`, `MoneyText` |
| `AllocationCard` | Organisme | Baru | idem | cincin + legenda + "Tambah dana virtual" (tautan) + "Tarik dana" (ditunda) | molekul di atas |
| `HoldingsCard` | Organisme | Baru | idem | tabel posisi semantik, wilayah scroll, "Jual" ditunda | `MoneyText`, `DeferredAction`, `EmptyState` |
| `RunCard` | Organisme | Baru | idem | run aktif, modal awal, run sebelumnya, "Mulai run baru" (ditunda) | `DeferredAction`, `MoneyText` |
| `LedgerCard` | Organisme | Baru | idem | mutasi kas bertanda, "Lihat semua mutasi" (ditunda) | `Timestamp`, `MoneyText`, `EmptyState` |
| `PortfolioTemplate` | Template | Baru | idem | peletakan grid 776/480 · penuh · 480/776; tanpa data, tanpa impor bagian | - |
| `PortfolioPage` | Page (presentasi) | Baru | idem | memilih keadaan (ready/loading/unavailable/error) dan menyusun template + organisme; tanpa fetch | template, organisme, state bersama |
| `PortfolioRoute` | Route adapter | Baru | `src/app/pages` | konteks tautan; pratinjau dev (lazy) atau "belum tersedia" | `PortfolioPage` |
| `PortfolioPreview` + `portfolioFixture.js` | Pratinjau dev | Baru | `features/portfolio` | angka contoh dari s22; hanya dev+mock | `PortfolioPage` |
| `portfolioFormat.js` | Helper | Baru | idem | `formatHolding` (lot/lembar), `formatShare`, `canDrawSlices`, warna cincin | - |

### Keputusan penggunaan ulang
- Atom bersama dipakai ulang; tidak ada salinan `MoneyText`/`Button`/`StatusBadge`/`Timestamp`/`Spinner`/`Icon` (dijaga test). Tidak ada komponen "Missing" baru: angka kosong memakai placeholder `MoneyText`, teks kosong memakai kalimat "Belum tersedia".
- Tidak ada atom bersama baru. Pembungkus kartu/tautan dan pemformat lot sudah ada versi per-fitur di Beranda, Order, dan Pasar; 12a menambah satu salinan feature-lokal dan mencatatnya sebagai utang teknis **PORT-02** (promosi ke bersama membutuhkan persetujuan; tidak ada refactor fitur lain).
- Tidak dibuat: `HoldingIdentity`, `ProfitLossIndicator`, `PortfolioValueDisplay` (sudah dilayani `MoneyText tone="auto" signed`, yang memberi panah, tanda, dan kata "naik/turun/tetap").

### Arah dependensi dan aturan (dijaga `portfolio.architecture.test.js`, 12 test)
Page → Template/Organisme → Molekul → Atom bersama. Molekul tidak mengimpor organisme/template/page; organisme tidak mengimpor template/page atau organisme lain; template tidak mengimpor bagian apa pun; tidak ada siklus; komponen bersama dan fitur lain tidak mengenal Portofolio; hanya route dan pratinjau yang mengimpor halaman; hanya pratinjau yang mengimpor fixture; hanya route yang mengimpor pratinjau, lazy. Lapisan presentasi tidak memiliki router, API, auth, store, mock, storage, timer, hook data, `useState`/`useEffect`; tidak ada aritmetika uang (hanya geometri cincin dan pemeriksaan total persen); tidak ada form/input/handler/verb HTTP. Test tidak bergantung pada nama folder.

## 5. Routing
`/app/portfolio` sudah ada di rute dan allowlist; `routes.jsx` kini menunjuk `PortfolioRoute` (sebelumnya placeholder). Guard dan layout tidak berubah: customer masuk; anonymous dialihkan ke `/login`; Staff dan SYSTEM ditolak ("Anda tidak memiliki akses"); sesi berakhir mengangkat halaman bersama layout. Tidak ada rute rincian baru. Tiga test arsitektur lama (Beranda, Pasar, Order) yang menegaskan "portofolio masih placeholder" diperbarui menjadi `<PortfolioRoute />` (bukan dilemahkan), dan `routes.test.jsx` memakai `/app/documents` sebagai contoh placeholder.

## 6. Bagian visual (dibandingkan terhadap s22)
Hero butter (`surface-butter`, ilustrasi `portofolio-hero.webp`), Total ekuitas (display 37 px; Kas/Saham/Laba-rugi), Komposisi aset (cincin 150 px, legenda, dua tombol), Posisi saham (tabel 8 kolom dalam wilayah scroll bernama), Run simulasi, Mutasi kas. Footer disclaimer, header, banner simulasi dan strip Pantauan milik `CustomerLayout` (tidak diubah).
**Aset:** `public/assets/illustrations/portofolio-hero.webp` (46,7 KB, 1360×595) dikonversi dari `bions-assets/ilustrasi-figcraft/portofolio.png` (1920×840) milik FigCraft; berkas asal tidak diubah dan tidak ada salinan PNG di repositori.

## 7. Isolasi fixture dan integritas keuangan
- Fixture `portfolioFixture.js` (angka dari s22/contoh akuntansi) hanya diimpor `PortfolioPreview`, yang hanya dimuat lazy oleh `PortfolioRoute` bila `import.meta.env.DEV && (VITE_API_MODE === 'mock' || kosong)`; syarat konstan saat build (PORT-09: versi pertama hanya memakai `DEV` dan tertangkap oleh `productionIsolation.test`; diperbaiki). `inMockMode()` dibaca lagi saat render sehingga test dapat menguji perilaku produksi.
- Produksi/non-mock: "Portofolio belum tersedia" + hero; tidak ada angka, tabel, atau kotak akun. Pratinjau menyatakan "angka di halaman ini adalah contoh dari prototipe, bukan data akun".
- Tidak ada perhitungan: setiap jumlah diterima sebagai string uang kanonik; `null` → "Belum tersedia" (tidak pernah Rp0), `0.00` → Rp0,00 (diuji); laba/rugi memakai panah + "+"/"−" + kata tersembunyi "naik/turun/tetap"; kuantitas lot hanya bila kelipatan ukuran lot, selain itu lembar; teks aturan bisnis (rumus, T+2, harga penutupan, efek run baru) hanya tampil bila disediakan (PORT-03); imbal hasil selalu "Belum tersedia" (PORT-04); cincin hanya menggambar persen yang diberikan dan menolak total ≠ 100 (PORT-05).
- Build produksi `VITE_API_MODE=real`: bersih; grep `dist` untuk `Saham sintetis`, `10492500`, `10.492.500`, `Settle beli`, `PORTFOLIO_PREVIEW`, `pratinjau visual`, `raka_demo`, `mockServiceWorker`, `bionsMock`, `DEMO-A` kosong; kalimat "Portofolio belum tersedia" ada di bundel.

## 8. Validasi responsif (browser Chromium, mode mock, `documentElement.clientWidth`)
| Lebar | Overflow dokumen | Target < 44×44 | Teks melewati tepi | Kartu melewati tepi / tumpang tindih |
|---|---|---|---|---|
| 1440 | tidak | tidak ada | 0 | 0 / 0 |
| 1280 | tidak | tidak ada | 0 | 0 / 0 |
| 768 | tidak | tidak ada | 0 | 0 / 0 |
| 390 | tidak | tidak ada | 0 | 0 / 0 |
| 320 | tidak | tidak ada | 0 | 0 / 0 |
Di 320 px jumlah uang paling sempit masih 20 px di dalam kartunya; tabel posisi (900 px) bergulir di wilayahnya sendiri (233 px). Grid dua kolom dari 1024 px, satu kolom di bawahnya.

## 9. Aksesibilitas (bukti)
Satu h1; h2 per kartu; h3 hanya untuk tiga grup di Total ekuitas; tabel dengan caption, `th scope="col"`, instrumen sebagai `th scope="row"`; wilayah scroll bernama dan dapat difokus; cincin punya nama teks dan legenda sebagai alternatif; semua aksi ditunda nonaktif dengan deskripsi terbaca; Tab hanya mencapai tautan "Tambah dana virtual" dan wilayah tabel (kontrol nonaktif dilewati); fokus terlihat (cincin `box-shadow` 3 px); gambar dekoratif `alt=""`. Kontras sampel di browser: 5,27–16,07:1 (pasangan warna berbeda yang dipakai; bukan audit seluruh halaman). **REAL SCREEN READER — NOT TESTED;** tidak ada klaim WCAG penuh (PORT-10).

## 10. Perbandingan visual dengan FigCraft s22 (diukur, bukan pixel-perfect)
| Komponen | FigCraft | Hasil frontend | Klasifikasi |
|---|---|---|---|
| Hero (butter, judul, kalimat, kotak akun, ilustrasi) | y 192, tinggi sekitar 280, radius 36 | tinggi 280, token `surface-butter`, radius 36 | MATCH |
| Kotak akun | ada chevron | tanpa chevron (satu akun; Account Selector ditunda) | ACCEPTABLE ADAPTATION / DEFERRED (PORT-07) |
| Total ekuitas: lebar | 776 | 776 proporsional (767 pada konten 1265) | MATCH |
| Total ekuitas: tinggi | sekitar 370 | 399 (mengikuti isi) | ACCEPTABLE ADAPTATION |
| Komposisi aset: lebar | 480 | 474 pada konten 1265 | MATCH |
| Cincin | diameter sekitar 148 px, ketebalan sekitar 22 | 150 px, 24 px | MATCH (selisih ≤ 2 px; titik data dibaca dari prototipe) |
| Warna cincin/legenda | teal gelap + teal | `teal-deep` + `brand-teal` | MATCH |
| Tombol "Tambah dana virtual" / "Tarik dana" | pil teal terang / pil garis | `Button`/tautan pil bersama | MATCH; "Tarik dana" DEFERRED (nonaktif) |
| Posisi saham: kolom | 8 kolom | 8 kolom, urutan sama | MATCH |
| Posisi saham: tinggi | sekitar 235 | 270 (tabel dalam wilayah scroll, catatan) | ACCEPTABLE ADAPTATION |
| "Jual" | tautan teks | tombol-tautan nonaktif | DEFERRED (PORT-06) |
| Run simulasi / Mutasi kas | 480 / 776, tinggi sekitar 335 | 474 / 767, 356 | MATCH / ACCEPTABLE (tinggi mengikuti isi) |
| "Lihat semua mutasi", "Mulai run baru" | aktif | nonaktif dengan alasan | DEFERRED |
| Warna jumlah mutasi | hitam tebal | hitam tebal dengan tanda | MATCH |
| Tinggi halaman | 1583 (dengan layout) | tidak sebanding (pratinjau dev menambah satu catatan dan badge layout) | tidak diklaim |
| Mobile 390/320 | tidak ada di prototipe | satu kolom, tabel bergulir | ACCEPTABLE RESPONSIVE ADAPTATION |
Tidak ada REGRESSION teramati. Dialog s42 tidak dibuat.

## 11. Hasil test
- **VERIFIED (2026-12-16):** full suite **144 file, 4.206 test lulus, tiga run penuh berturut-turut** (F-17 tidak muncul; tetap OPEN/dipantau); ESLint bersih; build produksi `VITE_API_MODE=real` bersih.
- Test baru: `PortfolioPage.test.jsx` 27 (struktur, hierarki heading, tanda untung/rugi, null ≠ nol, tabel, kuantitas lot, cincin dan penolakan total salah, aksi ditunda, keadaan, keheningan, urutan Tab), `portfolio.architecture.test.js` 12, `portfolioRoute.test.jsx` 9 (guard, pratinjau, mode produksi tanpa angka, tanpa request portofolio selain bacaan layout, sesi berakhir, rute lain).
- Test lama yang disesuaikan (alasan: Portofolio bukan lagi placeholder): `dashboard.architecture.test.js`, `market.architecture.test.js`, `orders.architecture.test.js` (satu asersi rute portofolio), `routes.test.jsx` (contoh placeholder). Tidak ada asersi dilemahkan.
- Regresi dicakup full suite: auth, Beranda, Pasar, Order (polling, filter, `Retry-After`), Pantauan, infrastruktur bersama, dan `productionIsolation.test` (build di dalam test).

## 12. Cakupan yang ditunda
Lihat bagian 2 dan `findings-audit.md` PORT-01..10, DASH-12/F-15 (Account Selector), MKT-23 (Watchlist Management), ORD-12 (pembatalan).

## 13. Ketergantungan backend
Belum ada ketergantungan baru yang diverifikasi; kebutuhan data 12b (accounts, performance, cash, positions, instruments; DASH-01, 03, 14, 17, 20) dan kontrak yang belum ada (PORT-03..05) dicatat di `findings-audit.md`. `backend-dependencies.md` tidak diubah pada 12a (tidak ada bukti backend baru).

## 14. Keterbatasan
Data hanya contoh (dev); produksi "belum tersedia". Angka dan teks aturan prototipe tidak diverifikasi ke backend. Pembaca layar nyata tidak diuji. Tinggi kartu mengikuti isi (±10% dari prototipe). Backend nyata NOT EXECUTED.

## 15. Keputusan yang dibutuhkan dari pengguna
1. Rincian 12b/12c/12d (batch plan tidak menguraikannya): usulan 12b = data layer GET-only, 12c dan 12d menunggu keputusan (reset run, dana, mutasi kas).
2. Persetujuan promosi pembungkus kartu/tautan/pemformat lot ke komponen bersama (PORT-02), atau tetap per-fitur.

---

## 16. Batch 12b — integrasi data dan validasi kontrak (READY FOR REVIEW)

**Lingkup:** Portofolio membaca data lewat service GET-only; tanpa mutasi, perhitungan keuangan, polling, endpoint baru, atau perubahan backend/OpenAPI. Bagian yang tidak punya kontrak tetap "belum tersedia".

### 16.1 Pemetaan kontrak (OpenAPI dan kode backend dibaca saja; bukan klaim backend terverifikasi)
| Bagian visual | Endpoint | Parameter | Field respons dipakai | Status kontrak | Implementasi |
|---|---|---|---|---|---|
| Total ekuitas, laba/rugi, Nilai pasar, Utang/Piutang belum settle | `GET /accounts/{id}/performance` | `paperRunId` | `totalEquity`, `marketValue`, `unsettledBuyPayables`, `unsettledSellReceivables`, `unrealizedProfitLoss`, `realizedProfitLoss`, `valuationComplete`, `valuationStale`, `asOf`, `holdings[]` | SUPPORTED | `getPerformance`, `buildEquity` |
| Kas settle, Daya beli, Bisa ditarik | `GET /accounts/{id}/cash` | `paperRunId` | `settledCash`, `buyingPower`, `withdrawableCash` | SUPPORTED | `getCash`, `buildEquity` |
| Posisi saham | `GET /accounts/{id}/positions` + valuasi dari `performance.holdings` + lot dari `GET /instruments` | `paperRunId` | `instrumentId`, `symbol`, `name`, `totalQuantity`, `settledQuantity`, `sellableQuantity`, `averageCost`; `price`, `isStale`, `marketValue`, `unrealizedProfitLoss` | SUPPORTED (gabungan tiga pembacaan) | `listPositions`, `buildHoldings` |
| Run simulasi: run aktif | `GET /accounts` (workspace) | - | `activeRun.paperRunId`, `startedAt` | SUPPORTED | `buildRun` |
| Run simulasi: "Modal awal" | tidak ada | - | `performance.netContributions` (BUKAN modal awal) | PARTIALLY SUPPORTED | label "Modal bersih run" (PORT-12) |
| Run simulasi: run sebelumnya | `GET /accounts/{id}` | - | `runs[].status`, `endedAt` | SUPPORTED | `getAccountRuns`, `buildRun` |
| Imbal hasil (%) | `performance.returnPercent` | - | selalu null menurut kontrak | CONTRACT PENDING | "Belum tersedia" (PORT-04) |
| Komposisi aset | tidak ada | - | tidak ada persentase | CONTRACT PENDING | "belum tersedia" (PORT-05) |
| Mutasi kas | tidak ada buku kas; `/transfers` hanya top-up/penarikan | - | - | CONTRACT PENDING / UNSUPPORTED | "belum tersedia", tanpa request (PORT-11) |

Semantik keuangan (dari deskripsi OpenAPI): `totalEquity = settledCash + unsettledSellReceivables − unsettledBuyPayables + marketValue` (hold order beli terbuka TIDAK dikurangi); `netProfitLoss = totalEquity − netContributions = realized + unrealized`; `netContributions` = modal awal + top-up − penarikan (bukan laba); holding tanpa harga membuat `valuationComplete` false dan field nilai null (bukan nol); `buyingPower = settledCash − reservedForBuyOrders − unsettledBuyPayables − pendingWithdrawals`. Bukti kode: `withdrawableCash = buyingPower`; SQL posisi tidak menyaring kuantitas 0 (PORT-14). Semua angka SALINAN dari field-nya (bukan hasil hitung FE); satu-satunya perhitungan adalah PEMERIKSAAN identitas kontrak dengan aritmetika bilangan bulat (BigInt) di `portfolioModel.js`; bila tidak berlaku, angka tampil apa adanya dengan peringatan dan tanpa baris rumus.

### 16.2 Arsitektur data (terpisah dari hierarki Atomic Design)
`PortfolioRoute` → `usePortfolio` → `portfolioModel` (murni) → `portfolioApi` → `readTransport` → MSW/API nyata; normalizer `utils/portfolioContract.js`. UI: `PortfolioPage` → `PortfolioTemplate` → organisme (menerima `section` per kartu) → molekul (+ `CardState` baru) → atom bersama. Tidak ada HTTP di atom/molekul/organisme/template; tidak ada impor router di lapisan presentasi; tidak ada mock/fixture di runtime (pratinjau dan fixture dev 12a dihapus; sample ada di `src/test/portfolioFixtures.js`, hanya diimpor test). Hasil nyata: `PortfolioRoute` tidak lagi memuat apa pun secara lazy.

### 16.3 Service dan normalisasi
`services/portfolioApi.js`: empat fungsi baca (`getPerformance`, `getCash`, `listPositions`, `getAccountRuns`), GET-only, `signal` diteruskan, akun di path (di-encode) dan run di query. Jawaban yang menyebut akun/run lain = `INVALID_RESPONSE`. `utils/portfolioContract.js`: uang tetap string kanonik (bukan float), `null` tetap null, 0.00 tetap 0.00, kuantitas bilangan bulat, selesai > dimiliki atau dapat dijual > settle ditolak, saham ganda ditolak, mata uang selain IDR ditolak, field di luar kontrak diabaikan dan tidak dibawa, `returnPercent` tidak dibaca.

### 16.4 Isolasi akun/run/sesi (P1) — 11 test konteks
Setiap pembacaan privat dikunci pada konteks permintaan (sesi, workspace, akun, run) dan dibatalkan/dikosongkan saat berubah; service menolak jawaban beridentitas lain. Dibuktikan (jsdom + MSW): E1 ganti akun saat jawaban A tertunda; E2 ganti run; E3 logout saat menunggu (tanpa request privat sesudahnya, tanpa data lama); E4 login ulang mulai bersih; E5 A→B→A (jawaban lambat A pertama tidak menimpa); E6 tanpa akun/tanpa run (tanpa request privat), kegagalan akun dengan satu retry; E7 pembacaan terpisah tidak dicampur lintas konteks (kas/daya beli run lama tidak muncul pada run baru); E8 jawaban beridentitas run lain ditolak (kartu kas gagal sendiri, kartu lain tetap); E9 perbaikan `syncWorkspaceAccounts` tetap efektif (akun tidak diisi ulang setelah logout). Mutation check: dengan konteks dibuat tetap, 5 test E1/E2/E4/E5/E7 gagal.

### 16.5 State UI per kartu
Loading ("Memuat …", tanpa angka/nol), kosong (daftar posisi kosong = "Belum ada saham di portofolio." berbeda dari gagal), gagal (kalimat aman tanpa teks server, kode rujukan, retry hanya untuk kartu itu: satu request), gagal parsial (performance gagal: total dan laba/rugi "Belum tersedia", kas tetap, posisi tetap dengan kuantitas dan catatan nilai belum dimuat; kas gagal: angka kas "Belum tersedia"; keduanya gagal: kartu error dengan satu retry untuk keduanya; baca run gagal: "Run sebelumnya" = "Belum tersedia", bukan "Tidak ada"). Tingkat halaman hanya untuk yang mendahului kartu: akun memuat, gagal (retry), tanpa akun, tanpa run.

### 16.6 Atomic Design dijaga
`portfolio.architecture.test.js` (15 test): arah dependensi, tanpa siklus, atom bersama dipakai ulang, BigInt hanya di model, service hanya empat GET dan tanpa endpoint ringkasan/komposisi/buku kas, hook hanya mengimpor pembaca bersama, route hanya mengimpor halaman + hook + konteks tautan, tanpa mock/fixture di aplikasi. PORT-02 TIDAK ditutup (duplikasi pembungkus/validator dan pembacaan ganda dashboard/portfolio tetap tercatat).

### 16.7 Responsif dan aksesibilitas (browser Chromium mock)
1440/1280/768/390/320 px: tanpa overflow dokumen, tanpa kontrol < 44×44, tanpa teks melewati tepi, tanpa kartu tumpang tindih (kartu tingkat atas 0/6), tabel posisi bergulir di wilayahnya (320: 233 px dari 900). **Temuan browser (diperbaiki):** di 320 px jumlah "Rp10.000.000,00" pada kartu Run menyentuh tepi kartu (jarak 1 px; label "Modal bersih run" lebih panjang dari "Modal awal"); baris kini `flex-wrap` dan jumlah `ml-auto` (jarak 20 px = padding kartu); test regresi kelas. Semantik tidak berubah dari 12a. REAL SCREEN READER — NOT TESTED.

### 16.8 Validasi browser (Chromium, mode mock; bukan jsdom)
Login pelanggan; Portofolio memuat dengan angka run 2 mock (Rp10.494.128,00; 10 lot / 7 lot DEMO-A; 2 lot / 0 lot DEMO-B); skenario `error` pada posisi → kartu posisi gagal dengan "Coba lagi" dan kode rujukan, kartu lain tetap; retry setelah reset → 2 baris; skenario `empty` posisi → "Belum ada saham di portofolio."; logout saat tiga pembacaan masih menunggu → 0 request baru, tanpa data tersisa; tautan "Tambah dana virtual" → `/app/funding`; ganti akun/run di browser TIDAK diuji (dibuktikan di jsdom; data mock hanya satu akun).

### 16.9 Hasil test
**VERIFIED (2026-12-16):** suite penuh 149 file, 4.300 test lulus pada tiga run berturut-turut (run pertama sempat gagal satu test, `mainSessionGate.test`, karena memakai `/app/portfolio` sebagai halaman tanpa pembacaan; dipindah ke `/app/documents`, akar masalah terbukti, bukan flake); ESLint bersih; build produksi `VITE_API_MODE=real` bersih (grep `dist`: tanpa angka mock `10.494.128`, `DEMO-A`, `Settle beli`, `SAMPLE_VIEW`, `mockServiceWorker`, dll.; kalimat "belum tersedia" ada). Test baru 12b: `portfolioContract.test.js` 36, `portfolioApi.test.js` 12, `portfolioModel.test.js` 14, `portfolio.integration.test.jsx` 18, `portfolioContext.integration.test.jsx` 11, arsitektur 15, tambahan `PortfolioPage.test.jsx` (kini 29) dan `portfolioRoute.test.jsx` (8). F-17 tidak muncul; tetap dipantau.
Test lama yang disesuaikan: tiga arsitektur (sudah di 12a), `exitUi.test`, `sessionRestore.test`, `mainSessionGate.test` (placeholder `/app/portfolio` → `/app/documents`; tanpa asersi dilemahkan).

### 16.10 Ditunda / temuan
PORT-05, 11 (CONTRACT PENDING), PORT-12/13 (ACCEPTED LIMITATION), PORT-14 (OPEN, kuantitas 0), PORT-08 (tautan baris, 12c), PORT-06/07 (aksi ditunda, Account Selector), PORT-02 (OPEN), PORT-10 (pembaca layar). Ketergantungan backend: `backend-dependencies.md` bagian 5d (PRT-01..10).

---

## 17. Batch 12c — integritas holdings dan valuasi, interaksi yang didukung (READY FOR REVIEW)

**Lingkup:** memperkuat tampilan holdings, integritas valuasi, penanganan pembacaan tidak atomik, dan satu interaksi yang didukung kontrak (tautan ke Detail Saham). Tanpa mutasi, perhitungan keuangan baru, endpoint baru, perubahan backend/OpenAPI, atau perubahan atom bersama.

### 17.1 Posisi berkuantitas 0 (PORT-14) — hasil investigasi (OpenAPI dan kode backend dibaca saja)
| Pertanyaan | Jawaban dan bukti |
|---|---|
| Mengapa ada | Tabel `bns_position`: unik per (run, instrumen), `CHECK` kuantitas ≥ 0; tidak ada `DELETE` di kode; `updatePosition` menurunkan jumlah saat jual → posisi yang habis dijual tetap ada dengan jumlah 0. |
| Riwayat atau kini | Kode: bukan lagi dimiliki (jumlah 0) tetapi baris bersejarah (`realized_pnl` kumulatif). Kontrak: tidak mendefinisikannya. |
| Kuantitas 0 dengan uang tidak nol | Mungkin: `realizedPnl` kumulatif dapat tidak nol; `costBasis` seharusnya 0 menurut kebijakan biaya rata-rata tetapi tidak dijamin oleh `CHECK`. FE tidak membaca kedua field itu. |
| settled/sellable | `CHECK settled ≤ total`; `sellableQuantity = max(settled − reservedForSell, 0)` → untuk jumlah 0 semuanya 0. Normalizer menolak settled > total dan sellable > settled. |
| Kontrak menjamin penyaringan | Tidak. OpenAPI hanya menyebut "Holdings of a run". |
| Inkonsistensi antar endpoint | `positions` mengembalikan semua baris; `performance.holdings` hanya `totalQuantity > 0` (kode). |
| **Keputusan** | Kontrak tidak mendefinisikan → FE TIDAK menyaring dan TIDAK menyimpulkan "posisi tertutup". Baris tampil apa adanya: "0 lembar" (atau "0 lot"), keterangan "Jumlah dimiliki 0", valuasi "Belum tersedia" (bukan Rp0), "Jual" nonaktif, urutan dari layanan dipertahankan, satu kalimat "Posisi dengan jumlah 0 ditampilkan apa adanya." Keputusan backend yang dibutuhkan: apakah posisi 0 dikembalikan dan apa artinya (PORT-14 CONTRACT PENDING). Mock mengasumsikan posisi 0 tidak tercantum (PORT-16). |

### 17.2 Semantik valuasi (diverifikasi dari deskripsi OpenAPI dan `valuation.rules.js`/`performance.service.js`)
| Nilai | Klasifikasi | Sumber/arti |
|---|---|---|
| `totalEquity` | AUTHORITATIVE (null bila valuasi tidak lengkap) | `settledCash + receivables − payables + marketValue`; hold order beli terbuka tidak dikurangi |
| `marketValue` | AUTHORITATIVE | `Σ totalQuantity × harga valuasi` (jumlah dimiliki, settle atau belum) |
| `settledCash`, `unsettledSellReceivables`, `unsettledBuyPayables` | AUTHORITATIVE | saldo buku besar run |
| `netContributions` | AUTHORITATIVE | modal awal + top-up − penarikan (BUKAN modal awal saja; BUKAN laba) |
| `netProfitLoss` | AUTHORITATIVE (tidak ditampilkan di Portofolio; dipakai untuk pemeriksaan) | `totalEquity − netContributions = realized + unrealized` |
| `realizedProfitLoss` | AUTHORITATIVE | akun REALIZED_PNL kumulatif |
| `unrealizedProfitLoss` | AUTHORITATIVE (null bila tidak lengkap) | `marketValue − biaya perolehan saham yang masih dimiliki` |
| harga, `priceAsOf`, `isStale` per holding | AUTHORITATIVE | quote terbaru; `priceAsOf` = waktu pengamatan; basi menurut kebijakan |
| `averageCost` (posisi) | AUTHORITATIVE (null untuk jumlah 0) | biaya perolehan ÷ jumlah, dibulatkan ke sen |
| `returnPercent` | CONTRACT PENDING | selalu null (OpenAPI dan kode) |
| Persentase komposisi | UNAVAILABLE / CONTRACT PENDING | tidak ada |
| Mutasi kas, modal awal berjalan | UNAVAILABLE / CONTRACT PENDING | tidak ada |
FE tidak menghitung ulang total resmi, tidak memakai quote untuk menggantikan harga valuasi, dan tidak mengarang biaya perolehan, laba/rugi, imbal hasil, komposisi, atau jumlah penyelesaian.

### 17.3 Pemeriksaan identitas (`portfolioModel.isPerformanceConsistent`)
Tiga identitas dari teks OpenAPI: (1) ekuitas, (2) `netProfitLoss = totalEquity − netContributions`, (3) `netProfitLoss = realized + unrealized` (baru di 12c). Aritmetika bilangan bulat sen (BigInt); semua jumlah sudah dalam sen sehingga tidak ada pembagian atau pembulatan: kesamaan persis adalah hasil yang diharapkan, selisih satu sen adalah selisih nyata. Setiap identitas diperiksa hanya bila semua angka yang dibutuhkan ada (null = tidak diketahui, bukan nol); valuasi tidak lengkap bukan kontradiksi. "marketValue = jumlah valuasi holding" TIDAK diperiksa (tidak ada di teks kontrak; PORT-19). Hasil hanya memberi peringatan dan menghilangkan baris rumus; angka tidak pernah "diperbaiki".

### 17.4 Pembacaan tidak atomik (PORT-13) — bukti dan mitigasi
Tidak ada snapshot id, versi, atau generasi run pada respons. `asOf` performance dan cash = waktu permintaan; `asOf` posisi = waktu perubahan posisi; `priceAsOf` = waktu pengamatan harga. Karena itu FE tidak menampilkan "terakhir disinkronkan" dan tidak menyatakan snapshot atomik. Pemeriksaan aman dengan field terdokumentasi: (a) kas vs performance atas `settledCash`, `unsettledBuyPayables`, `unsettledSellReceivables` (saldo buku besar yang sama) → bila berbeda, kartu ekuitas memberi satu catatan dan "Muat ulang" (kedua pembacaan dibaca ulang); (b) `totalQuantity` posisi vs holding performance → nilai baris yang tidak cocok tidak digabung (null), kartu posisi memberi satu catatan dan "Muat ulang". Tanpa ketidaksamaan nyata tidak ada peringatan. Koreksi 12b: catatan harga tidak lagi menyebut `asOf` sebagai waktu harga; waktu pengamatan harga per baris ditampilkan (PORT-17).

### 17.5 Tampilan holdings
Instrumen = tautan nyata ke `/app/market/{instrumentId}` (hanya dari id kontrak positif bulat; tanpa id sah = teks biasa; baris tidak dapat diklik; nama aksesibel "SIMBOL, lihat detail saham"; target sentuh 44 px; urutan Tab: Tambah dana virtual → wilayah tabel → tautan baris). Waktu pengamatan harga ("per …") dan "Harga lama" per baris. Lot memakai ukuran lot terverifikasi (tidak mengasumsikan 100). Uang lewat `MoneyText` bersama; null tidak menjadi nol.

### 17.6 Interaksi (klasifikasi dari hotspot s22 dan kontrak)
| Interaksi | Status 12c |
|---|---|
| Buka Detail Saham dari holding | **DIIMPLEMENTASIKAN** (rute yang ada; tanpa rute baru; tanpa mutasi) |
| Tambah dana virtual (s23) | Tautan ke `/app/funding` (placeholder yang ada; dari 12a) |
| Jual (s35) | DEFERRED (tiket order, Batch 13+), nonaktif dengan alasan |
| Mulai run baru (s42) | DEFERRED (mutasi + reset run), nonaktif dengan alasan |
| Tarik dana | DEFERRED (batch Dana virtual), nonaktif |
| Lihat semua mutasi | DEFERRED (tanpa kontrak buku kas), nonaktif |
| Account Selector | DEFERRED (DASH-12) |

### 17.7 Gerbang kontrak: imbal hasil, komposisi, kas, buku kas (diperiksa ulang)
`returnPercent` tetap null (OpenAPI + `performance.service.js`): PORT-04 CONTRACT PENDING. Komposisi: tidak ada endpoint/persentase: PORT-05 CONTRACT PENDING; `AllocationDonut` tidak diubah. Net contributions: tampil sebagai "Modal bersih run" (modal awal + top-up − penarikan); tidak ada field modal awal berjalan: PORT-12 ACCEPTED LIMITATION. `/transfers` hanya top-up/penarikan, bukan buku kas lengkap (PORT-11 CONTRACT PENDING); tidak ada entri kas yang dikarang. PORT-02 (duplikasi pembungkus) tidak memblokir 12c: tetap OPEN, tanpa refaktor.

### 17.8 Atomic Design
Tidak ada atom baru. Perubahan: `HoldingsCard` memakai molekul `PortfolioLink` yang sudah ada dan atom bersama `Button`/`Timestamp`; handler satu-satunya yang diizinkan pada kartu adalah `section.reload` (membaca ulang, GET). Pemeriksaan identitas dan pencocokan holding berada di `portfolioModel.js` (data layer); presentasi tidak menghitung. Test arsitektur diperbarui (tautan lewat adapter, tanpa impor router, rute pasar tidak bertambah, `onClick` hanya `section.reload`).

### 17.9 Keselamatan konteks (jsdom + MSW)
Selain E1–E9 (12b): E10 meninggalkan halaman saat membaca (tanpa error update-state, jawaban terlambat tidak tampil, tanpa request baru); E11 "Muat ulang" milik konteks aktif (setelah ganti akun hanya meminta akun baru); E12 kepemilikan salah pada satu pembacaan gagal hanya kartu itu. Kegagalan parsial dan login ulang tetap tercakup.

### 17.10 Validasi browser (Chromium, mode mock; bukan jsdom)
Portofolio memuat dengan data mock (2 holding, 0 catatan peringatan: tidak ada peringatan tanpa ketidaksamaan nyata); tautan holding "DEMO-A, lihat detail saham" ke `/app/market/1` (klik membuka Detail saham DEMO-A, Back kembali ke Portofolio; cincin fokus 3 px; target 67×44 px); skenario posisi kosong ("Belum ada saham di portofolio."); kegagalan performance (total "Belum tersedia", kas dan posisi tetap); logout saat tiga pembacaan menunggu: 0 request baru, tanpa data tersisa. 1440/1280/768/390/320 px: tanpa overflow dokumen, tanpa kontrol < 44×44 (tautan holding 58–67×44), tanpa teks melewati tepi, tanpa kartu tumpang tindih (0/6), jumlah uang minimal 20 px dari tepi kartu pada 320, tabel bergulir di wilayahnya (320: 233 dari 900). **Hanya jsdom (bukan browser):** posisi 0 lembar, ketidaksamaan pembacaan (jumlah saham dan kas) dengan "Muat ulang", identitas ketiga, id instrumen tidak sah, E10–E12 (data mock tidak memuat kasus-kasus itu dan browser tidak memiliki penanganan MSW ad hoc). Pembaca layar nyata: NOT TESTED.

### 17.11 Hasil test
**VERIFIED (2026-12-16):** suite penuh 149 file, 4.347 test lulus pada tiga run berturut-turut; ESLint bersih; build produksi `VITE_API_MODE=real` bersih (grep `dist` tanpa `10.494.128`, `DEMO-A`, `Settle beli`, `SAMPLE_VIEW`, `mockServiceWorker`, `raka_demo`, `Saham sintetis`). Test baru/diperluas 12c: `portfolioModel.test.js` 14 → 27 (identitas ketiga dan yang tidak dicek, kas vs performance, holding dua pembacaan, posisi 0, waktu harga), `portfolioContract.test.js` 36 → 41 (posisi 0, kuantitas kontradiktif, id instrumen tidak sah, desimal tidak kanonik), `PortfolioPage.test.jsx` 29 → 44 (tautan holding, tanpa id sah tanpa tautan, Enter, posisi 0, catatan + muat ulang, waktu harga), `portfolio.integration.test.jsx` 18 → 26, `portfolioContext.integration.test.jsx` 11 → 14, arsitektur 15 → 17. Tidak ada test lama yang dilemahkan; satu perubahan harapan: catatan harga ("Nilai dihitung layanan pada …") menggantikan "Harga terakhir yang tersedia, per …" (PORT-17).

---

## 18. Batch 12d — hardening akhir Portofolio (READY FOR REVIEW)

**Lingkup:** UX, aksesibilitas, integritas keuangan, dan konsistensi; tanpa fitur bisnis baru, endpoint baru, perhitungan keuangan baru, atau perubahan backend/OpenAPI/auth. `backend-dependencies.md` tidak diubah (tidak ada bukti backend baru).

### 18.1 Audit field keuangan yang tampil (klasifikasi)
| Field di layar | Klasifikasi | Sumber |
|---|---|---|
| Total ekuitas | AUTHORITATIVE (null bila valuasi tidak lengkap) | `performance.totalEquity` |
| Kas settle, Daya beli, Bisa ditarik | AUTHORITATIVE | `cash.settledCash`/`buyingPower`/`withdrawableCash` |
| Piutang/Utang belum settle | AUTHORITATIVE | `performance.unsettledSellReceivables`/`unsettledBuyPayables` |
| Nilai pasar | AUTHORITATIVE (null bila tidak lengkap) | `performance.marketValue` |
| Modal bersih run | AUTHORITATIVE | `performance.netContributions` (bukan modal awal) |
| Laba/rugi terealisasi / belum terealisasi | AUTHORITATIVE (belum terealisasi null bila tidak lengkap) | `performance.realizedProfitLoss` / `unrealizedProfitLoss` |
| Jumlah, bisa dijual | AUTHORITATIVE (bisa dijual bisa null) | `positions.totalQuantity` / `sellableQuantity` |
| Harga rata-rata | AUTHORITATIVE (null untuk jumlah 0) | `positions.averageCost` |
| Harga, nilai pasar, laba/rugi per holding; waktu harga | AUTHORITATIVE (hanya bila jumlah dua pembacaan sama) | `performance.holdings[]`, `priceAsOf` |
| Rumus ekuitas (baris di bawah total) | VERIFIED DERIVED (teks kontrak, tampil hanya bila identitas berlaku) | OpenAPI `performance` |
| Imbal hasil, komposisi, mutasi kas, modal awal berjalan | UNAVAILABLE / CONTRACT PENDING | PORT-04, 05, 11, 12 |
Tidak ada angka otoritatif yang dihitung ulang oleh FE; satu-satunya aritmetika adalah PEMERIKSAAN identitas (BigInt sen) di `portfolioModel.js`. Empat aturan kini dicek: tiga identitas kontrak (12c) dan satu aturan valuasi tidak lengkap (PORT-23); tidak ada yang dilaporkan sebagai kontradiksi bila angkanya null. Uang tetap string kanonik; tidak ada aritmetika float pada uang (float hanya pada geometri cincin komposisi, yang tidak menerima data dari lapisan data).

### 18.2 Perubahan 12d
1. **Pemulihan kegagalan parsial (PORT-22):** setiap catatan kegagalan parsial kini punya satu tombol "Muat ulang" (GET ulang pembacaan kartu itu).
2. **Landmark (PORT-21):** tiga grup di "Total ekuitas" menjadi `role="group"` (bukan `region`): landmark = hero + 5 kartu + wilayah tabel (7).
3. **Aturan validitas (PORT-23):** valuasi tidak lengkap tanpa nilai; id posisi unik.
4. Test: `portfolioA11y.test.jsx` (10), +5 test integrasi pemulihan/fokus, +4 test model, +1 test kontrak.

### 18.3 Hasil audit (tanpa perubahan kode)
- **State**: memuat per kartu tanpa nol; kosong (tanpa akun, tanpa run, daftar kosong) dibedakan; gagal dengan kalimat aman dan retry per kartu; kegagalan parsial tidak merusak kartu lain; pulih setelah retry (jsdom + browser untuk performance, cash, positions).
- **Posisi 0 (PORT-14)**: tidak disaring, tanpa label "tertutup", valuasi "Belum tersedia", "Jual" nonaktif (jsdom). Mock tidak memuat posisi 0 (PORT-16 tetap): dicakup dengan penanganan MSW di test, tanpa mengubah dataset mock.
- **Konsistensi tidak atomik (PORT-13)**: perbandingan kas↔performance dan posisi↔performance, identitas akun/run pada tiap jawaban, tanpa snapshot id atau cap waktu karangan; `asOf` hanya dipakai sebagai "waktu layanan menghitung", `priceAsOf` hanya untuk harga; tanpa peringatan bila tidak ada ketidaksamaan.
- **Navigasi**: tautan holding memakai id kontrak, bukan baris yang dapat diklik; Back kembali ke Portofolio (browser); "Tambah dana virtual" ke `/app/funding`; aksi lain tetap nonaktif.
- **Atomic Design**: arsitektur 17 test tetap hijau; PORT-02 tetap OPEN (duplikasi pembungkus dan validator tidak memblokir; tanpa refaktor fitur lain).
- **PORT-18 (Beranda, read-only)**: direproduksi, TIDAK diubah (lihat `findings-audit.md`).
- **F-17**: tidak muncul pada tiga run penuh; tetap OPEN/dipantau.

### 18.4 Konteks/sesi (jsdom)
E1–E12 (12b/12c) tetap hijau: ganti akun, ganti run, logout saat memuat, login ulang, A→B→A, jawaban lambat, meninggalkan halaman, kepemilikan salah, kegagalan parsial, retry setelah ganti konteks; perbaikan `syncWorkspaceAccounts` utuh.

### 18.5 Validasi responsif (browser Chromium mock, `clientWidth`)
| Lebar | Overflow dokumen | Kontrol < 44×44 | Teks melewati tepi | Kartu keluar/tumpang tindih | Jarak jumlah ke tepi kartu | Tabel |
|---|---|---|---|---|---|---|
| 1440 | tidak | 0 | 0 | 0/0 | 32 | 1201/1201 |
| 1280 | tidak | 0 | 0 | 0/0 | 32 | 1041/1041 |
| 768 | tidak | 0 | 0 | 0/0 | 32 | 641/900 (gulir) |
| 390 | tidak | 0 | 0 | 0/0 | 32 | 303 dari 375 → bergulir |
| 320 | tidak | 0 | 0 | 0/0 | 20 | 233/900 (gulir) |
Pada 320 px catatan kegagalan parsial + "Muat ulang" (89×44) tetap di dalam kartu. Landmark 7.

### 18.6 Aksesibilitas
Bukti jsdom (`portfolioA11y.test.jsx`) dan browser: satu h1; h2 per kartu; h3 hanya tiga grup; tabel dengan caption, `th scope`, instrumen sebagai row header, wilayah scroll bernama dan dapat difokus; untung/rugi berkata "naik"/"turun" dan tanda; null dibaca "Belum tersedia"; setiap kontrol bernama dan setiap kontrol nonaktif berdeskripsi; cincin fokus 3 px; urutan Tab: Tambah dana virtual → wilayah tabel → tautan holding; halaman siap tanpa live region; memuat = satu status per kartu. **Hanya DOM/jsdom:** urutan Tab (browser hanya memverifikasi cincin fokus; tidak ada pengiriman tombol Tab fisik). Fokus setelah retry jatuh ke `main` (PORT-20). **REAL SCREEN READER — NOT TESTED;** tidak ada klaim WCAG penuh.

### 18.7 Perbandingan FigCraft s22 (diukur terhadap tangkapan prototipe; bukan pixel-perfect)
| Komponen | Klasifikasi |
|---|---|
| Hero (butter, 280 px, ilustrasi, kotak akun) | MATCH |
| Grid 776/480 · penuh · 480/776, jarak, radius 24 | MATCH |
| Total ekuitas (display 37 px, tiga grup, baris rumus) | MATCH (tinggi mengikuti isi: ±8%) |
| Komposisi aset (cincin 150 px, legenda) | DEFERRED (tanpa kontrak; kartu "belum tersedia", tombol tetap) |
| Tabel posisi (8 kolom) | MATCH + ADAPTATION (tautan instrumen, waktu harga di bawah harga, catatan; kolom sama) |
| Run simulasi | ACCEPTABLE ADAPTATION ("Modal bersih run" menggantikan "Modal awal"; "Run sebelumnya" dari kontrak) |
| Mutasi kas | DEFERRED (tanpa kontrak) |
| "Jual", "Tarik dana", "Mulai run baru", "Lihat semua mutasi" | DEFERRED (nonaktif dengan alasan) |
| Mobile 390/320 | ACCEPTABLE RESPONSIVE ADAPTATION |
Tidak ada REGRESSION teramati.

### 18.8 Validasi browser (Chromium mock) dan batasnya
**Browser:** login; Portofolio memuat; navigasi holding→Detail saham DEMO-B dan Back; posisi kosong; error performance, cash, dan positions masing-masing dengan pulih lewat tombol (total/kas/baris kembali, catatan hilang); logout saat tiga pembacaan menunggu (0 request baru, tanpa data tersisa); sweep lima lebar; cincin fokus. **Hanya jsdom:** posisi 0, ketidaksamaan baca, aturan valuasi, id tidak sah, E1–E12. **Backend:** NOT EXECUTED.

### 18.9 Hasil test dan keamanan produksi
**VERIFIED (2026-12-16):** suite penuh 150 file, 4.367 test lulus pada tiga run berturut-turut (dua kali tiga run; run pertama setelah perubahan dokumen sempat gagal satu test, `mainSessionGate.test`, `TestTimeoutError` 5059 ms pada run yang sangat lambat; tidak direproduksi dan akar masalah tidak terbukti, dicatat F-25 OPEN; timeout tidak dinaikkan); ESLint bersih; build `VITE_API_MODE=real` bersih (grep `dist`: tanpa `10.494.128`, `DEMO-A`, `Settle beli`, `SAMPLE_VIEW`, `mockServiceWorker`, `raka_demo`, `Saham sintetis`; tanpa `localStorage`/`sessionStorage` pada kode Portofolio; tanpa mutasi atau endpoint baru; service hanya empat GET). Server dev yang dijalankan untuk validasi browser dimatikan kembali.

