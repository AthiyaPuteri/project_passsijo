# Asumsi Mock (Batch 5)

Dokumen ini mencatat apa yang **dijamin kontrak**, apa yang **diasumsikan** oleh mock layer, dan apa yang **harus diverifikasi** terhadap backend asli di Batch 22. Sumber kontrak: `backend/docs/openapi.yaml` v0.11.0 dan BE guide v2.0 (hanya dibaca). Di kode, setiap asumsi diberi komentar `ASUMSI`.

Semua data fiktif 100%: pengguna `raka_demo` (`raka.demo@example.test`), instrumen `DEMO-A`…`DEMO-D`, akun simulasi, tanpa kredensial.

## 1. Confirmed by documentation

| No. | Domain | Field / Endpoint | Yang dikonfirmasi dokumentasi |
|---|---|---|---|
| C1 | Umum | Semua endpoint | Prefiks `/api/v1`; setiap respons membawa `X-Request-Id`. |
| C2 | Umum | Format | Uang = string 2 desimal; ID = integer positif; timestamp UTC berakhiran `Z`; envelope error `{error:{code,message,details,requestId}}`. |
| C3 | Umum | `Retry-After` | 503 `DATABASE_BUSY` membawa `Retry-After: 2`. |
| C4 | User | `GET /me` | Mengembalikan Profile. |
| C5 | Akun | `GET /accounts` | Hanya `{data}` (tanpa `page`/`pageSize`/`total`). |
| C6 | Akun | `GET /accounts/{id}` | Akun + `runs`. |
| C7 | Instrumen | `GET /instruments` | `{data,page,pageSize,total}`; Page default 1, PageSize default 20 maks 100. |
| C8 | Instrumen | `GET /instruments/{id}` | Menambah `priceStepRules` dan `priceLimit` (bentuk isinya tidak didokumentasikan, lihat A1). |
| C9 | Market | Quote | Tidak punya field change/percent; perubahan dihitung dari `previousClose` bar. |
| C10 | Market | Bars | Memakai `sessionDate` (tanggal Jakarta), `from`/`to`, default 30 hari sampai hari ini, maks 366 hari; respons `{instrumentId,symbol,synthetic,from,to,asOf,data}`. |
| C11 | Order | `GET /orders` | Wajib `accountId`; `paperRunId` opsional (default run ACTIVE), `status`, paging; `{data,page,pageSize,total,paperRunId}`; terbaru dulu. |
| C12 | Order | Status | Sembilan status: QUEUED, PENDING_ACK, WORKING, PARTIALLY_FILLED, FILLED, CANCELED, REJECTED, EXPIRED, UNKNOWN. Tabel transisi dari BE guide §9.5. |
| C13 | Portofolio | Positions | `{accountId,paperRunId,data}`. |
| C14 | Portofolio | Cash | `buyingPower = settledCash − reservedForBuyOrders − unsettledBuyPayables − pendingWithdrawals`. |
| C15 | Portofolio | Performance | `totalEquity = settledCash + unsettledSellReceivables − unsettledBuyPayables + marketValue`; `netProfitLoss = totalEquity − netContributions = realized + unrealized`; `returnPercent` selalu `null`. |
| C16 | Error | Kode | `ACCOUNT_NOT_FOUND`, `PAPER_RUN_NOT_FOUND`, `INSTRUMENT_NOT_FOUND`, `QUOTE_NOT_FOUND`, `ORDER_NOT_FOUND`, `VALIDATION_FAILED`, `PAPER_RUN_CLOSED`, `SESSION_EXPIRED`, `DATABASE_BUSY`. |
| C17 | Fixture | FE guide §14.5 | Buy 1.000 @ 5.000, fee 0,15%/sisi → 5.007.500,00 (dipakai di order #3 dan diuji). |

## 2. Assumed for mock

| No. | Domain | Field / Endpoint | Asumsi | Alasan | Risiko | Verifikasi Batch 22 |
|---|---|---|---|---|---|---|
| A1 | Instrumen | `priceStepRules`, `priceLimit` | Bentuk sesuai skema OpenAPI (`PriceStepRules`, `PriceLimitRule`); batas 5% dari penutupan sebelumnya adalah asumsi mock | Skema tersedia sejak 14e | Batas mock lebih sempit daripada batas server | Cocokkan dengan respons asli |
| A2 | Instrumen | `venueCode` | `'SIMX'` | Nilai tidak ditentukan | Rendah | Cocokkan |
| A3 | Instrumen | Tick ladder | Tick 25 / 5 / 5 / 10 per instrumen (DEMO-A..D), lot 100 | Fiksi agar validasi harga bisa diuji | Aturan tick asli bertingkat per rentang harga | Cocokkan aturan tick asli |
| A4 | Market | Batas harga | ±5% dari `previousClose`, dilebarkan keluar ke kelipatan tick (DEMO-A: 5.075–5.625, sama dengan prototipe) | Aturan limit tidak didokumentasikan | Angka batas berbeda | Cocokkan |
| A5 | Market | Hari bursa | Semua hari Senin–Jumat adalah hari bursa (24 bar, 9 Nov–10 Des 2026) | Kalender bursa tidak ada | Libur tidak tercermin | Cocokkan |
| A6 | Market | `volume` / `turnover` | Volume dalam lembar saham, kelipatan 100; turnover = volume × close | Satuan tidak ditentukan | Satuan/rumus berbeda | Cocokkan |
| A7 | Market | `revisionNo`, `availableAt` | Bar final: revisi 1, `availableAt = {tanggal}T09:30:00Z`; bar hari ini non-final revisi 14 | Semantik tidak dijelaskan | Rendah | Cocokkan |
| A8 | Market | Bar pertama | `previousClose` bar pertama = close hari bursa sebelumnya (fiktif) | Tidak ada data sebelum rentang | Rendah | — |
| A9 | Market | Quote | `bidPrice = last − tick`, `askPrice = last + tick`; `quoteId` 9001–9004; `ageSeconds` 60; `maxQuoteAgeSeconds` 300; `dataMode` `SYNTHETIC`; `tradingStatus` `TRADING` | Nilai contoh | Rendah | Cocokkan nama field dan nilai |
| A10 | Market | Error bars | `AFTER_TO` dan `RANGE_TOO_LONG` dibaca sebagai **kode error** tingkat atas (bukan `details[].issue`) | Kontrak menulis "400 AFTER_TO" tanpa bentuk | UI memetakan kode yang salah | Cocokkan |
| A11 | Validasi | `details[].issue` | `REQUIRED`, `INVALID_ID`, `INVALID_VALUE`, `INVALID_DATE`; `location` `query`/`params` | Kontrak hanya menetapkan bentuk detail | Pemetaan pesan field di UI salah | Cocokkan |
| A12 | Order | `GET /orders/{id}` | Hanya Order (tanpa history/reservation/fills) walau ringkasan menyebutnya | Skema hanya Order | UI detail butuh data tambahan | Cocokkan |
| A13 | Order | `terminalReasonCode` | `DAY_EXPIRED`, `REJECTED_BY_VENUE`, `USER_CANCELED`, `REJECTED_BY_SIMULATOR` | Nilai tidak didokumentasikan | Rendah | Cocokkan |
| A14 | Order | `version`, `expiresAt` | `version` naik 1 per transisi; `expiresAt` 09:00Z pada `sessionDate` | Semantik tidak dijelaskan | Rendah | Cocokkan |
| A15 | Order | Snapshot | Dataset order adalah snapshot campuran (semua 9 status sekaligus), bukan linimasa nyata | Perlu semua status untuk UI | Salah dibaca sebagai alur nyata | — |
| A16 | Order | `UNKNOWN` | Dapat pindah ke status working/final lewat rekonsiliasi (BE guide: "state yang didukung hasil rekonsiliasi"); di simulasi hanya berubah bila ada plan eksplisit | Panduan tidak merinci | Rekonsiliasi asli berbeda | Cocokkan |
| A17 | Order | Harga fill | Order #7 terisi 200 @ 1.240 (di bawah limit 1.250) | Menunjukkan fill di harga lebih baik | Rendah | — |
| A18 | Portofolio | Fee | 0,15% per sisi, ilustratif (bukan aturan resmi); jumlah dipilih agar pembagian eksak tanpa pembulatan | Aturan fee tidak diputuskan | Rumus asli berbeda | Cocokkan |
| A19 | Portofolio | `withdrawableCash` | Sama dengan `buyingPower` | Rumus tidak ada | Salah tampil | Cocokkan |
| A20 | Portofolio | `carryingCost`, holdings | `carryingCost` = Σ cost; posisi tertutup tidak dimuat; `priceAsOf` = `observedAt` quote | Rumus tidak dirinci | Rendah | Cocokkan |
| A21 | Portofolio | Angka utama | Total ekuitas 10.494.128,00 (bukan 10.492.500 prototipe statis) karena ledger harus konsisten dan dapat diuji | Prototipe tidak konsisten secara hitung | Tampilan berbeda dari Figma | — |
| A22 | Error | Kode generik | 401 → `SESSION_EXPIRED` (juga pada rute bearer), 409 → `PAPER_RUN_CLOSED`, 429 → `TOO_MANY_REQUESTS` + `Retry-After: 30`, 500 → `INTERNAL_ERROR`, 503 → `DATABASE_BUSY` + `Retry-After: 2` | Kode 429/500 dan 401 pada rute bearer tidak didokumentasikan | UI memetakan kode salah | Cocokkan |
| A23 | Auth | Token | Mock tidak memeriksa token; auth bukan bagian Batch 5 | Di luar lingkup | Perilaku 401 asli berbeda | Batch 7/22 |
| A24 | Umum | Base path | Mock hanya melayani `/api/v1`; base path lain gagal sebagai request tak tertangani | Mencegah jatuh diam-diam ke backend asli | Konfigurasi path lain tidak bisa dimock | — |
| A25 | Skenario | `empty` | Berlaku per-endpoint ("layar ini kosong"), bukan seluruh dunia; satu resource yang hilang = 404 yang didokumentasikan | Kontrak tidak mendefinisikan "dunia kosong" | Rendah | — |
| A26 | Umum | Cakupan | `GET`, langkah masuk, `POST /orders`, dan penulisan komunitas (A36: profil, postingan, balasan, edit, reaksi, laporan); pembatalan order dan reset-run tidak dimock | Di luar Batch 5 | — | Batch terkait |
| A27 | Simulasi | Kopling | Simulasi status order tidak mengubah cash/positions/performance | Bukan matching engine | Layar terpisah bisa tampak tidak sinkron saat order terisi | — |
| A28 | Order | Order yang dikirim di mode mock | Disimpan di memori halaman dan hilang saat halaman dimuat ulang; menahan dana atau saham; biaya 0,15% per sisi; nilai maksimum Rp1 miliar; pindah ke WORKING setelah 2 detik dan tidak pernah terisi | Mock bukan matching engine | Angka biaya dan batas berbeda dari server | `mocks/orderPlacement.js` |
| A28 | Simulasi | Waktu | Plan memakai detik sejak simulasi dimulai (7: →FILLED 6 dtk; 8: →PARTIALLY_FILLED 5 dtk →FILLED 10 dtk; 9: →REJECTED 3 dtk; 10: →PENDING_ACK 4 dtk →WORKING 7 dtk) | Nilai dipilih agar mudah diamati | Rendah | — |
| A29 | Sistem | Jam | Waktu "sekarang" dataset dibekukan di `2026-12-10T07:06:00Z` | Data deterministik | Tanggal terlihat lama | — |
| A30 | Auth | Kode 401 asli | **Diperbarui oleh Batch 8a (belum diterapkan di mock; dikerjakan di 8b):** pada rute bearer backend memakai `AUTH_REQUIRED`, `TOKEN_EXPIRED`, `TOKEN_INVALID`, `SESSION_ENDED`; pada refresh `REFRESH_TOKEN_INVALID`, `REFRESH_TOKEN_REUSED`, `SESSION_EXPIRED`. A22 (401 → `SESSION_EXPIRED`) hanya perkiraan awal | Kode asli ditemukan di kode backend (read only) | Mock 8b harus meniru kode asli | Sudah terverifikasi terhadap kode backend; verifikasi runtime di Batch 22 |
| A31 | Auth | TTL dan batas mock | Token akses 900 dtk, sesi absolut 7 hari, kode verifikasi 600 dtk dengan 5 percobaan, 5 kode per 15 menit, akun terkunci 900 dtk setelah 5 sandi salah; kunci yang berakhir mereset penghitung | Meniru default backend (`config.js`, `device.rules.js`) | Deployment nyata dapat mengubah nilainya; perilaku penghitung setelah kunci berakhir adalah perkiraan | Cocokkan dengan konfigurasi backend sungguhan di Batch 22 |
| A32 | Auth | Kredensial dan cookie mock | Satu frasa masuk dan satu kode verifikasi tetap (`MOCK_ONLY_SIGN_IN_PHRASE`, `MOCK_ONLY_VERIFICATION_CODE` di `src/mocks/auth/credentials.js`) berlaku untuk semua pengguna mock; cookie `bions_refresh` disimulasikan sebagai variabel memori, bukan cookie sungguhan | MSW tidak dapat membuat cookie HttpOnly (dicek: cookie lewat `document.cookie` tidak HttpOnly, dan `request.credentials` tidak terlihat di Node) | Perilaku cookie browser asli (SameSite, Path, HttpOnly) tidak terbukti oleh mock | Uji dengan backend dan cookie sungguhan di Batch 22 |
| A33 | Auth | Handler login dan verifikasi | Urutan keputusan, kode error, dan bentuk jawaban meniru `auth.service.js` dan `openapi.yaml`; nama `details[].issue` memakai kode Zod huruf besar (`INVALID_TYPE`, `TOO_SMALL`, `INVALID_FORMAT`, `UNKNOWN_FIELD:nama`); 429 `TOO_MANY_CODES` dan 503 `CODE_NOT_SENT` tanpa `Retry-After`; klien MOBILE ditolak (`UNSUPPORTED_BY_MOCK`); batas laju per IP tidak disimulasikan | Kode backend dibaca langsung (read only) | Nama issue dan Retry-After di backend sungguhan bisa berbeda; satu browser simulasi | Cocokkan nama issue, header, dan kunci akun dengan backend di Batch 22 |
| A34 | Auth | Refresh dan logout | Refresh browser tanpa body; kegagalan menghapus jar (seperti backend); token ROTATED/REVOKED → `REFRESH_TOKEN_REUSED`, `SESSION_EXPIRED` hanya untuk waktu habis atau pengguna tidak aktif; logout dengan token sesi tercabut → `SESSION_ENDED`; logout 204 selalu mengosongkan jar, termasuk cookie sesi lain; skenario refreshServiceError menghapus jar, sedangkan error injeksi sebelum controller tidak; Origin tidak disimulasikan (hanya lewat skenario 403 `ORIGIN_NOT_ALLOWED`); permintaan serentak dimodelkan dengan baca-cookie-di-awal dan `delay(0)` | Kode `auth.service.js`, `auth.controller.js`, `requireAllowedOrigin.js` (read only); percobaan konkurensi MSW | Perilaku konkuren backend sungguhan (transaksi database) dan CORS/cookie browser tidak terbukti oleh mock | Uji dua refresh serentak, logout, dan Origin dengan backend asli di Batch 22 |
| A35 | Auth | `GET /me` dan Bearer | `/me` butuh Bearer (urutan `AUTH_REQUIRED`, `TOKEN_INVALID`, `TOKEN_EXPIRED`, `SESSION_ENDED` seperti `authenticate`); profil diambil dari sesi; token lama tetap berlaku setelah refresh sampai waktunya sendiri; `/me` pindah ke domain skenario `auth`; handler bisnis tetap tanpa token (A23 berlaku hanya untuk handler bisnis) | Kode backend dibaca langsung (read only) | Validasi JWT sungguhan (HS256, issuer, audience) tidak terbukti oleh token simulasi; backend sungguhan menegakkan token di semua rute bisnis | Verifikasi dengan backend asli di Batch 22; penegakan Bearer di handler bisnis ditentukan saat `authTransport.js` ada (8c) |
| A36 | Komunitas | Profil, ikuti, blokir, postingan, balasan, edit, reaksi, laporan | Disimpan di memori halaman dan hilang saat dimuat ulang; aturan dan kode error meniru `backend/src/modules/community` dan `openapi.yaml`; pemilik profil diambil dari sesi mock. **Gambar cover bukan data backend:** kontrak tidak punya foto atau cover, jadi `src/features/profile/profileCover.js` memilih satu dari empat ilustrasi berdasarkan handle | Kode backend dibaca langsung (read only) | Cover berubah bila handle diganti; hanya satu aturan penyaringan (janji untung pasti) dan batas 10 tulisan sejak halaman dimuat yang ditiru; tidak ada yang memutuskan tulisan yang ditahan | Cocokkan; ganti `coverOf` bila backend menyimpan cover |

## 3. Deferred to Batch 22

- Verifikasi semua baris A1–A29 terhadap backend asli (bentuk `priceStepRules`/`priceLimit`, kode error, `issue`, `details`, kode alasan terminal, semantik `version`).
- Perilaku autentikasi asli (401/refresh), `Retry-After` asli, dan kebijakan pembatasan laju.
- Isi `GET /orders/{id}` (history, reservasi, fill) bila ternyata lebih kaya dari skema Order.
- Aturan fee, tick, batas harga, dan kalender bursa resmi.
- Validasi konfigurasi saat startup (temuan m5 Batch 4, ditangani di Batch 7).
- Titik integrasi: mock layer dimatikan dengan `VITE_API_MODE=real`. Kode mock tidak pernah ikut build apa pun; build dengan `VITE_API_MODE=mock` ditolak.

## Batch 17b — asumsi mock Pantauan dan Dokumen

- **Pantauan (mocks/watchlistState.js, handlers/watchlists.js):** mutasi di memori (tidak persisten, reset tiap tes dan lewat `bionsMock.resetWatchlists()`). Batas kontrak 10 daftar / 50 item; id mock mulai 100; `sortOrder` ditambah di akhir; `addedAt` = momen snapshot (ASUMSI). Penghapusan seluruh daftar dan penggantian nama TIDAK di-mock. Mock tidak menegakkan Bearer dan hanya satu pengguna, sehingga kepemilikan daftar antar pengguna tidak terbukti (sama seperti MKT-24).
- **Perubahan tes arsitektur mock (disengaja, terbatas):** "setiap handler mock adalah GET" kini menamai tepat dua POST dan satu DELETE pada `handlers/watchlists.js` (non-trading, tanpa Idempotency-Key). PUT/PATCH tetap dilarang; tidak ada POST bisnis lain; `POST /orders` tetap gagal keras.
- **Dokumen (mocks/data/documents.js, handlers/documents.js):** enam dokumen fiktif; `sha256` adalah teks tetap, BUKAN hash PDF contoh; dokumen 2 dipilih mock sebagai "file tidak tersedia" (503). PDF contoh hanya fixture. Bukan perilaku server nyata.
- **Mekanisme tes (bukan jaminan API):** jawaban hilang, lambat, HTML 200, 401 `TOKEN_EXPIRED` pada tulis, dan "daftar dibuat tab lain" dibuat dengan `server.use()` di `watchlistJourney.integration.test.jsx` / `documents.integration.test.jsx`.

