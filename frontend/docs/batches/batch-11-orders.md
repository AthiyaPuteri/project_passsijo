# Batch 11 — Daftar Order dan Detail Order (Orders)

**Status keseluruhan Batch 11: APPROVED FOR FRONTEND SCOPE.** 11a APPROVED · 11b APPROVED · 11c APPROVED FINAL · 11d APPROVED (persetujuan tercatat pada review proyek, bukan dari kode atau test). Temuan yang belum selesai tetap tercatat di `findings-audit.md` (events/fills/reservation CONTRACT PENDING, ORD-25, F-17, F-24, dan lainnya); integrasi backend DEFERRED.
**Tanggal:** dipulihkan 2026-12-16; tanggal tiap sub-batch tidak tercatat | **Acuan:** BIONS-Frontend-Batch-Plan.md, FE guide §10.3, FigCraft s20/s21/s39/s40, `backend-dependencies.md` §5c (ORD-01..24)

Integrasi backend **DEFERRED** (backend nyata NOT EXECUTED / BLOCKED). Events/fills/reservation: **CONTRACT PENDING (DEFERRED)**. Pembatalan order (Batch 15) dan tiket order (Batch 13-14) di luar Batch 11.

> **Catatan pemulihan (2026-12-16):** bagian bertajuk "Batch …" di bawah ini dipindahkan APA ADANYA dari `batch-08-auth-session.md` (tempat catatan ini semula salah ditaruh). Isinya tidak diedit; bagian di atasnya adalah ringkasan hasil verifikasi source dan test aktual pada tanggal pemulihan.

> **Catatan status:** persetujuan 11c ("APPROVED WITH ONE FOLLOW-UP CHECK") berasal dari pesan pengguna dan tidak tercatat di dokumen lain (REPORTED). Follow-up check: verifikasi rate limit backend dan pemulihan dokumentasi (lihat bagian 11). Polling status SUDAH diimplementasikan (`orderPolling.js`, `usePolledValue.js`, `ordersPolling.integration.test.jsx`); events/fills/reservation tetap CONTRACT PENDING dan tidak dikerjakan.

## 1. Tujuan
Daftar Order (`/app/orders`) dan Detail Order (`/app/orders/:orderId`) dari FigCraft s21/s20, dihubungkan ke data layer, filter di URL, lalu polling status.

## 2. Ringkasan sub-batch
| Sub-batch | Isi | Status |
|---|---|---|
| 11a | Visual dan struktur komponen (tanpa data layer) | APPROVED |
| 11b | Data layer (orders + lot size) via MSW, paging server, filter status dan halaman di URL, isolasi akun/run, kebijakan status (CANCELED = Dibatalkan) | APPROVED |
| 11c | Polling status order (Daftar + Detail); events/fills/reservation CONTRACT PENDING (DEFERRED) | APPROVED FINAL |
| 11d | UX, aksesibilitas, dan hardening akhir | APPROVED |

## 3. Arsitektur order (diverifikasi terhadap source aktual)
`OrdersRoute`/`OrderDetailRoute` (`src/app/pages`) → `useOrdersPage`/`useOrderDetail` (`src/features/orders`) → `getOrderApi()` (`src/services/orderApi.js`, `listOrders`/`getOrder`, GET-only) → `readTransport` → `src/utils/orderContract.js` (`normalizeOrder`, `normalizeOrderPage`) → komponen presentasi (`OrdersPage`, `OrdersHero`, `OrderListCard`, `OrderFilter`, `OrderDetailScreen`, `OrderDetailPage`, `OrderHeaderCard`, `OrderSummaryCard`, `OrderFundsCard`, `OrderFillsCard`, `OrderEventsCard`). Status dikata-katai hanya di `orderStatus.js`. Link lewat `OrderLink`/`ordersLinks.js`. Akun/run dari `useWorkspaceAccount` (`GET /accounts`).

## 4. Daftar Order
Tabel 8 kolom, filter select "Status" + tab, paging server `pageSize` 10, state loading/kosong (dibedakan)/error+retry. Tab "Terbuka"/"Selesai" dan angkanya tetap nonaktif (butuh kontrak, ORD-09).

## 5. Detail Order
Header (identitas, status, tombol batal nonaktif), Ringkasan, Dana, Isian (fill), Riwayat. Pada 11b hanya field `Order` yang dibaca; kartu Dana/Isian/Riwayat menampilkan "belum tersedia" (ORD-02..05). Lot dari `GET /instruments/{id}`; gagal = lembar. Order di luar konteks = "Order tidak ditemukan".

## 6. Kebijakan filter URL
`/app/orders?status=<enum>&page=<n>` (`utils/orderFilters.js`): status tidak sah diabaikan DAN dikatakan; halaman tidak sah = 1; ganti status kembali ke halaman 1; Back/Forward dan muat ulang mempertahankan daftar; jawaban filter lama tidak menimpa filter baru; tanpa filter lokal (ORD-17).

## 7. Pagination
Server-side lewat `page`/`pageSize`; jawaban untuk halaman lain ditolak (INVALID_RESPONSE); halaman di luar jangkauan dibedakan dari "belum ada order".

## 8. Pemetaan status
Sembilan status OpenAPI: `QUEUED, PENDING_ACK, WORKING, PARTIALLY_FILLED, FILLED, CANCELED, REJECTED, EXPIRED, UNKNOWN`. `CANCELED` selalu "Dibatalkan" (catatan review 11a); `UNKNOWN` = "Hasil belum pasti"; status di luar daftar = "Status belum dikenal" (tanpa crash, tanpa tombol, bukan berhasil/gagal) (ORD-08, ORD-18, ORD-21).

## 9. Isolasi akun/run dan keselamatan konteks
Daftar selalu mengirim `accountId` dan `paperRunId` dari workspace; detail tidak punya parameter itu sehingga FE membandingkan `accountId`/`paperRunId` jawaban dengan konteks terpilih (ORD-16). Service menolak halaman/run/akun/status yang tidak sesuai. Konteks permintaan (sesi, workspace, akun, run) membatalkan pembacaan lama; tanpa akun/run tidak ada request privat. Keandalan jaminan backend per order belum diverifikasi (Batch 22).

## 10. 11c — polling (APPROVED FINAL)
Source aktual: `hooks/createPoller.js` (opsi `immediate`), `hooks/usePolling.js`, `features/orders/orderPolling.js` (`ORDER_POLLING` 5000 ms / maks 40000 ms), `usePolledValue.js`, `orderStatus.js` (`isTerminalOrderStatus`), `useOrdersPage.js`, `useOrderDetail.js`. Hanya FILLED/CANCELED/REJECTED/EXPIRED menghentikan polling (ORD-19, dari kode backend + mock, bukan OpenAPI); UNKNOWN dan status tak dikenal tetap dipoll. Events/fills/reservation **tidak dikerjakan** (ORD-22). Detail lengkap di lampiran "Batch 11c". Status persetujuan: APPROVED FINAL setelah follow-up di bawah.

## 10a. Follow-up 11c: verifikasi rate limit (2026-12-16)
Hasil pemeriksaan kode backend (read-only) dan frontend; rincian di `backend-dependencies.md` ORD-25.
1. **Batas 12 request/menit TIDAK ada di backend.** Angka itu hitungan FE (60/5 dtk) dan sudah dikoreksi di ORD-20.
2. Satu-satunya limiter umum: `loginRateLimit` per IP pada `/auth/register`, `/auth/login`, `/auth/login/verify` (20/15 menit, memori proses). Rute order tidak punya limiter. Tidak ada limit per pengguna/token/endpoint untuk order.
3. Request awal ikut dihitung? Tidak relevan di backend (tidak ada batas); pada FE: satu pembacaan awal + 12/menit.
4. Daftar dan Detail: tidak ada batas, jadi tidak ada batas yang sama; FE membuat 12/menit per layar.
5. Dua tab: masing-masing mem-poll sendiri (24/menit bila keduanya terlihat); tab tersembunyi berhenti membaca. Tidak ada koordinasi lintas tab untuk polling (tidak diperlukan oleh backend yang ada).
6. Perubahan route: poller lama berhenti, yang baru mulai satu interval setelah pembacaan awal; tidak ada burst tambahan (diuji: `ordersPolling.integration.test.jsx`). Daftar membaca `GET /orders` saja per poll; ukuran lot dibaca sekali.
7. HTTP 429 pada order: tidak dihasilkan backend; `429` didokumentasikan OpenAPI hanya untuk rute login/verify. `503` (`DATABASE_BUSY`, `SERVICE_UNAVAILABLE`) dihasilkan oleh semua rute.
8. `Retry-After`: ada pada `503` (2 dtk / 10 dtk) dan `429` login; diekspos CORS.
9. **Temuan frontend yang terbukti:** `createPoller` memakai backoff ×2 dari 5 dtk (10, 20, 40 dtk) dan mengabaikan `Retry-After`; hint yang lebih panjang (mis. 30 dtk atau 429 dari gateway) akan dilanggar. **Perbaikan minimal:** jeda berikutnya = max(backoff, `error.retryAfterSeconds`), dibatasi 15 menit, berlaku satu jeda (`hooks/createPoller.js`). Test: 5 test unit baru di `createPoller.test.js` + 2 test integrasi (429 dan 503 dengan `Retry-After: 1` melalui transport nyata); mutation check: tanpa perbaikan, 5 test baru gagal.
10. **Interval 5 detik:** aman terhadap backend yang diperiksa (tidak ada limiter order; 503 dihormati lewat backoff + `Retry-After`). Interval TIDAK diubah. Tetap **BACKEND VERIFICATION REQUIRED** untuk aturan gateway produksi (di luar repo).

## 10b. 11d — UX, aksesibilitas, dan hardening akhir (APPROVED)
**Lingkup:** hanya hardening Order; tanpa fitur baru, endpoint baru, dependency baru, pembatalan, atau perubahan kontrak. Events/fills/reservation tetap CONTRACT PENDING → DEFERRED (ORD-22).

**Diperiksa terhadap source dan test aktual (tanpa perubahan kode, VERIFIED lewat test yang ada dan dijalankan):**
- Daftar: loading (judul, filter, struktur tetap, tanpa data lama), lima jenis kosong yang dibedakan (belum ada order, tidak ada order dengan status ini, halaman di luar jangkauan, belum ada akun, belum ada run), error aman dengan satu retry, paging server (`ordersList.integration`, `ordersStates`).
- Filter URL `?status=&page=`: status tidak sah diabaikan dan dikatakan, halaman tidak sah = 1, ganti status kembali ke halaman 1, Back/Forward, jawaban lama tidak menimpa; polling memakai filter dan halaman aktif (`ordersRoute.test`, `ordersPolling.integration`). Tab "Terbuka"/"Selesai" tetap nonaktif (kontrak hanya satu status, ORD-09).
- Detail: id sah/tidak sah/tidak ada, order akun atau run lain = "Order tidak ditemukan", anonymous/Staff/SYSTEM, logout saat detail (`orderDetail.integration`). "Batalkan sisa" nonaktif dengan alasan, tidak ada dialog dan tidak ada request.
- Status dan keuangan: `CANCELED` selalu "Dibatalkan", `UNKNOWN` tidak berhasil/gagal, status tak dikenal tidak crash dan tanpa tombol; `null` tidak menjadi nol, rata-rata harga/biaya/dana/fill/event "belum tersedia", lot hanya dari ukuran lot terverifikasi, tidak ada total yang dikarang (`orderStatus.test`, `OrderDetailPage.test`, `orderFormat.test`).
- Polling (11c + `Retry-After`): tidak ada permintaan awal ganda, tidak tumpang tindih, berhenti saat unmount/logout/ganti akun/run/order/status akhir, tab tersembunyi menjeda, jawaban lama tidak menimpa, backoff + `Retry-After` (39 test integrasi), hanya GET. Kalimat "diperbarui otomatis" hanya saat polling aktif; peringatan gagal tampil dengan data terakhir dan hilang saat pulih. Interval 5 dtk tidak diubah (ORD-25).

**Perubahan 11d (kecil):**
1. `OrderListCard.jsx`: tombol "Sebelumnya"/"Berikutnya" kini dideskripsikan untuk pembaca layar dengan halaman tujuan ("Ke halaman N dari M") atau alasan nonaktif ("Tidak ada halaman sebelumnya/berikutnya"). Kata yang tampil dan nama tombol tidak berubah (F-22).
2. `OrderListCard.jsx`: tab "Terbuka"/"Selesai" nonaktif kini dideskripsikan oleh kalimat yang menunjuk pilihan Status, bukan hanya `title` (F-23).
3. `CustomerLayout.jsx`: tautan nav utama mendapat `xl:min-w-11 xl:justify-center` (hanya dari breakpoint xl; di bawah xl tidak berubah). Hasil ukur browser mock 1440 px: Pasar 44×44, Riset 44×44 (sebelumnya 38×44 dan 35×44). Dampak visual: garis bawah tautan aktif Pasar/Riset sekitar 6 px lebih lebar (F-12 RESOLVED).
4. Test baru `ordersA11y.test.jsx` (11 test): deskripsi paging (tengah/pertama/terakhir/memuat), deskripsi tab nonaktif, urutan Tab (filter → region tabel → "Lihat detail" → paging; kontrol nonaktif dilewati), tidak ada `aria-live` agresif (polling tidak membacakan ulang halaman), struktur heading detail (satu h1, h2 per kartu), progressbar bernama dengan nilai sah, kartu "belum tersedia" tidak mengklaim "kosong", tombol batal nonaktif berdeskripsi, kelas nav.

**Validasi responsif (browser Chromium mock, diukur DOM `documentElement.clientWidth`):** Daftar dan Detail pada 1440, 1280, 768, 390, 320 px: tidak ada overflow dokumen, tidak ada kontrol di bawah 44×44 (termasuk nav setelah perbaikan), tidak ada teks di luar tepi viewport di luar region tabel yang memang bergulir; di 320 px select filter (kanan 269 px) dan tombol paging berada di dalam kartu (289 px). Struktur detail terukur: H1 "Order / 0010", empat H2 kartu plus identitas, progressbar `aria-label="Terisi 0 dari 1 lot"` min 0 / max 100 / now 0. Fokus terlihat (cincin `box-shadow` 3 px). Kontras sampel (pasangan warna berbeda di Detail): 5,37–16,07:1. Bukan audit kontras seluruh halaman.

**Perbandingan FigCraft (s21, s20):** tidak ada perubahan visual selain lebar garis bawah nav; perbandingan 11a (tabel di bagian lampiran) tetap berlaku dan 11d TIDAK mengulang perbandingan tangkapan layar terhadap berkas prototipe. Klasifikasi: hero, tabel, badge, ringkasan, progressbar, breadcrumb MATCH atau ACCEPTABLE ADAPTATION (sesuai 11a); kartu Dana/Isian/Riwayat "belum tersedia" = DEFERRED (ORD-22); dialog s39/s40 = DEFERRED (Batch 15); tidak ada REGRESSION yang diamati.

**Keamanan produksi:** build `VITE_API_MODE=real` berhasil; grep `dist` untuk `DEMO-A`, `raka_demo`, `mockServiceWorker`, `2754125`, `bionsMock`, `ordersFixtures` kosong; tidak ada penyimpanan token baru; tidak ada endpoint atau mutasi baru.

**Belum diuji:** REAL SCREEN READER — NOT TESTED (F-24); WCAG penuh tidak diklaim; backend nyata NOT EXECUTED; tidak ada tab-order uji di browser nyata selain struktur dan urutan DOM (jsdom + daftar fokus).

## 11. Hasil test
- **REPORTED** (angka pada saat batch, dari lampiran; tidak dijalankan ulang): 11b suite penuh 139 file/4.079 test (dua run berturut-turut); 11c suite penuh 140 file/4.140 test (tiga run berturut-turut), ESLint bersih, build produksi bersih.
- **VERIFIED (11d, 2026-12-16):** full suite 141 file, 4.158 test lulus, tiga run penuh berturut-turut (F-17 tidak muncul; tetap OPEN/dipantau); ESLint bersih; build produksi bersih. Sebelumnya (follow-up 11c): full suite 140 file, 4.147 test lulus (dua run berturut-turut); `src/features/orders` + `src/hooks` 15 file, 362 test lulus; ESLint bersih; build produksi bersih dari token mock; `ordersPolling.integration.test.jsx` 39 test (3 run terpisah lulus). Terkait di luar folder: `ordersRoute.test.jsx`, `orderApi.test.js`, `orderContract.test.js`, `orderFilters.test.js`. Full suite tidak dijalankan ulang untuk tugas dokumentasi ini.

## 12. Temuan terbuka
Lihat `findings-audit.md` (ORD-01..25 dan temuan non-ID): events/fills/reservation CONTRACT PENDING (ORD-02..05, 07, 22), tab Terbuka/Selesai (ORD-09), keandalan otorisasi backend (ORD-16), definisi status akhir belum di OpenAPI (ORD-19), flake belum terjelaskan (F-17, dipantau), pembatalan (ORD-12, Batch 15), batas laju gateway (ORD-25), pembaca layar nyata (F-24), review 11d.

## 13. Ketergantungan backend
`backend-dependencies.md` §5c: ORD-01..25.

## 14. Belum diuji
Pergantian akun/run di browser (dibuktikan di jsdom), screen reader nyata, WCAG penuh, backend nyata.

---

# Lampiran — catatan historis per sub-batch (dipindahkan dari batch-08-auth-session.md, tidak diedit)

## Batch 11a - APPROVED

Batch 11a disetujui. Batch 11 secara keseluruhan BELUM disetujui (11b READY FOR REVIEW; 11c polling/event/fill dan 11d UX/hardening belum dimulai). 11a hanya visual dan struktur komponen Daftar Order dan Detail Order. Integrasi backend DEFERRED; backend nyata NOT EXECUTED / BLOCKED.

### Pemetaan layar FigCraft

| Layar FigCraft | ID | Dimensi | Bagian utama | Interaksi (hotspot) | Rute |
|---|---|---|---|---|---|
| Daftar order | s21 | 1440x1060 | hero peach + kotak akun, tab Semua/Terbuka (n)/Selesai (n), kalimat pembaruan otomatis, tabel 8 kolom (Waktu, Order, Saham, Jumlah, Harga limit, Terisi, Status, Aksi), catatan alasan, "Menampilkan 4 order di run 2" | "Lihat detail" baris 1042 → s20; nav, strip Pantauan (→ s43), banner | `/app/orders` |
| Detail order 1042 | s20 | 1440x1133 | "Order / 1042", identitas + status + "Batalkan sisa 3 lot", Ringkasan order (bar terisi + 6 baris), Dana untuk order ini, Isian (fill), Riwayat kejadian | "Batalkan sisa 3 lot" → s39 (dialog); strip Pantauan → s43 | `/app/orders/:orderId` |
| Detail order, konfirmasi batalkan sisa (dialog) | s39 | 1440x1133 | dialog konfirmasi | "Ya, batalkan" → s40, "Kembali" → s20 | DEFERRED (Batch 15) |
| Detail order 1042, sisa dibatalkan | s40 | 1440x1209 | status "Dibatalkan sebagian", pesan "Sisa 3 lot sudah dibatalkan. 2 lot yang terisi tetap berlaku.", dana "Rp0,00" | - | tampilan status ada (diuji pada komponen); hasil pembatalan = Batch 15 |
| Dialog dari Detail saham (s18, s19, s36-s38) | - | - | tiket order | - | Batch 13-14, di luar 11a |

### Struktur komponen (`src/features/orders/`)

- Daftar: `OrdersPage` → `OrdersHero` (peach `surface-peach`, ilustrasi `daftar-order.webp`, kotak akun informasi) + `OrderListCard` (tabel nyata dalam region scroll berfokus keyboard, link "Lihat detail order N").
- Detail: `OrderDetailPage` → `OrderHeaderCard`, `OrderSummaryCard`, `OrderFundsCard`, `OrderFillsCard`, `OrderEventsCard`; `Card`, `Missing`, `OrderLink` (tautan lewat context; komponen tidak mengimpor router).
- Util: `orderStatus.js` (satu-satunya tempat status dikata-katai; dipakai juga oleh kartu "Order terbaru" Beranda sehingga tabel status ganda dihapus), `orderFormat.js` (nomor order 4 digit, lot/lembar, terisi dari).
- Dipakai ulang: `MoneyText`, `Timestamp`, `StatusBadge`, `EmptyState`, `LoadingState`, `UnavailableState`, `NotFoundPage`, `parseRouteId`.
- Rute `OrdersRoute` dan `OrderDetailRoute` (src/app/pages): fixture mock dimuat lazy hanya di dev + mode mock (pola main.jsx/10a); non-mock menampilkan hero + "belum tersedia"; id tidak valid = 404 (`parseRouteId`); id yang valid tetapi bukan order contoh = "Order tidak ditemukan" (tidak menampilkan order lain); order pada daftar tanpa detail contoh = "Detail order ini belum tersedia pada tampilan contoh".

### Status order (OpenAPI diverifikasi)

`QUEUED, PENDING_ACK, WORKING, PARTIALLY_FILLED, FILLED, CANCELED, REJECTED, EXPIRED, UNKNOWN` sama dengan rencana. Tiap status punya kata Indonesia dan nada; kata selalu tampil. `CANCELED` yang sempat terisi = "Dibatalkan sebagian". `UNKNOWN` = "Hasil belum pasti" dengan catatan; status di luar daftar = "Status belum dikenal" (netral, catatan, tanpa tombol, tidak dianggap berhasil/gagal; tidak melempar error).

### Interaksi yang ditunda

Tab "Terbuka" dan "Selesai" (nonaktif, tanpa angka; filter di URL = 11b), "Batalkan sisa N lot" (nonaktif dengan alasan, tanpa dialog atau request; Batch 15), data layer dan state loading/empty/error (11b), polling (11c; kalimat "diperbarui otomatis" dari prototipe tidak ditampilkan), event dan fill dari API (11b/11c), tiket/kirim order (13-14). Tidak ada mutasi.

### Perbandingan visual (browser mock, Chromium; screenshot FigCraft s21 dan s20 dibandingkan, tidak diukur piksel-per-piksel)

| Elemen | FigCraft | Implementasi | Status | Gap |
|---|---|---|---|---|
| Hero (peach, judul, kalimat, ilustrasi, kotak akun) | s21 | sama | MATCH | - |
| Tab Semua/Terbuka/Selesai | dengan angka (1)/(3) | tanpa angka, dua tab nonaktif | ACCEPTABLE ADAPTATION | angka butuh kontrak (ORD-09) |
| Kalimat "Status diperbarui otomatis…" | ada | tidak ada | DEFERRED | polling 11c |
| Tabel (kolom, urutan, rata angka, badge, "Lihat detail") | s21 | sama, baris sejajar tengah | MATCH | - |
| Catatan alasan di bawah saham | kalimat | dari fixture (mock) | ACCEPTABLE ADAPTATION | pemetaan `terminalReasonCode` belum ada (ORD-07) |
| Footer "Menampilkan 4 order di run 2" | ada | sama | MATCH | - |
| Judul "Order / 1042", identitas, badge, tombol batal | s20 | sama (tombol nonaktif + alasan) | MATCH / DEFERRED (aksi) | - |
| "Berlaku sampai 15.50 WIB hari ini" | ada | "Berlaku sampai 10 Des 2026, 15.50 WIB" | ACCEPTABLE ADAPTATION | "hari ini" butuh jam referensi |
| Ringkasan order (bar, 6 baris) | s20 | sama; nilai tak ada di kontrak = "Belum tersedia" | MATCH | rata-rata/biaya butuh kontrak (ORD-04) |
| Dana untuk order ini | 3 angka + kalimat T+2 08.00 WIB | 3 angka (bila diberi) + kalimat tanpa jam penyelesaian | ACCEPTABLE ADAPTATION | jam tidak di kontrak (ORD-05) |
| Isian (fill) | 5 kolom | sama; nilai/biaya dari fixture, "Belum tersedia" bila tak ada | MATCH | ORD-04 |
| Riwayat kejadian | daftar jam + kalimat | `<ol>` dengan jam (+ tanggal untuk pembaca layar) | MATCH | kalimat dari pemanggil (ORD-03) |
| Dialog batalkan (s39) dan hasil (s40) | ada | tidak dibuat; tampilan "Dibatalkan sebagian" ada | DEFERRED | Batch 15 |
| Tinggi kartu | tetap | mengikuti isi | ACCEPTABLE ADAPTATION | - |

### Responsif dan aksesibilitas

Tabel daftar min 880 px dan tabel isian min 560 px, masing-masing dalam region scroll bernama (`tabIndex 0`, `relative`) tanpa melebarkan halaman; grid detail `776fr/480fr` dari lg; tautan dan tombol ≥ 44 px (satu temuan browser: tautan "Order" pada judul 39 px, diperbaiki). Browser mock (Chromium) di 1440/1280/768/390/320 px (daftar dan detail): tanpa overflow dokumen (`clientWidth`), tanpa target sentuh < 44 px. Heading: h1 per halaman, h2 per kartu; status selalu kata; bar terisi `role="progressbar"` bernama; riwayat `<ol>` bernama dengan tanggal untuk pembaca layar; aksi nonaktif dijelaskan (`aria-describedby`). Belum diuji: screen reader nyata, WCAG penuh. Pasangan kontras `orange-ink`/`primary-ink` pada `panel`/`primary-soft` dan `ink`/`surface-peach` ditambahkan ke tes token.

### Validasi

Lihat laporan batch: suite penuh, ESLint, build produksi (tanpa token fixture), dan browser mock; backend nyata NOT EXECUTED. Ketergantungan: `docs/backend-dependencies.md` bagian 5c (ORD-01..15).

## Batch 11b - APPROVED

Batch 11 secara keseluruhan BELUM disetujui (11c dan 11d belum dimulai). Integrasi backend DEFERRED; backend nyata NOT EXECUTED / BLOCKED.

### Pemetaan kontrak (OpenAPI read-only; bukti kode backend hanya sebagai bukti)

| Sumber | Endpoint | Parameter | Field | Implementasi |
|---|---|---|---|---|
| Daftar order | `GET /orders` | `accountId` (wajib), `paperRunId`, `status` (string), `page`, `pageSize` | `{data[Order],page,pageSize,total,paperRunId}` | 11b |
| Detail order | `GET /orders/{orderId}` | tanpa akun/run | `Order` (skema); history/reservation/fills disebut di deskripsi saja | 11b: hanya `Order` |
| Event order | dalam detail (bukti kode) | - | `sequenceNo, eventType, occurredAt, reasonCode` | 11c |
| Fill order | dalam detail (bukti kode) | - | `fillId, quantity, price, executedAt` | 11c |
| Status order | `Order.status` | enum 9 nilai | - | 11b (kebijakan di bawah) |
| Batalkan order | `POST /orders/{orderId}/cancel` | `expectedVersion`, `Idempotency-Key` | `Order` | Batch 15 |

Kepemilikan: order milik pengguna dan terikat akun + paper run (field pada `Order`). Daftar menyaring akun+run lewat query (FE selalu mengirim keduanya dari workspace); detail tidak punya parameter itu, sehingga FE membandingkan `accountId`/`paperRunId` jawaban dengan akun/run terpilih (ORD-16).

### Arsitektur data

`OrdersRoute`/`OrderDetailRoute` → `useOrdersPage`/`useOrderDetail` → `getOrderApi()` (`services/orderApi.js`, GET-only) → `readTransport` → `normalizeOrderPage`/`normalizeOrder` (`utils/orderContract.js`) → komponen presentasi. Akun/run dari `useWorkspaceAccount` (`GET /accounts` + `syncWorkspaceAccounts`). Pembacaan order dikunci per filter+halaman dan konteks permintaan (sesi, workspace, akun, run), sehingga perubahan membatalkan pembacaan lama dan mengosongkan datanya. Tanpa akun atau run: tidak ada request privat. Ukuran lot dari `GET /instruments` (daftar) atau `GET /instruments/{id}` (detail); gagal = lembar. Tanpa polling, cache, store data bisnis, atau mutasi. Fixture 11a dihapus dari aplikasi (kini `src/test/ordersFixtures.js`, hanya test); `dist` tanpa DEMO-*.

### Normalisasi kontrak

ID positif; side BUY/SELL; kuantitas bulat positif; `filledQuantity` 0..kuantitas (di atas = seluruh jawaban ditolak, tidak dikoreksi; kosong = null); harga uang kanonik (presisi tetap); instant UTC; `placedAt` = `submittedAt` lalu `queuedAt`, else null; `terminalReasonCode` disimpan tetapi tidak pernah ditampilkan. Service menolak jawaban untuk halaman lain, run lain, order akun/run lain dalam daftar, order berstatus lain pada daftar terfilter, atau order lain pada detail. Teks status apa pun diterima oleh normalizer (satu status baru tidak merusak daftar); kata-katanya urusan presentasi.

### Filter dan halaman (di URL)

`/app/orders?status=<enum>&page=<n>`: hanya yang didukung kontrak (satu status dan halaman). Status tidak sah diabaikan DAN dikatakan; halaman tidak sah = 1; mengganti status kembali ke halaman 1; Back/Forward dan muat ulang mempertahankan daftar; jawaban filter lama tidak menimpa filter baru. "Terbuka"/"Selesai" (kelompok) tetap nonaktif tanpa angka (ORD-09); tidak ada filter lokal satu halaman.

### Kebijakan status (catatan review 11a)

`CANCELED` = "Dibatalkan" selalu (label "Dibatalkan sebagian" dihapus); kalimat tambahan tentang bagian yang terisi hanya dari `filledQuantity` kontrak pada detail; `PARTIALLY_FILLED`, `CANCELED` dengan fill, dan `CANCELED` tanpa fill tidak digabung. `UNKNOWN` = "Hasil belum pasti" dengan catatan; status tak dikenal (juga `__proto__`, `toString`) = "Status belum dikenal"; keduanya tanpa tombol batal dan tanpa aksi lain.

### State UI

Loading (judul, filter dan struktur tetap; tanpa data lama), kosong dibedakan (belum ada order / tidak ada order dengan status ini / halaman di luar jangkauan / belum ada akun / belum ada run), error aman dengan retry yang relevan (daftar, detail, akun), "Order tidak ditemukan" yang sama untuk order yang tidak ada dan order konteks lain, kegagalan sebagian (lot gagal = lembar; daftar dan detail independen), stale.

### Visual (dipertahankan dari 11a)

Hero, tabel, kartu detail, badge, breadcrumb dan responsif tidak didesain ulang. Perubahan yang diperlukan: select "Status" di samping tab (kontrak memfilter satu status; kontrol baru dicatat sebagai ACCEPTABLE ADAPTATION), kartu Dana/Isian/Riwayat/Ringkasan menampilkan "belum tersedia" untuk data yang tidak ada di kontrak (rata-rata, biaya, dana, fill, event: 11c), tanpa catatan alasan. Temuan browser pada 320 px (diperbaiki): kelompok tab membungkus menjadi gumpalan, select melebihi kartu, dan kolom Waktu/Saham terpotong; diperbaiki (tab tidak membungkus, select fleksibel, `nowrap`).

### Validasi

Test: 139 file, 4.079 test lulus (dua run penuh berturut-turut setelah perbaikan di bawah; sebelum itu 2 dari ~9 run penuh memunculkan 1 kegagalan sporadis); ESLint bersih; build produksi bersih dari token fixture. Browser mock (Chromium): login dengan alamat berfilter (filter bertahan lewat redirect login), mengganti filter, Back/Forward, filter tidak sah, detail UNKNOWN / CANCELED / order run lain / tidak ada / id tidak sah, kosong, error + retry (daftar dan detail), logout saat request tertunda; 1440/1280/768/390/320 px tanpa overflow dokumen (`clientWidth`) dan tanpa target < 44 px. Belum diuji: pergantian akun/run di browser (dibuktikan di jsdom), backend nyata, screen reader, WCAG penuh.

### Penyesuaian test lama (alasan)

`exitUi.test` memakai `/app/orders` sebagai "halaman placeholder": dipindah ke `/app/portfolio`. `authFlow.integration`: hitungan request login kini memisahkan request sign-in (tepat 2: verify dan profil) dari pembacaan halaman tujuan (bertoken baru); tidak ada asersi keamanan yang dilemahkan.

### Stabilitas test (catatan)

Dua kegagalan sporadis muncul pada run penuh, keduanya pada test Beranda. Yang kedua diburu (run penuh berulang dengan log disimpan) dan ditemukan akar masalahnya: `dashboardRoute.test.jsx` "every link of the Beranda lands on a page of the app" merender Beranda lengkap tujuh kali dalam satu test (3-5 detik, mendekati batas default 5 detik) dan kena `TestTimeoutError: Test timed out in 5000ms`. Diperbaiki dengan batas waktu eksplisit 20 detik pada test itu saja (komentar menyebut alasannya); konfigurasi test runner tidak diubah dan tidak ada asersi yang dilemahkan. Kegagalan pertama ("every card shows what the mock API answered", 1,9 detik) tidak dapat direproduksi (8 run terisolasi lulus; dua run penuh lulus) dan penyebabnya TIDAK terbukti; dicatat sebagai flakiness yang belum dijelaskan pada test dengan banyak `findBy` berbatas 1 detik.

## Batch 11c - READY FOR REVIEW

Batch 11 secara keseluruhan BELUM disetujui (11d belum dimulai). Integrasi backend DEFERRED; backend nyata NOT EXECUTED / BLOCKED.

### Gerbang kontrak
`GET /orders/{orderId}` pada OpenAPI hanya berskema `Order`; events/fills/reservation hanya disebut di deskripsi. Hasil: **CONTRACT PENDING, DEFERRED** (bukan completed). Kartu Dana/Isian/Riwayat tetap "belum tersedia"; tidak ada riwayat dibuat dari perubahan status; mock tidak diubah. Polling tetap diselesaikan.

### Arsitektur polling
- `hooks/createPoller.js` + `usePolling.js` dipakai ulang; ditambah opsi `immediate` (default true, perilaku lama tidak berubah) agar poll pertama satu interval sesudah pembacaan awal (tidak ada duplikasi).
- `features/orders/orderPolling.js`: `ORDER_POLLING` (5000 ms, maks 40000 ms; Panduan FE §10.3), `shouldPollOrder`, `shouldPollPage`. `orderStatus.js`: `isTerminalOrderStatus` (FILLED, CANCELED, REJECTED, EXPIRED; ORD-19).
- `usePolledValue.js`: pembungkus satu-satunya atas `usePolling`; nilai terikat pada pemilik (kunci + konteks) sehingga jawaban lama tidak pernah dikembalikan setelah ganti order/filter/halaman/akun/run/sesi; `done()` menghentikan poller seketika saat status akhir.
- `useOrdersPage` (satu poller per halaman, filter dan halaman dari URL dipertahankan, tidak ada navigasi otomatis) dan `useOrderDetail` (hanya order yang dibuka; `accountId`/`paperRunId` diverifikasi tiap jawaban; di luar konteks = "tidak ditemukan").
- Poll gagal: status terakhir dipertahankan, tampil peringatan "mungkin tidak terbaru" (detail: dengan "Muat ulang"), jeda berlipat (tanpa badai); teks server mentah tidak tampil. UNKNOWN dan status tak dikenal terus dipoll.

### Tes
`ordersPolling.integration.test.jsx` (37 tes; jam simulasi dikendalikan test via `resetOrderSimulation`): transisi status, berhenti pada status akhir, UNKNOWN, status tak dikenal, tanpa overlap, jawaban terlambat, J1-J10 (unmount, logout, akun, run, order, tab tersembunyi/terlihat, lambat, error, terminal), GET-only dengan Bearer, filter yang menyingkirkan order, halaman dan filter tetap. Tambahan: `createPoller.test` (opsi `immediate`), `orderStatus.test`, `orders.architecture.test`.

### Validasi
Tiga run penuh berturut-turut: 140 file, 4.140 tes lulus; ESLint bersih; build produksi bersih dari token mock. Browser (Chromium, mock): status berubah sendiri di daftar, peringatan "tidak terbaru" saat error 503 dengan status tetap, logout = 0 request baru; tanpa overflow pada 1440/1280/768/390/320 (`clientWidth`); target sentuh nav teks "Pasar"/"Riset" lebar 38/35 px pada desktop (tinggi 44, pola header lama, bukan dari 11c).

### Stabilitas
Satu kegagalan pada run penuh pertama: asersi "tepat 1 request sebelum poll pertama" bergantung waktu (interval 60 ms, beban CPU membuat poll sah terjadi). Akar masalah = asersi tes yang rapuh, bukan bug produk; dipindah ke tes khusus dengan interval panjang (tidak menaikkan timeout, tidak melemahkan asersi lain). Waktu "baca seketika saat tab terlihat" dibuktikan pada `createPoller.test`.

### Batasan
Events/fills/reservation CONTRACT PENDING (ORD-22); daftar dan detail bukan snapshot atomik (ORD-23); mock tidak menegakkan Bearer/rate limit (ORD-24); interval 5 dtk adalah konfigurasi, bukan janji kontrak (ORD-20).

### Pembaruan setelah review (2026-12-16; bukan bagian catatan historis di atas)
Status 11c: APPROVED WITH FOLLOW-UP; follow-up check (rate limit, `Retry-After`) selesai, lihat bagian 10a di awal dokumen ini.
