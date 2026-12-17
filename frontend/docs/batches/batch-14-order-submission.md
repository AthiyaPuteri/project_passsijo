# Batch 14 — Pengiriman Order (Order Submission)

> **Sejak 14e** order dapat dikirim dari aplikasi. §1–§20 adalah catatan keadaan 14a–14d; keadaan sekarang ada di §21.

**Status keseluruhan Batch 14: IN PROGRESS.** 14a **APPROVED** (arsitektur dan audit kontrak) · 14b **APPROVED** (lingkup mock terisolasi) · 14c **APPROVED** (lingkup mock terisolasi) · 14d **READY FOR REVIEW** · 14c NOT STARTED · 14d NOT STARTED.
**Tanggal:** 2026-12-17 | **Acuan:** `backend/docs/openapi.yaml` (read-only), kode backend `modules/trading`, `modules/requests`, `middleware/requireIdempotencyKey.js`, `db/oracle.js`, `middleware/errorHandler.js` (read-only), FE guide §9.3/§12, `batch-13-order-ticket.md`, `batch-11-orders.md`.

## 1. Ruang lingkup 14a
Audit kontrak dan rancangan arsitektur **tanpa kode runtime**. Tidak ada POST `/orders`, tidak ada handler tulis, Review dan Kirim tetap terkunci (TKT-20), tidak ada reservasi, pembatalan, atau hasil palsu. **Tidak ada berkas kode ditambahkan atau diubah**: semua logika murni yang relevan (pemetaan permintaan, klasifikasi galat, mesin status) belum dipakai siapa pun sampai 14b, sehingga menulisnya sekarang akan menjadi abstraksi tanpa pemakai; rancangannya dan bukti kompatibilitasnya dicatat di sini, dan 14b menulisnya bersama test.

## 2. Bukti baru yang mengubah gambaran
Kontrak yang dibaca ulang memuat hal-hal yang **belum tercatat penuh** di docs 13:
1. **Idempotency server-side ADA dan wajib**: header `Idempotency-Key` (UUID) pada `POST /orders`; kunci yang sama + permintaan yang sama mengulang jawaban pertama (`Idempotency-Replayed: true`).
2. **Pemulihan terkontrak**: `GET /requests/{idempotencyKey}?operation=PLACE_ORDER` mengembalikan hasil tersimpan (`outcome`, `httpStatus`, `response`, `resourceKey` = orderId).
3. **Penerimaan di luar jam bursa** dinyatakan OpenAPI: PENDING_ACK pada jam perdagangan, **QUEUED** untuk hari bursa berikutnya di luar jam (bukti untuk TKT-17).
4. Kode galat aturan (`INVALID_LOT_MULTIPLE`, `INVALID_PRICE_STEP`, `PRICE_OUTSIDE_LIMIT`) berada di `400 VALIDATION_FAILED`; server menjadi pemutus aturan harga.
Bukti ini bersifat kontrak (OpenAPI) kecuali yang ditandai **[kode]**; perilaku kode tidak otomatis menjadi kontrak publik yang stabil (lihat §3, kolom "Sumber").

## 3. Matriks kontrak `POST /api/v1/orders`
| Kebutuhan | Bukti kontrak | Sumber | Status | Keputusan FE |
|---|---|---|---|---|
| Path, metode | `POST /api/v1/orders` | OpenAPI | SUPPORTED | via transport tulis baru (bukan `readTransport`, yang tetap GET-saja) |
| Autentikasi | `Authorization: Bearer`; 401 bila tidak/kedaluwarsa | OpenAPI + [kode] `authenticate` | SUPPORTED | transport bearer yang ada; POST tidak pernah di-refresh/di-replay (SUB-05) |
| Header `Idempotency-Key` | wajib, UUID, satu per niat; `IDEMPOTENCY_KEY_REQUIRED`/`_INVALID` (400) [kode] | OpenAPI (parameter) | SUPPORTED | dibuat FE, satu per niat (§6) |
| Badan permintaan | `PlaceOrderRequest`: `accountId, paperRunId, instrumentId, side, orderType=LIMIT, quantity, limitPrice, timeInForce=DAY`, `additionalProperties:false` | OpenAPI | SUPPORTED | semua wajib; tanpa bidang tambahan (status, fee ditolak) |
| `quantity` | integer ≥ 1, **lembar**, kelipatan lot; OpenAPI tanpa maksimum. **[kode]** `safeId`: bilangan bulat 1..2^53−1; `ORDER_VALUE_TOO_LARGE` bila nilai > batas run | OpenAPI + [kode] | PARTIALLY SUPPORTED (TKT-19) | kirim sebagai **Number** hanya bila ≤ 2^53−1 (batas FE sama dengan batas [kode]); BigInt tidak pernah di-JSON-kan langsung (§11) |
| `limitPrice` | `Money` string dua desimal; **[kode]** `^(0\|[1-9]\d{0,12})\.\d{2}$`, > 0 | OpenAPI + [kode] | SUPPORTED | `parseLimitPrice` sudah menghasilkan bentuk ini (diperiksa 7 kasus, §11) |
| Aturan lot/tick/batas harga | `400 VALIDATION_FAILED` dengan `INVALID_LOT_MULTIPLE`, `INVALID_PRICE_STEP`, `PRICE_OUTSIDE_LIMIT`; **[kode]** `details[].priceStep`, `lowerLimit/upperLimit/referencePrice`, `lotSize` | OpenAPI (kode isu) + [kode] (isi rincian) | PARTIALLY SUPPORTED | server pemutus; bentuk `priceStepRules` pra-validasi tetap TKT-01 |
| Daya beli / saham | BUY: nilai + perkiraan biaya ≤ buyingPower (409 `INSUFFICIENT_BUYING_POWER`); SELL: saham settled tak ditahan (409 `INSUFFICIENT_SHARES`) | OpenAPI | SUPPORTED (server) | FE tidak menghitung biaya (TKT-02) |
| Respons sukses | `201` `Order` + `reservedCash`, `reservedQuantity`, `estimatedFees` (BUY: string; SELL: null), `createdAt`; header `Location` | OpenAPI | SUPPORTED | normalizer baru memperluas `normalizeOrder` (14b) |
| 400 | `VALIDATION_FAILED`, `MALFORMED_JSON`; **tidak disimpan** | OpenAPI + [kode] | SUPPORTED | dapat dikoreksi |
| 404 | `ACCOUNT_NOT_FOUND`, `PAPER_RUN_NOT_FOUND`, `INSTRUMENT_NOT_FOUND` | OpenAPI | SUPPORTED | konteks tidak valid; segarkan |
| 409 | `Conflict`: disimpan untuk kunci (jawaban sama bila diulang). Kode: `INSUFFICIENT_BUYING_POWER`, `INSUFFICIENT_SHARES`, `PAPER_RUN_CLOSED`, `ACCOUNT_NOT_ACTIVE`, `INSTRUMENT_SUSPENDED` [kode], `IDEMPOTENCY_KEY_REUSED`, `REQUEST_IN_PROGRESS` (tidak disimpan) | OpenAPI + [kode] | SUPPORTED | lihat §9 |
| 503 | `SERVICE_PAUSED`, `CALENDAR_NOT_AVAILABLE`, `SETTLEMENT_CALENDAR_MISSING`, `MARKET_DATA_UNAVAILABLE`, `DATABASE_BUSY`, `SERVICE_UNAVAILABLE`, `OUTCOME_UNCONFIRMED` (+`Retry-After`); [kode] `TRADING_RULES_MISSING`, `FEE_SCHEDULE_MISSING` | OpenAPI + [kode] | SUPPORTED | lihat §9 |
| 401/403 | `AUTH_REQUIRED` [kode]; 403 pada rute lain | OpenAPI (`Unauthorized`) | SUPPORTED | auth; tidak dibuat order |
| Timeout server | tidak ditetapkan; klien 30 dtk (`DEFAULT_TIMEOUT_MS`) | FE | CONTRACT PENDING | hasil timeout = tidak pasti (§7) |
| Rate limit | hanya login [kode]; 429 `TooManyRequests` ada sebagai respons umum | [kode] | PARTIALLY SUPPORTED | hormati `Retry-After` bila ada |

## 4. Ketergantungan Review → Kirim (graf)
`Input → Validasi → Review → Konfirmasi → Kirim → Hasil → Pemulihan`
| Sisi | Keadaan | Penghalang |
|---|---|---|
| Input → Validasi | **OK** (sintaks, lot, BigInt; 13b) | — |
| Validasi → Review | **BLOCKED** | TKT-01 (kelipatan/batas harga pra-validasi: `VERIFIED.priceRules=false`), TKT-02 (perkiraan: `VERIFIED.estimates=false`), `VERIFIED.reviewStage=false`; TKT-17/19 sebagian |
| Review → Konfirmasi | **BLOCKED** | tombol "Kirim order" nonaktif tetap (TKT-20); tidak ada niat pengguna yang diizinkan |
| Konfirmasi → Kirim | **BLOCKED** | tidak ada transport tulis / handler mock `POST /orders`; kebijakan kunci (SUB-04), kedaluwarsa token pada POST (SUB-05), mock idempoten (SUB-09) |
| Kirim → Hasil | kontrak **SUPPORTED**, implementasi tidak ada | 14b |
| Hasil → Pemulihan | kontrak **SUPPORTED dengan batas** | retensi tanda terima tak ditetapkan (SUB-02), 404 ambigu (SUB-03), kunci hilang saat muat ulang (SUB-04) |
Tidak ada syarat yang dilewati: Review tetap tidak dapat dicapai.

## 5. Kontrak idempotency (Task D)
| Pertanyaan | Jawaban dan sumber |
|---|---|
| Ada kunci? | Ya: `Idempotency-Key` (UUID), wajib. OpenAPI parameter + [kode] `requireIdempotencyKey` |
| Dikirim di mana / dibuat siapa? | Header; **dibuat klien satu kali per niat** dan dikirim ulang tanpa berubah (OpenAPI) |
| Lingkup keunikan | [kode] (user, operasi, kunci); kunci yang sama untuk operasi lain milik user yang sama → `409 IDEMPOTENCY_KEY_REUSED`. Kunci juga disimpan sebagai `client_order_key` unik per akun [kode] |
| Sidik permintaan | [kode] SHA-256 dari `{operation, route, accountId, paperRunId, body}` dengan kunci JSON diurutkan; perubahan apa pun (harga, jumlah, akun, run) → kunci baru wajib |
| Pengulangan | Sama kunci + sama sidik → jawaban pertama diulang, termasuk penolakan 409/422 yang tersimpan (`Idempotency-Replayed: true`); sidik berbeda → `IDEMPOTENCY_KEY_REUSED` |
| Tidak disimpan (boleh dikirim ulang dengan kunci yang sama) | 400, galat tak terduga, konflik sementara (`REQUEST_IN_PROGRESS`, `ORDER_STATUS_UNCERTAIN`), 503 `OUTCOME_UNCONFIRMED`; 403 tidak disimpan |
| Dua salinan bersamaan | salinan kedua menunggu lalu mengulang tanda terima, atau `REQUEST_IN_PROGRESS` [kode] |
| Atomik | tanda terima dan order ditulis dalam satu transaksi; tidak ada baris PENDING [kode] |
| Bertahan lintas percobaan ulang jaringan | Ya, selama klien memakai kunci yang sama |
| Kedaluwarsa/retensi | **TIDAK DITETAPKAN** di OpenAPI maupun kode (tidak ditemukan pembersihan) → SUB-02 |
| Melindungi dari order ganda | **Ya, oleh server, bila klien memakai kunci yang sama untuk niat yang sama.** Kunci yang dibuat ulang (kunci baru) **tidak** dilindungi: dua kunci = dua order |
Catatan: ID permintaan FE tanpa server ini tidak berarti apa-apa; di sini perlindungan datang dari server, jadi kunci FE hanya berguna jika **dipakai ulang dengan benar**.

## 6. Siklus hidup kunci (rancangan)
- Kunci `crypto.randomUUID()` dibuat **saat pengguna menekan Kirim pertama kali** untuk sebuah niat, terikat pada rekam jejak {authGeneration, accountId, runId, instrumentId, side, quantity, limitPrice}.
- Dipakai ulang untuk setiap pengulangan niat yang sama (pemeriksaan ulang, kirim ulang atas keputusan pengguna).
- Kunci baru **hanya** untuk niat yang berubah, dan **tidak boleh** dibuat selama percobaan sebelumnya berstatus tidak pasti/sedang dipulihkan.
- Disimpan di memori tiket; tidak ada storage (kebijakan 13). Konsekuensi: muat ulang halaman menghilangkan kunci → pemulihan lewat `GET /requests` tidak mungkin (SUB-04); keputusan pemilik: izinkan penyimpanan kunci non-rahasia di `sessionStorage` atau terima kehilangan itu dan arahkan pengguna ke Daftar order.

## 7. Mesin status transaksi (rancangan, tanpa implementasi)
Status praperiksaan (`VALIDATING`, `READY`) tetap milik tiket/Review (13). Mesin pengiriman hanya mulai saat pengguna **mengonfirmasi**:
| Status | Arti | Terminal? |
|---|---|---|
| `IDLE` | belum ada percobaan | — |
| `SUBMITTING` | POST dikirim, jawaban belum ada | tidak |
| `ACCEPTED` | 201 (atau pengulangan 201): **permintaan diterima**; status order PENDING_ACK/QUEUED. **Bukan** tereksekusi, **bukan** settled | ya (lanjut ke Detail order) |
| `REJECTED` | jawaban tegas: 400 (dapat dikoreksi), 404, 409/422 tersimpan, 503 `SERVICE_PAUSED`/kalender (tidak dibuat order) | ya |
| `AUTH_REQUIRED` | 401: tidak ada order (auth sebelum aksi) | ya |
| `OUTCOME_UNCERTAIN` | timeout, jaringan, abort, respons tak terbaca (`INVALID_RESPONSE`), `OUTCOME_UNCONFIRMED`, `REQUEST_IN_PROGRESS` | tidak |
| `RECOVERING` | `GET /requests/{key}` atau pengiriman ulang dengan kunci sama atas permintaan pengguna | tidak |
| Transisi (Status, Peristiwa → Berikut) | Syarat | UI |
|---|---|---|
| IDLE, konfirmasi → SUBMITTING | konteks cocok, kunci dibuat, tombol dikunci | "Mengirim order…", semua kontrol terkunci |
| SUBMITTING, 201 → ACCEPTED | konteks respons = konteks permintaan | "Order diterima" + status; tautan ke Detail order |
| SUBMITTING, 400 → REJECTED(input) | server tidak menyimpan | tiket terbuka, kolom bergalat dari kode aman; kunci boleh dipakai lagi bila isian tak berubah |
| SUBMITTING, 409/422 → REJECTED(bisnis) | disimpan; pengulangan memberi jawaban sama | pesan aman; kunci baru hanya untuk niat yang berubah |
| SUBMITTING, 401 → AUTH_REQUIRED | tidak ada order | minta masuk ulang (tanpa mengubah siklus auth) |
| SUBMITTING, 503 `DATABASE_BUSY`/`SERVICE_UNAVAILABLE` → REJECTED(sementara) | tidak disimpan, tidak ada order | tunggu `Retry-After`, kunci sama |
| SUBMITTING, timeout/jaringan/abort/`INVALID_RESPONSE`/`OUTCOME_UNCONFIRMED`/`REQUEST_IN_PROGRESS` → OUTCOME_UNCERTAIN | — | "Hasil belum pasti"; **tanpa percobaan ulang otomatis**; kunci dipertahankan |
| OUTCOME_UNCERTAIN, pengguna memilih "Periksa status" → RECOVERING | kunci ada | "Memeriksa…" |
| RECOVERING, 200 COMPLETED → ACCEPTED | `httpStatus` 201, `resourceKey` = orderId | seperti ACCEPTED |
| RECOVERING, 200 REJECTED → REJECTED | `httpStatus`+`response.error.code` | seperti REJECTED |
| RECOVERING, 404 `REQUEST_NOT_FOUND` → OUTCOME_UNCERTAIN | **ambigu** | "Belum ada hasil; mungkin belum sampai atau masih berjalan"; jangan simpulkan gagal |
| Apa pun, konteks berubah / logout / unmount → status dibuang | konteks respons ≠ konteks permintaan | respons lama tidak pernah memperbarui UI baru; order mungkin tetap ada di server → arahkan ke Daftar order |
Pembatalan permintaan (abort) **tidak membatalkan** order di server. Tidak ada pembatalan order di 14 (Batch 15).

## 8. Timeout dan hasil tidak pasti
Klien (`httpClient`) menandai `outcomeUncertain` untuk POST pada `NETWORK_ERROR`, `REQUEST_TIMEOUT`, `REQUEST_ABORTED`, `INVALID_RESPONSE`, `OUTCOME_UNCONFIRMED`, `REQUEST_IN_PROGRESS`, `ORDER_STATUS_UNCERTAIN`, dan 502/504 yang tak terbaca; 400/401/403/404/409 bisnis/500 biasa **bukan** tidak pasti. Itu sesuai kontrak server. Aturan UI: tidak ada kegagalan tanpa bukti, tidak ada sukses palsu, **tanpa pengiriman ulang otomatis**. Kontrak mengizinkan pengiriman ulang dengan **kunci yang sama** (server ber-idempotensi), tetapi 14b hanya menawarkannya sebagai tindakan pengguna setelah pemeriksaan status. Klik ganda: kontrol terkunci pada SUBMITTING dan tindakan kedua pada status itu diabaikan (satu permintaan terbang per niat).
Plain 500 `INTERNAL_ERROR`: server melakukan rollback untuk galat tak terduga di dalam transaksi [kode], tetapi OpenAPI tidak menyatakannya; FE menganggapnya gagal-tanpa-order **dengan** tombol pemeriksaan status (keputusan 14b, SUB-10).

## 9. Klasifikasi galat (hanya kode terverifikasi)
| Kelompok | Kode / kondisi | Boleh dikoreksi? | Perlu cek status? |
|---|---|---|---|
| Perlu masuk | 401 `AUTH_REQUIRED`, `TOKEN_EXPIRED` | masuk ulang | tidak (auth sebelum aksi) |
| Dilarang | 403 | tidak | tidak |
| Instrumen/akun/run tidak valid | 404 `INSTRUMENT_NOT_FOUND`, `ACCOUNT_NOT_FOUND`, `PAPER_RUN_NOT_FOUND`; 409 `PAPER_RUN_CLOSED`, `ACCOUNT_NOT_ACTIVE`, `INSTRUMENT_SUSPENDED` | segarkan konteks | tidak |
| Jumlah/harga | 400 `VALIDATION_FAILED` isu `INVALID_LOT_MULTIPLE`, `INVALID_PRICE_STEP`, `PRICE_OUTSIDE_LIMIT`; [kode] `ORDER_VALUE_TOO_LARGE` | ya (kunci baru bila isian berubah) | tidak |
| Daya beli / saham | 409 `INSUFFICIENT_BUYING_POWER`, `INSUFFICIENT_SHARES` | ya (ubah jumlah) | tidak |
| Perdagangan tak diizinkan | 503 `SERVICE_PAUSED`; 503 kalender/data pasar | tidak sekarang; coba lagi nanti | tidak |
| Konflik kunci | 409 `IDEMPOTENCY_KEY_REUSED` | bug FE (kunci dipakai untuk niat berbeda) | tidak |
| Sedang berjalan | 409 `REQUEST_IN_PROGRESS` | tidak | **ya** |
| Beban/sementara | 503 `DATABASE_BUSY`, `SERVICE_UNAVAILABLE` (+`Retry-After`) | kunci sama | tidak |
| Hasil tak pasti | 503 `OUTCOME_UNCONFIRMED`; timeout; jaringan; abort; respons tak terbaca | tidak | **ya** |
Pesan pengguna berasal dari kode (bukan teks mentah server); rincian (`priceStep`, `lowerLimit`, …) hanya ditampilkan setelah divalidasi sebagai uang kanonik (rincian itu **[kode]**, tidak dijamin OpenAPI).

## 10. Pemulihan (Task G)
| Kemampuan | Status | Catatan |
|---|---|---|
| Cari hasil dengan kunci: `GET /requests/{key}?operation=PLACE_ORDER` | **VERIFIED** (OpenAPI + [kode]) | hanya milik user yang masuk; `outcome` COMPLETED/REJECTED, `httpStatus`, `response`, `resourceKey` |
| Dari hasil ke order: `GET /orders/{orderId}` | **VERIFIED** | 404 juga untuk order pengguna lain; rute Detail order 11 sudah memiliki polling |
| Pengiriman ulang dengan kunci yang sama | **VERIFIED aman** (idempotent) | hanya atas tindakan pengguna di 14b |
| 404 `REQUEST_NOT_FOUND` | **PARTIAL** | tidak membedakan "belum sampai" dan "masih berjalan"; bukan bukti gagal |
| Cocokkan order di daftar berdasarkan harga/jumlah/waktu | **UNSUPPORTED** sebagai bukti | `Order` tidak membawa kunci klien; kecocokan heuristik bukan bukti |
| Kunci setelah muat ulang/logout | **CONTRACT PENDING** (keputusan FE, SUB-04) | tanpa kunci, hanya Daftar order yang tersisa |
| Penundaan visibilitas order | tidak ditentukan | respons 201 dan GET dalam satu basis data; tidak ada penundaan yang dinyatakan |
Kesimpulan yang aman: "ada tanda terima COMPLETED untuk kunci ini → order itu milik niat ini"; "tidak ada tanda terima" → **belum tahu**.

## 11. Integritas data finansial
Diperiksa dengan skrip sekali pakai terhadap `ticketModel.js` (tidak disimpan): `5.500`→`5500.00`, `5.500,50`→`5500.50`, `0,01`→`0.01`, `1.234.567,5`→`1234567.50`, 13 digit → semuanya cocok dengan regex Money backend; `sharesOf('9',100)`='900' → `Number` → `{"quantity":900}`; `JSON.stringify` BigInt **melempar** (tidak boleh dipakai langsung); 9.007.199.254.740.991 aman (`String(Number(x))===x`), 9.007.199.254.740.992 tidak aman (FE sudah menolak). Aturan 14b: kuantitas dikirim sebagai `Number(shares)` hanya setelah `BigInt ≤ MAX_ORDER_SHARES`; harga sebagai string kanonik; tidak ada float; `estimatedFees` hanya dari respons (BUY string, SELL null) dan **tidak** pernah ditampilkan sebagai perkiraan pra-kirim; `reservedCash` BUY = nilai + biaya, SELL `'0.00'` (angka, bukan null); null tidak menjadi nol.

## 12. Isolasi akun/run/sesi
Konteks permintaan memakai `requestContextOf` yang sudah ada (`authGeneration:workspaceGeneration:accountId:runId`) ditambah `instrumentId`, sisi, jumlah, harga. Aturan: percobaan terikat konteksnya; respons hanya diterapkan bila `readRequestContext()` sekarang sama dengan konteks saat kirim; A→B, run 1→2, logout, login ulang, unmount → status percobaan dibuang, tidak pernah dibawa ke konteks lain; callback terlambat diabaikan; klik ganda diabaikan di SUBMITTING; navigasi saat mengirim tidak membatalkan order di server (abort hanya menghentikan menunggu). Tidak ada perubahan siklus auth.

## 13. Arsitektur yang direncanakan (14b–14d; tidak dibuat di 14a)
Route/Controller → `useOrderSubmission` → `orderWriteApi` → transport tulis bearer → `httpClient`.
| Berkas (usulan) | Lapisan | Gunakan ulang / catatan |
|---|---|---|
| `src/services/orderWriteApi.js` | service | `placeOrder({request, idempotencyKey, signal})`, `getRequestOutcome({key})`; transport bearer yang ada (`authTransport`), `readTransport` tetap GET-saja |
| `src/utils/orderContract.js` (perluas) | util | `normalizePlacedOrder` memperluas `normalizeOrder`; `normalizeRequestOutcome` |
| `src/features/ticket/submissionModel.js` | model murni | `buildPlaceOrderRequest`, `classifySubmissionError`, `nextSubmissionState`; memakai `MAX_ORDER_SHARES`, `parseLimitPrice` |
| `src/features/ticket/useOrderSubmission.js` | hook | kunci, ikatan konteks (`requestContextOf`), abort, status |
| `OrderReviewDialog` (perluas props) + molekul `SubmissionResult` | organisme/molekul | hasil memakai `orderStatus.js`/`orderFormat.js`/`OrderLink` dari Orders; "segarkan status" = tautan ke Detail order (polling 11 sudah ada) → tidak menduplikasi logika Daftar/Detail |
| `src/mocks/handlers/orders.js` (perluas) | mock | `POST /orders`, `GET /requests/:key` dengan semantik idempotensi (SUB-09), hanya mode mock |
Tidak ada scaffolding spekulatif; tes arsitektur `ticket.architecture.test.js` dan `orders.architecture.test.js` akan diubah **secara sadar** bersama 14b (aturan "tidak ada POST /orders" dilonggarkan hanya untuk satu berkas servis).

## 14. Matriks kesiapan 14b–14d
| Kapabilitas | Dependensi terverifikasi | Dependensi hilang | Status | Tindakan berikut |
|---|---|---|---|---|
| Permintaan order (pemetaan) | `PlaceOrderRequest`, Money/quantity | TKT-01/02 untuk membuka Review | READY WITH LIMITATIONS | 14b: model murni + test, tanpa dipanggil dari UI pelanggan |
| Pencegahan kirim ganda | kunci server, kontrol terkunci | — | READY | 14b |
| Idempotency | OpenAPI + kode | retensi (SUB-02), persistensi kunci (SUB-04) | READY WITH LIMITATIONS | keputusan pemilik SUB-04 |
| Timeout | `httpClient` 30 dtk, `outcomeUncertain` | batas server tidak ditetapkan | READY WITH LIMITATIONS | 14b |
| Penyajian hasil tidak pasti | s38 (nama layar), klasifikasi | desain visual s38 belum dibaca ulang di 14a | READY WITH LIMITATIONS | baca s19/s37/s38 di 14b |
| Pemulihan status | `GET /requests`, `GET /orders/{id}` | 404 ambigu, retensi, kunci hilang | READY WITH LIMITATIONS | 14c |
| Tampilan hasil (s19/s37) | respons 201 | s19/s37 belum dibaca | READY | 14b/14c |
| Isolasi sesi | `requestContextOf`, `authGeneration` | — | READY | 14b |
| Segarkan status order | Detail order + polling (11) | — | READY | tautan, bukan duplikasi |
| Pesan galat | kode terverifikasi (§9) | rincian `details` hanya [kode] | READY WITH LIMITATIONS | 14b |
| Transport tulis + 401 | transport bearer | kebijakan TOKEN_EXPIRED pada POST (SUB-05) | BLOCKED BY IMPLEMENTATION | 14b rancang tanpa mengubah siklus auth |
| Mock POST/GET requests | — | handler idempoten (SUB-09) | BLOCKED BY IMPLEMENTATION | 14b |
| Mengaktifkan Review/Kirim untuk pelanggan | — | TKT-01, TKT-02, keputusan produk | BLOCKED BY CONTRACT/DECISION | jangan |
**Rekomendasi 14b yang lebih sempit:** bangun seluruh jalur kirim **hanya di mode mock** (model murni, servis, hook, mock idempoten, hasil) di balik gerbang dev yang sudah ada (`OrderReviewPreview`); Review/Kirim untuk pelanggan nyata tetap terkunci sampai pemilik memutuskan TKT-01/02 (apakah "server sebagai pemutus harga, biaya dihitung setelah dikirim", seperti FigCraft s18 "Dihitung setelah order dikirim", diterima).

## 15. Strategi test (untuk 14b–14d; tidak ditulis di 14a)
Pemetaan permintaan valid; harga/jumlah tak valid; tanpa akun/run; klik ganda (satu POST); timeout/jaringan/respons hilang → UNCERTAIN tanpa kirim ulang otomatis; 400/401/404/409/503 ke kelompok yang benar; 201 → ACCEPTED (bukan "tereksekusi"); respons terlambat setelah ganti akun/run/logout diabaikan; kunci sama dipakai ulang untuk niat yang sama dan baru untuk yang berubah; pemulihan `GET /requests` COMPLETED/REJECTED/404; replay `Idempotency-Replayed`; arsitektur (HTTP hanya di servis). Tidak ada suite besar untuk perilaku spekulatif di 14a.

## 16. Temuan baru (lihat `findings-audit.md`)
SUB-01..SUB-10. Temuan lama dipertahankan: TKT-01/02/20 tidak berubah statusnya; TKT-17, TKT-19, TKT-21 mendapat bukti baru (status sebagian); F-17/F-25/F-26 tidak berubah.

## 17. Verifikasi
Baseline aktual sebelum perubahan: 158 file / 4.594 test lulus (56,2 dtk). Hanya dokumen yang diubah. Hasil akhir: lihat laporan 14a. **Keterbatasan:** backend tidak dijalankan (semua bukti dari OpenAPI dan kode); s19/s37/s38 FigCraft tidak dibaca ulang di 14a (hanya nama layar dari docs 13); perilaku kode backend bukan kontrak publik.

## 18. Batch 14b — transport kirim dan integrasi mock terisolasi (APPROVED)

**Tidak ada jalur kirim yang dapat dicapai dari aplikasi.** Review dan Kirim pelanggan tetap terkunci (TKT-01, TKT-02, TKT-20); tombol "Kirim order" di dialog tetap `disabled`; tidak ada pemanggil produksi untuk servis kirim; tidak ada penyimpanan kunci (SUB-04 tetap OPEN). Keputusan 14a yang disetujui: A (kunci di memori), B (Review/Kirim pelanggan tetap nonaktif), C (hanya fondasi). Pemulihan adalah 14c.

### 18.1 Berkas baru
| Berkas | Lapisan | Isi |
|---|---|---|
| `src/utils/idempotencyKey.js` | util | `newIdempotencyKey` hanya dari `crypto.randomUUID` (gagal tertutup bila tidak ada: tanpa Math.random/jam/penghitung); `isIdempotencyKey` (UUID v4 huruf kecil) |
| `src/utils/placeOrderContract.js` | util murni | `buildPlaceOrderRequest` (tepat delapan bidang `PlaceOrderRequest`; harga string kanonik > 0 maks 13 digit; kuantitas dari teks digit lembar, `Number` hanya setelah terbukti eksak ≤ 2^53−1; BigInt tidak pernah di-JSON-kan), `isPlaceOrderRequest`, `fingerprintOf`, `MAX_WIRE_QUANTITY` (sama dengan `MAX_ORDER_SHARES` tiket; bukan batas bisnis server, TKT-19) |
| `src/utils/orderContract.js` (diperluas) | util | `normalizePlacedOrder`: `normalizeOrder` + `reservedCash`/`reservedQuantity`/`estimatedFees`/`createdAt` (null bila tidak diberikan; "0.00" tetap angka) |
| `src/services/orderSubmissionApi.js` | servis | `createOrderSubmissionApi(transport).placeOrder({request, idempotencyKey, generation, signal})`: tepat satu `POST /orders`, `Idempotency-Key`, `auth:'bearer'`, `replay:'never'`, tanpa loop/kunci/retry; hanya 201 yang valid **dan** berisi order yang diminta (akun, run, instrumen, sisi, jumlah, harga) yang diterima; 2xx lain, badan tak terbaca, atau order lain → `INVALID_RESPONSE` `outcomeUncertain:true` |
| `src/features/ticket/submissionModel.js` | model murni | `createAttempt`, `classifySubmissionFailure`, `transition` (IDLE, SUBMITTING, ACCEPTED, REJECTED, AUTH_REQUIRED, OUTCOME_UNCERTAIN; tanpa RECOVERING) |
| `src/features/ticket/submissionController.js` | pengendali (tanpa React) | satu entri per konteks di memori; `submit`, `getState`, `subscribe`, `dismiss`, `lostOnSessionChange`; tanpa abort/batal/retry |
| `src/test/submissionMock.js` | mock tes MSW | tiruan `POST /orders` mengikuti OpenAPI; `directive` (503, koneksi putus, lambat, respons hilang, tak terbaca, order lain) adalah **mekanisme uji, bukan jaminan API** |
Tes baru: `idempotencyKey.test.js`, `placeOrderContract.test.js`, `orderContractPlaced.test.js`, `submissionModel.test.js` (59), `orderSubmissionApi.test.js` (18, klien HTTP dan transport auth nyata + MSW), `submissionController.test.jsx` (25), `submission.architecture.test.js` (11).
Diubah sadar (bukan dilemahkan): `ticket.architecture.test.js` (daftar berkas; satu pengecualian bernama `orderSubmissionApi.js` pada aturan "tidak ada tulis ke /orders"), `orders.architecture.test.js` (daftar layanan yang menyebut `/orders`), `productionIsolation.test.js` (token baru).

### 18.2 Aturan
- **Satu kunci per niat**, dibuat sekali saat Kirim pertama; payload sama setelah jawaban tegas (REJECTED/AUTH_REQUIRED) memakai **kunci sama**; payload berubah mendapat **kunci baru**; kunci tidak pernah membawa permintaan lain (ditolak model); setelah ACCEPTED harus `dismiss` dulu dan kirim berikutnya adalah niat baru.
- **OUTCOME_UNCERTAIN menahan kunci**: tidak ada kirim ulang otomatis, tidak ada kunci baru, `submit` ditolak (`UNRESOLVED`), `dismiss` ditolak.
- **Klik ganda**: status SUBMITTING diset sebelum `await` pertama, jadi dua klik di tick yang sama mengirim satu permintaan (`IN_FLIGHT`).
- **ACCEPTED = diterima, bukan tereksekusi atau settled** (`executed:false`); hasil membawa order apa adanya.
- **Klasifikasi** (data saja, tanpa pesan mentah): REJECTED untuk 400, 404 (ACCOUNT/RUN/INSTRUMENT), 409 `INSUFFICIENT_*`/`PAPER_RUN_CLOSED`/`IDEMPOTENCY_KEY_REUSED` (+ dua kode yang hanya ada di kode backend), 503 yang tercantum (SERVICE_PAUSED dst.), dan "tidak terkirim"; AUTH_REQUIRED untuk 401; OUTCOME_UNCERTAIN untuk timeout, jaringan, abort setelah terkirim, respons tak terbaca, `OUTCOME_UNCONFIRMED`, `REQUEST_IN_PROGRESS`, **dan semua yang tidak dikenal** (mis. 500 biasa, 403, 429, kode 409 baru): tidak pernah dijadikan kegagalan tegas.

### 18.3 Kebijakan autentikasi (SUB-05, terselidiki)
`authTransport.js`: hanya GET yang dapat di-refresh dan di-replay (`REFRESHABLE_METHODS`); POST tidak pernah, "apa pun header-nya". `sessionPolicy.js`: 401 `TOKEN_EXPIRED` pada POST tidak mengakhiri sesi. Jadi POST dengan token kedaluwarsa kembali sebagai 401 `TOKEN_EXPIRED` (→ AUTH_REQUIRED; tidak ada order karena autentikasi sebelum aksi), tanpa refresh, tanpa kirim ulang, dan **kunci tidak berubah**. Servis juga menetapkan `replay:'never'` dan meneruskan `generation` sehingga transport tidak mengirim apa pun bila generasi auth sudah berubah. Teruji (token kedaluwarsa dengan `refreshSession` yang tidak boleh dipanggil; generasi usang → 0 permintaan). **Siklus auth tidak diubah.** **Aktivasi produksi tetap BLOCKED**: tidak ada getter transport tulis; menambahkannya berarti menyentuh aturan `authArchitecture` (hanya `readTransport.js` dan `authActions.js` boleh mengimpor `authServices.js`) dan perlu keputusan sadar.

### 18.4 Konteks UI vs percobaan (Task I)
`getState()` hanya membaca konteks yang sedang tampil; jawaban diterapkan ke entri **percobaannya sendiri**. Teruji: akun A→B (B tidak melihat A; A menampilkannya lagi saat kembali), galat terlambat, run 1→2, pergantian cepat A→B→C→A, jawaban A yang tiba saat B sedang SUBMITTING tidak menyentuh B (mutasi sengaja pada aturan ini membuat 5 tes gagal), dua akun mengirim dengan kunci berbeda, unmount (berhenti mendengarkan, permintaan tetap selesai, tidak ada yang ditandai gagal), logout saat tertunda (jawaban dibuang, `lostOnSessionChange()=1`, order tetap ada di server), login ulang (sesi baru kosong, tidak ada kirim/kunci otomatis).
**Kehilangan yang dinyatakan:** setiap pergantian generasi auth membuang semua percobaan; percobaan yang belum pasti hilang dari sisi klien (hitungannya di `lostOnSessionChange()`), dan kirim ulang di sesi baru adalah **percobaan baru dengan kunci baru** sehingga dapat menggandakan order yang sudah dibuat server (SUB-04, SUB-12). Kunci dalam kunci konteks: adaptor nyata (nanti) harus memutuskan apakah generasi workspace ikut (jika ikut, A→B→A tidak dapat melihat percobaan A lagi; SUB-11).

### 18.5 Isolasi produksi
Bukti dari sumber (`submission.architecture.test.js`): tidak ada berkas aplikasi yang mengimpor servis kirim atau pengendali; model hanya diimpor pengendali; util kunci/permintaan hanya oleh berkas kirim; `readTransport.js` tetap GET-saja dan `authServices.js` tidak menyebut kirim; tidak ada berkas tiket/Review/rute yang menyebut kirim/kunci/POST; dialog tetap `disabled`; tidak ada rute atau global yang membuka mutasi; mock POST hanya di `src/test` dan hanya diimpor tes; `src/mocks` (mock aplikasi) tidak punya POST /orders. Bukti bundel: build `VITE_API_MODE=real` bersih dari token kirim/kunci/mock (`productionIsolation.test.js` ditambah token; pemeriksaan `dist` manual kosong). **Ini bukti tidak-terjangkau-sekarang, bukan klaim bahwa mutasi mustahil ditambahkan kelak.** Karena tidak ada yang mengimpornya, servis kirim tidak masuk bundel produksi.

### 18.6 FigCraft (sumber, hanya baca)
Dibaca: s19 "Order diterima" (lencana status "Menunggu konfirmasi", langkah 1 Dikirim · 2 Diterima · 3 Aktif di pasar · 4 Terisi, baris Nomor order, "Beli DEMO-A 5 lot di 5.500,00", Dana ditahan, Estimasi biaya, Berlaku sampai; tombol "Kembali ke DEMO-A", "Lihat detail order") dan s38 "Hasil order belum pasti" ("Koneksi terputus setelah order dikirim. Order mungkin sudah diterima, mungkin belum."; baris Order/Jumlah/Dikirim; peringatan "Jangan kirim order yang sama lagi. Periksa status dulu supaya order tidak terkirim dua kali."; tombol "Kembali ke DEMO-A", "Periksa status"). Keduanya sesuai rancangan 14a/14b (diterima ≠ tereksekusi; tidak pasti ≠ gagal; tanpa kirim ulang). Pemetaan: "Dana ditahan" ← `reservedCash`, "Estimasi biaya" ← `estimatedFees` (nama FigCraft; angka pasca-kirim dari respons, bukan estimasi pra-kirim), "Berlaku sampai" ← `expiresAt`, "Nomor order" ← `orderId`. s37 (jual diterima) diekstrak tetapi **tidak dilihat**; tampilan hasil adalah 14c/14d.

### 18.7 Keterbatasan
Tidak ada perilaku backend nyata yang diuji (backend tidak dijalankan; mock hanya mengikuti OpenAPI); tidak ada UI kirim/hasil; tidak ada pemulihan (14c); kunci hilang saat muat ulang/pergantian sesi; kebijakan kunci konteks belum diputuskan; atom/molekul tampilan hasil belum dibuat (tidak dipakai di 14b).

## 19. Batch 14c — pemulihan hasil tidak pasti (APPROVED)

**Tetap terisolasi dan tidak ada jalur pelanggan.** Review dan Kirim pelanggan tetap terkunci (TKT-01, TKT-02, TKT-20); tidak ada titik masuk pemulihan untuk pelanggan; tidak ada POST baru di jalur pemulihan; tidak ada penyimpanan (SUB-04 tetap OPEN); tidak ada pembatalan. 14d dan Batch 15 tidak dimulai.

### 19.1 Matriks kontrak pemulihan (OpenAPI dibaca ulang; kode backend hanya sebagai bukti tambahan [kode])
| Hal | Bukti | Status | Keputusan FE |
|---|---|---|---|
| Endpoint | `GET /api/v1/requests/{idempotencyKey}` (path: UUID) | SUPPORTED | satu-satunya jalur cek status |
| `operation` | query wajib, enum PLACE_ORDER, CANCEL_ORDER, TOP_UP, WITHDRAW, RESET_RUN, OPEN_ACCOUNT | SUPPORTED | selalu `PLACE_ORDER` |
| Identitas tanda terima | (user, operasi, kunci) [kode]; respons memuat `operation`, `idempotencyKey` | SUPPORTED | keduanya harus sama dengan yang diminta, jika tidak INVALID_RESPONSE |
| Status | `outcome` COMPLETED atau REJECTED, `httpStatus`, `response` | SUPPORTED | COMPLETED harus 201 dengan `response` = Order yang dikirim; REJECTED harus 409/422 dengan `response.error.code` |
| Kunci sumber daya | `resourceType`, `resourceKey` (nullable di OpenAPI) | PARTIALLY SUPPORTED | `resourceKey`, bila ada, harus = id order; nilai `resourceType` tidak dipakai (hanya [kode]) |
| Kepemilikan | "hasil tersimpan milik user yang masuk" | SUPPORTED | tanda terima user lain = 404, tidak dapat dibedakan dari "tidak ada" |
| Akun/run | disimpan di tanda terima [kode]; tidak ada di respons | CONTRACT PENDING | dicek lewat badan `response` (akun, run, instrumen, sisi, jumlah, harga harus sama) |
| Skema respons | `response: object` tanpa skema; isi order menurut [kode] = badan 201 | PARTIALLY SUPPORTED | divalidasi ketat dengan `normalizePlacedOrder` |
| Tidak ditemukan | 404 `REQUEST_NOT_FOUND`: "belum ada hasil selesai; jika percobaan pertama mungkin masih berjalan, tanya lagi sebentar" | SUPPORTED | **ambigu** (SUB-03): selalu OUTCOME_UNCERTAIN |
| Sedang diproses | tidak ada respons "sedang diproses" untuk GET; ia tampil sebagai 404 sampai transaksi selesai | PARTIALLY SUPPORTED | sama dengan 404 |
| Retensi | tidak ditetapkan (SUB-02) | CONTRACT PENDING | tidak ada klaim |
| Retry-After | tidak ditetapkan untuk rute ini; umum untuk 503 | PARTIALLY SUPPORTED | disalin sebagai data bila server mengirimnya, tidak dipaksakan |
| Autentikasi | Bearer; 401 | SUPPORTED | GET boleh di-refresh dan di-replay sekali oleh transport (aman); POST tidak |
| `GET /orders/{id}` | Order; 404 juga untuk order user lain | SUPPORTED | hanya setelah tanda terima terverifikasi memberi id; tidak pernah mencari di daftar |

### 19.2 Siklus kunci: satu niat, bukan satu payload (SUB-15)
14b memakai kembali kunci bila payload sama setelah jawaban tegas. Itu menyimpulkan "niat sama" dari "payload sama" dan dapat menggabungkan dua niat berbeda. Diperbaiki: `submit(request)` **selalu** niat baru dengan kunci baru; `retry()` adalah niat yang sama (tanpa payload; memakai percobaan yang ada) dan hanya ada setelah AUTH_REQUIRED atau penolakan yang tidak membuat apa pun (NOT_SENT, UNAVAILABLE_NOW); model menolak BEGIN dengan kunci lama dan RETRY dengan percobaan lain. Tes 14b yang mengasumsikan "payload sama = kunci sama" diganti dengan padanan yang lebih ketat (bukan dilemahkan).
Kunci tetap di memori. Pergantian generasi auth (logout/login) membuang percobaan dan menghitung yang belum pasti; perilaku itu teruji, tidak ada klaim perlindungan duplikasi setelah kunci hilang (SUB-04, SUB-12): **penghalang aktivasi produksi**.

### 19.3 Mesin status (tujuh status)
Ditambah `RECOVERING`. Peristiwa baru: `RECOVER` (hanya dari OUTCOME_UNCERTAIN; menghitung pemeriksaan), `RECOVERED {result}`, `RECOVERY_FAILED {error}`, dan `RETRY`.
| Dari | Peristiwa | Ke | Syarat |
|---|---|---|---|
| OUTCOME_UNCERTAIN | RECOVER | RECOVERING | ada percobaan; atas permintaan pengguna |
| RECOVERING | RECOVERED(COMPLETED, order terkonfirmasi atau pencarian gagal) | ACCEPTED | tanda terima 201 untuk order ini; "diterima untuk diproses", bukan tereksekusi |
| RECOVERING | RECOVERED(REJECTED tersimpan) | REJECTED | 409 dengan kode yang dikenal |
| RECOVERING | RECOVERED(order hilang/tidak cocok, kode tak dikenal) atau RECOVERY_FAILED | OUTCOME_UNCERTAIN | selalu |
Penyimpangan dari kandidat brief: **RECOVERING → AUTH_REQUIRED tidak dibuat.** Status AUTH_REQUIRED berarti "tidak ada order dibuat" (benar untuk 401 saat POST karena autentikasi mendahului aksi); untuk pemeriksaan itu tidak diketahui, dan AUTH_REQUIRED mengizinkan `dismiss` dan kunci baru sehingga dapat menggandakan order. Kegagalan autentikasi saat pemulihan tetap OUTCOME_UNCERTAIN dengan alasan `RECOVERY_AUTH_REQUIRED` (teruji; mutasi yang mengubahnya menggagalkan 2 tes) (SUB-16).
Dilarang dan teruji: BEGIN/RETRY/DISMISS saat RECOVERING; pengiriman otomatis; kunci baru; menyimpulkan sukses dari order yang cocok; menyimpulkan gagal dari tanda terima yang hilang.

### 19.4 Berkas
Baru: `src/services/orderRecoveryApi.js` (dua pembacaan: tanda terima dan order; tanpa `post`, kunci, loop, atau pencarian daftar), `src/features/ticket/submissionContext.js` (konteks = generasi auth + akun + run; **tanpa** generasi workspace, SUB-11), `SubmissionResultPanel.jsx` (organisme hasil), `SubmissionResultPreview.jsx` + `resultFixture.js` (pratinjau dev berpagar build-time, `?resultPreview=`), tes: `orderRecoveryApi.test.js` (24), `submissionRecovery.test.jsx` (32), `SubmissionResultPanel.test.jsx` (23), tambahan di `submissionModel.test.js`, `submissionController.test.jsx`, `submission.architecture.test.js`, `orderTicketRoute.test.jsx` (+2).
Diubah: `submissionModel.js` (RECOVERING, RETRY, `classifyRecoveryFailure`, `classifyLookupFailure`, `decideRecovery`), `submissionController.js` (`retry`, `recover`, `submit` = niat baru), `src/test/submissionMock.js` (GET `/requests/:key` dan GET `/orders/:id`, milik token, `readDirective`, `loseResponse`), `StockDetailRoute.jsx` (pratinjau kedua), tes arsitektur (`ticket`, `market`), `productionIsolation.test.js`.

### 19.5 Aturan konteks (SUB-11)
Kunci konteks `authGeneration:accountId:runId` (kesetaraan id persis, bukan pencocokan longgar; permintaan harus cocok dengan konteks). Dengan generasi workspace seperti `requestContextOf`, jalan kembali A→B→A menjadikan percobaan A tidak terjangkau padahal ordernya mungkin ada; tes dengan store workspace nyata membuktikan percobaan A masih ada dan dapat diperiksa setelah A→B→A. Jawaban untuk konteks lama (tanda terima atau order terlambat) mendarat di entri konteks itu saja; logout saat pemulihan membuang jawabannya dan menghitungnya; login ulang → `recover()` gagal tertutup (`NO_ATTEMPT`: tidak ada GET, tidak ada kunci pengganti).

### 19.6 Presentasi dan FigCraft
`SubmissionResultPanel` (organisme; memakai `Button`, `StatusBadge`, `MoneyText`, `Timestamp`, `TicketRow`, `describeOrderStatus`): ACCEPTED ("Order diterima untuk diproses."), OUTCOME_UNCERTAIN ("Status pengiriman order belum dapat dipastikan." + peringatan jangan kirim ulang + "Periksa status"), RECOVERING, REJECTED, AUTH_REQUIRED, dan "tidak dapat diperiksa" (percobaan hilang; tombol "Buka Daftar order"). Tidak ada kata "berhasil dieksekusi", "pasti ditahan", atau "gagal" untuk order yang tidak diketahui gagal (teruji). Angka reservasi ditandai "menurut server", hanya bila server memberikannya; tidak ada perhitungan, lot tidak dibagi (jumlah dalam lembar).
FigCraft s19/s37/s38 dibaca. Klasifikasi: judul s19/s37 "Order (jual) diterima" → **ACCEPTABLE ADAPTATION** ("Order diterima untuk diproses." sesuai brief); baris Nomor order, Order, Jumlah, Dana/Saham ditahan, Berlaku sampai, tombol "Kembali ke DEMO-A", "Lihat detail order", "Periksa status" → **MATCH**; "5 lot (500 lembar)" → **ACCEPTABLE ADAPTATION** (lembar saja, tanpa pembagian lot); "Estimasi biaya" → disebut "Biaya (menurut server)" dan disembunyikan bila null (s37 menampilkan "—") → **ACCEPTABLE ADAPTATION**; stepper 4 langkah, "Statusnya diperbarui otomatis di halaman ini", dan baris "Dikirim <waktu>" s38 → **DEFERRED** (panel tidak melakukan polling dan model tidak menyimpan jam; Detail order sudah polling); tidak ada **REGRESSION**. Tombol "Lihat detail order" hanya memanggil callback; rute hasil tidak dibuat.

### 19.7 Isolasi produksi
Bukti sumber (`submission.architecture.test.js`, 11 → 16 tes): tidak ada berkas aplikasi mengimpor servis kirim/pemulihan, pengendali, konteks; panel hanya diimpor pratinjau, pratinjau hanya oleh rute di balik pagar `DEV && mock`; `recover()` tidak menyebut `placeOrder`/`newKey`/`createAttempt`; `retry()` tidak membuat kunci; satu `api.placeOrder(`, satu `newKey()`, satu `recovery.getReceipt(`. Bukti bundel: build `VITE_API_MODE=real` tidak memuat token kirim/pemulihan/pratinjau/panel (`productionIsolation.test.js` diperluas; pemeriksaan `dist` manual; satu kecocokan "belum dapat dipastikan" adalah kalimat Review 13c yang lama, bukan kalimat baru). Ini bukti tidak-terjangkau-sekarang, bukan klaim bahwa mutasi mustahil.

### 19.8 Validasi
Baseline aktual 165 file / 4.806 test. Akhir: 168 file / 4.925 test; tiga run penuh lulus (56,1/57,3/55,0 dtk); ESLint bersih; build produksi bersih. Pemeriksaan mutasi: 5 perubahan sengaja pada aturan kritis (404→ditolak, kunci dibuat di `recover`, order hilang diterima, dismiss dari uncertain, 401 pemulihan→AUTH_REQUIRED) masing-masing menggagalkan 2–13 tes. Browser (Chromium, dev mock, `?resultPreview=` × 10 varian × 1440/1280/768/390/320): tanpa overflow dokumen, 0 teks terpotong, tombol ≥ 44 px, satu `h1`; di 320 px panel tinggi menggulir di dalam pemindai.
**Keterbatasan:** backend nyata tidak diuji; mock hanya mengikuti OpenAPI (arahan baca adalah mekanisme uji); retensi tanda terima, penyimpanan kunci, dan kebijakan 404 ambigu tetap terbuka; pembaca layar nyata NOT TESTED; fokus/keyboard panel belum diuji di browser karena belum berada di dalam dialog (14d).

## 20. Batch 14d — hardening akhir pengiriman dan pemulihan (READY FOR REVIEW)

**Tidak ada fungsi transaksi baru dan tidak ada aktivasi pelanggan.** Review dan Kirim tetap terkunci (TKT-01, TKT-02, TKT-20); tidak ada POST dari runtime pelanggan; tidak ada penyimpanan kunci. 14d memeriksa ulang kontrak dan kode 14a–14c, menambah bukti (tes audit, keyboard Chromium), memperbaiki dua cacat kecil pada panel hasil, dan menetapkan **penghalang aktivasi produksi** (§20.12). Batch 15 tidak dimulai.

### 20.1 Perubahan (hanya hardening)
| Berkas | Perubahan | Alasan / bukti |
|---|---|---|
| `SubmissionResultPanel.jsx` | Tombol periksa saat RECOVERING memakai `aria-disabled` + `aria-busy`, **bukan** `disabled`; satu live region atomik (`role=status`) memuat pesan **dan** alasan, tunggu yang diminta server, serta jumlah pemeriksaan; "Periksa status" dideskripsikan oleh peringatan "jangan kirim ulang"; `aria-busy` pada seksi | Tombol `disabled` melepas fokus keyboard saat pemeriksaan dimulai (SUB-20). Pemeriksaan kedua dengan alasan sama kini mengubah live region (hitungan), jadi diumumkan lagi. Terbukti di Chromium (§20.9) |
| `SubmissionResultPreview.jsx`, `StockDetailRoute.jsx` | Klik "Periksa status" berpindah ke RECOVERING (tanpa timer, tanpa permintaan); pratinjau diberi `key={varian}` di rute | Pratinjau memegang state sendiri sehingga mengganti `?resultPreview=` tidak mengganti varian (cacat yang saya perkenalkan dan temukan lewat ukuran browser yang identik di semua varian). Versi beranimasi dengan `setTimeout` melanggar aturan Batch 6 "timer hanya di poller dan klien HTTP" (3 dari 3 run penuh gagal pada `hooks/architecture.test.js`); aturan **tidak dilonggarkan**, timer dibuang (SUB-21) |
| Tes | `submissionAudit.test.jsx` (13), `SubmissionResultPanel.test.jsx` (+6), `SubmissionResultPreview.test.jsx` (4), `orderSubmissionApi.test.js` (+14: 200/202/204, badan kosong/array/string, kuantitas/harga/sisi lain, harga angka, dana negatif, id nol, kolom tambahan dibuang, badan permintaan) | tanpa asersi dilemahkan |
Tidak ada perubahan pada model, pengendali, servis, util, atau kontrak: audit tidak menemukan cacat di sana.

### 20.2 Audit kontrak pengiriman (OpenAPI dibaca ulang)
Tidak ada perbedaan dengan 14a: `POST /api/v1/orders` dengan `Idempotency-Key` wajib, `PlaceOrderRequest` (delapan bidang, `additionalProperties:false`), 201 `Order` + `reservedCash`/`reservedQuantity`/`estimatedFees`/`createdAt`; `GET /api/v1/requests/{key}?operation=` dan `GET /api/v1/orders/{id}`. Diverifikasi terhadap kode: harga string Money kanonik (≤ 13 digit sebelum titik), kuantitas lembar sebagai angka JSON ≤ 2^53−1 (batas FE sama dengan [kode]; bukan batas bisnis, TKT-19), tanpa BigInt di JSON, tanpa biaya/tick karangan, hanya 201 yang diterima dan harus berisi order yang diminta; semua jawaban sukses lain atau yang tidak cocok → `INVALID_RESPONSE` `outcomeUncertain` (bukan sukses palsu; 13 kasus berparameter). Tidak ada bukti backend baru: `backend-dependencies.md` tidak diubah.

### 20.3 Audit idempotency (Task C)
| # | Pernyataan | Dibuktikan oleh |
|---|---|---|
| 1 | satu niat, satu kunci | `submissionController.test.jsx` (kunci unik per percobaan), `submissionAudit.test.jsx` |
| 2 | dua niat terpisah, payload sama → kunci berbeda, dua order | `submissionAudit.test.jsx` "two SEPARATE intents" (2 kunci, 2 order, badan identik) |
| 3 | percobaan ulang niat sama → kunci sama | `submissionController.test.jsx` (`retry()` setelah 503 SERVICE_PAUSED) |
| 4 | payload berubah, kunci lama ditolak | `submissionModel.test.js` (`NEW_INTENT_NEEDS_NEW_KEY`, `RETRY_MUST_REUSE_ATTEMPT`), servis: 409 `IDEMPOTENCY_KEY_REUSED`, `submissionAudit.test.jsx` |
| 5 | klik ganda diblokir | `submissionController.test.jsx` (`IN_FLIGHT`) |
| 6 | tidak ada POST bersamaan untuk satu niat | `submissionAudit.test.jsx`: submit, retry, recover, submit, submit(payload lain) dalam satu tick → **1 POST, 1 kunci, 1 order** |
| 7 | tidak ada penggantian kunci saat tidak pasti | `submissionController.test.jsx`, `submissionRecovery.test.jsx` (`newKey` dipanggil sekali) |
| 8 | GET pemulihan tidak membuat kunci | `submissionRecovery.test.jsx` (spy) dan aturan arsitektur (`recover()` tanpa `newKey`) |
| 9 | siklus percobaan ditolak aman | model: `retry` hanya NOT_SENT/UNAVAILABLE_NOW/AUTH_REQUIRED; penolakan tersimpan memberi jawaban sama bila kunci dikirim lagi |
| 10 | order diterima lalu order baru yang disengaja | `dismiss` lalu `submit` = niat baru |
Identitas niat **tidak** disimpulkan dari kesamaan payload di mana pun (aturan arsitektur dan tes).

### 20.4 Matriks kehilangan kunci (SUB-04 / SUB-12; `submissionAudit.test.jsx`)
| Peristiwa | Yang bertahan | Yang hilang | Order ganda dapat terjadi? | Pemulihan? | UI menjelaskan? |
|---|---|---|---|---|---|
| **Muat ulang** | tanda terima dan order di server | percobaan dan **kunci** (memori) | **YA**: kirim ulang = kunci baru = order kedua (teruji: 2 order) | **tidak** (`NO_ATTEMPT`, tanpa GET) | hanya varian "tidak dapat diperiksa" yang belum terpasang ke rute |
| **Logout** | order di server | percobaan (dibuang, dihitung `lostOnSessionChange`) | ya, bila kirim ulang di sesi baru | tidak | idem |
| **Login ulang** | — | semuanya (sesi baru kosong) | ya (teruji) | tidak, gagal tertutup | idem |
| **Sesi berakhir** (`endSession`) | order di server | percobaan (generasi berubah) | ya | tidak | idem |
| **Ganti akun, lalu kembali** | percobaan **dan kunci** | — | tidak | **ya** | — |
| **Ganti run, lalu kembali** | percobaan dan kunci | tampilan selama di run lain (SUB-19) | tidak bila kembali | ya bila kembali | tidak ada daftar percobaan tak pasti di tempat lain |
| **Run diganti permanen** (run lama berakhir) | percobaan (dipertahankan) | jalur ke sana: tidak ada layar run baru yang mencapainya | ya | tidak dari run baru; order terlihat di Daftar order run lama | tidak |
| **Navigasi/unmount** | semuanya (hanya mendengarkan berhenti) | — | tidak | ya | — |
| **Jawaban POST terlambat** setelah sesi berubah | — | jawaban dibuang, tidak pernah tampil di sesi lain | order ada di server | tidak | — |
Jawaban pertanyaan Task D: yang bertahan hanyalah percobaan dalam memori satu tab dalam satu sesi; yang lain hilang; order baru dapat dibuat keliru (teruji); pemulihan hanya dalam cakupan yang bertahan; jawaban basi tidak muncul di sesi lain (teruji); **kehilangan kunci membuka jalan ke order ganda**, maka SUB-04 dan SUB-12 adalah penghalang aktivasi.

### 20.5 Opsi desain produksi (tidak diimplementasikan)
Bukti yang dipakai (terverifikasi di OpenAPI dan kode): `GET /requests/{key}` butuh kunci; `Order` **tidak** memuat kunci klien (`client_order_key` hanya di basis data); tidak ada endpoint daftar tanda terima; `GET /orders` hanya menyaring `status`, `accountId`, `paperRunId`; pencocokan harga/jumlah/waktu bukan bukti; retensi tanda terima tidak ditetapkan (SUB-02); generasi auth mulai dari awal setelah muat ulang sehingga tidak dapat menjadi pengikat percobaan yang disimpan.
| Kriteria | **Opsi A**: persistensi terikat sesi (mis. `sessionStorage` per tab; simpan kunci, request, id pengguna/akun/run, tanpa token; validasi saat pulih) | **Opsi B**: pemulihan dibantu server |
|---|---|---|
| Apa | Kunci dan permintaan bertahan melewati muat ulang; saat pulih divalidasi terhadap id pengguna (dari profil), akun, run; dibuang bila tidak cocok | Server menyediakan korelasi tanpa kunci di klien: (1) daftar tanda terima PLACE_ORDER pengguna, atau (2) `clientOrderKey` pada `Order`/filter `GET /orders`, atau (3) penjaga duplikat sisi server |
| Keamanan | Kunci bukan kredensial (tanda terima hanya terbaca pemiliknya); XSS dapat membaca penyimpanan, tetapi juga dapat memesan; harus tidak menyimpan token | Terbaik: otoritas di server, tanpa state klien tambahan |
| Privasi | Maksud dagang (instrumen, sisi, jumlah, harga) di penyimpanan peramban; risiko komputer bersama bila tidak dibersihkan | Tidak ada data tambahan di klien |
| Risiko order ganda | Turun untuk muat ulang dan tab yang sama; **tidak** menutup tab lain, penyimpanan terhapus, perangkat lain, atau logout yang membersihkannya | Daftar/filter hanya memberi **visibilitas** (pengguna menilai); tanpa kunci klien tidak ada bukti kecocokan; hanya (3) benar-benar mencegah, dan itu aturan bisnis baru |
| Ketergantungan backend | Tidak ada, tetapi bergantung pada retensi (SUB-02): tanda terima kedaluwarsa = 404 selamanya | **Ada, belum ada di kontrak** (endpoint/field baru) |
| Retensi tanda terima | Tidak diketahui; UI tetap "belum pasti" | Harus ditetapkan oleh kontrak baru |
| Logout | Perlu keputusan: bersihkan (privasi, tetapi SUB-12 tetap ada) atau pertahankan untuk pengguna yang sama (risiko perangkat bersama); sedikitnya peringatan saat ada percobaan tak pasti | Tidak relevan (server) |
| Muat ulang | Bertahan | Bertahan (server) |
| Pengikatan akun/run | Disimpan dan divalidasi; run yang diganti tetap tak terjangkau (SUB-19) | Dari server |
| Kompleksitas | Sedang: modul persistensi berversi, validasi pulih, kunci lintas tab (pola kunci/BroadcastChannel sudah ada untuk refresh), pembersihan, kebijakan auth/logout | Rendah di FE, tinggi di backend; waktu tunggu tim lain |
**Rekomendasi:** tidak ada opsi yang dapat diselesaikan penuh dengan kontrak saat ini tanpa keputusan pemilik. **Opsi A** adalah satu-satunya yang dapat dibangun di FE dan paling mengurangi risiko nyata (muat ulang), tetapi butuh persetujuan melonggarkan kebijakan "tanpa penyimpanan", jawaban SUB-02, dan keputusan logout/lintas-tab. **Opsi B** lebih aman secara prinsip (otoritas server) tetapi tidak didukung kontrak (tidak ada endpoint, `Order` tanpa kunci) sehingga tidak dapat dikerjakan sekarang; ajukan sebagai permintaan backend (minimal `clientOrderKey` di `Order`/filter, atau daftar tanda terima). Jalur yang disarankan: A (dengan peringatan saat logout) sebagai syarat aktivasi + permintaan B ke backend. **SUB-04 dan SUB-12 tetap OPEN. Tidak ada klaim kesiapan produksi.**

### 20.6 Validasi mesin status
Tujuh status; transisi sah/tidak sah, retry, dismiss, kelayakan pemulihan, penekanan duplikat, kedaluwarsa auth, perubahan konteks, jawaban terlambat, tanda terima basi, dan pemulihan gagal teruji di `submissionModel.test.js` (91), `submissionController.test.jsx` (27), `submissionRecovery.test.jsx` (32), `submissionAudit.test.jsx` (13). Tegas: kegagalan autentikasi saat pemulihan tetap OUTCOME_UNCERTAIN (`RECOVERY_AUTH_REQUIRED`), 404 tanda terima tetap tidak pasti, ACCEPTED tidak pernah "tereksekusi" (`executed:false`). Mutasi sengaja 14c (5) tetap tertangkap.

### 20.7 SUB-11: kecukupan pengikatan `authGeneration:accountId:runId`
Cukup untuk lingkup memori: percobaan berbeda tetap terpisah (A dan B terbukti), tidak ada kebocoran lintas akun (jawaban terlambat mendarat di konteksnya), dapat dipulihkan setelah navigasi workspace (A→B→A, run lain→kembali, dengan store workspace nyata), dan jawaban basi ditolak (generasi auth berubah → dibuang). Menambah generasi workspace **tidak** dilakukan: ia naik pada setiap pergantian akun sehingga percobaan A tidak terjangkau saat kembali. Celah yang tersisa bukan soal pengikatan: percobaan di run yang digantikan permanen tidak terjangkau dari layar run baru dan tidak ada daftar percobaan tak pasti (SUB-19). Adaptor ke store nyata dipindah ke SUB-14.

### 20.8 Presentasi hasil
`SubmissionResultPanel` diaudit: tidak menciptakan biaya atau dana ditahan (hanya dari jawaban server, label "menurut server"), null tidak ditampilkan sebagai nol (baris disembunyikan), memakai `MoneyText`/`StatusBadge`/`Timestamp`, tidak menyiratkan eksekusi atau settlement, tidak menyebut tanda terima yang hilang sebagai bukti gagal, jumlah dalam lembar (tanpa pembagian lot). Aksi (Periksa status, Lihat detail order, Kembali, Buka Daftar order, Coba lagi) hanya memanggil callback; tidak ada rute pelanggan.

### 20.9 Aksesibilitas
**jsdom:** satu `h1` di halaman, satu `h2` per panel yang menamai seksi, satu live region atomik, nama tombol, deskripsi tombol periksa, `aria-busy`, tidak hanya warna (judul + kata + lencana berlabel), baris dapat membungkus.
**Chromium nyata (pratinjau dev, kode final):** fokus awal pada "Kembali ke DEMO-A"; **Tab** → "Periksa status" (cincin fokus terlihat: `box-shadow` 3 px teal, `:focus-visible`; dideskripsikan oleh peringatan); **Enter** → status RECOVERING: elemen tombol sama dan **tetap fokus** (`aria-disabled=true`, `aria-busy=true`, bukan `disabled`), seksi `aria-busy`, live region berubah menjadi "Sedang memeriksa ke server. Tidak ada order baru yang dikirim."; **Enter** kedua diabaikan; **Shift+Tab** kembali ke "Kembali" (diuji pada versi beranimasi sebelum timer dibuang; Tab/Enter/fokus/cincin diuji ulang pada kode final). Panel tinggi di 320 px: tombol terakhir yang difokuskan berada di dalam viewport (top 560, bottom 604 dari 640). Escape tidak melakukan apa pun karena panel bukan dialog.
**REAL SCREEN READER — NOT TESTED.** Tidak ada klaim kepatuhan WCAG penuh. Panel belum di dalam dialog: fokus awal, perangkap fokus, dan pemulihan fokus adalah pekerjaan saat panel dihosting (SUB-17).

### 20.10 Responsif dan FigCraft
Chromium, mode mock, 1440/1280/768/390/320 × varian hasil: tanpa overflow dokumen, 0 teks terpotong, tidak ada `dd` melewati panel, tombol ≥ 44 px, satu `h1`; lebar panel 416 px (≥768), 303 px (390), 218–233 px (320) dan menggulir di dalam bila lebih tinggi dari layar. FigCraft s19/s37/s38 (dibaca di 14c, dibandingkan ulang): MATCH untuk susunan baris dan tombol; ACCEPTABLE ADAPTATION untuk judul ("Order diterima untuk diproses."), jumlah dalam lembar, "Biaya (menurut server)" yang disembunyikan bila null; DEFERRED untuk stepper empat langkah, "diperbarui otomatis", dan waktu "Dikirim"; tidak ada REGRESSION. Tidak ada klaim setara piksel.

### 20.11 Isolasi produksi (bukti sumber dan bundel dipisah)
Sumber: `submission.architecture.test.js` (16 tes) tidak berubah dan lulus: tidak ada berkas aplikasi mengimpor servis kirim/pemulihan, pengendali, atau konteks; panel hanya diimpor pratinjau, pratinjau hanya oleh rute di balik `DEV && mock`; `readTransport.js` tetap GET-saja; dialog Review tetap `disabled`; aturan timer Batch 6 utuh. Bundel `VITE_API_MODE=real`: tidak memuat token kirim/pemulihan/pratinjau/panel/kalimat hasil/angka ilustratif; satu rujukan `localStorage` adalah penanda sign-out Batch 8 (`bions:auth:signout-pending`), bukan baru. Ini bukti **tidak terjangkau sekarang**, bukan klaim bahwa mutasi mustahil ditambahkan kelak.

### 20.12 Penghalang aktivasi produksi (harus dituntaskan sebelum Review/Kirim pelanggan)
1. **TKT-01/TKT-02**: keputusan produk/kontrak (aturan harga pra-validasi; Review tanpa perkiraan, dengan server sebagai pemutus) dan membuka Review.
2. **SUB-04/SUB-12**: kehilangan kunci membuka order ganda (teruji); butuh keputusan Opsi A/B (§20.5).
3. **SUB-02**: retensi tanda terima tidak ditetapkan.
4. **SUB-14**: tidak ada transport tulis produksi; getter harus di berkas yang boleh mengimpor `authServices.js` (aturan `authArchitecture`), plus adaptor store (konteks) dan kebijakan 401 pada POST (pengguna menekan ulang).
5. **SUB-03/SUB-18**: 404 ambigu dan skema `response` tanpa kontrak.
6. **TKT-17/TKT-19**: pemetaan CLOSED/HALTED dan batas jumlah belum kontrak publik.
7. **Integrasi backend nyata belum diuji** (hanya mock yang mengikuti OpenAPI; backend NOT EXECUTED).
8. **Dialog dan aksesibilitas nyata** untuk panel hasil (SUB-17); pembaca layar NOT TESTED.
9. **F-17/F-25/F-26** tetap OPEN (stabilitas test).
Penilaian kesiapan: fondasi terisolasi lengkap dan teruji; **belum siap aktivasi produksi**.

### 20.13 Hasil
Baseline aktual 168 file / 4.925 test. Akhir: 170 file / 4.962 test; tiga run penuh akhir lulus (57,0/54,7/54,8 dtk); ESLint bersih; build produksi bersih. **Catatan jujur:** pada iterasi tengah, tiga run penuh berturut-turut gagal pada satu tes arsitektur (`hooks/architecture.test.js`, timer di pratinjau); tes terarah yang saya jalankan sebelumnya tidak mencakup berkas itu dan hanya suite penuh yang menangkapnya. Diperbaiki dengan menghapus timer, bukan melonggarkan aturan. F-17/F-25/F-26 tidak muncul di run mana pun, tetapi **tetap OPEN** (tidak ditutup dari run yang lulus); tidak ada timeout dinaikkan.

## 21. 14e: Review dan Kirim aktif
**Status: READY FOR REVIEW** | **Tanggal:** 2026-12-17

### 21.1 Alur
1. Pelanggan mengisi harga dan lot. Tiket memeriksa bentuk isian dan kelipatan harga (`ticketModel.js`, `utils/priceSteps.js`).
2. "Tinjau order" memanggil `GET /orders/estimate` untuk order itu persis. Server menjalankan pemeriksaan yang sama dengan `POST /orders`. Penolakan tampil di dialog dan di kolomnya sampai nilainya diubah (`estimateModel.js`).
3. "Kirim order" aktif hanya bila perkiraan ada, dan mengirim permintaan yang ditinjau. Mengubah isian mengakhiri peninjauan.
4. Hasil tampil di dialog. Order yang diterima memuat ulang kas dan posisi.

### 21.2 Berkas
| Berkas | Tugas |
|---|---|
| `features/ticket/useOrderSubmission.js` | satu pengendali untuk seluruh aplikasi, dibaca sebagai state React |
| `services/orderTransport.js` | satu-satunya jalan ke `POST /orders` |
| `services/unresolvedOrderStore.js` | catatan order tanpa jawaban (`sessionStorage`) |
| `features/ticket/OrderDialogs.jsx`, `ModalFrame.jsx` | dialog Review dan hasil |
| `mocks/orderPlacement.js` | order di mode mock dan situs demo |

### 21.3 Order tanpa jawaban
- Catatan (kunci, isi order, simbol, id pengguna) ditulis sebelum order dikirim dan dihapus setelah hasilnya pasti. Tidak ada token di dalamnya.
- Selama hasilnya belum pasti, tiket akun dan run itu tidak dapat mengirim order lain. Langkah pertama adalah "Periksa status".
- Bila server belum punya hasil untuk kunci itu, "Kirim ulang order ini" memakai kunci yang sama. Server membuat paling banyak satu order per kunci dan tidak menghapus catatannya.
- Bila kirim ulang dijawab 401 atau 503, hasilnya tetap belum pasti: jawaban itu hanya tentang kiriman kedua.
- "Lepaskan catatan" muncul setelah satu pemeriksaan. Itu keputusan pelanggan setelah melihat Daftar order.
- **Tidak tercakup:** tab yang ditutup, tab lain, dan perangkat lain. Di sana Daftar order adalah tempat memeriksa.

### 21.4 Bukti
- Tes: `orderSend.integration.test.jsx` (alur penuh), `unresolvedOrderStore.test.js`, `estimateModel.test.js`, `priceSteps.test.js`, `orderPlacement.test.js`; backend `orderEstimate.test.js` dan `trading.test.js`.
- Chrome terhadap backend lokal dan Oracle (2026-12-17): beli, jual, order terisi, penolakan batas harga dan nilai maksimum, jawaban hilang lalu halaman dimuat ulang (satu order), dan kirim ulang dengan kunci yang sama.
- Pembaca layar nyata: NOT TESTED.

### 21.5 Belum ada
Pembatalan order (Batch 15), tombol −/+ (TKT-16), stepper hasil FigCraft (SUB-17).
