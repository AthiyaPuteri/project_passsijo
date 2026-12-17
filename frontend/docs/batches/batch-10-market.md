# Batch 10 — Pasar, Detail Saham, dan Pantauan (Market)

**Status:** APPROVED FOR FRONTEND SCOPE (10a, 10b, 10c + tindak lanjut tanggal acuan, 10d) | **Tanggal:** dipulihkan 2026-12-16; tanggal tiap sub-batch tidak tercatat | **Acuan:** BIONS-Frontend-Batch-Plan.md, FE guide, FigCraft s16/s17/s43/s46, `backend-dependencies.md` §5b (MKT-01..25)

Integrasi backend **DEFERRED** (backend nyata NOT EXECUTED / BLOCKED). Watchlist Management (mutasi, `WatchlistsPage`, s43) **DEFERRED** ke Batch 17. Tiket order **DEFERRED** ke Batch 13+.

> **Catatan pemulihan (2026-12-16):** bagian bertajuk "Batch …" di bawah ini dipindahkan APA ADANYA dari `batch-08-auth-session.md` (tempat catatan ini semula salah ditaruh). Isinya tidak diedit; bagian di atasnya adalah ringkasan hasil verifikasi source dan test aktual pada tanggal pemulihan.

## 1. Tujuan
Halaman Pasar (`/app/market`) dan Detail Saham (`/app/market/:instrumentId`) dari FigCraft, dihubungkan ke data layer (MSW), dilengkapi grafik historis, kesegaran quote, dan ticker Pantauan baca-saja.

## 2. Ringkasan sub-batch
| Sub-batch | Isi | Status |
|---|---|---|
| 10a | Visual dan struktur komponen (tanpa data nyata) | APPROVED |
| 10b | Data layer: instruments, quote, indeks, posisi; paging server; pencarian CONTRACT PENDING; keselamatan konteks | APPROVED |
| 10c | Grafik bars harian, rentang, tabel alternatif, kesegaran quote, perubahan harga bersyarat | APPROVED |
| 10c Follow-up | Referensi tanggal dari server (`to` jawaban bars), bukan jam perangkat | selesai (disetujui bersama 10c) |
| 10d | Ticker Pantauan (satu `GET /watchlists`, baca saja), status pantauan, hardening UX Pasar, perbaikan `syncWorkspaceAccounts` | APPROVED |

## 3. Arsitektur market (diverifikasi terhadap source aktual)
`MarketRoute`/`StockDetailRoute` → `useMarketPage`/`useStockDetail` (`src/features/market`) → `marketApi` (`src/services/marketApi.js`, GET-only di atas `readTransport`) → `src/utils/marketContract.js` → komponen presentasi (`MarketPage`, `MarketHero`, `IndexSummaryCards`, `StockListCard`, `StockDetailPage`, `StockChartPanel`, `TradingInfoCard`, `PositionCard`, `OrderPanelDeferred`, `PriceChange`). Link lewat `MarketLink`/`marketLinks.js`. Chart: SVG buatan sendiri (`chartModel.js`, `chartRanges.js`), tanpa library (MKT-18). Ticker: `usePantauan` → `PantauanContext` (`pantauanContext.js`) → `PantauanStrip` di `CustomerLayout`.

## 4. Pemetaan data instrumen
`GET /instruments?page&pageSize` (daftar), `GET /instruments/{id}` (detail: nama, status, lot, settlementDays), `GET /instruments/{id}/quote` (harga, `asOf`, `isStale`, `tradingStatus`), `GET /market/indices`, `GET /accounts/{id}/positions` + `/performance` (posisi), `GET /instruments/{id}/bars` (grafik), `GET /watchlists` (Pantauan). Perubahan harga, high/low/volume per baris: CONTRACT PENDING (MKT-06).

## 5. Pagination
`?page=N` di alamat (tidak sah = 1), `pageSize` 10, jumlah halaman dari `total` server, tombol Sebelumnya/Berikutnya dinonaktifkan di ujung dan saat memuat, halaman lama dibatalkan, halaman di luar jangkauan dibedakan dari katalog kosong (MKT-09).

## 6. Keterbatasan kontrak pencarian
Kontrak tidak punya parameter pencarian. Tidak ada filter lokal, tidak ada pemuatan seluruh katalog; input nonaktif dengan teks "Pencarian saham belum tersedia." (MKT-08, CONTRACT PENDING).

## 7. Historical bars
`GET /instruments/{id}/bars?from&to`: tanggal Jakarta inklusif, default 30 hari, maks 366 hari, harian saja. Normalizer `normalizeBars` menolak data rusak (INVALID_RESPONSE). Rentang 1 bln/3 bln/6 bln/1 thn = 30/90/180/365 hari, tabel alternatif, interaksi keyboard. Volume tanpa satuan (MKT-17).

## 8. Kebijakan tanggal acuan grafik
Hari server = field `to` pada jawaban bars tanpa parameter; 1 bln = permintaan default itu sendiri; rentang lebih panjang = `from`&`to` eksplisit dari `to` tersebut. Tidak ada jam perangkat (dijaga test arsitektur), quote tidak memengaruhi rentang. Bila referensi hilang: "Rentang ini belum dapat ditampilkan" tanpa request bertanggal (MKT-19).

## 9. Kesegaran quote
Waktu pengamatan, "Umur harga saat dibaca server: N, batas M", catatan stale dari `isStale`, badge dari `tradingStatus`; pasar tutup bukan stale. Perubahan harga hanya bila hari Jakarta sama, `previousClose` ada, dan quote tidak stale (`sessionReference.js`) (MKT-05, MKT-20, MKT-21).

## 10. Watchlist read model
`GET /watchlists` = daftar milik PENGGUNA (bukan akun/run) beserta item dan quote; maks 10 daftar × 50 item; tidak ada `previousClose`; kontrak tidak menyebut daftar mana yang menjadi "Pantauan", FE memakai semua daftar (MKT-22). Hanya baca; tidak ada mutasi, polling, atau penyimpanan lokal.

## 11. Keselamatan sesi dan konteks
`useReadResource` dengan konteks auth/workspace; logout membatalkan; akun/run berganti membuang jawaban lama; tanpa akun/run tidak ada request privat. Perbaikan 10d: `hooks/syncWorkspaceAccounts.js` hanya menerapkan akun bila sesi masih `authenticated` dengan generation sama (akar masalah terbukti, 14/14 run terisolasi lulus setelah perbaikan). Pantauan hanya dirender untuk Customer.

## 12. Perbaikan responsif
10b: 1440–320 px tanpa overflow dan target sentuh ≥ 44 px. 10c: tombol rentang membungkus teks di 320 px (diperbaiki). 10d: teks `sr-only` di daftar scroll tidak `relative` melebarkan halaman di 768/390/320 (diperbaiki + test regresi).

## 13. Hasil test
- **REPORTED** — Angka pada saat batch (lampiran): 10b 119 file/3.544 test; 10c 124 file/3.655; tindak lanjut 10c 124 file/3.669; 10d 127 file/3.739 (semua suite penuh, ESLint bersih, build produksi bersih).
- **VERIFIED — dijalankan ulang saat pemulihan (2026-12-16):** `npx vitest run src/features/market` → 13 file, 266 test lulus. Terkait di luar folder: `marketRoute.test.jsx`, `marketApi.test.js`, `marketContract.test.js`. Full suite tidak dijalankan ulang untuk tugas dokumentasi ini.

## 14. Scope yang ditunda (DEFERRED)
Watchlist Management (tambah/hapus/kelola, tombol "Hapus dari pantauan", s43; MKT-23, Batch 17); tiket order dan kirim order (MKT-14, Batch 13+); "Pantauan saya" sebagai filter Pasar; pencarian (MKT-08); perubahan harga dan high/low/volume per baris (MKT-06); aturan jenis order dan jam penyelesaian (MKT-15). Integrasi backend DEFERRED.

## 15. Ketergantungan backend
`backend-dependencies.md` §5b: MKT-01..25. Temuan dan next action: `findings-audit.md`.

## 16. Belum diuji
Screen reader nyata, WCAG penuh, backend nyata.

---

# Lampiran — catatan historis per sub-batch (dipindahkan dari batch-08-auth-session.md, tidak diedit)

## Batch 10a - APPROVED

Batch 10a disetujui. Batch 10 secara keseluruhan BELUM disetujui. 10a hanya visual dan struktur komponen halaman Pasar dan Detail Saham. Integrasi backend DEFERRED.

### Pemetaan layar FigCraft

| Layar FigCraft | ID | Dimensi | Bagian utama | Interaksi | Rute |
|---|---|---|---|---|---|
| Pasar - Desktop 1440 | s16 | 1440x1479 | hero, 3 kartu indeks, kartu Daftar saham | pencarian, tab, paging, bintang | `/app/market` |
| Pasar - Pencarian saham | s46 | 1440x924 | hasil pencarian | pencarian | DEFERRED (10b) |
| Detail saham - DEMO-A | s17 | 1440x1817 | breadcrumb, identitas, grafik, tiket order, harga hari ini, posisi, belajar | rentang grafik, order, pantauan | `/app/market/:instrumentId` |
| Dialog order dan tiket jual | s18, s19, s35-s38 | - | - | - | DEFERRED (Batch 13+) |
| Kelola pantauan | s43 | - | - | - | DEFERRED (10d) |

### Struktur

- Pasar: `MarketHero`, `IndexSummaryCards`, `StockListCard` (tabel nyata dalam region scroll, tautan ke detail), `MarketPage`.
- Detail: breadcrumb, `QuoteSummary` (komponen yang sudah ada), `StockChartPanel` (SVG, tanpa library, tabel alternatif sr-only), `OrderPanelDeferred`, `TradingInfoCard`, `PositionCard`, `LearnDiscussCard`, `StockDetailPage`.
- Baru: `PriceChange` (+ `utils/priceChange.js`, BigInt tanpa float), `MarketLink` (tautan lewat context, komponen presentasi tidak mengimpor router), `Card`, `Missing`, `chartModel`, token `surface-sky`, aset `pasar-hero.webp` dan `detail-saham-belajar.webp`.
- Dipakai ulang: `QuoteSummary`, `SearchBar`, `SectionView`/state, `UnavailableState`, `NotFoundPage`.
- Gating: `MarketRoute`/`StockDetailRoute` memuat fixture mock secara lazy hanya di dev + mode mock (pola `main.jsx`). Mode non-mock menampilkan hero + `UnavailableState`. Id tidak valid menampilkan NotFound.

### Interaksi yang ditunda

Pencarian (10b), paging (10b), tab Pantauan saya dan bintang (10d), rentang grafik, toggle tabel, tooltip (10c), refresh quote (10c), tombol Hapus dari pantauan (10d), tiket order, tinjau dan kirim order (Batch 13+), Account Selector (tetap dari Batch 9). Semua kontrol yang ditunda dirender nonaktif dengan penjelasan.

### Responsif

Tabel dalam region scroll horizontal berfokus keyboard (min 880 px); grid detail `776fr/480fr` dari lg; stat grafik 1/2/4 kolom (480/1400); label sumbu x dikurangi di layar sempit; target sentuh min 44 px. Overflow dokumen diukur dengan `clientWidth`.

### Perbandingan visual (ringkas)

| Elemen | Status | Gap |
|---|---|---|
| Hero, kartu indeks, tabel daftar, kolom, badge Dihentikan | MATCH | - |
| Kartu identitas, harga, badge sesi | MATCH | - |
| Grafik candlestick + volume + stat | ACCEPTABLE ADAPTATION | angka dari bar mock (+800,00 / +17,02%), bukan +325,00 / +6,28% di prototipe |
| DEMO-B perubahan | ACCEPTABLE ADAPTATION | -1,19% (eksak) vs -1,20% di prototipe |
| Kotak akun hero | ACCEPTABLE ADAPTATION | tanpa chevron (Account Selector ditunda) |
| Pencarian, paging, Semua saham/Pantauan saya | DEFERRED | nonaktif/statis |
| Tab rentang grafik, tooltip, toggle tabel | DEFERRED | 10c |
| Tiket order | DEFERRED | placeholder |
| Strip Pantauan | DEFERRED | kerangka layout |
| Tinggi kartu | ACCEPTABLE ADAPTATION | mengikuti isi |

### Hasil uji

Suite penuh: 114 file, 3.397 tes lulus. ESLint bersih. Build produksi (`VITE_API_MODE=real`) lulus; `dist` tanpa DEMO-A, SIMBANK, atau nama fixture. Browser (Chromium, mode mock) pada 1455/1280/768/390/320 px: tanpa overflow horizontal dokumen, tanpa target sentuh < 44 px. NOT TESTED: pembaca layar nyata dan WCAG penuh. Backend nyata NOT EXECUTED / BLOCKED.

### Ketergantungan backend

Lihat bagian 5b di [../backend-dependencies.md](../backend-dependencies.md) (MKT-01..14). Pencarian server-side, perubahan harga, dan high/low/volume per baris daftar berstatus CONTRACT PENDING.

## Batch 10b - APPROVED

Batch 10b disetujui. Batch 10 secara keseluruhan BELUM disetujui (10c READY FOR REVIEW, 10d belum). Integrasi backend DEFERRED; backend nyata NOT EXECUTED / BLOCKED.

### Pemetaan komponen ke data

| Komponen | Data | Endpoint (OpenAPI) | MSW | Keputusan |
|---|---|---|---|---|
| MarketHero | kotak akun (info) | `GET /accounts` | ada | terhubung; tanpa akun, kotak disembunyikan |
| IndexSummaryCards | indeks | `GET /market/indices` | ada | terhubung (jumlah kartu mengikuti server) |
| StockListCard | satu halaman instrumen | `GET /instruments?page&pageSize` | ada | terhubung, paging server |
| Baris daftar | harga terakhir | `GET /instruments/{id}/quote` per baris | ada | terhubung; gagal = "—" per baris |
| Baris daftar | perubahan, tertinggi, terendah, volume, pantau | tidak ada field | - | CONTRACT PENDING / 10d: "Belum tersedia" |
| Pencarian | - | tidak ada parameter | - | CONTRACT PENDING: input nonaktif |
| StockDetail | identitas, lot, settlementDays | `GET /instruments/{id}` | ada | terhubung |
| QuoteSummary | harga, waktu, stale, status sesi | `GET /instruments/{id}/quote` | ada | terhubung; perubahan: CONTRACT PENDING |
| TradingInfoCard | hari ini; aturan | bar (10c); objek aturan tanpa bentuk | - | "Belum tersedia" kecuali lot dan T+N |
| PositionCard | posisi akun/run | `GET /accounts/{id}/positions`, `/performance` | ada | terhubung, aman konteks |
| StockChart | bar harian | `GET /instruments/{id}/bars` | ada | 10c: area "belum tersedia" |
| Watchlist | status pantau | `GET /watchlists...` | ada | 10d |

### Perilaku

- **Service**: `services/marketApi.js` (GET-only di atas `readTransport`), normalizer `utils/marketContract.js` (ID, uang kanonik, null dipertahankan, enum, instant UTC, metadata paging); quote untuk instrumen lain dan halaman yang tidak sama dengan yang diminta = INVALID_RESPONSE.
- **Paging**: `?page=N` di alamat (tidak valid → 1), `pageSize` 10, jumlah halaman dari `total` server; Sebelumnya/Berikutnya dinonaktifkan di ujung dan saat memuat; halaman lama dibatalkan/diabaikan; halaman di luar jangkauan dibedakan dari katalog kosong; fokus kembali ke judul daftar.
- **Pencarian**: tidak ada di kontrak; tidak ada parameter, tidak ada filter lokal, tidak ada pemuatan katalog; teks "Pencarian saham belum tersedia." (MKT-08).
- **Harga**: satu bacaan per baris/halaman; tiap quote bertanda waktu sendiri; tidak ada snapshot global; perubahan dan high/low/volume tidak dihitung dari sumber yang tidak disetujui; angka prototipe tidak dipakai.
- **Detail**: instrumen dan quote independen, posisi bergantung pada akun+run; 404 = "Saham tidak ditemukan" (tanpa fallback); quote gagal = identitas tetap + retry quote saja; `QUOTE_NOT_FOUND` = belum ada harga; id tidak valid = 404 tanpa request. Komponen di-key per id sehingga A→B mulai bersih.
- **Keselamatan konteks**: `useReadResource` dengan konteks auth/workspace; logout membatalkan; akun/run berganti membuang jawaban lama; tanpa akun/run tidak ada request privat; tidak ada loading tanpa akhir.
- **Isolasi produksi**: route tidak lagi memuat fixture secara lazy; fixture visual 10a dipindah ke `src/test/marketFixtures.js` (hanya test); `dist` tanpa DEMO-*, SIMBANK, dst.
- Perluasan kecil: `normalizePositions` kini membawa `sellableQuantity` (ada di kontrak).

### Validasi

Test: 119 file, 3.544 test lulus; ESLint bersih; build produksi lulus dan `dist` bersih dari token mock. Browser (Chromium, mode mock; handler MSW 25 saham ditambahkan lewat worker untuk paging): sukses, paging 1-3, kosong, error + retry, kegagalan quote parsial + retry, indeks gagal, logout saat request berjalan; 1440/1280/768/390/320 px tanpa overflow dokumen (`clientWidth`) dan tanpa target sentuh < 44 px. Belum diuji: screen reader nyata, WCAG penuh, backend nyata.

### Perbedaan terhadap FigCraft / ditunda

Perubahan harga dan high/low/volume/bintang "Belum tersedia"; pencarian nonaktif; tombol "Pantauan" nonaktif (status tidak diketahui); satu kartu indeks (mock hanya SIMCOMP); area grafik "belum tersedia" (10c); tiket order placeholder (13+); kartu belajar menaut ke area Riset/Komunitas. Ticker Pantauan (10d) dan Account Selector (backlog Batch 9) belum dikerjakan.

## Batch 10c - APPROVED (dengan tindak lanjut tanggal acuan, selesai)

Batch 10c disetujui dengan satu tindak lanjut (di bawah). Batch 10 secara keseluruhan BELUM disetujui. Batch 10d: NOT STARTED. Integrasi backend DEFERRED; backend nyata NOT EXECUTED / BLOCKED.

### Kontrak bars (terverifikasi dari OpenAPI dan, hanya untuk bukti, kode backend read-only)

`GET /instruments/{id}/bars?from&to`: tanggal Jakarta inklusif, default 30 hari sampai hari ini, maks 366 hari (400 `RANGE_TOO_LONG`/`AFTER_TO`), hanya revisi terbaru per hari, tanpa parameter interval (harian saja) dan tanpa paging. Bar: `sessionDate`, OHLC (string uang, null bila belum ada harga), `previousClose`, `volume` (integer), `isFinal`. Backend mengurutkan dari yang terlama; volume kosong dipetakan ke 0. Bar `isFinal` false = sesi berjalan; kontrak dapat membedakan bar final, bar berjalan, penutupan sebelumnya (`previousClose` per bar), dan quote terbaru. Detail dan asumsi: `docs/backend-dependencies.md` MKT-05, 07, 17-21.

### Implementasi

- **Service/validator:** `marketApi.getBars` (GET, hanya `from`, `to` dihilangkan) dan `normalizeBars` (tanggal bisnis nyata, uang kanonik, OHLC semua-ada atau semua-null, low ≤ open/close ≤ high, volume bilangan bulat, tanggal unik; diurutkan naik; INVALID_RESPONSE bila rusak; null tidak jadi nol; bars instrumen lain ditolak). `normalizeQuote` kini membawa `asOf` server.
- **Pustaka grafik:** Recharts tidak dipasang (tidak ada di `package.json`, tanpa persetujuan). Grafik tetap SVG buatan sendiri dari 10a (lilin, strip volume, sumbu, label tanggal, garis harga terakhir), diperluas, tanpa dependency baru (MKT-18). Tidak ada bagian BLOCKED.
- **Rentang (didukung penuh oleh kontrak):** 1 bln/3 bln/6 bln/1 thn = 30/90/180/365 hari; aktif dengan `aria-pressed`; dihitung dari hari server (lihat tindak lanjut: `to` pada jawaban default bars, bukan quote dan bukan jam perangkat). Request rentang lama dibatalkan dan hasilnya dibuang; berganti rentang tidak menimpa; instrumen baru mulai di 1 bln.
- **Interaksi:** hover/pointer dan keyboard (fokus pada plot; ←/→, Home, End, Esc) membaca satu sesi pada baris keterangan; kandil sesi berjalan bergaris putus.
- **Tabel alternatif:** tombol "Tampilkan/Sembunyikan tabel data" (`aria-expanded`), tabel sungguhan (caption, header, urut lama→baru, kolom Status Final/Berjalan, hari tanpa harga "Belum tersedia") di region yang bisa difokus keyboard; plot punya nama dan deskripsi teks berisi angka; SVG disembunyikan dari AT. Tabel `sr-only` lama dihapus.
- **Volume:** angka polos tanpa satuan (MKT-17).
- **Garis harga terakhir:** dari quote (bukan bar), diberi label; tidak disebut real-time.
- **Kesegaran:** waktu pengamatan, "Umur harga saat dibaca server: N, batas M", catatan stale dari `isStale`, badge dari `tradingStatus`; pasar tutup bukan stale.
- **Perubahan harga:** bersyarat (`sessionReference.js`): quote vs `previousClose` bar terbaru hanya bila hari Jakarta sama, `previousClose` ada, quote tidak stale. Selain itu "Perubahan belum tersedia". "Harga hari ini" dari bar terbaru bila hari server.
- **Konteks:** bars dibaca lewat `useReadResource` dengan konteks auth (tidak diikat akun/run karena publik per instrumen); kunci per instrumen+rentang; logout membatalkan; login ulang mulai bersih; state loading/empty/error/retry khusus grafik (retry hanya bars rentang terkini).

### Validasi

Test: 124 file, 3.655 test lulus (dua run penuh berturut-turut tanpa kegagalan); ESLint bersih; build produksi lulus dan `dist` bersih dari token mock. Browser (Chromium, mode mock): bars sukses, 1/3/6/12 bulan, tabel, keyboard, stale, kosong, error + retry, pergantian instrumen cepat, logout saat bars lambat; 1440/1280/768/390/320 px tanpa overflow dokumen (`clientWidth`) dan tanpa target sentuh < 44 px (satu temuan di 320 px, tombol rentang membungkus teks, diperbaiki). Belum diuji: screen reader nyata, WCAG penuh, backend nyata.

### Keterbatasan / ditunda

Semantik `previousClose` dan satuan volume belum dikonfirmasi backend; tooltip bawaan pustaka tidak ada (pembacaan sesi lewat baris keterangan); ticker Pantauan, polling, dan pembaruan otomatis (10d / batch lain); high/low/volume per baris daftar Pasar tetap CONTRACT PENDING.

### Tindak lanjut 10c: keamanan referensi tanggal

- **Akar masalah:** rentang dihitung dari `asOf` quote, dan bila quote gagal dari jam perangkat. Jam perangkat yang maju dua hari atau lebih dapat membuat 1 thn ditolak backend (selisih ≥ 366 hari), dan grafik bergantung pada quote tanpa perlu. `observedAt` juga bukan hari server.
- **Keputusan:** sumber hari server = field `to` pada jawaban bars tanpa parameter (OpenAPI: "Default: the 30 days up to today", respons menyebut `from`/`to`/`asOf`). 1 bln = permintaan default itu sendiri (tanpa tanggal hasil hitungan klien); rentang lebih panjang = `from`&`to` dari `to` tersebut (eksplisit, jadi panjangnya pasti). Tidak ada jam perangkat, tidak ada endpoint baru, tidak ada perubahan kontrak.
- **Tanpa referensi:** bila jawaban default gagal atau tidak menyebut tanggal yang sah, rentang lebih panjang tampil "Rentang ini belum dapat ditampilkan" dan tidak mengirim apa pun; retry meminta jawaban default lagi lalu hanya rentang terkini. 1 bln tetap berfungsi.
- **Quote independen:** kegagalan atau timestamp lama quote tidak memengaruhi grafik; hari quote hanya dibandingkan dengan hari bar untuk perubahan harga. "Harga hari ini" memakai hari server dari jawaban default dan tidak lagi bergantung pada quote.
- **Efek samping positif:** satu request bars (bukan dua) untuk grafik 1 bln + sesi terakhir + hari server.
- **Validasi:** 124 file, 3.669 test lulus (dua run berturut-turut); ESLint bersih; build produksi bersih. Test baru: kontrak `from`/`to`, service tanpa query, batas rentang (selisih < 366 pada beberapa akhir tahun/kabisat), jam perangkat maju/mundur/23:59 UTC, hari server Jakarta berbeda dari UTC, quote gagal/timestamp lama, referensi hilang (tidak ada request), pergantian rentang cepat, A→B, logout saat rentang berjalan, dan pemeriksaan arsitektur bahwa tidak ada pembacaan jam perangkat. Browser (mock): quote gagal + jam perangkat dimajukan 20 hari + 1 thn tetap meminta `from=2025-12-11&to=2026-12-10`; jawaban default gagal + 1 thn = state "belum dapat ditampilkan" tanpa permintaan bertanggal, retry memulihkan; 320 px tanpa overflow.

## Batch 10d - APPROVED

Batch 10d disetujui; **Batch 10 secara keseluruhan: APPROVED FOR FRONTEND SCOPE** (10a-10d). Integrasi backend DEFERRED; backend nyata NOT EXECUTED / BLOCKED. Risiko Batch 9 yang masih ditunda (Account Selector dan lainnya) tetap terbuka.

### Pemetaan FigCraft Pantauan

| Layar FigCraft | Elemen | Implementasi | Lingkup | Ditunda |
|---|---|---|---|---|
| s16 Pasar, s17 Detail, s43, Beranda | Strip Pantauan di bawah banner simulasi (putih, garis bawah, label "Pantauan" + pemisah, item "KODE harga ▲/▼ persen" dengan pemisah vertikal, "Kelola pantauan" di kanan) | `PantauanStrip` di `CustomerLayout`; statis (tanpa animasi); tinggi ≥ 44 px per kontrol | Ticker (A) | - |
| s16 | Harga tiap item | harga quote item (`MoneyText`), waktu pengamatan untuk pembaca layar, "Data lama" bila `isStale` | A | - |
| s16 | Perubahan harga (▲ +2,80%, ▼ −1,20%, − 0,00%) | "—" dengan "Perubahan belum tersedia" (item watchlist tidak punya `previousClose`; angka prototipe bukan data) | A | Perubahan: butuh field kontrak (MKT-22) |
| s16 | Klik item | tautan ke `/app/market/{instrumentId}` (id dari server), keyboard Tab/Enter | A | - |
| s16 | Scroll horizontal | `overflow-x-auto` pada daftar (item banyak) dan "dan N lainnya" bila > 20; tidak ada marquee | A | - |
| s16/s17 | Loading / kosong / error | "Memuat pantauan…" / "Belum ada saham di pantauan." / kalimat aman + "Coba lagi" | A | - |
| s16 | Bintang pada kolom Pantau | status dari data yang sama (kata "Ada di pantauan" / "Tidak ada di pantauan"; "Belum tersedia" bila belum diketahui) | A (baca) | Mengubah bintang: Batch 17 |
| s17 | Tombol "Hapus dari pantauan" | label menurut status, TETAP nonaktif | A (baca) | Mutasi: Batch 17 |
| s43 Kelola pantauan | Halaman, pilih akun, Daftar pantauan, Tambah saham, Hapus | tidak dibuat; "Kelola pantauan" menaut ke placeholder `/app/watchlists` | B (manajemen) | Batch 17 (`WatchlistsPage`) |

### Kontrak watchlist (OpenAPI)

`GET /watchlists` mengembalikan daftar milik PENGGUNA (bukan akun/run) dengan item dan quote terbaru masing-masing (`WatchlistItem`: `instrumentId`, `symbol`, `name`, `status`, `sortOrder`, `addedAt`, `quote` {`lastPrice`, `observedAt`, `tradingStatus`, `ageSeconds`, `isStale`} atau null). Maks 10 daftar × 50 item. Tidak ada GET per-daftar atau GET item (koreksi pada dokumen 10a); endpoint lain hanya mutasi. Tidak ada `previousClose`/perubahan. Tidak ada endpoint batch quote yang diperlukan karena quote ikut item. Daftar mana yang menjadi "Pantauan" tidak ditentukan kontrak: FE memakai semua daftar (MKT-22).

### Arsitektur ticker

`CustomerLayout` → `usePantauan` (satu `useReadResource`, konteks sesi) → `marketApi.listWatchlists` → `readTransport` (GET + Bearer) → `normalizeWatchlists` → `PantauanStrip` (presentasi). Hasil dibagikan ke Pasar dan Detail lewat `PantauanContext` (state bagian saja, tanpa store, tanpa penyimpanan) sehingga tidak ada request ganda. Layout hanya dirender untuk Customer (route guard), jadi anonymous/Staff/SYSTEM tidak membuat request. Tidak ada polling, tidak ada mutasi, tidak ada localStorage. Mock: handler `GET /watchlists` (baca saja), data fiktif DEMO-A..D, domain skenario `watchlists`.

### Tinjauan UX Pasar (temuan)

- Bendera Pantau: sebelumnya "Belum tersedia"; kini dari data valid, dan tetap "Belum tersedia" bila belum diketahui (tidak pernah "tidak ada" palsu).
- Tombol Pantauan di Detail diberi label menurut status dan tetap nonaktif.
- Temuan browser (diperbaiki): pada 768/390/320 px teks sr-only (posisi absolut) di dalam daftar scroll yang tidak `relative` melebarkan seluruh halaman (sw 763/677 > cw); diperbaiki dengan `relative` pada daftar dan test regresi; diukur ulang tanpa overflow.
- Temuan test (bukan produk): beberapa test lama menghitung seluruh request/teks; disesuaikan agar membedakan request layout (Pantauan) dari request halaman, tanpa melemahkan asersi auth (tetap tepat 2 request auth saat restore).
- Kontras: pasangan `warning` pada `panel` ditambahkan ke tes token (teks "Data lama").
- "Pantauan saya" di Pasar tetap nonaktif (filter halaman saja akan menyesatkan); ditunda.
- **Temuan keamanan konteks (diperbaiki, juga menyentuh hook Beranda Batch 9):** satu test logout-saat-membaca gagal sporadis (sekitar 1 dari 6 run terisolasi). Akar masalah terbukti, bukan beban paralel: jawaban `GET /accounts` diterapkan ke workspace store dari effect yang berjalan SETELAH render yang melihat datanya; bila sesi berakhir di antaranya, store yang sudah dikosongkan terisi lagi dengan akun sesi lama (`accountId` tetap terisi setelah logout). Perbaikan: `hooks/syncWorkspaceAccounts.js` menerapkan akun hanya bila auth store masih `authenticated` dan generasinya sama dengan generasi saat dibaca; dipakai `useWorkspaceAccount` dan `useDashboardData`. Test unit deterministik (termasuk regresi "jawaban setelah sesi berakhir tidak diterapkan") dan 14/14 run terisolasi lulus setelah perbaikan. Kegagalan sporadis lain (test "the button says" di pantauan.integration) adalah kesalahan test saya (membandingkan seluruh request, yang bisa memuat GET halaman lain yang masih tiba) dan sudah diperbaiki.

### Aksesibilitas dan responsif (temuan)

Strip: region bernama, daftar bernama, tautan sungguhan dengan target ≥ 44 px, Tab/Enter, status `role="status"` saat memuat/gagal, tanpa animasi (tidak ada auto-scroll yang mengganggu keyboard, tidak perlu reduced-motion). Browser mock (Chromium) di 1440/1280/768/390/320 px: tanpa overflow dokumen (`clientWidth`), tanpa target sentuh < 44 px; daftar scroll internal diperbolehkan. Belum diuji: screen reader nyata, WCAG penuh.

### Validasi

Test: 127 file, 3.739 test lulus (dua run penuh berturut-turut tanpa kegagalan); ESLint bersih; build produksi bersih (tanpa token mock, `Pantauan utama` tidak ada di `dist`). Browser (mock): login, Beranda dengan strip, klik item ke Detail, kembali, Pasar (bintang), kosong, error + retry, satu quote null/stale/ditangguhkan/harga null, logout saat strip memuat. Bukti terpisah: browser mock (di atas), jsdom + MSW (test), backend nyata NOT EXECUTED.
