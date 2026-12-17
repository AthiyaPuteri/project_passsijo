# Batch 15 — Pembatalan Order & Run Paper Baru (Order Cancellation & Paper Run Reset)

**Status keseluruhan Batch 15: IN PROGRESS.** 15a **APPROVED** (audit kontrak dan rancangan arsitektur) · 15b **APPROVED FOR ISOLATED MOCK SCOPE** (pembatalan order; bagian 20–35) · 15c **APPROVED FOR ISOLATED MOCK SCOPE** (run paper baru; bagian 36–50) · 15d **READY FOR REVIEW** (hardening akhir; bagian 51–68). Batch 15 belum disetujui.
**Tanggal:** 2026-12-17 | **Lokasi FE:** `project_passsijo\frontend` (dipindah dari `FE-BIONS`) | **Acuan:** `backend/docs/openapi.yaml` (read-only), kode backend `modules/trading` (`cancelOrder`), `modules/accounts` (`resetRun`, `runContext`, `countResetBlockers`), `modules/requests`, `modules/ledger` (`archiveRun`) (read-only), FE guide §10.4, §12.4, §13.4, §14.3–14.4, FigCraft s39/s40/s42, `batch-11-orders.md`, `batch-13-order-ticket.md`, `batch-14-order-submission.md`.

**Batch 15a adalah AUDIT DAN ARSITEKTUR SAJA** (bagian 1–19; disetujui). Batch 15b menambah kode terisolasi di bagian 20–35. Tidak ada mutasi pembatalan, tidak ada mutasi run, tidak ada dialog konfirmasi pelanggan, tidak ada layar hasil, tidak ada handler runtime, tidak ada endpoint spekulatif. Tidak ada berkas kode ditambahkan atau diubah. Tombol "Batalkan sisa" dan "Mulai run baru" tetap nonaktif seperti sebelumnya.

Penanda bukti: **[OpenAPI]** = kontrak publik; **[kode]** = implementasi backend yang dibaca (bukan kontrak stabil); **[FE]** = kode frontend; **[FigCraft]** = gambar layar (bukan bukti dukungan backend).

---

## 1. Verifikasi sumber dan workspace

- Frontend `...\project_passsijo\frontend`; backend `...\project_passsijo` (read-only kecuali `frontend\**`). Baseline terverifikasi di lokasi baru: ESLint bersih, **170 file / 4.962 test lulus**, build produksi `VITE_API_MODE=real` berhasil (sama dengan 14d; tidak ada selisih).
- Dokumen yang diminta tetapi **tidak ditemukan** di workspace (dicari di `project_passsijo` dan induknya): `BIONS-Frontend-Batch-Plan.md`, `Implementation_Guide_Frontend.md`. Penjadwalan batch 15b–15d di sini mengikuti brief 15a, bukan batch plan. Yang ada dan dibaca: `BIONS-Frontend-Developer-Guide.md`, `batches/README.md`, batch 11/13/14, `findings-audit.md`, `backend-dependencies.md`.
- Rujukan nama lama `FE-BIONS` di empat dokumen hanya nama produk/workspace lama, bukan path rusak; tidak diubah.
- Modul FE yang relevan (dibaca): `features/orders/*` (`orderStatus`, `orderPolling`, `useOrderDetail`, `OrderHeaderCard`, `OrderDetailPage`), `utils/orderContract.js`, `services/orderApi.js`, `orderSubmissionApi.js`, `orderRecoveryApi.js`, `features/ticket/submission*`, `utils/idempotencyKey.js`, `stores/useWorkspaceStore.js`, `hooks/syncWorkspaceAccounts.js`, `hooks/useReadResource.js`, `features/portfolio/RunCard.jsx`.
- Fakta FE penting yang ditemukan:
  - `OrderHeaderCard.jsx` menggambar "Batalkan sisa N" dengan `disabled` dan catatan "Pembatalan order belum tersedia." `canCancel = status.open && remaining > 0` sudah memakai definisi OPEN yang sama dengan backend.
  - `RunCard.jsx` menggambar "Mulai run baru" lewat `DeferredAction` ("Memulai run baru belum tersedia.").
  - **Tidak ada** handler MSW untuk `POST /orders/{id}/cancel` maupun `POST /accounts/{id}/runs`; `src/test/submissionMock.js` hanya melayani `POST /orders`, `GET /requests/:key`, `GET /orders/:id` (nama operasi `CANCEL_ORDER`/`RESET_RUN` hanya dikenali sebagai nilai `operation` yang sah).
  - `orders.architecture.test.js` dan `submission.architecture.test.js` **sengaja melarang** `/cancel` dan POST pada API order/submission. Batch 15b harus menambah modul terisolasi baru dengan aturan arsitektur sendiri, **bukan** melonggarkan aturan itu.
  - `orderRecoveryApi.getReceipt` mengunci `operation=PLACE_ORDER` (dan menolak receipt operasi lain). Untuk `CANCEL_ORDER`/`RESET_RUN` perlu parameter operasi atau pembaca terpisah (keputusan 15b/15c).
  - Tidak ada cache bersama dan tidak ada bus invalidasi: tiap hook `useReadResource` hanya punya `refresh()`; layar yang dibuka kembali membaca ulang. `useWorkspaceStore` hanya menyimpan PILIHAN akun/run (tidak ada data bisnis).

---

## 2. Kontrak pembatalan order (Task B)

`POST /api/v1/orders/{orderId}/cancel` — "Cancel the open part of an order" **[OpenAPI]**.

| Kebutuhan | Bukti OpenAPI | Bukti backend | Status |
|---|---|---|---|
| Metode | POST | `router.post('/orders/:orderId/cancel')` | **SUPPORTED** |
| Path | `/api/v1/orders/{orderId}/cancel` | sama | **SUPPORTED** |
| Parameter wajib | `orderId` (path, integer ≥ 1); header `Idempotency-Key` (UUID) wajib | `requireIdempotencyKey()`; `orderParams` | **SUPPORTED** |
| Autentikasi | `security: bearerAuth` global; respons 401 **tidak** didaftar pada operasi ini | `authenticate` | **PARTIALLY SUPPORTED** (401 tak terdokumentasi di operasi) |
| Otorisasi / kepemilikan order | 404 `ORDER_NOT_FOUND` (GET order: "also for orders of other users") | `findOrderForUser({orderId, userId})` | **SUPPORTED** (perilaku cancel untuk order orang lain = 404, dari kode) |
| Kepemilikan akun | tidak ada parameter akun | dikunci lewat `lockRunContext(userId, order.accountId, order.paperRunId)` | **PARTIALLY SUPPORTED** (implisit lewat order) |
| Asosiasi Paper Run | tidak ada parameter run | run diambil dari order; **status run tidak diperiksa** (cancel tanpa `lockActiveRun`) | **PARTIALLY SUPPORTED** (kode) |
| Idempotency | kunci wajib; `operation=CANCEL_ORDER` ada di enum `GET /requests` | `idempotency.run({operation:'CANCEL_ORDER'})`; sidik memuat `orderId` dan `expectedVersion` | **SUPPORTED** |
| Badan permintaan | opsional; `{expectedVersion: integer ≥ 0}`, `additionalProperties:false` | `cancelBody` zod `.strict()` | **SUPPORTED** (perilaku TANPA badan sama sekali tidak terverifikasi; FE akan selalu mengirim JSON, lihat CAN-10) |
| Respons sukses | 200 = `Order` ("Canceled") | mengembalikan order terbaru (status `CANCELED`) | **SUPPORTED** |
| Respons galat | hanya 404 dan 409 didaftar; 400/401/503 tidak | 409 `ORDER_NOT_CANCELABLE`, `VERSION_CONFLICT`, sementara `ORDER_STATUS_UNCERTAIN` (tidak disimpan) | **PARTIALLY SUPPORTED** (CAN-02) |
| Status yang didukung | "A finished order gives 409 ORDER_NOT_CANCELABLE" — **tanpa daftar status** | `OPEN_ORDER_STATES` = QUEUED, PENDING_ACK, WORKING, PARTIALLY_FILLED; `FINAL_ORDER_STATES` = FILLED, CANCELED, REJECTED, EXPIRED; UNKNOWN → 409 sementara | **PARTIALLY SUPPORTED** (daftar dari kode; = ORD-19; CAN-01) |
| Waktu pembatalan | "Allowed even while ORDER_SUBMISSION is paused" | tidak ada pembatasan jam perdagangan; QUEUED boleh dibatalkan; diizinkan walau akun dibatasi | **SUPPORTED** (diizinkan kapan pun order terbuka; tanpa jendela waktu) |
| Finalitas | "Releases the order's reservation at once" | hanya sisa terbuka yang dilepas; isian (fill) tidak dibalik; tidak ada endpoint batalkan-pembatalan | **SUPPORTED** (tidak dapat diurungkan) |
| Pembedaan requested / accepted / confirmed | tidak ada status "pending cancel" di enum; ada `cancelRequestedAt` pada `Order` | `CANCEL_REQUESTED` dan `CANCEL_CONFIRMED` ditulis dalam satu transaksi yang sama | **UNSUPPORTED sebagai tiga keadaan terpisah** (lihat §3) |

Catatan: tombol "Batalkan" di FigCraft **bukan** bukti dukungan; dukungan ini berasal dari OpenAPI + kode di atas.

---

## 3. Kelayakan pembatalan (Task C)

| Status order | Boleh dibatalkan? | Hasil server | Tindakan UI yang dirancang |
|---|---|---|---|
| QUEUED | Ya [kode] | 200, order `CANCELED` | tawarkan |
| PENDING_ACK | Ya [OpenAPI+kode]: server ACK dulu (versi +1) lalu batal | 200 | tawarkan |
| WORKING | Ya [kode] | 200 | tawarkan |
| PARTIALLY_FILLED | Ya, **hanya sisa terbuka**; isian tetap berlaku [kode] | 200 | tawarkan, dengan kalimat "yang sudah terisi tidak ikut dibatalkan" |
| FILLED | Tidak | 409 `ORDER_NOT_CANCELABLE` (disimpan) + event `CANCEL_REJECTED` (`ALREADY_FILLED`) [kode] | jangan tawarkan |
| CANCELED | Tidak | 409 `ORDER_NOT_CANCELABLE` (kunci baru); kunci SAMA = replay 200 | jangan tawarkan |
| REJECTED / EXPIRED | Tidak | 409 `ORDER_NOT_CANCELABLE` + `CANCEL_REJECTED` (`ALREADY_FINAL`) | jangan tawarkan |
| UNKNOWN | **Belum** | 409 `ORDER_STATUS_UNCERTAIN` (sementara, tidak disimpan) [kode; nama kode juga disebut di deskripsi `Idempotency-Key` OpenAPI] | jangan tawarkan; "Hasil order belum pasti" |
| Status di luar enum | Tidak diketahui | tidak ada | jangan tawarkan |

Aturan yang **tidak** boleh diasumsikan (dan terbukti salah atau tak terbukti):
- Tidak semua order "pending" dapat dibatalkan: UNKNOWN tidak dapat.
- Pembatalan tidak membalik isian yang sudah terjadi (hanya sisa dilepas).
- "Dana langsung kembali ke daya beli" hanya didukung sampai: OpenAPI berkata reservasi dilepas "at once"; **jumlah** yang dilepas tidak ada di kontrak (CAN-05) dan daya beli harus dibaca ulang dari `GET /cash`.
- Permintaan batal tidak menjamin status akhir `CANCELED`: bisa 409 (sudah final, versi berubah).
- Kontrak **tidak** membedakan "dibatalkan diminta" / "diterima" / "terkonfirmasi" sebagai keadaan terpisah. Jawaban 200 sudah membawa order `CANCELED`. Konsekuensi FE: hanya dua hasil pasti (CANCELED terkonfirmasi, ditolak dengan alasan), selebihnya tidak pasti. FE **tidak** boleh menampilkan "pembatalan diminta" sebagai hasil antara yang dibuat sendiri (CAN-04).
- Ejaan kontrak adalah `CANCELED` (satu L); brief memakai "CANCELLED". FE memakai ejaan kontrak.

---

## 4. Idempotency pembatalan (Task D)

- Kunci **wajib**, UUID, satu per **niat** (sama dengan aturan 14c). Lingkup server `(user, operasi, kunci)`; kunci yang pernah dipakai untuk operasi lain → 409 `IDEMPOTENCY_KEY_REUSED` (teks OpenAPI `Idempotency-Key`). **Kunci kirim-order tidak boleh dipakai untuk batal**; niat batal hidup di pengendali batal tersendiri, bukan di `submissionController`.
- Sidik permintaan memuat `orderId` dan `expectedVersion` [kode]. Maka `expectedVersion` harus **dibekukan saat konfirmasi** dan tidak boleh berubah selama niat itu hidup.

| Skenario | Perilaku server | Aturan FE |
|---|---|---|
| Klik ganda | server: kunci sama → balasan pertama / `REQUEST_IN_PROGRESS` | satu penerbangan (single-flight) di pengendali; klik kedua diabaikan tanpa kunci baru |
| Replay kunci sama, permintaan sama | balasan tersimpan + `Idempotency-Replayed: true` (200 atau 409 tersimpan) | boleh hanya atas aksi eksplisit pengguna dan hanya pada kategori "belum terkirim / sementara" (aturan RETRYABLE 14c) |
| Kunci sama, `expectedVersion` berbeda | 409 `IDEMPOTENCY_KEY_REUSED` | tidak pernah terjadi: niat membekukan versi |
| Kunci baru (niat baru) setelah tidak pasti | order masih terbuka → membatalkan (efek sekali); sudah batal → 409 `ORDER_NOT_CANCELABLE` | tidak otomatis; hanya setelah pemulihan/penyegaran dan konfirmasi ulang pengguna. Berbeda dari kirim-order, bahaya ganda **tidak ada** karena pembatalan idempoten menurut keadaan; kerugiannya hanya catatan `CANCEL_REJECTED` |
| Batal setelah selesai | 409 `ORDER_NOT_CANCELABLE` tersimpan + event `CANCEL_REJECTED` | tombol tidak ditawarkan untuk status final |
| Batal saat eksekusi | baris order dikunci; fill menang → `FILLED` (409) atau versi naik → 409 `VERSION_CONFLICT` | muat ulang order, tampilkan fakta terbaru; tidak mengurangi saham/dana secara lokal |
| Timeout setelah permintaan | tidak diketahui | → OUTCOME_UNCERTAIN; pemulihan `GET /requests/{key}?operation=CANCEL_ORDER` (eksplisit) |
| Respons hilang | idem | idem |
| Order sudah dibatalkan | 409 `ORDER_NOT_CANCELABLE` ("already CANCELED") | tampilkan status terkini; jangan klaim "dibatalkan oleh permintaan ini" (bisa dari tab/perangkat lain) |

**Dualitas `VERSION_CONFLICT` [kode] (CAN-03):** kode yang sama keluar sebagai 409 **tersimpan** (versi yang dikirim ≠ versi terkunci; balasan yang sama diputar ulang selamanya untuk kunci itu) dan sebagai 409 **sementara tidak tersimpan** (balapan dengan worker; kunci yang sama boleh dikirim lagi). FE tidak dapat membedakannya dari kode. Aturan aman yang menutup keduanya: setelah `VERSION_CONFLICT`, **muat ulang order, tampilkan keadaannya, dan minta konfirmasi baru dengan niat dan kunci baru**; tidak ada pengulangan otomatis dan tidak ada kirim ulang kunci lama.

Tidak ada percobaan ulang otomatis untuk permintaan yang hasilnya tidak pasti.

---

## 5. Mesin status pembatalan (Task E)

Nama status yang diusulkan; ini **rancangan FE, bukan semantik kontrak**. Mengikuti pola 14c (`RECOVERING` dipakai sebagai pengganti calon `CHECKING_STATUS` agar sama dengan model kirim-order). `CONFIRMING` adalah keadaan UI (dialog terbuka) tanpa niat dan tanpa kunci; kunci baru dibuat hanya saat konfirmasi ditekan.

Status: `IDLE`, `CONFIRMING`, `CANCELLING`, `CANCELED`, `REJECTED`, `AUTH_REQUIRED`, `OUTCOME_UNCERTAIN`, `RECOVERING`.

| # | Event | Prasyarat | Status berikut | Data wajib | Perilaku UI | Kebijakan retry | Pemulihan |
|---|---|---|---|---|---|---|---|
| 1 | OPEN_DIALOG | status order `open`, sisa > 0, konteks terikat | CONFIRMING | order yang tampil: `orderId`, `version`, `status`, `quantity`, `filledQuantity` | dialog konfirmasi: sudah terisi, sisa, "tidak bisa diurungkan"; **tanpa angka dana dilepas** (CAN-05) | — | — |
| 2 | CLOSE_DIALOG | CONFIRMING | IDLE | — | tutup; tidak ada permintaan | — | — |
| 3 | CONFIRM | CONFIRMING, tidak ada niat hidup, konteks masih sama | CANCELLING | niat baru: kunci baru, `orderId`, `expectedVersion` dibekukan, konteks | tombol sibuk (`aria-busy`), fokus tetap | tidak ada | — |
| 4 | SUCCEEDED | 200, `Order` valid, `orderId` sama, **`status === 'CANCELED'`** | CANCELED | order jawaban (disimpan sebagai fakta server) | "Sisa N dibatalkan. M yang sudah terisi tetap berlaku" dihitung dari order jawaban; status tetap "Dibatalkan" (kebijakan 11b) | — | muat ulang order, kas, posisi, daftar order |
| 5 | SUCCEEDED_BAD | 200 tetapi badan bukan order yang sama / status ≠ CANCELED / tak terbaca | OUTCOME_UNCERTAIN | alasan `INVALID_RESPONSE` | "Kami belum bisa memastikan hasilnya." | tidak ada | pemulihan eksplisit |
| 6 | FAILED_DEFINITIVE | 409 `ORDER_NOT_CANCELABLE` / `VERSION_CONFLICT`; 404 `ORDER_NOT_FOUND`; 400 | REJECTED | kategori (ALREADY_FINAL, STALE_VERSION, NOT_FOUND, INVALID) + `details.status` bila ada | pesan aman; tawarkan "Muat ulang order"; tidak klaim dana/isian berubah | tidak otomatis; `VERSION_CONFLICT` → niat BARU hanya setelah muat ulang dan konfirmasi ulang | muat ulang order (read) |
| 7 | FAILED_TEMPORARY | 409 `ORDER_STATUS_UNCERTAIN`; 409 `REQUEST_IN_PROGRESS`; 503 `DATABASE_BUSY`/`SERVICE_UNAVAILABLE` | REJECTED (kategori UNAVAILABLE_NOW) untuk `ORDER_STATUS_UNCERTAIN`/503; OUTCOME_UNCERTAIN untuk `REQUEST_IN_PROGRESS` | `Retry-After` bila ada | "Coba lagi sebentar lagi"; hormati `Retry-After` | kunci SAMA, hanya atas aksi pengguna (`retry()`); `REQUEST_IN_PROGRESS` → pemeriksaan, bukan POST | pemeriksaan status |
| 8 | AUTH_FAILED | 401 sebelum handler | AUTH_REQUIRED | — | "Masuk lagi"; tidak klaim pembatalan terjadi/tidak | `retry()` dengan kunci sama setelah masuk (kebijakan POST 401 = SUB-14, belum diputuskan) | — |
| 9 | NETWORK/TIMEOUT/5xx/503 `OUTCOME_UNCONFIRMED` | CANCELLING | OUTCOME_UNCERTAIN | kunci dipertahankan | "Kami sedang memastikan hasil permintaan ini. Jangan anggap sudah dibatalkan atau belum." | **tidak ada** POST otomatis | RECOVER |
| 10 | RECOVER | OUTCOME_UNCERTAIN, pengguna menekan "Periksa status", konteks sama | RECOVERING | kunci niat | tombol `aria-disabled`+`aria-busy` (pola 14d); satu penerbangan | hanya GET | — |
| 11 | RECOVERED_CANCELED | receipt `COMPLETED` dengan order `CANCELED` dan `orderId` cocok, **atau** GET order `CANCELED` | CANCELED (atribusi "menurut server") | order terbaca | seperti #4 tetapi tanpa klaim "oleh permintaan ini" bila hanya dari GET order | — | muat ulang |
| 12 | RECOVERED_REJECTED | receipt `REJECTED` (409 tersimpan) | REJECTED | `response.error.code` | seperti #6 | — | muat ulang |
| 13 | RECOVERY_FAILED | receipt 404; GET order tetap terbuka; jaringan; auth | OUTCOME_UNCERTAIN (alasan: `RECEIPT_NOT_FOUND`, `STILL_OPEN`, …) | jumlah pemeriksaan | "Belum bisa dipastikan"; **tidak** menyimpulkan gagal | tidak ada | periksa lagi (eksplisit) |
| 14 | DISMISS | CANCELED/REJECTED/OUTCOME_UNCERTAIN yang tak sedang berjalan | IDLE | — | tutup | — | percobaan tak pasti yang ditutup dihitung `lostOnSessionChange`-setara bila kunci hilang |
| 15 | CONTEXT_CHANGE | autentikasi berubah | semua percobaan dibuang, tak pasti dihitung | — | jawaban terlambat dibuang | — | SUB-04/12-setara (lihat §10) |

Aturan yang dikunci:
- Pembatalan tidak pasti **tidak** ditampilkan sebagai "terkonfirmasi dibatalkan" dan timeout **bukan** bukti order masih aktif.
- Tidak boleh mengatakan order "tanpa isian" kecuali server menyatakannya; kalimat isian selalu dari `filledQuantity` jawaban server.
- Respons 200 dengan `Idempotency-Replayed: true` diperlakukan sama dengan 200 biasa tetapi ditandai `replayed` untuk pesan.

---

## 6. Pemulihan pembatalan (Task F)

1. **Receipt**: ada. `operation=CANCEL_ORDER` ada di enum `GET /requests/{key}`; tersimpan untuk 200 dan 409 yang tersimpan; **tidak** tersimpan untuk 400, 409 sementara (`ORDER_STATUS_UNCERTAIN`, `REQUEST_IN_PROGRESS`, balapan `VERSION_CONFLICT`), dan 503 [OpenAPI teks `Idempotency-Key` + kode].
2. **Mengidentifikasi operasi**: ya, lewat `operation`, `idempotencyKey`, `resourceKey` (= id order, [kode]; `resourceType` tidak didefinisikan di OpenAPI). `response` bertipe `object` **tanpa skema** (sama dengan SUB-18) → FE harus memvalidasi ketat dan menganggap yang tak cocok sebagai tidak pasti. Retensi receipt tidak dinyatakan (SUB-02).
3. **GET `/orders/{id}` cukup?** Hanya sebagian:
   - `CANCELED` + `cancelRequestedAt` terisi + `terminalReasonCode: CUSTOMER_CANCEL` [kode, daftar kode tidak ada di OpenAPI — ORD-07] menunjukkan pembatalan pelanggan terjadi, **tetapi tidak membuktikan permintaan INI yang melakukannya** (bisa tab/perangkat lain).
   - Status masih terbuka **tidak membuktikan** permintaan gagal: permintaan bisa belum sampai, sedang diproses, atau baru commit. FE tidak menyimpulkan kegagalan.
   - `FILLED`/`EXPIRED`/`REJECTED` menyatakan fakta bahwa order sudah final; tidak menyatakan nasib permintaan tertentu.
4. **Keterlambatan pembaruan**: pembatalan dilakukan sinkron dalam satu transaksi, sehingga GET sesudah commit melihatnya; keterlambatan yang relevan adalah **bacaan lama yang tiba terlambat** (lihat 5).
5. **Polling sudah mendukung status relevan**: `orderPolling` membaca ulang semua status selain akhir (FILLED, CANCELED, REJECTED, EXPIRED) dan UNKNOWN; berhenti di `CANCELED`. Tidak perlu perubahan poller.
6. **Order dapat berubah saat pembatalan berjalan**: ya (worker/fill). Server menserialkan lewat kunci baris; `expectedVersion` melindungi persetujuan pengguna.

**Persyaratan 15b (CAN-08):** satu GET yang dimulai sebelum POST commit dapat tiba SETELAH jawaban 200 dan mengembalikan tampilan ke "terbuka". Pengendali harus memakai **aturan monoton menurut `version`** (dari kontrak) — bacaan order dengan `version` lebih kecil dari order terkonfirmasi diabaikan — dan menjeda/membatalkan poller order selama CANCELLING/RECOVERING.

---

## 7. Kontrak Paper Run (Task G)

Hanya satu operasi tulis run di OpenAPI: `POST /api/v1/accounts/{accountId}/runs`, ringkasan "Reset the simulation (start a fresh run)": *"Archives the current run (its history stays) and starts a new run with fresh starting cash. Refused with 409 RUN_RESET_BLOCKED while the run has open orders, reservations, unsettled trades or pending transfers; `details` lists them."*

| Operasi | Endpoint | Bukti kontrak | Status |
|---|---|---|---|
| Buat run baru | `POST /accounts/{id}/runs` | OpenAPI; **satu operasi yang sama dengan reset** | **SUPPORTED** (tidak terpisah dari reset) |
| Reset run yang ada "di tempat" (hapus order/kas) | — | tidak ada; kode: run lama diarsipkan, tidak dihapus ("the old run is kept, never deleted") | **UNSUPPORTED** |
| Tutup run saja | — | tidak ada endpoint | **UNSUPPORTED** |
| Ganti run aktif | — | run aktif ditentukan server; klien hanya dapat MEMBACA run arsip dengan `?paperRunId=` pada GET (cash/orders/positions/performance) | **UNSUPPORTED** (menulis); baca = **PARTIALLY SUPPORTED** |
| Lihat riwayat run | `GET /accounts/{id}` → `runs[]` (`paperRunId, status ACTIVE|ARCHIVED, startedAt, endedAt, rulesVersion, engineVersion, cashAvailabilityPolicy`) | OpenAPI | **PARTIALLY SUPPORTED** (tanpa modal awal/ekuitas akhir; tanpa paging; tidak ada endpoint daftar run) |

Kesimpulan terminologi (RUN-01): "reset" dan "run baru" adalah **satu** operasi non-destruktif terhadap riwayat: run lama menjadi `ARCHIVED` (data tetap), run baru `ACTIVE` dengan kas awal kebijakan. Ini **bukan** penghapusan. Teks FE mengikuti FigCraft ("Mulai run baru") dan menjelaskan bahwa riwayat tersimpan; tidak memakai kata "hapus".

Detail permintaan/respons:
- Permintaan: header `Idempotency-Key` wajib; badan `{ "currentPaperRunId": integer }` **wajib**, `additionalProperties:false`. "A different active run gives 409 PAPER_RUN_CLOSED".
- Sukses 201: `{accountId, previousPaperRunId, paperRunId, startedAt, rulesVersion, startingCash(Money)}`. **Hanya di respons ini** nilai kas awal terlihat (DASH-13/PRT-07).
- Galat di OpenAPI: hanya 201 dan 409 (`Conflict`). Dari kode: 404 `ACCOUNT_NOT_FOUND`/`PAPER_RUN_NOT_FOUND`, 409 `PAPER_RUN_CLOSED`, `ACCOUNT_NOT_ACTIVE`, `RUN_RESET_BLOCKED`, 503 `SIMULATION_RULES_MISSING`.
- Dampak [kode]: run lama `ARCHIVED` + `endedAt`; run baru + akun kas + jurnal `SEED` kas awal; posisi/order/kas bersifat per-run sehingga run baru mulai tanpa posisi (kode ledger per `paper_run_id`; tidak diuji); event outbox `run.reset` dan audit `PAPER_RUN_RESET`.
- Pemblokir [kode `countResetBlockers`]: `OPEN_ORDERS` (QUEUED, PENDING_ACK, WORKING, PARTIALLY_FILLED, **UNKNOWN**), `ACTIVE_RESERVATIONS`, `UNSETTLED_FILLS` (settlement ≠ SETTLED), `PENDING_TRANSFERS` (REQUESTED). Bentuk `details` = `[{blocker, count}]`, **berbeda** dari skema `Error.details` di OpenAPI (`location/field/issue/message`) dan **tanpa id order** (RUN-02).

---

## 8. Keamanan reset / run baru (Task H)

| Aspek | Temuan |
|---|---|
| Prasyarat | tidak ada order terbuka (termasuk UNKNOWN), tidak ada reservasi aktif, tidak ada fill belum settle (T+2), tidak ada transfer REQUESTED. **Membatalkan order saja tidak cukup**: fill yang belum settle dan transfer pending juga memblokir (RUN-04); FigCraft s42 hanya menyebut order terbuka. |
| Konfirmasi | wajib, eksplisit, tidak menyebut "hapus"; tampilkan akun dan run yang akan ditutup (panduan §13.4). |
| Destruktif vs tidak | tidak destruktif terhadap data (arsip); **tidak dapat diurungkan** (tidak ada endpoint membuka kembali; aksi baru pada run lama → `PAPER_RUN_CLOSED`) (RUN-05). |
| Idempotency | kunci wajib; sidik memuat `accountId` dan `currentPaperRunId`. Replay kunci sama → 201 yang sama. |
| Permintaan bersamaan | kunci baru terhadap run yang sudah diarsipkan → 409 `PAPER_RUN_CLOSED`, **bukan** reset kedua. Perlindungan ini bergantung pada FE yang **selalu mengirim run yang dilihat pengguna** dan tidak pernah membaca "run terbaru" saat mengirim (RUN-07). |
| Kegagalan sebagian | server melakukan arsip + run baru + seed + outbox + audit dalam satu transaksi (idempotency.run); tidak ada keadaan setengah jadi yang terlihat klien [kode, bukan kontrak]. |
| Timeout | hasil tidak pasti; pemulihan `GET /requests/{key}?operation=RESET_RUN` (receipt memuat `paperRunId` baru) atau pembacaan `GET /accounts/{id}`: run lama `ARCHIVED` + ada run `ACTIVE` baru = **bukti sirkumstansial**, bukan bukti bahwa PERMINTAAN INI yang melakukannya. |
| Pemulihan | tidak ada POST ulang otomatis; kunci sama hanya atas aksi pengguna untuk kategori "belum terkirim/sementara". |
| Pemilihan run aktif | setelah 201 / pemulihan berhasil: baca ulang `GET /accounts` → `setAccounts` lalu **pilih eksplisit** run baru (`selectRun`) agar tampilan tidak tertinggal di run arsip (RUN-08). |
| Invalidasi data | semua bacaan lingkup-run (§11). Tidak ada cache global untuk dibersihkan; pembersihan spekulatif dilarang. |
| Percobaan kirim/batal tertunda | percobaan di run lama tidak terjangkau dari run baru (SUB-19 sejenis); kirim-order lama → `PAPER_RUN_CLOSED`, tidak dikirim ulang otomatis ke run baru (FE-RUN-02 panduan). |

---

## 9. Opsi pencegahan duplikat reset (ringkas)

Reset lebih aman dari kirim-order terhadap duplikasi: badan permintaan **mengikat run yang dilihat** (`currentPaperRunId`). Dua klik dengan dua kunci berbeda menghasilkan satu run baru dan satu `PAPER_RUN_CLOSED`. Risiko sisa adalah salah mengira hasil (UI tidak pasti) — ditangani oleh pemulihan receipt `RESET_RUN`. Tidak diperlukan penyimpanan persisten baru untuk lingkup mock; untuk produksi berlaku keputusan SUB-04/SUB-12 yang sama (kunci hanya di memori).

---

## 10. Isolasi akun/run/sesi (Task I)

**Pembatalan** terikat pada: generasi auth, user (lewat sesi), akun, run, `orderId`, status & `version` yang dilihat. Kunci konteks yang diusulkan: `authGeneration:accountId:runId:orderId` (tanpa generasi workspace, alasan sama dengan SUB-11: A→B→A tetap menemukan niatnya).
**Run** terikat pada: generasi auth, user, akun, run saat ini (`currentPaperRunId`), operasi (`RESET_RUN`). Kunci: `authGeneration:accountId:runId`.

| Peristiwa | Pembatalan | Run baru |
|---|---|---|
| Akun A → B | niat A tetap, tak tampil di B | idem |
| Run 1 → 2 (dari tab lain) | `VERSION_CONFLICT`/status final akan muncul bila diproses; jawaban lama tidak menimpa UI run baru | niat atas run 1 → `PAPER_RUN_CLOSED` |
| A → B → A | niat terjangkau kembali | idem |
| Logout / login ulang | semua niat dibuang; tak pasti dihitung (setara `lostOnSessionChange`) | idem |
| Jawaban terlambat | dibuang bila konteks berbeda | idem |
| Unmount | niat tetap di pengendali (memori); UI tak memperbarui apa pun | idem |
| Klik ganda / operasi bersamaan | single-flight per konteks | idem; satu operasi run per akun |
| Status order basi | `expectedVersion` + aturan monoton `version` | — |
| Percobaan kirim/pemulihan tertunda | kirim-order tertunda pada order yang sama dapat membuat order bergeser → dibaca ulang; **tidak ada** tindakan otomatis | reset diblokir server bila ada order terbuka; percobaan kirim tak pasti di run lama dianggap hilang (SUB-19) |

Aturan: **jawaban konteks lama tidak boleh memperbarui UI konteks saat ini**, dan **pembersihan UI bukan pembatalan di backend** (menutup dialog/navigasi tidak membatalkan permintaan yang sudah terkirim).

---

## 11. Konsistensi data (Task J)

Bacaan lingkup-run per hook (`useReadResource`, tanpa cache, tanpa retry otomatis, hanya `refresh()`).

| Operasi | Data terdampak | Penyegaran yang diperlukan | Bukti |
|---|---|---|---|
| Batal order — terkonfirmasi (CANCELED) | Detail order (`useOrderDetail`), Daftar order, Kas (reservasi dilepas → daya beli), Posisi (jika ada sisa jual: saham yang ditahan), Dasbor (ringkasan), Portofolio (kas/ekuitas), Detail saham/Tiket (daya beli dan order terbuka) | **setelah** sukses terkonfirmasi: `refresh()` detail order; layar lain cukup membaca ulang saat dibuka (tidak ada cache); layar yang SEDANG terpasang di tab yang sama tidak ada selain detail order | panduan §10.4; OpenAPI "releases the reservation at once" |
| Batal order — tidak pasti | Detail order | **tidak** menyegarkan data lain dan **tidak** mengubah kas/posisi lokal; hanya pemeriksaan eksplisit (receipt + GET order). Segarkan semua bacaan terkait **setelah** hasil terkonfirmasi | panduan §14.4 "no optimistic cancellation or share release" |
| Batal order — ditolak (409) | Detail order | baca ulang order (fakta terbaru); tidak ada penyegaran kas | — |
| Run baru — terkonfirmasi (201 / receipt COMPLETED) | Akun & run aktif (`GET /accounts`, `useWorkspaceStore.runs/runId`), Dasbor, Portofolio (kas, posisi, kinerja, mutasi), Daftar order (run baru kosong), Detail order lama (run arsip), Detail saham/Tiket (daya beli, posisi) | `setAccounts` + `selectRun(run baru)` → generasi workspace naik → bacaan lingkup-run lama dibuang oleh `useReadResource`; layar terpasang membaca ulang | panduan §10.4 "Run reset: active run context and all run-scoped reads"; `useWorkspaceStore` generation |
| Run baru — tidak pasti | seluruh run | **jangan** ganti konteks run; tampilkan keadaan tak pasti; ganti hanya setelah receipt `COMPLETED` atau `GET /accounts` menunjukkan run aktif baru dan pengguna menerima | — |
| Run baru — ditolak `RUN_RESET_BLOCKED` | tak ada perubahan data | tidak ada penyegaran; tampilkan pemblokir; "Lihat order terbuka" membuka Daftar order | — |

Tidak ada pembersihan cache global spekulatif; memakai `refresh()`, generasi workspace, dan pemasangan ulang layar yang sudah ada.

---

## 12. Pemetaan FigCraft (Task K)

Layar ditemukan dengan membaca HTML aktual (75 layar; ID tidak diasumsikan). s39, s40, s42 dilihat sebagai gambar; hotspot dibaca dari markup.

| ID | Nama | Interaksi | Bukti kontrak | Lingkup |
|---|---|---|---|---|
| s20 | Detail order 1042 · Desktop 1440 | titik masuk "Batalkan sisa 3 lot" | tombol sudah ada (nonaktif) di `OrderHeaderCard` | **IN SCOPE 15b** (titik masuk) |
| s39 | Detail order · Konfirmasi batalkan sisa (dialog) | "Tetap aktif" / "Batalkan sisa 3 lot". Isi: Sudah terisi 2 lot; Sisa dibatalkan 3 lot; **Dana yang dilepas Rp1.652.475,00**; "Pembatalan tidak bisa diurungkan…" | terisi/sisa dari `filledQuantity`/`quantity` ✓; "tidak bisa diurungkan" ✓ (§2); **jumlah dana dilepas ✗** (tak ada di `Order`; ORD-05, CAN-05) | **IN SCOPE 15b** tanpa baris "Dana yang dilepas" |
| s40 | Detail order 1042 · Sisa dibatalkan | lencana "Dibatalkan sebagian"; banner "Sisa 3 lot sudah dibatalkan. 2 lot yang terisi tetap berlaku."; "Dana untuk order ini": Ditahan saat dikirim / Terpakai / Masih ditahan Rp0,00; "Dana … kembali ke daya beli … diselesaikan T+2 pukul 08.00"; Versi order 4; Riwayat kejadian | banner ✓ dari order jawaban; "Versi order" ✓ (`version`); lencana "Dibatalkan sebagian" = **turunan** (kebijakan 11b: status tetap "Dibatalkan", sebagian dikatakan di kalimat) = ACCEPTABLE ADAPTATION; panel dana ✗ (ORD-05); tanggal settle ✗ (CONTRACT PENDING); riwayat ✗ (ORD-03) | **IN SCOPE 15b** (banner + status + versi); panel dana & riwayat **DEFERRED** |
| s22 | Portofolio · Desktop 1440 | kartu "Run simulasi" (Run aktif, Modal awal, Run sebelumnya "ditutup 30 Nov 2026") + "Mulai run baru" | `runs[]` ✓ (`endedAt`); modal awal = `netContributions` berlabel "Modal bersih run" (PRT-07) | **IN SCOPE 15c** (titik masuk, `RunCard`) |
| s42 | Portofolio · Mulai run baru (dialog) — varian **terblokir** | "Batal" / "Lihat order terbuka". Isi: Run yang ditutup ✓; **Modal awal run baru Rp10.000.000,00 ✗** (tak terbaca sebelum reset, RUN-03); "Riwayat run lama tetap tersimpan" ✓ [OpenAPI]; peringatan "Masih ada 1 order terbuka (1042, Beli DEMO-A)" — **nama/id order ✗** dari galat (hanya hitungan; RUN-02), pemblokir lain (fill belum settle, transfer) tidak digambar (RUN-04) | **IN SCOPE 15c** (tanpa modal awal baru dan tanpa id order dari galat) |
| s21 | Daftar order | tujuan "Lihat order terbuka" | sudah ada | tujuan navigasi |
| — | **tidak ada layar**: konfirmasi run baru (jalur sukses), hasil run baru, hasil tidak pasti/ditolak/konflik versi untuk batal, keadaan batal gagal, auth | — | celah desain (RUN-06, CAN-09) | **DEFERRED** (dirancang dari token yang ada di 15b/15c; tidak ada klaim setara piksel) |
| s51, s43, s44 | tautan header/lain | di luar fitur | — | OUT OF SCOPE |

Elemen desain yang menyiratkan perilaku backend tak didukung: jumlah dana dilepas (s39), panel "Dana untuk order ini" dan tanggal settle (s40), modal awal run baru dan nama order pemblokir (s42), lencana status "Dibatalkan sebagian" sebagai status server.

---

## 13. Arsitektur Atomic Design (Task L)

Usulan — **belum ada berkas yang dibuat** (tidak ada berkas spekulatif).

Pembatalan: `OrderDetailRoute` → `cancelController` → `orderCancelApi` → HTTP client; presentasi: Page → Organism → Molecule → Atom.
Run: `RunCard`/Portofolio → `runResetController` → `runResetApi` → HTTP client.

| Lapisan | Berkas usulan | Catatan |
|---|---|---|
| util murni | `utils/cancelOrderContract.js` (batch 15b): `buildCancelRequest`, validasi badan, normalisasi order jawaban memakai `normalizeOrder` yang ada | tidak menyalin logika status |
| model murni | `features/orders/cancelModel.js` (15b): 8 status §5, klasifikasi galat/pemulihan | memakai `describeOrderStatus`/`isTerminalOrderStatus` yang ada; tanpa duplikasi daftar status |
| servis | `services/orderCancelApi.js` (15b): satu POST, `replay:'never'`, transport disuntikkan | pola `orderSubmissionApi`; **bukan** menyentuh `orderApi` (GET saja) |
| pemulihan | perluasan `orderRecoveryApi` dengan parameter `operation` (daftar putih) — **atau** pembaca receipt generik | keputusan 15b; hindari klien HTTP kedua |
| pengendali | `features/orders/cancelController.js` (15b): single-flight, niat/kunci, konteks, `lostOnSessionChange` | orkestrasi di luar organisme; satu per konteks |
| konteks | **keputusan 15b**: promosikan `submissionContextOf` menjadi util netral atau duplikasi 6 baris; **tidak ada refactor lintas fitur tanpa bukti** | hindari impor `features/orders` → `features/ticket` |
| organisme | `features/orders/CancelOrderDialog.jsx` (15b) | memakai atom/molekul bersama dan pola dialog 13c |
| molekul | `CancelResultNotice` (15b) | hanya presentasi |
| ubah | `OrderHeaderCard.jsx` (callback prop menggantikan tombol nonaktif; tetap nonaktif sampai aktivasi) | |
| Run (15c) | `utils/resetRunContract.js`, `services/runResetApi.js`, `features/portfolio/runResetModel.js`, `runResetController.js`, `ResetRunDialog.jsx`; ubah `RunCard.jsx` | pola sama |

Aturan: mutasi di luar presentasi; validasi bisnis di model murni; tanpa siklus impor; tanpa pembungkus tidak perlu; aturan arsitektur baru untuk modul terisolasi (tidak terjangkau dari aplikasi pelanggan, seperti 14b/14c); aturan lama yang melarang `/cancel` pada `orderApi` tidak dilonggarkan. Penghalang produksi sama dengan SUB-14 (belum ada transport tulis produksi; kebijakan POST 401).

---

## 14. Kesiapan implementasi (Task M)

| Kemampuan | Persyaratan terverifikasi | Persyaratan hilang | Status | Tindakan berikut |
|---|---|---|---|---|
| Permintaan batal | endpoint, header, badan, 200/409/404 | 400/401/503 tak terdokumentasi (CAN-02); daftar status dari kode (CAN-01) | **READY WITH LIMITATIONS** (mock terisolasi) | 15b |
| Konfirmasi batal | sudah terisi, sisa, tak dapat diurungkan | jumlah dana dilepas (CAN-05) | **READY WITH LIMITATIONS** | 15b tanpa baris dana |
| Idempotency batal | kunci wajib, replay, sidik, `IDEMPOTENCY_KEY_REUSED` | dualitas `VERSION_CONFLICT` (CAN-03) | **READY WITH LIMITATIONS** | aturan "muat ulang + niat baru" |
| Hasil batal | 200 = `CANCELED` | tiga keadaan requested/accepted/confirmed tak ada (CAN-04) | **READY WITH LIMITATIONS** | dua hasil pasti saja |
| Pemulihan batal | receipt `CANCEL_ORDER`, GET order | skema `response`, retensi (CAN-06, SUB-02), atribusi (CAN-07) | **READY WITH LIMITATIONS** | 15b |
| Sinkronisasi status order | `version`, polling mendukung | aturan monoton `version` belum ada (CAN-08) | **READY WITH LIMITATIONS** | 15b |
| Run baru | endpoint, badan, 201, 409 | modal awal pra-konfirmasi (RUN-03), bentuk `details` (RUN-02) | **READY WITH LIMITATIONS** | 15c |
| Reset run "di tempat" | — | tidak ada semantiknya | **BLOCKED BY CONTRACT (UNSUPPORTED)**; identik dengan run baru | tidak dibangun |
| Keselamatan siklus run | pemblokir, `PAPER_RUN_CLOSED`, arsip | id order pemblokir, fill/transfer di FigCraft (RUN-02/04) | **READY WITH LIMITATIONS** | 15c |
| Sinkronisasi run aktif | `GET /accounts` + `runs[]`, `selectRun` | tidak ada bus invalidasi; mock belum ada (RUN-08) | **READY WITH LIMITATIONS** | 15c: handler MSW baru |
| Isolasi akun/run/sesi | pola 14c | — | **READY** | memakai kebijakan SUB-11 |
| Penanganan galat UI | kategori galat jelas | FigCraft tak punya layar tak-pasti/ditolak (CAN-09, RUN-06) | **READY WITH LIMITATIONS** | desain dari token |
| Aktivasi produksi (batal & run) | — | transport tulis produksi, kebijakan POST 401 (SUB-14), SUB-02/04/12/18, TKT-01/02 | **BLOCKED BY IMPLEMENTATION** | di luar 15 |
| Panel dana/riwayat/settle di hasil batal | — | ORD-03/05, tanggal settle | **DEFERRED** | setelah kontrak |

**Aturan keputusan:** kontrak belum lengkap pada dana, riwayat, dan aktivasi → rekomendasi **15b mock-only terisolasi untuk pembatalan** dan **15c mock-only terisolasi untuk run baru**, 15d hardening gabungan. Tidak ada yang mengaktifkan jalur pelanggan.

---

## 15. Strategi test (Task N) — rencana, bukan suite besar

**Pembatalan (15b):** badan = `{expectedVersion}` saja dan header kunci; status layak vs tidak layak (tiap nilai enum + status asing); klik ganda = 1 POST; replay kunci sama (200/409 tersimpan); kunci beda; timeout, respons hilang → OUTCOME_UNCERTAIN; jawaban 200 tak cocok (`status ≠ CANCELED`, `orderId` beda, badan rusak) → tak pasti; `ORDER_NOT_CANCELABLE`, `VERSION_CONFLICT` → muat ulang + niat baru; `ORDER_STATUS_UNCERTAIN`; pemulihan receipt `CANCEL_ORDER` (404 ambigu, kepemilikan/operasi/resource salah); bacaan lama tidak menimpa order terkonfirmasi (monoton `version`); ganti akun/run; logout; jawaban terlambat.
**Run (15c):** run baru sukses, `RUN_RESET_BLOCKED` (tiap pemblokir + nama tak dikenal), `PAPER_RUN_CLOSED`, kunci baru terhadap run diarsipkan (tidak membuat run kedua), replay 201, tidak pasti + pemulihan `RESET_RUN`, pilih run baru eksplisit, isolasi lama, percobaan tertunda.
**Arsitektur:** tanpa HTTP/auth/storage di presentasi; tanpa atom duplikat; tanpa siklus; tanpa POST otomatis/retry tak aman; modul baru tidak terjangkau dari aplikasi pelanggan (pembuktian sumber + bundel `real`).
Pada 15a tidak ada test baru ditulis (tidak ada kode untuk diuji); validasi 15a = suite yang ada.

---

## 16. Temuan baru (Task O) — lihat `findings-audit.md`

ID diperiksa terhadap seluruh `docs` dan `src`: tidak ada konflik (`FE-RUN-01/02` di panduan adalah ID skenario uji dengan awalan berbeda).

| ID | Keparahan | Ringkas | Status | Target |
|---|---|---|---|---|
| CAN-01 | Sedang | status layak batal hanya dari kode (OpenAPI: "finished order") | CONTRACT PENDING | backend / 15b |
| CAN-02 | Rendah–Sedang | respons 400/401/503 dan kode galat tidak terdaftar di operasi cancel | CONTRACT PENDING | backend |
| CAN-03 | Tinggi (diredam rancangan) | `VERSION_CONFLICT` ganda (tersimpan vs sementara) | OPEN (aturan rancangan) | 15b + backend |
| CAN-04 | Sedang | requested/accepted/confirmed tak terpisah; hanya dua hasil pasti | ACCEPTED LIMITATION | 15b |
| CAN-05 | Sedang | jumlah dana dilepas tak ada di kontrak (s39/s40) | CONTRACT PENDING; DEFERRED | backend / setelah ORD-05 |
| CAN-06 | Sedang | `getReceipt` terkunci PLACE_ORDER; `response` receipt batal tanpa skema; retensi tak ada | OPEN | 15b; SUB-02/18 |
| CAN-07 | Sedang | atribusi pemulihan: CANCELED/terbuka tidak membuktikan nasib permintaan | OPEN (aturan rancangan) | 15b |
| CAN-08 | Sedang | bacaan lama dapat menimpa hasil; perlu aturan monoton `version` | OPEN | 15b |
| CAN-09 | Rendah–Sedang | FigCraft tanpa layar tak-pasti/ditolak/konflik versi; lencana "Dibatalkan sebagian" turunan | DEFERRED | 15b |
| CAN-10 | Rendah | perilaku cancel tanpa badan tidak terverifikasi (backend tidak dijalankan) | ACCEPTED LIMITATION | verifikasi backend nyata |
| RUN-01 | Sedang | reset = run baru = satu operasi; tidak ada tutup/ganti/reset di tempat | ACCEPTED LIMITATION (terminologi) | 15c |
| RUN-02 | Sedang–Tinggi | `details` RUN_RESET_BLOCKED = `[{blocker,count}]` ≠ skema Error; tanpa id order | CONTRACT PENDING | backend |
| RUN-03 | Sedang | modal awal run baru tak terbaca sebelum reset | CONTRACT PENDING; (DASH-13/PRT-07) | backend |
| RUN-04 | Sedang | fill belum settle dan transfer pending juga memblokir | OPEN (UX) | 15c |
| RUN-05 | Tinggi (diredam) | reset tak dapat diurungkan; aksi pada run lama → PAPER_RUN_CLOSED | OPEN (persyaratan konfirmasi) | 15c |
| RUN-06 | Rendah–Sedang | FigCraft tanpa layar konfirmasi jalur sukses/hasil/tak pasti | DEFERRED | 15c |
| RUN-07 | Sedang | perlindungan reset ganda bergantung pada pengiriman run yang DILIHAT | OPEN (aturan rancangan) | 15c |
| RUN-08 | Sedang | pergantian run tanpa bus invalidasi; harus `setAccounts`+`selectRun` | OPEN | 15c |
| RUN-09 | Rendah | riwayat/ganti run terbatas pada `runs[]` dan `?paperRunId=` baca; tanpa picker | DEFERRED | setelah 15 |
| RUN-10 | Sedang | receipt `RESET_RUN`: `response` tanpa skema, 404 ambigu, retensi tak ada | OPEN (SUB-02/18 sejenis) | 15c |

Temuan lama dipertahankan tanpa ditutup: SUB-02, SUB-03, SUB-04, SUB-12, SUB-14, SUB-18, TKT-01, TKT-02, F-17, F-25, F-26 (catatan silang di `findings-audit.md`).

---

## 17. Status Batch 14 (ditutup oleh review pengguna)

14a, 14b, 14c, 14d **APPROVED**; **Batch 14 — APPROVED FOR ISOLATED MOCK SCOPE.** Ini **bukan** izin mengaktifkan pengiriman order nyata. Semua penghalang aktivasi di `batch-14-order-submission.md` §20.12 tetap berlaku.

## 18. Validasi 15a

Tidak ada kode diubah. Baseline dan validasi akhir: lihat laporan (ESLint, suite penuh, build `real`, pemantauan F-17/F-25/F-26 — tidak ditutup berdasarkan run yang lulus).

## 19. Batasan 15a

- Backend tidak dijalankan: semua perilaku "[kode]" adalah bacaan kode, bukan bukti uji.
- Dua dokumen yang disebut brief tidak ditemukan (§1).
- FigCraft: hanya s39, s40, s42 dibaca sebagai gambar; s20/s21/s22 dipakai lewat markup/tampilan latar dan pembacaan batch 11–12.
- Perilaku UI keyboard/responsif tidak diuji (tidak ada UI baru).


---

# Batch 15b — Pembatalan order: alur, idempotency, dan integrasi mock terisolasi

**Status: APPROVED FOR ISOLATED MOCK SCOPE.** Lingkup: pondasi pembatalan order yang **terisolasi** (kode + tes + pratinjau dev). **Tidak ada** pembatalan di runtime pelanggan: tombol "Batalkan sisa" tetap nonaktif tanpa handler, tidak ada rute, tidak ada pemanggil produksi, tidak ada handler pembatalan di API mock aplikasi. Run baru/reset (15c) dan hardening (15d) belum dimulai.

Penanda bukti: **[OpenAPI]**, **[kode]** (backend dibaca, tidak dijalankan, bukan kontrak stabil), **[FE]**, **[uji]** (tes dengan mock terisolasi; **bukan** bukti perilaku backend nyata).

## 20. Inventaris berkas (semuanya baru kecuali yang disebut "ubah")

| Lapisan | Berkas | Isi |
|---|---|---|
| util murni | `src/utils/cancelOrderContract.js` | pemetaan permintaan (`buildCancelRequest`, `isCancelRequest`, `cancelBodyOf`, `cancelPathOf`, `cancelFingerprintOf`) |
| model murni | `src/features/cancellation/cancelModel.js` | kelayakan (`assessCancellation`), attempt, klasifikasi galat/pemulihan, mesin status (`transitionCancellation`) |
| model murni | `src/features/cancellation/orderReconcile.js` | rekonsiliasi versi (`reconcileOrder`, CAN-08) |
| konteks | `src/features/cancellation/cancelContext.js` | `cancellationContextOf` |
| servis (tulis) | `src/services/orderCancelApi.js` | satu POST, `replay:'never'` |
| servis (baca) | `src/services/orderCancelRecoveryApi.js` | `GET /requests/{key}?operation=CANCEL_ORDER` dan `GET /orders/{id}` |
| pengendali | `src/features/cancellation/cancelController.js` | niat, kunci, konteks, single-flight, `open/close/confirm/retry/reread/recover/dismiss/reconcile` |
| organisme | `CancelOrderDialog.jsx`, `CancelResultPanel.jsx` | s39 dan s40 (+ keadaan yang tidak ada di FigCraft) |
| molekul | `CancelRow.jsx` | baris `dt/dd` (salinan sengaja, CAN-11) |
| pratinjau dev | `CancelPreview.jsx`, `cancelFixture.js` | hanya di balik gerbang build-time yang sama dengan pratinjau 13c/14c |
| infrastruktur tes | `src/test/cancelMock.js` | mock MSW terisolasi (bukan di API mock aplikasi) |
| ubah | `src/app/pages/StockDetailRoute.jsx` | pratinjau ketiga `?cancelPreview=` (gerbang `import.meta.env.DEV && mock`, `lazy`) |
| ubah (tes) | `ticket/submission.architecture.test.js`, `market/market.architecture.test.js`, `mocks/productionIsolation.test.js` | lihat §31 dan §32 |
| tes baru | 9 berkas tes (kontrak, model, rekonsiliasi, dua servis, pengendali, dialog, panel, pratinjau, arsitektur) | lihat §34 |

Tidak diubah: `orderApi.js`, `orderSubmissionApi.js`, `orderRecoveryApi.js`, `orderContract.js`, `orderStatus.js`, `OrderHeaderCard.jsx`, semua hook/rute order, `useOrderDetail`/poller, transport/auth, `idempotencyKey.js` (dipakai apa adanya), semua kode submission 14.

## 21. Kontrak permintaan (Task B; CAN-10)

Diverifikasi ulang terhadap `openapi.yaml` sebelum menulis kode: `POST /orders/{orderId}/cancel`, `Idempotency-Key` (UUID) wajib, badan **opsional** `{expectedVersion: integer ≥ 0}` dengan `additionalProperties:false`, 200 = `Order`; 404 dan 409 saja yang didaftar. `CancelOrderRequest` bukan nama skema di OpenAPI (badannya inline); yang dipetakan adalah badan inline itu.

| Aturan | Implementasi | Bukti |
|---|---|---|
| id order valid | bilangan bulat positif aman; akun dan run juga | `cancelOrderContract.test.js` |
| `expectedVersion` opsional | `null`/tak ada → `null`; **tidak pernah** diisi 0 atau nilai buatan; 0 adalah versi nyata dan dikirim sebagai 0 | tes kontrak, tes servis |
| tanpa bidang tambahan | hanya `expectedVersion` yang bisa ada di kabel; `isCancelRequest` menolak bidang lain | tes kontrak |
| serialisasi | badan **selalu objek JSON**: `{expectedVersion}` atau `{}`; objek baru tiap panggilan (tak ada mutasi badan setelah niat dibuat) | tes kontrak, `rawBody` di mock |
| Bearer + kunci | `auth:'bearer'`, header `Idempotency-Key` | tes servis |
| **CAN-10** badan absen vs `{}` | **tidak dianggap setara**: FE tidak pernah mengirim badan absen; mock terisolasi **menolak** badan absen (400) agar tes yang melakukannya gagal. Perilaku backend nyata untuk badan absen tetap tidak terverifikasi | tes servis, `cancelMock.js` |

Kebijakan alur (bukan kontrak): flow aplikasi **tidak** menawarkan pembatalan tanpa versi (lihat §22), sehingga `{}` hanya terjangkau lewat pemetaan murni, bukan lewat pengendali.

## 22. Model kelayakan (Task C)

`assessCancellation({order, context, stale})` → `ELIGIBLE | INELIGIBLE | UNKNOWN | UNVERIFIED`, selalu `advisory:true` (server tetap pemutus; daftar status berasal dari **[kode]**, bukan OpenAPI: CAN-01).

| Keadaan | Hasil |
|---|---|
| QUEUED, PENDING_ACK, WORKING, PARTIALLY_FILLED dengan sisa > 0, versi valid, konteks cocok | ELIGIBLE (`expectedVersion` = versi yang dilihat, `remaining`) |
| FILLED, CANCELED, REJECTED, EXPIRED | INELIGIBLE (`ALREADY_FINAL`) |
| UNKNOWN (server belum tahu) | UNKNOWN (`OUTCOME_NOT_KNOWN`) |
| status di luar enum / tak ada order / tak ada akun-run | UNKNOWN |
| order milik akun atau run lain | INELIGIBLE (`OTHER_ACCOUNT_OR_RUN`) |
| versi hilang/tak valid (tidak dibuat-buat), sisa tak diketahui, data basi | UNVERIFIED (tidak ditawarkan) |
| tak ada sisa | INELIGIBLE (`NOTHING_LEFT`) |

Definisi "terbuka" dibaca dari `describeOrderStatus().open` (`orderStatus.js`), **tidak disalin**; tes arsitektur memastikan model tidak menulis daftar status sendiri.

## 23. Idempotency dan siklus kunci (Task D)

- Satu kunci per **niat**, dibuat oleh pengendali (satu-satunya pemanggil `newKey()`), **hanya saat `confirm()`**. Membuka dialog (`open`) tidak membuat kunci dan tidak mengirim apa pun.
- Kunci kirim-order tidak pernah dipakai: tidak ada berkas pembatalan yang mengimpor submission; kunci hidup di pengendali pembatalan sendiri. Server sendiri menolak kunci operasi lain (`IDEMPOTENCY_KEY_REUSED`) [OpenAPI].
- `expectedVersion` dibekukan di draf; attempt menyimpan sidik `(orderId, expectedVersion)`. Kunci yang sama dengan versi lain ditolak model (`NEW_INTENT_NEEDS_NEW_KEY`, `ATTEMPT_NOT_FOR_DRAFT`) dan, bila sampai ke server, oleh server (409) [uji].
- Klik ganda: status `CANCELLING` ditetapkan sebelum `await` pertama; dua `confirm()` pada tick yang sama → 1 POST, 1 kunci [uji]. Satu tick dengan `confirm/retry/recover/open/confirm` → 1 POST.
- Timeout tidak membuat kunci pengganti; tidak ada POST otomatis; setelah hasil tidak pasti `retry/confirm/open/dismiss` ditolak.
- Kesetaraan payload bukan kesetaraan niat (SUB-15 dipertahankan): dua konfirmasi atas order dan versi yang sama = dua niat, dua kunci [uji].

## 24. VERSION_CONFLICT (Task E; CAN-03)

Dua makna dengan kode yang sama [kode]: 409 **tersimpan** (versi kirim ≠ versi terkunci; kunci itu menjawab sama selamanya) dan 409 **sementara** (balapan worker; tidak tersimpan). FE tidak bisa membedakannya; **ketidakpastian ini tidak terselesaikan** dan tetap tercatat (CAN-03 terbuka di sisi backend).

Perilaku yang diimplementasikan (kedua makna ditangani sama dan aman):

1. `VERSION_CONFLICT` → `REJECTED` kategori `STALE_VERSION`; **tidak** dapat di-`retry()` (kunci lama tidak dikirim ulang walau server mungkin menerimanya) [uji: kedua varian].
2. Tidak mengasumsikan pembatalan berhasil, dan tidak mengasumsikan order tak berubah.
3. `reread()` (hanya GET): membaca order lagi; menolak bacaan **lebih lama** dari versi yang dilihat pengguna (`OLDER_THAN_SEEN`), order milik konteks lain, dan yang tidak layak; bila masih layak kembali ke `CONFIRMING` dengan **versi yang baru dibaca** (dibekukan). **Tidak** mengirim apa pun dan tidak membuat kunci.
4. Pengguna harus menekan konfirmasi lagi → `confirm()` membuat **kunci baru** untuk niat baru itu; kunci lama tidak pernah dipakai dengan versi berubah [uji: 2 kunci berbeda].

## 25. Mesin status (Task F)

Delapan status: `IDLE, CONFIRMING, CANCELLING, CANCELED, REJECTED, AUTH_REQUIRED, OUTCOME_UNCERTAIN, RECOVERING` (ejaan kontrak `CANCELED`; `RECOVERING` dipakai sebagai pengganti calon `CHECKING_STATUS`, sama dengan model kirim-order). `CONFIRMING` tidak punya kunci.

| Peristiwa | Dari → ke | Catatan |
|---|---|---|
| OPEN {draft} | IDLE / REJECTED / AUTH_REQUIRED → CONFIRMING | draf valid (versi tidak null, order sama dengan permintaan); bukan dari CONFIRMING/CANCELLING/UNCERTAIN/RECOVERING/CANCELED |
| CLOSE | CONFIRMING → IDLE | tidak ada yang dikirim, tidak ada yang hilang |
| CONFIRM {attempt} | CONFIRMING → CANCELLING | attempt untuk draf; kunci ≠ kunci attempt sebelumnya |
| RETRY | AUTH_REQUIRED, atau REJECTED `NOT_SENT`/`UNAVAILABLE_NOW` → CANCELLING | attempt yang sama persis; **tidak** untuk `STALE_VERSION`, `ALREADY_FINAL`, `KEY_CONFLICT`, tidak pernah dari UNCERTAIN |
| SUCCEEDED | CANCELLING → CANCELED | hanya order `CANCELED` milik attempt |
| FAILED | CANCELLING → REJECTED / AUTH_REQUIRED / OUTCOME_UNCERTAIN | `classifyCancelFailure` |
| RECOVER | OUTCOME_UNCERTAIN → RECOVERING | satu-satunya jalan maju; menghitung pemeriksaan |
| RECOVERED / RECOVERY_FAILED | RECOVERING → CANCELED / REJECTED / OUTCOME_UNCERTAIN | |
| DISMISS | CANCELED / REJECTED / AUTH_REQUIRED → IDLE | **ditolak** dari CANCELLING, OUTCOME_UNCERTAIN, RECOVERING (kunci tidak dibuang diam-diam) |

Klasifikasi galat POST (data saja; pesan mentah server tidak dibawa):

| Jawaban | Hasil |
|---|---|
| 200 order `CANCELED` yang cocok | CANCELED |
| 409 `ORDER_NOT_CANCELABLE` | REJECTED `ALREADY_FINAL` |
| 409 `VERSION_CONFLICT` | REJECTED `STALE_VERSION` |
| 409 `IDEMPOTENCY_KEY_REUSED` | REJECTED `KEY_CONFLICT` |
| 404 `ORDER_NOT_FOUND` | REJECTED `NOT_FOUND` |
| 400 | REJECTED `INPUT` |
| 409 `ORDER_STATUS_UNCERTAIN` | REJECTED `UNAVAILABLE_NOW` (lihat CAN-12) |
| 503 `DATABASE_BUSY`/`SERVICE_UNAVAILABLE`/… | REJECTED `UNAVAILABLE_NOW` |
| permintaan tidak sempat dikirim | REJECTED `NOT_SENT` |
| 401 | AUTH_REQUIRED |
| timeout, jaringan putus, 200 tak terbaca/tak cocok, `OUTCOME_UNCONFIRMED`, `REQUEST_IN_PROGRESS`, 500, 429, kode tak dikenal | OUTCOME_UNCERTAIN |

## 26. Transport dan pemulihan (Task G, H)

- `orderCancelApi.js`: **satu** `.post(` (diuji), `replay:'never'`, `auth:'bearer'`, generasi auth dibawa ke transport, tanpa loop, tanpa pembuatan kunci. Menolak permintaan/kunci tak valid sebelum mengirim. Hanya **200** dengan order yang **sama** (id, akun, run), `status === 'CANCELED'`, versi ≥ versi yang dilihat, isian ≥ isian yang dilihat, yang dipercaya; selain itu `INVALID_RESPONSE` + `outcomeUncertain` (server mungkin sudah membatalkan). Bidang tambahan yang tidak dikenal (mis. jumlah dana) dibuang. Pemeriksaan versi/isian monoton adalah **asumsi FE** (CAN-15).
- Kebijakan auth POST: tidak ada refresh+replay POST; tidak ada perubahan siklus auth (diverifikasi: berkas auth/transport tidak menyebut pembatalan). **Tidak ada getter transport tulis produksi** (SUB-14).
- `orderCancelRecoveryApi.js` (saudara `orderRecoveryApi`, **bukan** generalisasinya: pemulihan kirim-order yang sudah disetujui tidak disentuh; pembacaan order memakai ulang `createOrderApi.getOrder`): receipt dipercaya hanya bila `operation === 'CANCEL_ORDER'`, kunci sama, `COMPLETED` dengan `httpStatus 200` dan order milik permintaan ber-status `CANCELED` (+ `resourceKey` bila ada cocok), atau `REJECTED` dengan 409/422 dan kode. Skema `response` tidak ada di OpenAPI (CAN-06) sehingga divalidasi ketat.

Kasus pemulihan yang diuji (receipt dan pengendali): receipt selesai, penolakan tersimpan, 404, tak terbaca, operasi salah, kunci salah, resource salah, order lain, order tak `CANCELED`, hasil tak dikenal, order hilang/lain/tak terbaca, kontradiksi receipt-vs-order, auth kedaluwarsa (`RECOVERY_AUTH_REQUIRED`, **bukan** `AUTH_REQUIRED`), timeout, pemeriksaan berulang (satu per waktu, dihitung), jawaban terlambat.

**Aturan atribusi (CAN-07):** hanya **receipt** yang boleh menyatakan bahwa permintaan *ini* membatalkan. Order yang kini `CANCELED` tanpa receipt hanyalah **observasi** (`outcome.observation`; keadaan tetap OUTCOME_UNCERTAIN, UI menyebutnya fakta tentang order, bukan hasil permintaan); order yang masih terbuka juga bukan bukti gagal [uji].

## 27. Rekonsiliasi versi (Task I; CAN-08)

`reconcileOrder(known, incoming)` — murni. Aturan: hanya order, akun, dan run yang sama; versi dibandingkan **hanya bila keduanya valid** (versi hilang tidak diubah menjadi 0 dan tidak dianggap lebih lama/baru: "tidak dapat dibandingkan"); versi lebih rendah ditolak; versi sama diterima hanya bila isinya sama (status berbeda pada versi sama = kontradiksi); versi lebih tinggi diterima kecuali order **selesai** yang berubah (kontradiksi, `conflict:true`, tidak ditimpa); tidak dapat dibandingkan hanya diterima bila order yang diketahui belum selesai. Contoh CAN-08 (v5 WORKING terlambat vs v6 CANCELED) diuji.

Dipakai oleh `controller.reconcile(incoming)` terhadap order terverifikasi (hasil CANCELED konteks saat ini). **Tidak dipasang ke `useOrderDetail`/Daftar order** pada 15b: perilaku layar order tidak berubah, tidak ada pembersihan cache global; pemasangan runtime ditunda (batas didokumentasikan: CAN-08 `PARTIALLY RESOLVED`).

## 28. Pengendali dan isolasi konteks (Task J)

Kunci konteks `authGeneration:accountId:runId:orderId` (tanpa generasi workspace; A→B→A menemukan attempt A kembali). Hasil uji (pengendali nyata + servis + HTTP client + transport auth + mock terisolasi):

| Peristiwa | Hasil |
|---|---|
| klik ganda | 1 POST, 1 kunci |
| akun A → B saat permintaan A berjalan | jawaban A tidak tampil di B; B → A menemukan hasil A |
| run 2 → 3, order lain | konteks terpisah; kembali menemukan hasil |
| draf A dikonfirmasi di B | tidak mengirim apa pun |
| dua order independen | dua kunci, dua status |
| logout saat CANCELLING | attempt dibuang, **dihitung** `lostOnSessionChange`, jawaban terlambat tidak tampil di sesi berikutnya |
| login ulang setelah UNCERTAIN | attempt hilang; `recover()` gagal tertutup `NO_ATTEMPT`; **tidak ada kunci pengganti** |
| draf (belum ada kunci) dibuang sesi | tidak dihitung hilang |
| jawaban/galat terlambat setelah konteks berpindah | dibuang |
| unmount (berhenti berlangganan) | tidak membatalkan/membatalkan-permintaan, tidak menandai gagal; pekerjaan berlanjut dan hasilnya ditemukan layar berikut |

Pembersihan UI bukan pembatalan di backend: tidak ada `AbortController` pada permintaan tulis.

## 29. Mock terisolasi (Task K)

`src/test/cancelMock.js` (tidak diimpor aplikasi atau lapisan mock; tidak ada handler `/cancel` di `src/mocks`). Asal perilaku (juga tertulis di kepala berkas):

- **OpenAPI:** path, header kunci, badan opsional strict, 200 Order, 404, 409 (`ORDER_NOT_CANCELABLE`, `VERSION_CONFLICT`), replay kunci+permintaan sama dengan `Idempotency-Replayed`, kunci sama + permintaan lain → `IDEMPOTENCY_KEY_REUSED`, receipt `GET /requests` dengan `operation` wajib.
- **Hanya kode backend [kode]:** status terbuka/akhir, order akhir ditolak sebelum versi dibandingkan, UNKNOWN → `ORDER_STATUS_UNCERTAIN` tak tersimpan, PENDING_ACK di-ACK dulu (versi +1) lalu batal (+1), isian tetap, `cancelRequestedAt`, `terminalReasonCode CUSTOMER_CANCEL`, 404 untuk order pengguna lain, receipt hanya untuk 200 dan 409 tersimpan.
- **Mekanisme uji, bukan jaminan API:** `directive`/`readDirective`/`setOrder`, id, tanggal, badan galat kosong. Mock **menolak badan absen** (CAN-10).

Tes ini **tidak** membuktikan perilaku backend nyata.

## 30. UI konfirmasi dan hasil (Task L, M) dan pemetaan FigCraft

| FigCraft | Diimplementasikan | Tidak ditampilkan (alasan) |
|---|---|---|
| s39 "Batalkan sisa order?" | judul, "Order 1042, Beli DEMO-A.", status, "Sudah terisi 2 lot, tetap berlaku", "Sisa yang dibatalkan 3 lot", peringatan tak bisa diurungkan, "Tetap aktif" / "Batalkan sisa 3 lot" | **"Dana yang dilepas"** (tak ada di kontrak, CAN-05). Kalimat FigCraft "hanya bagian yang belum terisi yang dibatalkan" diganti: dengan `expectedVersion`, order yang berubah (mis. terisi sebagian) membuat server **menolak** pembatalan [OpenAPI], bukan membatalkan sebagian |
| s40 "Sisa dibatalkan" | judul server-confirmed, "Sisa 3 lot sudah dibatalkan. 2 lot yang sudah terisi tetap berlaku.", Nomor order, Status "Dibatalkan", "Terisi 2 dari 5 lot", "Versi order" | lencana "Dibatalkan sebagian" (status server tetap "Dibatalkan", kebijakan 11b), panel "Dana untuk order ini", tanggal settle T+2, riwayat (CAN-05, ORD-03/05) |
| tidak ada layar | tak pasti, memeriksa, ditolak (selesai/versi berubah/tak tersedia), perlu masuk, tak dapat diperiksa — dirancang dari token yang ada, tanpa klaim setara piksel (CAN-09) | |

Kata yang dijaga (uji): tidak ada "dilepas/dikembalikan/Rp/settle/biaya/refund/pembatalan diminta/dibatalkan sebagian"; satu live region atomik; heading menerima fokus saat panel muncul atau status berubah, kecuali langkah UNCERTAIN↔RECOVERING di mana tombol periksa tetap fokus; tombol periksa `aria-disabled`+`aria-busy` (bukan `disabled`).

## 31. Atomic Design dan keputusan arsitektur (Task N)

- Route/Controller → Service → HTTP client dan Page → Organism → Molecule → Atom dijaga; tes arsitektur (sumber) memeriksa: tidak ada HTTP/store/auth/router/penyimpanan/timer di organisme, model, konteks, rekonsiliasi; tepat satu POST; endpoint pembatalan ditulis di satu tempat; tidak ada siklus.
- **Folder terpisah** `features/cancellation` (bukan `features/orders`): tes arsitektur Batch 11 mengunci isi folder order dan melarang `cancelOrder`, `<dialog>`, `onClick` di sana; aturan itu **tidak dilonggarkan**. `OrderHeaderCard` tidak diubah.
- **`CancelRow` adalah salinan `TicketRow`** (CAN-11): tes arsitektur Batch 13b melarang fitur lain mengimpor tiket (terbukti: impor `TicketRow` membuat dua tes arsitektur gagal pada lari penuh pertama). Memindahkannya ke `components/molecules` mengubah berkas 13/14 yang disetujui; ditunda ke batch pembersihan dengan tes regresi kedua sisi.
- Generator kunci `idempotencyKey.js` dipakai bersama (satu sumber aman, tidak diduplikasi). Pin `submission.architecture.test.js` diperluas dengan **empat berkas pembatalan bernama** sebagai pengimpor sah `idempotencyKey.js`; pin pengimpor `placeOrderContract.js` tidak diubah.
- Pin `market.architecture.test.js` (daftar `lazy()` di `StockDetailRoute`) diperluas satu entri (`CancelPreview`), gerbang `import.meta.env.DEV && mock` yang sama diperiksa.
- Tuan rumah pratinjau: `StockDetailRoute` (satu-satunya rute yang sudah menampung pratinjau); `OrderDetailRoute` dilarang memakai `import.meta.env`/`lazy`. Aktivasi sesungguhnya butuh keputusan tuan rumah (CAN-14).
- Rekayasa tes: semua tes logika/servis/pengendali memakai lingkungan `node` (bukan jsdom): enam lingkungan jsdom tambahan pada lari penuh pertama membuat beban naik (72–110 dtk) dan menggagalkan tes lain yang peka waktu (F-26-class); pembetulan = mengurangi beban, **tanpa** menaikkan timeout mana pun.

## 32. Isolasi produksi (Task O)

Tiga bukti yang dipisahkan:

1. **Sumber** (`cancel.architecture.test.js`, 17 tes): tidak ada berkas aplikasi di luar fitur yang mengimpor servis/pengendali/konteks/rekonsiliasi; organisme dan fixture hanya diimpor pratinjau; pratinjau hanya diimpor `StockDetailRoute` di balik gerbang; `OrderHeaderCard` tetap `disabled` tanpa `onClick`; tidak ada rute/handler; `readTransport` tetap GET-saja; auth/transport/http/errorNormalizer/`useAuthStore`/`requestContext`/`orderContract` tidak menyebut pembatalan; `orderApi`/`orderSubmissionApi`/`orderRecoveryApi` tidak mengenal `/cancel`; API mock aplikasi tidak punya handler batal.
2. **Bundel** `VITE_API_MODE=real` (`productionIsolation.test.js`, daftar token diperluas): tidak ada token pembatalan (`createOrderCancelApi`, `createCancelController`, `CancelPreview`, `CANCEL_ORDER`, `expectedVersion`, kalimat hasil, dsb.). Hanya tombol nonaktif lama ("Batalkan sisa", "Pembatalan order belum tersedia.") yang ada, masing-masing sekali. Satu rujukan `localStorage` dan kunci `bions:auth:*` adalah milik auth Batch 8 (bukan baru).
3. **Mutasi** (bukan sekadar grep): (a) gerbang `import.meta.env.DEV` pratinjau dilepas dan (b) servis pembatalan diimpor di `OrderDetailRoute` → 4 tes sumber **dan** tes bundel gagal; berkas dikembalikan dan diverifikasi identik.

Tidak ada penyimpanan persisten baru, tidak ada POST ulang tak aman, tidak ada nilai finansial ilustratif (fixture tanpa uang).

## 33. Aksesibilitas dan responsif (Task P) — Chromium (pratinjau T3, server dev mock)

- **Lebar 1440, 1280, 768, 390, 320 px × 15 varian:** tanpa overflow dokumen, 0 teks terpotong, tidak ada nilai melewati panel, tombol ≥ 44 px, satu `h2`. Lebar panel 480 (≥ 768), 358/343 (390), 288/273/258 (320). Pada 320×640 hanya `uncertain-observed` (738 px) menggulir di dalam.
- **Keyboard nyata (dialog):** dibuka dengan fokus di heading; halaman belakang `inert` (2 saudara), `overflow:hidden`; Tab → "Tetap aktif" (cincin fokus `:focus-visible` box-shadow 3 px teal) → "Batalkan sisa 3 lot" → kembali ke "Tetap aktif" (terkurung); Shift+Tab → tombol terakhir; Escape menutup (parameter alamat hilang, `inert` dan `overflow` kembali).
- **Keyboard nyata (hasil tak pasti):** Tab → "Kembali" → "Periksa status" (deskripsi = peringatan); Enter → RECOVERING dengan **elemen tombol yang sama** tetap fokus (`aria-disabled=true`, `aria-busy=true`, `disabled=false`), live region "Sedang memeriksa ke server. Tidak ada pembatalan baru yang dikirim."; Enter kedua diabaikan.
- **Pemulihan fokus ke pemicu pada penutupan**: diuji di jsdom (tombol pemicu dipulihkan); di Chromium pratinjau dibuka dari alamat sehingga tidak ada pemicu.
- **REAL SCREEN READER — NOT TESTED.** Tidak ada klaim kepatuhan WCAG. Panel hasil belum berada di dalam dialog di rute nyata.
- Catatan lingkungan: server dev yang sudah berjalan di port 5173 (bukan milik sesi ini; tidak dimatikan) menjawab `504 Outdated Optimize Dep` karena folder `node_modules/.vite/deps` tidak ada (cache optimizer terhapus oleh build/tes); server pengukuran sendiri dijalankan di 5174 dengan `--bypass-lock` lalu dimatikan. Pengguna cukup me-restart server dev 5173.

## 34. Hasil uji

Baseline awal (lokasi baru): 170 file / 4.962 test. Akhir: **180 file / 5.279 test** (+10 berkas, +317 test: kontrak 29, rekonsiliasi 10, model 75, servis tulis 30 dan baca 21, pengendali 61, dialog 16, panel 37, pratinjau 21, arsitektur 17; pin arsitektur dan token bundel yang diperluas tidak menambah jumlah test). ESLint bersih. Build `real` berhasil. Tiga lari penuh berturut-turut (setelah pembetulan beban) lulus: 66,4 / 64,6 / 57,8 dtk.

Catatan jujur: lari penuh **pertama** gagal 3 tes arsitektur (impor `TicketRow` lintas fitur dan dua pin `StockDetailRoute`; ditemukan hanya oleh suite penuh) → pembetulan `CancelRow` dan pin yang diperluas; lari penuh berikutnya gagal acak 2–9 tes peka-waktu pada beban tinggi (72–110 dtk; tanpa berkas baru: 170/4.962 lulus 55,9 dtk) → penyebab = jsdom berlebih pada tes baru, dibetulkan dengan lingkungan `node`; **tidak ada timeout dinaikkan**. F-17, F-25, F-26 tetap OPEN (tidak ditutup berdasarkan lari yang lulus).

## 35. Keterbatasan dan penghalang aktivasi (diwarisi dan baru)

Tidak ada pembatalan pelanggan. Penghalang aktivasi: SUB-14 (transport tulis produksi dan kebijakan POST 401), SUB-02/04/12/18, TKT-01/02, CAN-01/02/03/05/06 (kontrak), CAN-14 (tuan rumah layar order), backend nyata belum diuji (hanya mock mengikuti OpenAPI/kode), pembaca layar nyata, rekonsiliasi belum dipasang ke layar order. Dua dokumen rujukan (`BIONS-Frontend-Batch-Plan.md`, `Implementation_Guide_Frontend.md`) tetap tidak ditemukan; isinya tidak diasumsikan.


---

# Batch 15c — Run paper baru: alur, idempotency, dan integrasi mock terisolasi

**Status: APPROVED FOR ISOLATED MOCK SCOPE.** Lingkup: pondasi "Mulai run baru" yang **terisolasi** (kode + tes + pratinjau dev). **Tidak ada** run baru di runtime pelanggan: tombol "Mulai run baru" di `RunCard` tetap `DeferredAction` nonaktif dengan alasannya, tidak ada dialog di rute nyata, tidak ada pemanggil produksi, tidak ada handler di API mock aplikasi, tidak ada perubahan pada `useWorkspaceStore`. Hardening gabungan (15d) belum dimulai.

Penanda bukti: **[OpenAPI]**, **[kode]** (backend dibaca, tidak dijalankan, bukan kontrak stabil), **[FE]**, **[uji]** (tes dengan mock terisolasi; **bukan** bukti perilaku backend nyata).

## 36. Verifikasi sumber dan baseline

- Baseline di awal 15c: 180 file / 5.279 test lulus (sama dengan akhir 15b). Akhir: **191 file / 5.600 test** (+11 berkas, +321 test; angka per berkas di §48).
- **Selisih 510 vs 511 berkas (15a vs 15b)**: dijelaskan oleh bukti, bukan galat. Perbandingan `after15a.sha` dan `before15b.sha`: **satu-satunya** perbedaan jalur adalah `./.env.local` (dibuat pada 2026-12-17 08:41:58 atas permintaan pengguna "buatkan .env", setelah inventaris 15a). Tidak ada berkas lain yang berbeda dan tidak ada isi yang berubah. Inventaris akhir 15b (534) sama persis dengan awal 15c (534).
- Dibaca ulang: OpenAPI `POST /accounts/{accountId}/runs` (§7 batch ini), `GET /requests/{key}`, `GET /accounts/{id}`; kode backend `resetRun`, `startRun`, `archiveRun`, `countResetBlockers`, `runContext`; FE `RunCard`, `useWorkspaceStore`, `syncWorkspaceAccounts`, `portfolioApi`, `portfolioContract`, `errorNormalizer`, serta pola 14 dan 15b.
- Dokumen `BIONS-Frontend-Batch-Plan.md` dan `Implementation_Guide_Frontend.md` tetap tidak ditemukan; isinya tidak diasumsikan.

## 37. Kontrak run baru (Task B), diverifikasi ulang

OpenAPI: satu operasi `POST /api/v1/accounts/{accountId}/runs` ("Reset the simulation (start a fresh run)"): *"Archives the current run (its history stays) and starts a new run with fresh starting cash."* Kesimpulan 15a tetap: **tidak ada reset di tempat yang menghapus**, tidak ada tutup/ganti run terpisah. Bahasa FE: **"Mulai run baru"**; run lama "ditutup dan diarsipkan, riwayatnya tetap tersimpan". Tidak ada kata untuk menghapus di UI (diuji dengan regex terlarang pada dialog, panel, dan fixture; kata "hapus" pun tidak muncul).

## 38. Pemetaan permintaan (Task C)

`src/utils/newRunContract.js`:

| Aturan | Implementasi | Bukti |
|---|---|---|
| badan | `{ currentPaperRunId }` **wajib**, satu bidang, `additionalProperties:false`; akun hanya di path | `newRunContract.test.js`, `rawBody` di mock |
| `currentPaperRunId` | run yang **dilihat dan dimaksud pengguna**; bilangan bulat positif aman; tidak pernah diambil dari "run terbaru", tidak dipilih kode, tidak berubah setelah niat dibuat; tanpa nilai bawaan | tes kontrak |
| objek badan | objek baru tiap panggilan (tak ada mutasi badan setelah niat) | tes kontrak |
| jawaban 201 | tiga identitas **wajib** (`accountId`, `previousPaperRunId`, `paperRunId`, bilangan bulat positif; run baru ≠ run yang diganti); `startedAt`, `rulesVersion`, `startingCash` opsional: ada → harus valid (instan UTC / teks / Money kanonik tak negatif), tak ada → **`null`, bukan nol**; bidang lain dibuang | tes kontrak, tes servis |
| tidak ada nilai buatan | tidak ada id run, kas awal, posisi, atau kinerja yang dibuat FE | tes kontrak, tes draf |

## 39. Idempotency (Task D)

Satu kunci per **niat**, dibuat hanya saat `confirm()` oleh pengendali (satu-satunya pemanggil `newKey()`; generator aman bersama `idempotencyKey.js`, tidak diduplikasi). `open()` tidak membuat kunci. Klik ganda: `CREATING` diset sebelum `await` pertama → 1 POST, 1 kunci (termasuk lima pemicu dalam satu tick) [uji]. Timeout tidak membuat kunci pengganti; tidak ada POST otomatis. `currentPaperRunId` berubah ⇒ model menolak kunci lama (`NEW_INTENT_NEEDS_NEW_KEY`, `ATTEMPT_NOT_FOR_DRAFT`) dan server menolak (409 `IDEMPOTENCY_KEY_REUSED`) [uji]. Kunci baru terhadap run yang **sudah diarsipkan** ditolak server (`PAPER_RUN_CLOSED`): **tidak ada run kedua**, dan itu **tidak** menjadi alasan membuat kunci otomatis; server tetap pemutus [uji].

Penolakan tersimpan (BLOCKED, RUN_CLOSED, ACCOUNT_NOT_ACTIVE, KEY_CONFLICT) **tidak dapat di-`retry()`** (kunci yang sama hanya mengulang jawaban yang sama [OpenAPI `Conflict`: "Stored for the Idempotency-Key"]). Setelah pemblokir hilang: `open()` + `confirm()` lagi = niat baru, **kunci baru**, permintaan baru [uji: kunci pertama tidak dipakai lagi, jawaban tersimpan tidak diputar ulang].

## 40. Mesin status (Task E)

Delapan status: `IDLE, CONFIRMING, CREATING, CREATED, REJECTED, AUTH_REQUIRED, OUTCOME_UNCERTAIN, RECOVERING`. `CREATED` = server mengonfirmasi run baru (201 atau receipt); **tidak** disimpulkan dari navigasi, dari tampilan run lain, atau dari pembacaan akun saja.

| Peristiwa | Dari → ke | Catatan |
|---|---|---|
| OPEN {draft} | IDLE / REJECTED / AUTH_REQUIRED → CONFIRMING | draf: run yang dilihat + permintaan dibekukan; tanpa kunci. Setelah `PAPER_RUN_CLOSED`, **run yang sama tidak boleh ditarget lagi** (`CLOSED_RUN_CAN_NOT_BE_REPLACED_AGAIN`) |
| CLOSE | CONFIRMING → IDLE | tidak ada yang dikirim |
| CONFIRM {attempt} | CONFIRMING → CREATING | niat baru, kunci ≠ kunci attempt sebelumnya |
| RETRY | AUTH_REQUIRED, atau REJECTED `NOT_SENT`/`UNAVAILABLE_NOW` → CREATING | attempt sama persis; tidak pernah dari UNCERTAIN atau penolakan tersimpan |
| SUCCEEDED | CREATING → CREATED | hanya run baru milik attempt (akun, run yang diganti, run baru berbeda) |
| FAILED | CREATING → REJECTED / AUTH_REQUIRED / OUTCOME_UNCERTAIN | `classifyRunFailure` |
| RECOVER | OUTCOME_UNCERTAIN → RECOVERING | satu-satunya jalan maju |
| RECOVERED / RECOVERY_FAILED | RECOVERING → CREATED / REJECTED / OUTCOME_UNCERTAIN | |
| DISMISS | CREATED / REJECTED / AUTH_REQUIRED → IDLE | **ditolak** dari CREATING, OUTCOME_UNCERTAIN, RECOVERING |

Klasifikasi POST: 201 valid → CREATED; 409 `RUN_RESET_BLOCKED` → REJECTED `BLOCKED`; 409 `PAPER_RUN_CLOSED` → `RUN_CLOSED`; 409 `IDEMPOTENCY_KEY_REUSED` → `KEY_CONFLICT`; 409 `ACCOUNT_NOT_ACTIVE` → `ACCOUNT_NOT_ACTIVE` [kode]; 404 `ACCOUNT_NOT_FOUND`/`PAPER_RUN_NOT_FOUND` → `NOT_FOUND` [kode]; 400 → `INPUT`; 503 (`DATABASE_BUSY`, `SERVICE_UNAVAILABLE`, `SIMULATION_RULES_MISSING`[kode]) → `UNAVAILABLE_NOW`; tidak sempat dikirim → `NOT_SENT`; 401 → AUTH_REQUIRED; timeout, jaringan putus, 201 tak terbaca/tak cocok, `OUTCOME_UNCONFIRMED`, `REQUEST_IN_PROGRESS`, 500, 429, kode tak dikenal → OUTCOME_UNCERTAIN.

## 41. Pemblokir reset (Task F; RUN-02, RUN-11)

Backend [kode `countResetBlockers`]: `OPEN_ORDERS` (QUEUED, PENDING_ACK, WORKING, PARTIALLY_FILLED, UNKNOWN), `ACTIVE_RESERVATIONS`, `UNSETTLED_FILLS`, `PENDING_TRANSFERS`; `details` = `[{ blocker, count }]` untuk yang > 0. OpenAPI hanya berkata "open orders, reservations, unsettled trades or pending transfers; `details` lists them". Daftar itu **tidak diasumsikan lengkap**.

**Temuan baru (RUN-11), dibuktikan dengan HTTP client + normalizer nyata:** `errorNormalizer.normalizeDetails` hanya menyimpan entri berbentuk `{ location, field, issue, message }` (kosong → dibuang). Entri `{ blocker, count }` dari backend **dibuang seluruhnya**: `error.details.fieldErrors === []` untuk `RUN_RESET_BLOCKED` [uji: servis dan pengendali]. Jadi **tidak ada jumlah, nama pemblokir, atau id order yang sampai ke layar**, dan tidak ada yang dikarang (null tidak menjadi nol; tidak ada order fiktif). Normalizer **tidak diubah** (infrastruktur bersama dan terkait pagar keamanan "hanya primitif aman"; tes arsitektur memastikan ia tidak menyebut `blocker`). Penjelasan yang ditampilkan: kalimat OpenAPI dalam kata umum ("order terbuka, dana yang masih ditahan, transaksi yang belum diselesaikan, atau transfer yang menunggu. Rincian jumlahnya belum dapat ditampilkan di sini"), dengan "Lihat order terbuka" sebagai navigasi (bukan pemeriksaan). Membaca jumlah memerlukan keputusan: perubahan normalizer bersama atau kontrak publik untuk `details` (RUN-02/RUN-11).

## 42. Transport tulis (Task G)

`src/services/runCreationApi.js`: tepat **satu** `.post(`, ke `/accounts/{id}/runs`; `auth:'bearer'`, `replay:'never'`, header `Idempotency-Key`, generasi auth dibawa, tanpa loop, tanpa pembuatan kunci, menolak permintaan/kunci tak valid sebelum kirim. Hanya **201** dengan identitas yang sama (akun sama; `previousPaperRunId` = run yang dimaksud; run baru ≠ run lama) yang dipercaya; selain itu `INVALID_RESPONSE` + `outcomeUncertain` (server mungkin sudah membuat run). Tidak ada refresh+replay POST dan tidak ada perubahan siklus auth; **tidak ada getter transport tulis produksi** (SUB-14). Tidak terhubung ke runtime pelanggan.

## 43. Hasil tidak pasti dan pemulihan receipt (Task H, I)

Diuji: timeout setelah server membuat run, koneksi putus, respons hilang, 201 tak terbaca, 201 tak cocok (akun lain, run lain, run baru = run lama, tanpa id), sukses bukan 201, server tak tersedia, klik ganda, logout saat berjalan, ganti run saat berjalan. Klasifikasi: **dikonfirmasi dibuat** hanya dari bukti server (201 sah atau receipt); **dikonfirmasi ditolak** hanya dari penolakan tegas; selain itu **tidak pasti**. Tampilan yang masih menunjukkan run lama **bukan** bukti gagal; tidak ada POST otomatis.

`src/services/runCreationRecoveryApi.js` (hanya dua pembacaan): `GET /requests/{key}?operation=RESET_RUN` dan `GET /accounts/{id}`.

- Receipt dipercaya bila `operation === 'RESET_RUN'`, kunci sama, `COMPLETED` dengan `httpStatus 201` dan `response` berupa run baru untuk **permintaan yang sama** (akun, `previousPaperRunId`), `resourceKey` (bila ada) = id run baru; atau `REJECTED` dengan 409/422 + kode. Skema `response` tidak ada di OpenAPI (RUN-10/SUB-18) sehingga divalidasi ketat; bidang tak dikenal dibuang.
- 404 bukan hasil; kegagalan membaca receipt tidak membuat kunci; kegagalan autentikasi saat pemulihan tetap `OUTCOME_UNCERTAIN` (`RECOVERY_AUTH_REQUIRED`), **bukan** `AUTH_REQUIRED`.
- **Aturan atribusi:** hanya **receipt** yang menyatakan bahwa permintaan *ini* memulai run. Run lain yang kini aktif tanpa receipt hanyalah **observasi** (`{activeRunId, replacedRunStatus, runCount}`: identitas dan status, tanpa angka); keadaan tetap tidak pasti; run lama yang masih aktif juga bukan bukti gagal [uji].
- Receipt COMPLETED dicocokkan dengan daftar run akun: run baru terdaftar **dan** run yang diganti `ARCHIVED` → `CREATED` (`RECEIPT_AND_ACCOUNT`); tidak cocok → `RECEIPT_ACCOUNT_CONTRADICTS` (tidak diputuskan, observasi ditampilkan); akun gagal dibaca → `CREATED` dari receipt (`lookup: UNAVAILABLE`); run baru yang sudah diarsipkan reset **berikutnya** bukan kontradiksi.
- Pembaca daftar run adalah **salinan kecil** `normalizeAccountRunsView` di `newRunContract.js` (lebih ketat: run ganda, status bukan ACTIVE/ARCHIVED, id tak valid menolak seluruh jawaban), bukan impor `portfolioApi`/`portfolioContract`: tes arsitektur Batch 12 melarang apa pun di luar Portofolio mengenalnya (terbukti: impor `portfolioApi` menggagalkan tes itu pada lari penuh pertama). Duplikasi dicatat (RUN-13).

## 44. Isolasi akun/run/sesi (Task J)

Kunci konteks `authGeneration:accountId:runId` (tanpa generasi workspace; A→B→A menemukan attempt A kembali) di `newRunContext.js`. Diuji dengan pengendali, servis, HTTP client, dan transport auth nyata:

| Peristiwa | Hasil |
|---|---|
| klik ganda | 1 POST, 1 kunci, 1 run |
| akun A → B saat permintaan A berjalan | jawaban A tidak tampil di B; kembali ke A menemukan hasilnya |
| run 2 → 3 → 2 | konteks terpisah; kembali menemukan hasil |
| draf A dikonfirmasi di B | tidak mengirim apa pun |
| dua akun independen | dua kunci, dua status, dua run berbeda |
| logout saat berjalan | attempt dibuang, **dihitung** `lostOnSessionChange`, jawaban terlambat tidak tampil di sesi berikutnya |
| login ulang setelah tidak pasti | attempt hilang; `recover()` gagal tertutup `NO_ATTEMPT`; **tidak ada kunci pengganti**; run di server tetap ada (dinyatakan hilang pegangan, bukan disembunyikan) |
| draf (belum ada kunci) dibuang sesi | tidak dihitung hilang |
| jawaban atau galat terlambat setelah konteks berpindah | dibuang |
| unmount | tidak menghentikan atau menandai apa pun; hasilnya ditemukan layar berikut; membersihkan UI tidak membatalkan run yang sudah dimulai |

## 45. Sinkronisasi run aktif (Task K)

`src/features/runCreation/runSync.js` — logika koordinasi **murni**, tanpa impor sama sekali (workspace diberikan sebagai argumen). Urutan (audit 15a §8 dan §11): (1) server mengonfirmasi (CREATED); (2) daftar run akun **dibaca lagi** dan harus menunjukkan run baru dan run lama `ARCHIVED`; (3) baru kemudian workspace memilih run baru dan bacaan lingkup-run diminta ulang (generasi workspace naik, hook baca membuang bacaan lama); (4) `GET /accounts` dibaca lagi oleh layar (disebut dalam `refresh`, tidak dilakukan).

Ditolak dengan alasan dan tanpa perubahan: `SESSION_CHANGED` (sukses basi setelah logout/login), `ACCOUNT_CHANGED` (workspace akun lain tidak disentuh), `RUNS_NOT_VERIFIED` (tidak memilih run baru berdasarkan POST saja, atau berdasarkan "ada run lain yang aktif"), `NEW_RUN_ALREADY_ARCHIVED`, `USER_VIEWING_OTHER_RUN` (pengguna sengaja melihat run lain: hanya `offer`). `applyRunSyncPlan(plan, workspace)` diuji terhadap **`useWorkspaceStore` nyata**: `setRuns` lalu `selectRun(baru)`, generasi naik, akun lain tak berubah, daftar akun tetap membawa `activeRun` lama sampai `GET /accounts` dibaca ulang.

**Yang ditunda (dan alasannya):** pemasangan ke store dari layar nyata akan membuat mutasi terjangkau dari runtime pelanggan. `applyRunSyncPlan` **tidak punya pengimpor** di aplikasi; `useWorkspaceStore` tidak berubah; pengendali hanya `syncPlan()` (membaca GET, mengubah apa pun tidak). Sisa pekerjaan (RUN-14): (a) pengendali menyimpan hasil dengan kunci run **yang diganti**, jadi setelah workspace memilih run baru hasilnya tidak lagi tampil di konteks itu (tuan rumah harus menahan hasil sampai ditutup); (b) pembaruan `accounts[].activeRun` memerlukan `GET /accounts` + `setAccounts` (tidak ada aksi store yang menambal satu akun); (c) pemicu ulang bacaan lingkup-run bergantung pada kenaikan generasi workspace, tanpa bus invalidasi (RUN-08).

## 46. UI konfirmasi dan hasil (Task L, M)

| FigCraft | Diimplementasikan | Tidak ditampilkan (alasan) |
|---|---|---|
| s42 "Mulai run baru?" | judul; "Run 2 ditutup dan run baru dibuka untuk akun ini."; Run yang ditutup (Run N, sejak tanggal bila ada); Riwayat run lama "Tetap tersimpan"; Modal awal run baru "Ditentukan server"; ditutup dan diarsipkan; tidak bisa diurungkan; alasan penolakan server dalam kata umum; "Batal" / "Mulai run baru" | **Modal awal run baru Rp10.000.000,00** (tak terbaca sebelum run ada: RUN-03); jumlah order terbuka dan "order 1042" (tak terbaca: RUN-11); biaya; dana dilepas; jumlah order dihapus (tidak ada) |
| s42 varian terblokir | `REJECTED BLOCKED`: kata umum + "Lihat order terbuka" (navigasi) | nama/jumlah pemblokir dan id order; pemblokir lain (fill belum settle, transfer) disebut dalam kalimat umum |
| s22 kartu "Run simulasi" | **tidak diubah**: tombol tetap nonaktif | — |
| tidak ada layar | dibuat (dari token yang ada): berhasil, tidak pasti, memeriksa, ditolak (diblokir, run berakhir, layanan tak tersedia), perlu masuk, tak dapat diperiksa | jalur sukses FigCraft tidak ada (RUN-06) |

Hasil `CREATED`: "Run baru dikonfirmasi server." + "Run N sudah ditutup dan riwayatnya tetap tersimpan. Run M dimulai." + baris yang **diberikan server**: Dimulai, "Modal awal (menurut server)", Versi aturan; yang tidak diberikan tidak ditampilkan. Tidak ada kas/posisi/kinerja run baru, tidak ada klaim penghapusan, tidak ada "reset selesai". Satu-satunya angka uang di seluruh UI = `startingCash` yang diberikan server di varian `created`/`created-recovered` (fixture memuat satu angka ilustratif `1234567.00`, bukan angka FigCraft).

Aksesibilitas: dialog modal (heading fokus awal, `inert`, kunci gulir, Tab terkurung, Escape, fokus kembali ke pemicu, klik backdrop tidak menutup dan tidak merebut fokus); tombol sibuk `aria-disabled`+`aria-busy` (bukan `disabled`); panel hasil: satu live region atomik, heading menerima fokus saat muncul/berubah kecuali langkah UNCERTAIN↔RECOVERING; makna tidak bergantung warna.

## 47. Atomic Design (Task N) dan keputusan

- Route/Controller → Service → HTTP client dan Page → Organism → Molecule → Atom dijaga; 18 tes arsitektur sumber memeriksa: tidak ada HTTP/store/auth/router/penyimpanan/timer di organisme, model, konteks, sinkronisasi; tepat satu POST; path run baru ditulis di satu tempat; tidak ada siklus; kunci hanya dari generator bersama dan hanya pengendali yang memintanya; `runSync.js` tanpa impor; tidak ada berkas run-creation yang mengimpor submission/cancellation/ticket/orders-privat.
- **Molekul bersama baru `DetailRow`** (`src/components/molecules`, 2 tes): baris `dt/dd` yang dipakai dialog dan panel baru; pin `components/index.test.js` diperluas satu nama. Ini mencegah **salinan ketiga** baris (ticket punya `TicketRow`, pembatalan punya `CancelRow`: CAN-11). Keduanya **tidak diubah** (kode disetujui; pemindahan perlu tes regresi, batch pembersihan).
- **Perilaku modal adalah salinan ketiga** (OrderReviewDialog, CancelOrderDialog, NewRunDialog): RUN-12; belum ada tempat bersama yang sah (hooks dibatasi tes Batch 6) dan mengekstraknya mengubah dua komponen yang disetujui.
- Folder terpisah `features/runCreation`; `features/portfolio` dan `RunCard` tidak diubah (tes arsitektur Batch 12 mengunci mereka). Pratinjau dev ke-4 `?runPreview=` di `StockDetailRoute` (gerbang `import.meta.env.DEV && mock`, `lazy`), pin `market.architecture` diperluas satu entri. Pin `submission.architecture` (pengimpor sah `idempotencyKey.js`) diperluas dengan **empat berkas run-creation bernama**; pin `placeOrderContract` tidak diubah.
- Rekayasa tes (pelajaran 15b): semua tes logika/servis/pengendali/sinkronisasi memakai lingkungan `node`; jsdom hanya untuk UI.

## 48. Mock terisolasi (Task O) dan hasil uji

`src/test/newRunMock.js` (tidak diimpor aplikasi; tidak ada handler `/runs` di `src/mocks`). Asal perilaku tertulis di kepala berkas: **[OpenAPI]** path, header, badan wajib strict, 201, 409 `RUN_RESET_BLOCKED`/`PAPER_RUN_CLOSED`, replay dengan `Idempotency-Replayed`, `IDEMPOTENCY_KEY_REUSED`, receipt `RESET_RUN`, 404; **[kode]** empat pemblokir, `details` `[{blocker,count}]`, 404 akun/run, `ACCOUNT_NOT_ACTIVE`, arsip + run baru ACTIVE berid berikutnya, receipt untuk 201 dan 409 tersimpan; **mekanisme tes** direktif, `setBlockers`, `archiveBehindBack` ("tab lain"), id, tanggal, kas awal ilustratif `1000000.00`.

Hasil: baseline 180/5.279 → **191/5.600** (+11 berkas, +321 test): kontrak 37, model 67, sinkronisasi 15, servis tulis 32, servis baca 21, pengendali 58, dialog 16, panel hasil 33, pratinjau 22, arsitektur 18, `DetailRow` 2. ESLint bersih. Build `real` berhasil. Tiga lari penuh berturut-turut pada kode akhir lulus (62,5 / 62,1 / 60,6 dtk); F-17, F-25, F-26 tidak muncul dan tetap OPEN (tidak ditutup berdasarkan lari yang lulus; tidak ada timeout dinaikkan).

Lari penuh **pertama** gagal satu tes arsitektur (impor `portfolioApi` dari servis pemulihan melanggar pagar "tidak ada yang mengenal Portofolio" Batch 12); dibetulkan dengan pembaca lokal yang lebih ketat (§43), bukan dengan melonggarkan pagar.

## 49. Isolasi produksi, aksesibilitas, responsif (Task P, Q)

1. **Sumber** (`runCreation.architecture.test.js`): tidak ada berkas aplikasi di luar fitur yang mengimpor servis/pengendali/konteks/model; `runSync` hanya diimpor pengendali dan `applyRunSyncPlan` tidak punya pengimpor; organisme dan fixture hanya lewat pratinjau, yang hanya diimpor `StockDetailRoute` di balik gerbang; `RunCard` tetap `DeferredAction` tanpa `onClick`; `routes.jsx`, `useWorkspaceStore`, auth/transport/http/normalizer tidak menyebut run creation; `readTransport` tetap GET-saja; API mock aplikasi tanpa handler `/runs`.
2. **Bundel `VITE_API_MODE=real`**: daftar token diperluas (servis, pengendali, sinkronisasi, pratinjau, `RESET_RUN`, `RUN_RESET_BLOCKED`, `currentPaperRunId`, kalimat hasil, angka ilustratif `1234567`): tidak ada yang ditemukan; hanya tombol nonaktif lama ("Memulai run baru belum tersedia", "Mulai run baru") masing-masing sekali. Satu `localStorage` dan kunci `bions:auth:*` adalah milik auth Batch 8 (bukan baru).
3. **Mutasi**: gerbang `DEV` pratinjau dilepas, servis diimpor di `PortfolioRoute`, dan `RunCard` diberi `onClick` → empat tes sumber **dan** tes bundel gagal; berkas dikembalikan dan diverifikasi identik.

Chromium (pratinjau T3, server dev mock, 16 varian): lebar **1440, 1280, 768, 390, 320 px**: tanpa overflow dokumen, 0 teks terpotong, tombol ≥ 44 px, satu `h2`; lebar panel 480 (≥ 768), 358/343 (390), 273/258 (320). Pada 320×640 tujuh varian lebih tinggi dari layar (tertinggi 772 px) dan menggulir di dalam; heading terlihat saat dibuka (atas 36 px) dan tombol terakhir yang difokuskan berada di dalam layar (560–604 dari 640). **Keyboard nyata:** dialog dibuka dengan `inert` pada 2 saudara dan `overflow:hidden`; Tab/Shift+Tab terkurung antara "Batal" dan "Mulai run baru" (cincin fokus 3 px teal); klik backdrop tidak menutup dan fokus tetap di tombol; Escape menutup dan memulihkan `inert`/`overflow`; pada hasil tidak pasti Tab → "Kembali" → "Periksa status" (deskripsi = peringatan), Enter → "Memeriksa…" dengan **elemen yang sama** tetap fokus (`aria-disabled=true`, `aria-busy=true`, `disabled=false`), live region "Sedang memeriksa ke server. Tidak ada permintaan run baru yang dikirim.", Enter kedua diabaikan. **REAL SCREEN READER — NOT TESTED.** Tidak ada klaim WCAG.

**Masalah lingkungan (bukti, tanpa asumsi sebab):** server dev yang sudah berjalan di port 5173 (PID 62228, dibuat 08:32:24, bukan milik sesi ini) menjawab `504 Outdated Optimize Dep`; `node_modules/.vite/deps` **tidak ada** dan terdapat **176 folder `deps_temp_*`** sisa (git-ignored). Pada sesi 15c server 5173 sudah tidak aktif (tidak dimatikan oleh sesi ini). Penyebab tidak dibuktikan; hipotesis yang konsisten dengan bukti: beberapa proses Vite dan build/tes bersamaan dengan optimizer yang terputus (termasuk server pengukuran yang dimatikan paksa). Folder tidak dihapus (bukan permintaan; cache). Saran: hapus `node_modules/.vite` lalu restart server dev. Server pengukuran 15c berjalan di 5174 dengan `--bypass-lock` dan dimatikan.

## 50. Keterbatasan dan penghalang aktivasi

Tidak ada run baru pelanggan. Penghalang: SUB-14 (transport tulis produksi, kebijakan POST 401), SUB-02/04/12/18, TKT-01/02, RUN-02/03/10/11 (kontrak/normalizer untuk pemblokir dan modal awal), RUN-14 (pemasangan sinkronisasi dan tuan rumah hasil), backend nyata belum diuji (hanya mock mengikuti OpenAPI/kode), pembaca layar nyata, dan semua CAN yang berlaku untuk aktivasi.


---

# Batch 15d — Hardening akhir pembatalan order dan run paper baru

**Status: READY FOR REVIEW.** Lingkup: audit akhir dan hardening. **Tidak ada** pembatalan, run baru, Review, atau Submit yang diaktifkan untuk pelanggan; tidak ada pemanggil mutasi produksi; tidak ada fungsi baru di luar lingkup. Batch 16 tidak dimulai.

Penanda bukti: **[OpenAPI]**, **[kode]** (backend dibaca, tidak dijalankan), **[FE]**, **[uji]** (mock terisolasi; bukan bukti perilaku backend nyata).

## 51. Baseline dan sumber

- Baseline terverifikasi di awal: 191 file / 5.600 test lulus; inventaris awal (558 berkas) identik dengan akhir 15c (tidak ada drift).
- Dibaca ulang: seluruh modul Batch 15 (kontrak, model, rekonsiliasi, sinkronisasi, servis tulis dan baca, pengendali, dialog, panel), `errorNormalizer`, `httpClient`, `authTransport`, `requestContext`, `useWorkspaceStore`, `orderStatus`, serta OpenAPI untuk `POST /orders/{orderId}/cancel`, `POST /accounts/{accountId}/runs`, `GET /requests/{key}`, `GET /orders/{id}`, `GET /accounts/{id}`.
- Dokumen `BIONS-Frontend-Batch-Plan.md` dan `Implementation_Guide_Frontend.md` tetap tidak ditemukan; isinya tidak diasumsikan.

## 52. Audit kontrak mutasi (Task B)

| | Pembatalan | Run baru |
|---|---|---|
| Metode dan path | `POST /orders/{orderId}/cancel` [OpenAPI] | `POST /accounts/{accountId}/runs` [OpenAPI] |
| Header | `Idempotency-Key` UUID wajib; Bearer | sama |
| Badan | opsional `{expectedVersion ≥ 0}`, strict; FE selalu mengirim objek JSON (`{}` atau `{expectedVersion}`), tidak pernah badan absen (CAN-10) | **wajib** `{currentPaperRunId}`, strict |
| Sukses | 200 `Order`; FE hanya percaya order yang sama (id, akun, run), status `CANCELED`, versi dan isian tidak mundur | 201 `{accountId, previousPaperRunId, paperRunId, startedAt, rulesVersion, startingCash}`; FE hanya percaya identitas yang cocok, run baru ≠ run lama |
| Galat di OpenAPI | 404, 409 (`ORDER_NOT_CANCELABLE`, `VERSION_CONFLICT`); lain dari kode | 409 (`RUN_RESET_BLOCKED`, `PAPER_RUN_CLOSED`); lain dari kode |
| Tidak diciptakan FE | biaya, dana dilepas, tanggal settle, isian dibalik | kas awal sebelum run ada, posisi, kinerja, jumlah order |

Ketidaksesuaian yang tercatat (bukan diperbaiki): OpenAPI hanya mendaftar 404/409 untuk cancel dan 201/409 untuk run (CAN-02); `details` `RUN_RESET_BLOCKED` di backend `[{blocker,count}]` ≠ skema `Error.details` (RUN-02); status layak batal dan ejaan `CANCELED` dari kode (CAN-01). Tidak ada bukti kontrak baru ditemukan, sehingga `backend-dependencies.md` tidak diubah.

## 53. Audit idempotency (Task C)

Seluruh sepuluh poin diaudit dalam satu berkas, `src/features/transactionAudit.test.jsx`, dengan servis, HTTP client, transport auth, dan pengendali nyata terhadap mock terisolasi:

1-3. satu niat satu kunci; dua niat dua kunci; klik ganda satu permintaan (kedua transaksi). 4. tidak ada POST otomatis setelah jawaban tidak pasti atau ditolak (delapan skenario). 5. tidak ada pembuatan kunci pengganti (`newKey` dipanggil sekali walau ada retry, confirm ulang, open, dismiss, recover). 6. payload berubah tidak dapat memakai kunci: kunci yang bertabrakan ditolak model (`NEW_INTENT_NEEDS_NEW_KEY`) dan **tidak ada permintaan kedua**. 7. cakupan kunci per operasi: server [OpenAPI teks]; di FE, tiap servis menolak permintaan operasi lain dan pemulihan menanyakan operasinya sendiri (`CANCEL_ORDER`, `RESET_RUN`). 8. penolakan tersimpan diputar ulang untuk kunci+permintaan yang sama; hanya niat baru dengan kunci baru yang bisa berhasil. 9. isolasi konteks: attempt akun 1 tidak terlihat di akun 5. 10. **konsekuensi kunci hilang dinyatakan, bukan disembunyikan**: setelah sesi berubah pegangan hilang dan dihitung; niat baru mendapat kunci baru dan **keadaan server** menjadi pelindung untuk dua operasi ini (order dibatalkan sekali; run diganti sekali, `PAPER_RUN_CLOSED`). Ini **bukan** klaim untuk pengiriman order: SUB-04/SUB-12 tetap OPEN dan tidak ada penyimpanan persisten baru.

## 54. Audit mesin status (Task D)

Matriks **setiap status × setiap peristiwa** untuk kedua model (11 peristiwa × 9 keadaan masing-masing): pasangan yang diterima persis tabel sah; tidak ada jalan buntu; keadaan berjalan/tidak pasti tidak punya `DISMISS`, `RETRY`, atau `OPEN`; kedua model sebangun (hanya nama keadaan berjalan dan selesai yang berbeda). Timeout tidak pernah menjadi `REJECTED`/selesai; receipt hilang, kegagalan auth saat pemulihan, jaringan, dan 503 saat pemulihan selalu `OUTCOME_UNCERTAIN`.

**Cacat nyata yang ditemukan dan diperbaiki (CAN-16, RUN-16):**
- *Attempt macet berjalan selamanya* bila model menolak jawaban (jawaban "sukses" yang bukan milik attempt, atau hasil pemulihan yang ditolak): `DISMISS`/`RETRY` ditolak saat berjalan dan `RECOVER` butuh UNCERTAIN, jadi tidak ada jalan keluar. Tidak terjangkau lewat servis yang ada (servis memeriksa identitas yang sama), tetapi kontrak antar-lapisan tidak dijaga. Sekarang jawaban yang ditolak diubah menjadi `OUTCOME_UNCERTAIN` (jawaban tak terbaca), kunci dipertahankan untuk pemulihan eksplisit.
- *Pendengar (layar) yang melempar galat* dalam `notify()` sebelum `await` pertama `send` membuat attempt macet di `CANCELLING`/`CREATING` tanpa permintaan terkirim. Sekarang tiap pendengar diisolasi dan kegagalannya **dihitung** (`listenerFailures()`), bukan disembunyikan dan bukan dilempar ke dalam transaksi.
- `lostOnSessionChange()` menghitung attempt yang hilang hanya pada pemanggilan metode lain berikutnya; kini ia memangkas dulu sehingga sesi yang baru berubah langsung terhitung.
Semuanya diuji (`transactionAudit.test.jsx`).

## 55. Pemulihan receipt (Task E)

`CANCEL_ORDER` dan `RESET_RUN` diaudit: operasi, kunci, sumber daya (order; run baru), akun/run yang cocok, validasi `response` (skema tak ada di OpenAPI: CAN-06/RUN-10, divalidasi ketat), kepemilikan (receipt pengguna lain = 404), retensi tak dinyatakan (SUB-02), 404 ambigu, receipt terlambat (diuji: pemeriksaan yang timeout lalu diulang menemukan hasilnya, dan penolakan tersimpan yang selesai setelah timeout ditemukan lewat receipt), respons hilang, timeout pemulihan. **Tidak ada POST selama pemulihan** (diuji: jumlah POST tetap satu), **tidak ada kunci baru**, dan **tidak ada kesimpulan dari order/run yang kebetulan cocok**: order `CANCELED` atau run lain yang aktif tanpa receipt hanyalah observasi; receipt yang bertentangan dengan keadaan sekarang tidak diputuskan (`…CONTRADICTS`). Kegagalan autentikasi saat pemulihan tetap `OUTCOME_UNCERTAIN` (`RECOVERY_AUTH_REQUIRED`), tidak pernah `AUTH_REQUIRED`.

## 56. CAN-03 `VERSION_CONFLICT` (Task F)

Kedua makna ([kode]: tersimpan dan sementara) diuji ulang: tidak ada retry otomatis; `retry()` ditolak untuk keduanya; kunci lama tidak pernah dipakai dengan `expectedVersion` berubah; `reread()` hanya GET dan menolak bacaan lebih lama dari yang dilihat pengguna; kelayakan sadar versi; konfirmasi baru eksplisit; kunci baru hanya untuk niat baru. **Attempt sebelumnya yang masih tidak pasti tidak dapat digantikan diam-diam**: `open()` ditolak (`UNRESOLVED`) dan `dismiss()` ditolak (diuji pada kedua pengendali dan pada matriks). **CAN-03 tetap OPEN**: backend tidak membedakan kedua makna dengan kode.

## 57. CAN-08 rekonsiliasi versi (Task G)

`reconcileOrder` diaudit dengan **matriks 32.400 kombinasi** status × versi (termasuk `null`) × isian untuk order yang diketahui dan bacaan baru. Invarian yang dibuktikan: hasil selalu salah satu dari dua bacaan (tidak pernah dibuat); versi valid yang lebih rendah tidak pernah diterima; versi hilang tidak pernah dianggap 0 (selalu "tidak dapat dibandingkan"); order selesai tidak pernah diubah/dibuka kembali oleh bacaan apa pun; versi sama dengan isi berbeda tidak pernah diterima; order, akun, atau run lain tidak pernah diterima. **Tidak dipasang ke Detail/Daftar order** dan polling tidak disentuh: CAN-08 tetap `PARTIALLY RESOLVED`.

## 58. RUN-11 normalizer galat (Task H)

**Struktur mentah** [kode]: `details` = `[{ blocker, count }]`. **Skema OpenAPI** `Error.details`: `[{ location, field, issue, message }]`. **Keluaran normalizer** (`normalizeDetails`): array → hanya entri dengan `field`/`issue`/`message`; objek → hanya nilai primitif. Entri `{blocker,count}` **dibuang seluruhnya** (karakterisasi teruji di `blockerDetails.test.js`, dengan `createApiError` nyata). Konsumen normalizer: `appError`, `authTransport`, `httpClient`, `refreshCoordinator`, `refreshLock` (semua jalur HTTP aplikasi). Kebutuhan UI: hanya kalimat umum (tidak ada angka/id yang boleh diciptakan).

| | A. Pesan umum aman (sekarang) | B. Jalur galat terstruktur sempit |
|---|---|---|
| Dukungan kontrak | memadai: kalimat OpenAPI | **tidak ada**: bentuk `{blocker,count}` tidak ada di OpenAPI |
| Kompatibilitas mundur | penuh (tidak ada perubahan) | normalizer dipakai semua jalur HTTP; perubahan menyentuh ratusan tes dan jalur auth |
| Kebocoran data sensitif | tidak ada | risiko: meneruskan objek server mentah; harus daftar-putih ketat per kode |
| Risiko regresi | nol | sedang–tinggi (infrastruktur bersama, F-17/25/26 terkait waktu) |
| Kompleksitas | rendah | sedang (jalur baru + skema + tes) |

**Rekomendasi: A sekarang**, ditambah permintaan ke backend (bukan perubahan FE): kirim blocker sebagai butir yang **sesuai skema `Error.details`** (mis. `{location:'body', field:'OPEN_ORDERS', issue:'RUN_RESET_BLOCKER', message:…}`) atau dokumentasikan skema baru di OpenAPI. Jika backend menyesuaikan, normalizer **yang ada sudah meneruskannya tanpa perubahan kode** (diuji), dan FE baru perlu memutuskan cara menampilkan teks server yang aman. **Normalizer tidak diubah otomatis; RUN-11 tetap OPEN** karena detail pemblokir tidak didukung OpenAPI. Tidak ada jumlah atau id order yang dikarang.

## 59. RUN-14 sinkronisasi run aktif (Task I)

`runSync.js` diaudit pada sepuluh poin: (1) pembuatan dikonfirmasi server; (2) daftar run akun dibaca lagi; (3) keanggotaan run baru diverifikasi; (4) run lama `ARCHIVED`; (5) pemilihan workspace aman; (6) bacaan lingkup-run diminta ulang; (7) jawaban basi ditolak; (8) pergantian akun aman; (9) logout aman; (10) pilihan pengguna atas run arsip dipertahankan. Bukti baru 15d (terhadap **`useWorkspaceStore` nyata**): pengendali **tidak mengubah apa pun** di workspace (snapshot dan `requestContext` identik sesudah pembatalan terkonfirmasi, run baru terkonfirmasi, dan sukses sesi lama); run lama tetap terpilih sampai pemanggil menerapkan rencana; menerapkan rencana yang terverifikasi **mengubah** string `requestContext` (itulah cara bacaan run lama dibuang); pengguna yang sengaja melihat run arsip tidak dipindah. **Pemasangan runtime tidak dilakukan** (akan membuat mutasi terjangkau): **RUN-14 tetap DEFERRED**; tidak ada pergantian run optimistis.

## 60. Pemblokir reset (Task J)

Dari [kode `countResetBlockers`]: `OPEN_ORDERS` (QUEUED, PENDING_ACK, WORKING, PARTIALLY_FILLED, UNKNOWN), `ACTIVE_RESERVATIONS`, `UNSETTLED_FILLS` (settlement ≠ SETTLED), `PENDING_TRANSFERS`. UI: kalimat umum yang menyebut keempat kategori (dari kalimat OpenAPI); **tidak** menyiratkan bahwa hanya order terbuka yang memblokir (RUN-04); tidak ada jumlah, tidak ada id order, tidak ada null-sebagai-nol (karena tak ada yang dibaca). Daftar tidak diasumsikan lengkap. RUN-02, RUN-04, RUN-11 ditinjau: RUN-02 dan RUN-11 OPEN (kontrak), RUN-04 OPEN (UX).

## 61. Keputusan komponen ganda (Task K)

Kriteria: abstraksi benar-benar dapat dipakai ulang; perilaku publik tidak berubah; tanpa impor privat lintas fitur; tanpa melemahkan pagar arsitektur; tanpa refaktor tak terkait; ada cakupan regresi.

| Temuan | Keputusan | Alasan |
|---|---|---|
| **CAN-11** baris ganda | **Sebagian diekstraksi**: `CancelRow` dihapus, dialog dan panel pembatalan memakai `DetailRow` bersama | markup identik (dicek skrip sebelum dihapus); cakupan: tes dialog/panel pembatalan (rendering `dt/dd`) + tes arsitektur; tanpa impor lintas fitur. **`TicketRow` tetap**: tes Batch 13b mengunci daftar berkas dan melarang fitur lain mengimpornya |
| **RUN-12** perilaku modal ×3 | **Ditunda** (utang teknis tercatat) | menyentuh `OrderReviewDialog` yang disetujui dan dipin tes regex sumber; tempat bersama belum sah (hooks dibatasi Batch 6); ekstraksi sebagian meninggalkan dua pola |
| **RUN-13** pembaca run akun ganda | **Ditunda** | pagar Batch 12 melarang apa pun di luar Portofolio mengenalnya; ekstraksi memaksa mengubah kode Portofolio yang disetujui |

## 62. Isolasi akun/run/sesi (Task L)

Diuji ulang pada kedua transaksi dengan servis, HTTP client, transport, dan store nyata: A→B, A→B→A, run 1→2, logout, login ulang, sesi kedaluwarsa (generasi berubah), sukses/galat terlambat, unmount, banyak attempt independen. Tambahan 15d: **sukses sesi lama tidak mengubah workspace sesi baru** (attempt dibuang, tidak ada rencana, snapshot workspace identik); pembersihan UI bukan pembatalan di server (unmount tidak menghentikan atau menandai apa pun).

## 63. Presentasi hasil (Task M)

Seluruh varian pembatalan (15) dan run baru (16) diperiksa dengan regex terlarang di tes panel/dialog dan di tes arsitektur sumber: tidak ada dana dilepas, biaya, settle, saldo kas, posisi, kinerja, penghapusan, atau "dibatalkan sebagian"; satu-satunya angka uang di seluruh UI adalah `startingCash` dari server pada varian `created` ("menurut server"). Hanya data terkonfirmasi server yang tampil; observasi dilabeli fakta tentang order/akun, bukan hasil.

## 64. Aksesibilitas dan responsif (Task N, O) — Chromium, kode akhir

- **Lebar 1440, 1280, 768, 390, 320 px × 31 varian** (15 pembatalan + 16 run baru): tanpa overflow dokumen, 0 teks terpotong, tombol ≥ 44 px, satu `h2`; lebar panel 480 (≥ 768), 358/343 (390), 288/273/258 (320). Pada 320×640 hanya `uncertain-observed` pembatalan (738 px) dan tujuh varian run baru (tertinggi 772 px) yang menggulir di dalam; tombol terakhir yang difokuskan terlihat.
- **Keyboard nyata (kedua dialog):** fokus awal di heading; halaman belakang `inert` (2 saudara), `overflow:hidden`; Tab terkurung (tiga Tab kembali ke "Tetap aktif"/"Batal"), cincin fokus 3 px teal; klik backdrop tidak menutup dan fokus tetap; Escape menutup dan memulihkan `inert`/`overflow`. **Hasil tidak pasti (kedua panel):** Tab ke "Periksa status", Enter → "Memeriksa…" dengan **elemen yang sama** tetap fokus (`aria-disabled=true`, `aria-busy=true`, `disabled=false`) dan live region berubah.
- **REAL SCREEN READER — NOT TESTED.** Tidak ada klaim WCAG.
- **FigCraft:** s39 dilihat sebagai tangkapan layar pada 1440 px dan dibandingkan strukturnya; s40 dan s42 dibandingkan dari teks pratinjau terhadap gambar yang dibaca di 15a (tidak diambil ulang). Klasifikasi: **s39 MATCH** pada struktur (judul, "Order 1042, Beli DEMO-A", baris status/terisi/sisa, peringatan, dua tombol) dan **ACCEPTABLE ADAPTATION** untuk baris "Dana yang dilepas" (dihapus: tak ada di kontrak, CAN-05) dan kalimat peringatan (disesuaikan dengan `expectedVersion`); **s40 ACCEPTABLE ADAPTATION** (banner dan status ada; lencana "Dibatalkan sebagian" diganti kalimat dan status "Dibatalkan"; panel dana dan tanggal settle **DEFERRED**); **s42 ACCEPTABLE ADAPTATION** (modal awal "Ditentukan server", pemblokir umum tanpa nama/jumlah order) dan keadaan lain tanpa layar FigCraft **DEFERRED** (CAN-09, RUN-06). Tidak ada REGRESSION. Tidak ada klaim setara piksel.

## 65. Atomic Design dan isolasi produksi (Task P, Q)

- Route/Controller → Service → HTTP dan Page → Organism → Molecule → Atom dijaga; tes arsitektur sumber (cancel 17, run 18) lulus setelah migrasi `DetailRow`; tidak ada siklus, tidak ada impor lintas fitur privat, tidak ada HTTP/auth/store di presentasi.
- **Isolasi produksi** (tiga bukti): (1) **sumber**: tes arsitektur kedua fitur + pagar lama; (2) **perilaku** (baru): `activationGuard.test.jsx` merender komponen nyata dan membuktikan **Cancel Order, Start New Run, Order Review, dan Order Submit** nonaktif, berpenjelasan, dan tidak mengirim apa pun saat diklik/ditekan (juga di tiap keadaan kartu/varian dialog); (3) **bundel** `VITE_API_MODE=real`: tidak ada token servis/pengendali/sinkronisasi/pratinjau/`CANCEL_ORDER`/`RESET_RUN`/`currentPaperRunId`/`expectedVersion`/angka ilustratif; hanya tombol nonaktif lama ada (masing-masing sekali); satu `localStorage` dan kunci `bions:auth:*` milik Batch 8. **Mutasi**: tombol pembatalan diberi `onClick` + `fetch` dan `DeferredAction` dilepas `disabled` → lima tes (perilaku dan sumber) gagal; dikembalikan dan diverifikasi identik.

## 66. RUN-15 lingkungan Vite (Task R)

**Keadaan awal:** tidak ada server dev untuk proyek ini (server 5173 sesi sebelumnya sudah tidak ada); port 5170–5180 bebas; satu-satunya proses node lain milik proyek lain (Expo). `node_modules/.vite` berisi 176 folder `deps_temp_*` sisa tanpa `deps`.

**Reproduksi (bukti):** (1) satu server dev baru membuat `deps` dan menjawab 200; (2) `vite build` CLI biasa **tidak** mengganggu `deps`; (3) menjalankan **hanya** `productionIsolation.test.js` dengan server dev hidup mengubah `deps` dari ada menjadi **hilang** dan menambah satu `deps_temp_*`. Tes itu memanggil `createServer({ root })` dan `build({ root })` di dalam proses vitest (NODE_ENV=test) dengan `node_modules/.vite` milik proyek. **Penyebab (terbukti oleh reproduksi):** optimizer server dalam-proses itu melihat hash konfigurasi berbeda dari server `npm run dev` dan menghapus `deps` miliknya, lalu berhenti sebelum membangun ulang; server dev yang berjalan kemudian menjawab `504 Outdated Optimize Dep`. Ini **cacat lingkungan/tes, bukan cacat aplikasi**.

**Perbaikan bertarget (bukti ada):** tes itu kini memakai `cacheDir` sementara miliknya (untuk `build` dan `createServer`, dibersihkan di `afterAll`). Verifikasi: dengan server dev hidup, tes isolasi dan **suite penuh** dijalankan; `deps` tetap ada, jumlah `deps_temp_*` tidak bertambah (180 sebelum dan sesudah), dan URL yang diberikan server dev tetap 200. Konfigurasi Vite tidak diubah. Hal yang tidak dilakukan: `node_modules/.vite` tidak dihapus, proses sesi lain tidak dimatikan, tidak ada pembersihan cache agresif. **Sisa:** 180 folder `deps_temp_*` lama tetap ada (git-ignored). **Prosedur bertarget bila 504 muncul lagi:** hentikan server dev milik sendiri; hapus **hanya** `node_modules/.vite`; jalankan ulang `npm run dev`; jika berulang, periksa proses Vite lain yang memakai proyek yang sama dan jangan menjalankan dua server dengan `--bypass-lock` pada cache yang sama.

**Catatan beban:** satu lari suite penuh dengan server dev hidup (74 dtk) gagal tiga tes peka-waktu; tanpa server dev lulus. Ini kelas F-17/F-25/F-26 di bawah beban tambahan, bukan cacat baru; tidak ada timeout dinaikkan.

## 67. Hasil uji

Baseline 191 file / 5.600 test → **194 file / 5.640 test** (+3 berkas, +40 test): `transactionAudit.test.jsx` 28, `activationGuard.test.jsx` 6, `blockerDetails.test.js` 6. Berkas yang ada berubah: kedua pengendali (CAN-16/RUN-16), kedua tes arsitektur/pengendali yang menyesuaikan, `productionIsolation.test.js` (cacheDir), `DetailRow` dan komponen pembatalan (CAN-11). ESLint bersih; build `real` berhasil. Lari penuh pada kode akhir (tanpa server dev hidup): **empat dari lima lulus penuh** (194 file / 5.640 test; 69,3 / 64,1 / 66,9 / 66,8 dtk); satu lari gagal dua tes peka-waktu kelas F-26 ("jawaban terlambat akun A" dan "menampilkan order dari mock", tes pertama setelah render penuh). Sebelum perampingan matriks CAN-08 (32.400 kombinasi, kini 36 ms dengan satu `expect` akhir): tujuh lari, lima lulus dan dua gagal satu tes (`ordersPolling.integration`, `portfolio.integration`). **Eksperimen kontrol: tanpa tiga berkas tes baru 15d (191 file / 5.600 test), dua dari empat lari juga gagal** pada tes kelas yang sama (`reviewPreview`, `resultPreview`, "Total ekuitas"), dua lainnya lulus. Jadi kegagalan berselang pada kondisi mesin hari ini **bukan disebabkan tes 15d**; tetapi tidak dibuktikan penyebabnya (beban mesin: proses lain berjalan; CPU 26% terukur). F-17, F-25, F-26 **tetap OPEN**; tidak ada timeout dinaikkan dan tidak ada temuan ditutup dari lari yang lulus. Kegagalan terjadi pada tes dengan batas `findBy` 3 detik di bawah beban, konsisten dengan deskripsi F-26.

## 68. Keterbatasan dan penghalang aktivasi

Tidak ada transaksi pelanggan. Penghalang aktivasi Batch 14–15: SUB-14 (transport tulis produksi, kebijakan POST 401), SUB-02/03/04/12/18, TKT-01/02, CAN-01/02/03/05/06, RUN-02/03/10/11, RUN-14 (pemasangan sinkronisasi dan tuan rumah layar), CAN-14, rekonsiliasi belum dipasang ke layar order (CAN-08), backend nyata belum diuji, pembaca layar nyata, dan temuan waktu F-17/F-25/F-26.
