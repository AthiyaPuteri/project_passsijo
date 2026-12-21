# Batch 17 — Scope & Implementation Plan (PERENCANAAN; BELUM ADA IMPLEMENTASI)

**Status:** READY FOR REVIEW. Tidak ada kode, tes, atau konfigurasi yang diubah untuk dokumen ini.
Urutan eksekusi mengikuti keputusan user: 1–15 selesai → 16a selesai → **17 (ini)** → 18–21 → 16b–16d → 22 → regresi akhir.

## 1. Sumber yang dipakai (semua dibaca langsung)

| Sumber | Apa yang diambil |
|---|---|
| `BIONS-Frontend-Batch-Plan.md` §3, §4, §5 Tahap D | Batch 17 = "Watchlist, dokumen PDF, notifikasi, settings"; tahap D "sesuai scope"; folder: `features/documents`, `notifications`, `market/WatchlistsPage`; Settings di `accounts/SettingsPage` |
| `docs/BIONS-Frontend-Developer-Guide.md` §6 (rute), §7 (store), §8.2 (unduhan biner), §16 (dokumen), §18 (notifikasi/setelan), §23.3 (FE-FILE-02, FE-NOTICE-01), FE-D11 | Aturan perilaku |
| `backend/docs/openapi.yaml` (3.725 baris, READ ONLY) | Kontrak endpoint dan skema (bagian 3) |
| FigCraft (READ ONLY; screen diekstrak ke scratchpad, bukan ke repo) | s43, s24, s30, s31, s32, s44 (bagian 2) |
| Source frontend | Kondisi saat ini (bagian 4) |

Tidak ada requirement yang dikarang. Hal yang tidak punya sumber ditandai **KEPUTUSAN USER** di bagian 7.

## 2. Screen FigCraft yang benar-benar ada

| Rute | Screen | Isi yang terlihat |
|---|---|---|
| `/app/watchlists` | **s43** "Kelola pantauan" | Satu kartu "Daftar pantauan", "4 saham", tombol **Tambah saham**, tabel Saham / Harga terakhir / Perubahan / Aksi **Hapus**. Tidak ada UI buat/hapus *daftar*, rename, atau urutan |
| `/app/documents` | **s24** "Dokumen" | Filter Semua / Konfirmasi transaksi / Laporan bulanan; catatan "Setiap halaman PDF bertanda SIMULASI"; kolom Dokumen, Run, Dibuat, Status (Sedang dibuat / Siap / Tersedia 1 Jan 2027), Aksi (**Unduh PDF** / "Belum bisa diunduh" / —). Tidak ada tombol "minta laporan"; teks "Dibuat otomatis setelah bulan berakhir" |
| lonceng (semua halaman) | **s44** "Beranda · Notifikasi terbuka" | Dropdown: judul, "2 belum dibaca", **Tandai semua dibaca**, 3 baris notifikasi, **Lihat semua notifikasi** |
| `/app/notifications` | **tidak ada screen khusus** | Hanya tujuan tautan "Lihat semua notifikasi" (GAP desain, bagian 7 K1) |
| `/app/settings` | **s30** Profil, **s31** Perangkat & sesi, **s32** Notifikasi & izin | s30: nama tampilan (bisa diubah, ada Batal/Simpan), email read-only, kartu Akun simulasi, "Keluar dari perangkat ini". s31: daftar perangkat, "Sesi ini", konfirmasi **Keluarkan perangkat**, "Keluar dari semua perangkat sekaligus belum tersedia". s32: status read-only (Di BIONS Aktif, Email Aktif, Push "Belum tersedia"), pesan **"Pilihan per jenis notifikasi belum bisa diatur di versi ini"**, kebijakan yang disetujui (Baca), izin opsional AI "Belum tersedia" |

## 3. Kontrak OpenAPI yang relevan (terverifikasi)

| Operasi | Kontrak | Catatan untuk FE |
|---|---|---|
| `GET /watchlists` | `{data:[Watchlist{watchlistId,name,createdAt,items[WatchlistItem{instrumentId,symbol,name,status,sortOrder,addedAt,quote|null}]}]}` | Sudah dipakai (Batch 10d) |
| `POST /watchlists` | `{name 1–80}` → 201; 409 `WATCHLIST_NAME_TAKEN` / `WATCHLIST_LIMIT_REACHED` (maks 10) | Tidak ada `Idempotency-Key` |
| `DELETE /watchlists/{id}` | 204; 404 | |
| `POST /watchlists/{id}/items` | `{instrumentId}` → 201 baru / 200 sudah ada; 404; 409 `WATCHLIST_FULL` (maks 50) | Idempoten secara alami |
| `DELETE /watchlists/{id}/items/{instrumentId}` | 204 (juga jika tidak ada); 404 | Idempoten |
| `GET /accounts/{accountId}/documents` | filter `documentType`, `paperRunId`, `page`, `pageSize`; `Document{documentId,accountId,paperRunId,documentType,orderId,period,versionNo,templateVersion,dataCutoffAt,status PENDING/GENERATED/FAILED,sha256,isSimulated,createdAt,generatedAt,downloadPath}` | Per akun, bisa per run |
| `GET /documents/{id}/download` | PDF `attachment`, `no-store`, header `X-Document-SHA256`; 404, **409 `DOCUMENT_NOT_READY`**, **503 `DOCUMENT_FILE_UNAVAILABLE`** | GET biner |
| `POST /accounts/{id}/statements` | `{month, paperRunId?}` → 200/202; 409 `PERIOD_NOT_FINISHED(details.availableFrom)` / `PERIOD_OUTSIDE_RUN` | **Tidak ada di desain s24** |
| `GET /notifications` | `unreadOnly`, `page`, `pageSize` → `{data,page,pageSize,total,unreadCount}`; `Notification{notificationId,type,category,title,body,deepLink|null,readAt,createdAt}` | `deepLink` contoh `/orders/1234` (tanpa prefix `/app`) |
| `POST /notifications/{id}/read`, `POST /notifications/read-all` | 200; 404 | |
| `GET /me/notification-preferences` | `data:[{category,channel,enabled,locked,requiresConsent,consentGiven,deliveryAvailable}]` | |
| `PUT /me/notification-preferences` | atomik; 409 `NOTIFICATION_REQUIRED`; 400 `NOTIFICATION_CHANNEL_NOT_OFFERED` | Developer Guide §18.1 / FE-D11 melarang switch yang menjanjikan hal tak didukung |
| `GET/PUT /me/preferences` | `languageCode id/en`, `hideBalances`, `textScale 0.85–1.5`, `theme SYSTEM/LIGHT/DARK` | Tidak ada UI di FigCraft kecuali toggle ID/EN di header |
| `GET /me/consents` (+ `POST`) | status per kebijakan, `textUri`, `allowedActions` | s32 "Kebijakan yang Anda setujui" |
| `GET /me/devices`, `PATCH /me/devices/{id}`, `POST /me/devices/{id}/revoke` | revoke mengakhiri sesi perangkat itu; **mencabut perangkat saat ini mengakhiri sesi ini** | Menyentuh lifecycle auth |
| `GET/PUT /me/profile` | **Profil KOMUNITAS** (`handle` wajib, "Customers only", 404 jika belum dibuat) | Tidak cocok dengan s30 (hanya "Nama tampilan"); milik Batch 20 |
| `GET /me` | `Profile` (User + staffRoles) | Sumber nama/email untuk tab Profil |
| `PUT /me/push-registration` | token FCM | **Tidak dipakai**: Guide melarang prompt izin browser (FE-NOTICE-01) |

## 4. Kondisi frontend sekarang (terverifikasi)

- `routes.jsx`: `watchlists`, `documents`, `notifications`, `settings` masih `PlaceholderPage`.
- Lonceng di `CustomerLayout.jsx` hanya `Link` ke `/app/notifications`, tanpa badge/dropdown.
- Watchlist: hanya **baca** (`PantauanStrip`, `usePantauan` — meratakan semua daftar, unik per instrumen); mock `mocks/handlers/watchlists.js` hanya GET; `StockDetailPage` punya tombol "Tambah/Hapus dari pantauan" yang **sengaja disabled**.
- Belum ada mock untuk dokumen, notifikasi, preferensi, perangkat, consent. `mocks/data` tidak punya file untuk itu.
- `services/download.js` sudah ada (sanitasi nama file, Content-Disposition, revoke URL) dan `httpClient` mendukung `parseAs: 'blob'`; belum ada pemanggil UI.
- **Tidak ada jalur tulis untuk fitur non-trading.** `readTransport` sengaja GET-only; satu-satunya jalur tulis (`orderSubmissionApi`, cancel, run) terisolasi dan tidak terhubung ke aplikasi. `authArchitecture.test.js` membatasi pengimpor `authServices` ke `readTransport.js` dan `authActions.js`.
- `usePreferencesStore` (persist, allowlist: `theme light/dark/system`, `compactLayout`, `maskBalances`) tidak sama dengan kontrak server (`SYSTEM/LIGHT/DARK`, `hideBalances`, `textScale`, `languageCode`).

## 5. Temuan desain dan risiko

1. **Mutasi non-trading pertama di runtime pelanggan** (tambah/hapus saham pantauan, tandai notifikasi dibaca, ganti nama perangkat, cabut perangkat). Perlu jalur tulis baru. Ini bukan mutasi trading, tetapi arsitektur sekarang memang melarangnya; perubahan harus eksplisit dan diuji.
2. Mutasi ini **tidak memakai `Idempotency-Key`** di kontrak. Tidak boleh mengarang header itu. Pemulihan jawaban hilang: add/hapus item idempoten (ulang aman); buat daftar tidak (ulang → 409 NAME_TAKEN, dibaca ulang via GET).
3. `deepLink` notifikasi berasal dari server: harus divalidasi allowlist rute internal (dan dipetakan, mis. `/orders/1234` → `/app/orders/1234`). Tidak boleh navigasi bebas/eksternal.
4. s30 mengizinkan edit "Nama tampilan", tetapi satu-satunya endpoint (`PUT /me/profile`) adalah profil Komunitas dengan `handle` wajib: **tidak ada endpoint ubah nama akun**. Tidak boleh dikarang.
5. Mencabut perangkat saat ini mengakhiri sesi: harus lewat jalur sesi-berakhir yang sudah ada, tanpa mengubah lifecycle auth.
6. Notifikasi: pengaturan per kategori tidak boleh dijanjikan (FE-D11, s32 sudah menyatakan "belum bisa diatur").
7. Dokumen: "unduhan sukses" tidak membuktikan isi PDF (Guide §16). Mock hanya boleh membuat PDF kecil berlabel SIMULASI untuk menguji penanganan unduhan.
8. Konten server (`title`, `body`, nama file) harus dirender sebagai teks, bukan HTML; nama file lewat `sanitizeFilename`.
9. Data harus mengikuti sesi/akun/run (FE-AUTH-05, FE-DATA-01): dokumen per akun/run aktif; semua hook pakai pola `useReadResource` + generation.
10. Tes flaky F-26 masih OPEN: tes integrasi baru harus memakai pola `FIRST_RENDER_WAIT` lokal yang sama pada assertion pertama, tanpa menaikkan timeout global.

## 6. Usulan pembagian (setiap sub-batch berhenti di "READY FOR REVIEW")

| Sub-batch | Isi | Syarat |
|---|---|---|
| **17a** | Audit akhir kontrak + keputusan K1–K8 + jalur tulis non-trading (`accountWriteTransport`, sempit, tanpa jalur trading) + pembaruan architecture test + mock watchlist POST/DELETE | Persetujuan K2 |
| **17b** | `WatchlistsPage` (s43): daftar, tambah saham (pemilih dari `GET /instruments`), hapus dengan konfirmasi; aktifkan tombol di Detail Saham; invalidasi `usePantauan`; state error 409/404/429 | 17a |
| **17c** | `DocumentsPage` (s24): daftar, filter tipe, status PENDING/FAILED/siap, unduh PDF blob (`download.js`), 409/503/404 aman, validasi Content-Type bukan HTML; mock + fixture PDF | Tidak butuh tulis |
| **17d** | Notifikasi: badge + dropdown lonceng (s44), `NotificationsPage`, tandai dibaca / semua, validasi `deepLink`, unread count | 17a, K1 |
| **17e** | `SettingsPage` (s30–s32): Profil (baca `GET /me`), Perangkat & sesi (daftar, rename?, cabut non-current), Notifikasi & izin (baca saja + kebijakan), `Keluar dari perangkat ini` (sudah ada) | 17a, K3–K6 |
| **17f** | Hardening: a11y keyboard, responsif 320–1440, arsitektur, aktivasi (tidak ada trading aktif), dokumentasi, audit temuan | semua |

Setiap sub-batch: tes unit + integrasi (MSW), `eslint`, `vitest run` penuh, `vite build`, tes arsitektur dipertahankan, SHA-256 sebelum/sesudah, backend/OpenAPI/FigCraft tidak berubah, tanpa Git write.

### File yang diperkirakan (ringkas; final di 17a)
- `src/features/watchlists/*`, `src/features/documents/*`, `src/features/notifications/*`, `src/features/settings/*` (model, hook, halaman, test), mengikuti Atomic Design (molekul `DetailRow` dipakai ulang).
- `src/services/watchlistApi.js`, `documentApi.js`, `notificationApi.js`, `meApi.js` (devices/consents/notification-preferences), `accountWriteTransport.js`.
- `src/mocks/handlers/{documents,notifications,devices,consents}.js` + `data/*` + perluasan `watchlists.js`.
- Perubahan terbatas: `routes.jsx`, `CustomerLayout.jsx`, `StockDetailPage.jsx` (tombol pantauan), `readTransport.js` (getter service baru), `authArchitecture.test.js` (allowlist eksplisit).
- Dokumen: `docs/batches/batch-17-*.md`, `docs/backend-dependencies.md`, `docs/mock-assumptions.md`, `findings-audit.md`.

## 7. Keputusan user yang dibutuhkan sebelum 17a

| # | Pertanyaan | Rekomendasi |
|---|---|---|
| K1 | `/app/notifications` tidak punya screen FigCraft. Bangun daftar sederhana dari pola s44 + s24 (tab Semua/Belum dibaca, paging), atau hanya dropdown s44? | Daftar sederhana memakai komponen yang ada; tandai "tanpa referensi FigCraft" |
| K2 | Boleh menambah **satu jalur tulis non-trading** dengan perubahan tes arsitektur yang dibatasi (tanpa path `/orders`, `/runs`, cancel, funding)? | Ya, per domain, tanpa replay, tanpa `Idempotency-Key` |
| K3 | Tab Profil: "Nama tampilan" tidak punya endpoint. Tampilkan read-only dari `GET /me` dan tandai "CONTRACT PENDING"? | Ya; edit ditunda ke Batch 20 / kontrak baru |
| K4 | Cabut perangkat: izinkan hanya perangkat lain (bukan "Sesi ini")? | Ya; cabut perangkat ini = Keluar yang sudah ada |
| K5 | Preferensi tampilan server (`/me/preferences`: bahasa, sembunyikan saldo, skala teks, tema) tidak ada di desain. Ditunda? | Ditunda (tanpa UI di FigCraft; tidak mengubah `usePreferencesStore`) |
| K6 | Notifikasi per kategori: read-only + pesan s32 (tanpa `PUT`)? | Ya (sesuai s32 dan FE-D11) |
| K7 | `POST /accounts/{id}/statements` (minta laporan bulan lalu) tidak ada di s24. Ditunda? | Ditunda; kalau perlu, butuh desain |
| K8 | Daftar pantauan: s43 hanya satu daftar. Jika pengguna belum punya daftar, buat otomatis (nama?) atau tampilkan kosong? Kontrak mengizinkan banyak daftar; tidak ada UI buat/hapus daftar | Satu daftar default; nama dari Anda (contoh "Pantauan utama") karena nama tidak boleh dikarang |
| K9 | Unread count notifikasi: ambil saat layout mount dan saat dropdown dibuka (tanpa polling)? | Ya (timer dibatasi arsitektur; kontrak tidak menyebut push/SSE) |

### Keputusan K1–K9 (DISETUJUI user)

| # | Keputusan yang disetujui |
|---|---|
| K1 | Halaman Notifikasi sederhana, diturunkan dari pola FigCraft yang ada (tanpa screen sendiri) |
| K2 | Transport tulis non-trading yang sempit (allowlist metode + path) |
| K3 | Informasi profil read-only (nama tampilan: CONTRACT PENDING) |
| K4 | Cabut perangkat hanya untuk perangkat non-current yang terverifikasi |
| K5 | Preferensi server (`/me/preferences`) ditunda |
| K6 | Preferensi notifikasi read-only |
| K7 | `POST /accounts/{id}/statements` ditunda |
| K8 | Nama daftar default: **"Pantauan Utama"** (hanya saat user memulai aksi pantauan pertama) |
| K9 | Unread count diperbarui saat layout mount, dropdown dibuka, dan mutasi baca berhasil; tanpa polling |

Ditunda juga: ganti nama perangkat (`PATCH /me/devices/{id}`), Funding. QA 16b–16d tetap ditunda oleh prioritas user.

### Urutan implementasi yang disetujui (menggantikan usulan 17a–17f di §6; bukan perubahan rencana 22 batch)
17a Fondasi kontrak & arsitektur · 17b Watchlist & Dokumen · 17c Notifikasi · 17d Pengaturan & hardening integrasi.

## 8. Di luar lingkup Batch 17

Funding (DEFERRED), registrasi/onboarding (18), support (19), riset/komunitas/profil komunitas (20), konsol staf (21), push notification, `PUT /me/push-registration`, Asisten AI, Akun asli, mengaktifkan Review/Submit/Cancel/New Run, backend nyata (22), QA komprehensif (16b–16d).

## 9. Acceptance yang disentuh (status awal dari `docs/acceptance.md`)

FE-FILE-02 (PDF + file hilang), FE-NOTICE-01 (tanpa switch menyesatkan/tanpa prompt browser), FE-AUTH-05 (tanpa sisa data pengguna lain), FE-DATA-01/02/03, FE-ROUTE-02 (ID tak valid), FE-UI-01/02/03, FE-API-01/02. FE-FILE-01 (upload), FE-CSV-01 tetap DEFERRED.

## 10. Batch 17a — hasil (fondasi kontrak dan arsitektur; READY FOR REVIEW)

Tidak ada halaman fitur. Yang dibangun: transport tulis non-trading, allowlist, kebijakan auth, penanganan hasil tulis yang tidak pasti, service perangkat (baca), dan infrastruktur mock khusus tes.

**Kontrak terverifikasi (OpenAPI, read-only)** — semua tanpa `Idempotency-Key`: `POST /watchlists` (201; 409 `WATCHLIST_NAME_TAKEN`/`WATCHLIST_LIMIT_REACHED`), `POST /watchlists/{id}/items` (201 baru / 200 sudah ada; 404; 409 `WATCHLIST_FULL`), `DELETE /watchlists/{id}/items/{instrumentId}` (204, juga bila tidak ada), `POST /notifications/{id}/read` (200 Notification), `POST /notifications/read-all` (200 `{updated}`), `POST /me/devices/{id}/revoke` (200 `{deviceId,status:REVOKED,sessionsEnded,currentSessionEnded}`), `GET /me/devices` (schema `Device`, termasuk `current: boolean`). Pembacaan (`GET /watchlists`, `/notifications`, `/accounts/{id}/documents`, `/documents/{id}/download`, `/me`, `/me/notification-preferences`, `/me/consents`) dipetakan untuk 17b–17d.

**Dijamin OpenAPI vs pengamatan backend:** OpenAPI menjamin field `current` (boolean) dan bahwa mencabut perangkat saat ini juga mengakhiri sesi. Pengamatan di kode backend (`devices.service.js`, bukan kontrak): `current` dihitung dari perangkat milik sesi; sesi lama tanpa perangkat membuat TIDAK ADA perangkat `current`. Maka identitas perangkat saat ini hanya dianggap diketahui bila tepat SATU perangkat pada daftar yang baru dibaca berkata `current: true`; selain itu pencabutan tetap tidak tersedia. Tidak ada tebakan dari user agent, label, atau clientType.

**File baru (semua di `frontend/src`):** `services/accountWritePolicy.js` (allowlist), `accountWriteTransport.js`, `accountWriteApi.js`, `accountWriteSetup.js` (akar komposisi; file ketiga yang boleh mengimpor `authServices.js`), `deviceApi.js`, `utils/deviceContract.js`, `test/accountWriteMock.js` (MSW khusus tes), plus tes. Diubah: `services/authArchitecture.test.js` (satu entri allowlist importir `authServices`, K2). `readTransport.js` TIDAK diubah.

**Keterbatasan yang tetap:** belum ada UI; belum ada getter yang dipakai aplikasi (tidak ada kode tulis di bundle produksi); picker saham tanpa parameter pencarian di kontrak (CONTRACT PENDING); `deepLink` notifikasi tanpa awalan `/app` (ditangani di 17c); kebijakan 401 untuk POST (SUB-14) tidak diubah: tulis tidak di-refresh/diulang, 401 `TOKEN_EXPIRED` dikembalikan apa adanya.

## 11. Batch 17b — hasil (Pantauan dan Dokumen; READY FOR REVIEW)

**Status:** 17a APPROVED FOR FRONTEND MOCK SCOPE · 17b READY FOR REVIEW · 17c NOT STARTED · 17d NOT STARTED.

**Dibangun:** `/app/watchlists` (FigCraft s43), tombol Pantauan di Detail saham (aktif), `/app/documents` (FigCraft s24), unduh PDF, mock Pantauan stateful + mock dokumen, molekul `InlineNotice`. Memakai `accountWriteSetup` 17a tanpa melebarkan allowlist (enam operasi, hanya tiga dipakai 17b: buat daftar, tambah item, hapus item).

**Keputusan yang diterapkan:** K8 "Pantauan Utama" hanya dibuat saat user menekan tombol (halaman Pantauan kosong menawarkan tombol; Detail saham membuatnya pada "Tambah ke pantauan" pertama bila user tak punya daftar). K7 tidak ada tombol/endpoint statement. K9 tidak disentuh.

**Daftar ganda (jawaban atas "Critical" brief):** `usePantauan` meratakan semua daftar menjadi satu strip, tiap instrumen sekali, dan tidak berubah. Halaman Pantauan TIDAK menggabungkan: satu kartu per daftar dengan namanya sendiri, plus kalimat bahwa strip menampilkan semua daftar. Detail saham: tambah ke "Pantauan Utama" atau daftar tertua (disebut namanya di pesan); hapus hanya bila instrumen ada di tepat satu daftar; bila di beberapa daftar, tombol menjadi tautan "Kelola di Pantauan". Setelah tulis, daftar halaman dan strip layout dibaca ulang (tidak ada tanda basi).

**Hasil tulis tidak pasti:** timeout/koneksi putus/502/504/jawaban tak terbaca -> baca ulang `GET /watchlists`: terverifikasi (pesan sukses menyebut itu) atau tetap "Belum pasti" dengan tombol "Periksa lagi" (hanya membaca). Tidak ada POST ulang otomatis. Sesi berganti saat menulis: jawaban tidak dipakai dan tanpa pesan. Meninggalkan halaman tidak membatalkan request (hanya membuat hasilnya tak digambar). 401 `TOKEN_EXPIRED` pada tulis: tidak diulang; pesan "belum disimpan" dan pembacaan ulang (GET memperbarui sesi).

**Dokumen:** semua run (default kontrak), filter jenis di alamat (`?type=`), paging server 10/halaman, kolom Dokumen/Run/Dibuat/Status/Aksi; PENDING "Sedang dibuat", GENERATED "Siap" + "Unduh PDF", FAILED "Gagal dibuat". Baris "Tersedia 1 Jan 2027" dari FigCraft tidak digambar (tak ada di kontrak). Unduhan: lihat `backend-dependencies.md` DOC-02.

**Deviasi dari FigCraft (disengaja, tercatat):** judul kartu Pantauan = nama daftar dari server (bukan "Daftar pantauan" generik); tidak ada kotak akun di s43 (daftar milik user, bukan akun); pemilih saham (panel di bawah "Tambah saham") tanpa referensi FigCraft; kolom "Perubahan" berisi "belum tersedia" (item tak punya penutupan sebelumnya).

**Keterbatasan:** bukan integrasi backend nyata; pemilih tanpa pencarian (W17-03); `getAccountWriteApi()` masih memuat fungsi notifikasi dan perangkat di bundle (non-trading, tanpa pemanggil; dipakai 17c/17d); teks 150% dan pembaca layar nyata tidak diuji; suite penuh kini lebih lama (~70-107 s) dan flaky kelas F-26 lebih sering muncul (lihat findings-audit; dua lari bersih terakhir lulus 212/212, bukan bukti stabil).

## 12. Batch 17c — hasil (Notifikasi; READY FOR REVIEW)

**Status:** 17a APPROVED · 17b APPROVED FOR FRONTEND MOCK SCOPE · 17b-PM APPROVED · 17c READY FOR REVIEW · 17d NOT STARTED. 16b–16d tetap DEFERRED BY USER PRIORITY.

**Kontrak terverifikasi (OpenAPI terbaru, read-only):** `GET /notifications` (`unreadOnly`, `page`, `pageSize` maks 100; jawaban `{data, page, pageSize, total, unreadCount}` dengan `unreadCount` = SEMUA yang belum dibaca milik pengguna), `POST /notifications/{id}/read` (200 Notification, membaca lagi mempertahankan waktu baca pertama, 404 `NOTIFICATION_NOT_FOUND`), `POST /notifications/read-all` (200 `{updated}`). Notifikasi milik PENGGUNA (tanpa akun atau run); tidak ada `Idempotency-Key`. Kontrak tidak berubah oleh merge tim.

**Dibangun:** bel `NotificationMenu` (app/layouts; konvensi `AccountMenu`: disclosure `aria-expanded`/`aria-controls`, `mo-fade`, Escape mengembalikan fokus ke bel, klik luar menutup, mengikuti tautan menutup); panel (organisme `NotificationPanel`, baris `NotificationItem`); halaman `NotificationsPage` di `/app/notifications` (**TURUNAN** dari s44 dan s24, bukan reproduksi persis FigCraft; K1); hook `useNotificationFeed` (layout), `useNotificationsPage`, `useNotificationWrites`; `services/notificationApi.js`; `utils/notificationContract.js`, `notificationFilters.js`, `deepLink.js`; mock `mocks/notificationState.js`, `handlers/notifications.js`, `data/notifications.js` (23 notifikasi sintetis).

**Jumlah belum dibaca (K9):** dibaca saat layout dipasang, saat panel dibuka, dan setelah tulis yang bukan pergantian sesi. TIDAK ada timer, polling, push, SSE, atau izin browser (diuji dan dipindai di tes arsitektur). Lencana memakai angka SERVER; tidak dikurangi sendiri; "semua dibaca" tidak diasumsikan dari POST. Saat angka belum diketahui (memuat/gagal) lencana tidak digambar (bukan "0"). Nama tombol bel memuat angka ("Notifikasi, 3 belum dibaca").

**Tulis:** lewat `getAccountWriteApi()` 17a; allowlist TIDAK diperluas (enam operasi tetap) dan tidak ada transport tulis baru. Satu tulis per layar; `generation` wajib; tanpa replay; hasil tak pasti diverifikasi dengan membaca ulang (mark one: notifikasi pada halaman bacaan ulang berstatus dibaca; mark all: `unreadCount` server 0) atau tetap "Belum pasti" + "Periksa lagi" (baca saja). Setelah tulis, layar sendiri dan tampilan lain (bel atau halaman) membaca ulang; konflik angka tidak muncul.

**Tautan tujuan (W17-04):** `resolveDeepLink` hanya menerima persis daftar server (`/home`, `/portfolio`, `/orders`, `/orders/{id}`, `/documents/{id}`, `/support/cases/{id}`, `/posts/{id}`, `/research/{id}`, `/notifications`, `/settings/devices`) dan memetakannya ke rute aplikasi yang ADA; `/accounts/{id}` dan `/security` tidak punya halaman (tidak dapat dibuka, tampil teks "Tujuan tidak tersedia di aplikasi ini"). `/documents/{id}` membuka daftar Dokumen (tidak ada halaman satu dokumen) dan `/settings/devices` membuka `/app/settings` (Pengaturan = 17d). Skema, host, `//`, `javascript:`, `data:`, query, fragment, titik, karakter ter-encode, huruf besar, id bukan bilangan bulat positif, dan panjang >200 ditolak; jawaban dibangun dari pola dan id numerik, bukan disalin dari input. `POST /me/deep-links/check` TIDAK dipakai (di luar allowlist 17a; memperluasnya butuh keputusan): kepemilikan tujuan ditegakkan halaman tujuan (404 server), seperti mengetik alamat.

**Keterbatasan:** bukan integrasi backend nyata; tidak ada nilai real-time (notifikasi baru terlihat pada pembacaan berikutnya); satu instance tulis per layar (bel dan halaman bisa menulis bersamaan, keduanya menuntaskan dengan pembacaan ulang); pemetaan tujuan `documents`/`settings` ke halaman daftar; label kategori `MARKETING` ditulis "Informasi"; teks 150% dan pembaca layar nyata tidak diuji.

## 13. Batch 17d — hasil (Pengaturan; READY FOR REVIEW)

**Status:** 17a APPROVED · 17b APPROVED FOR FRONTEND MOCK SCOPE · 17b-PM APPROVED · 17c APPROVED FOR FRONTEND MOCK SCOPE · 17d READY FOR REVIEW. 16b–16d tetap DEFERRED BY USER PRIORITY. Batch 18 belum dimulai.

**Kontrak terverifikasi (OpenAPI, read-only):** `GET /me` (Profile: `username`, `email`, `emailVerified`, `status`, `role`; TIDAK ada nama tampilan), `GET /me/devices` (Device: `current` boolean, `status`, `clientType`, `label`, `lastSeenAt`...), `POST /me/devices/{id}/revoke` (200 `{deviceId,status,sessionsEnded,currentSessionEnded}`), `GET /me/notification-preferences` (`enabled`, `locked`, `deliveryAvailable`, `requiresConsent`, `consentGiven`), `GET /me/consents`. Tidak dipakai: `PUT /me/profile` (profil Komunitas), `PATCH /me/devices/{id}`, `PUT /me/notification-preferences`, `POST /me/consents`, `/me/preferences`, `/me/push-registration`.

**Dibangun:** `SettingsPage` (tab WAI-ARIA: panah, Home, End, roving tabindex; tab di alamat `?tab=devices|notifications`, Profil tanpa parameter, tab tak dikenal diabaikan dan diberi tahu), `ProfilePanel` (baca saja: nama pengguna, email + status verifikasi, status akun; tanpa Simpan/Batal; kalimat bahwa nama tampilan belum dapat diubah dan profil Komunitas terpisah), `DevicesPanel` + `RevokeDeviceDialog` (`ModalFrame`), `NotificationSettingsPanel` (Di BIONS / Email / Push dari baris kontrak; kalimat s32 "Pilihan per jenis notifikasi belum bisa diatur di versi ini"; kebijakan baca saja), hook `useSettingsReads` dan `useDeviceManagement`, model murni `settingsModel`, kontrak `utils/settingsContract.js`, service baca `settingsApi.js` (GET saja). Route `SettingsRoute` di `src/app`. Setiap tab membaca datanya HANYA saat terbuka (perangkat dibaca segar tiap tab dibuka).

**Cabut perangkat (K4):** tombol hanya pada perangkat yang daftar segar buktikan non-current (tepat satu `current: true`, target bukan itu), daftar tidak stale, tidak ada tulis lain berjalan; dialog konfirmasi eksplisit; `revokeDevice` 17a membaca ulang daftar tepat sebelum POST dan menolak (tanpa kirim) bila syarat gagal. Satu POST, `generation` wajib, tanpa replay, tanpa `Idempotency-Key`, allowlist tetap enam operasi. Hasil tak pasti (jawaban hilang, 502/504 berisi halaman proxy, 200 tak terbaca) diverifikasi dengan membaca ulang: perangkat tidak lagi terdaftar = terbukti; selain itu "Belum pasti" + "Periksa lagi" (hanya membaca). `currentSessionEnded: true` pada perangkat lain tidak dilaporkan sebagai sukses biasa; layar tidak mengeluarkan siapa pun dan tidak menyentuh state auth (siklus sesi yang ada menangani panggilan berikutnya). Perangkat sesi ini: tanpa tombol; "Keluar" tetap di menu akun.

**Notifikasi & izin (K6, K5):** tanpa switch, tanpa PUT, tanpa permintaan izin browser, tanpa langganan push. Status per kanal diturunkan dari baris kontrak: kanal tanpa pengiriman tersedia = "Belum tersedia" (tidak pernah "Aktif", walau switch menyala; kontrak: switch push disimpan untuk nanti); semua aktif = Aktif; tak satu pun = Nonaktif; selebihnya "Sebagian aktif (n dari m jenis)"; jumlah `locked` ditulis. `usePreferencesStore` tidak disambungkan ke `/me/preferences`.

**Kebijakan (`GET /me/consents`):** ditampilkan baca saja (label, versi, status dalam kata, waktu keputusan). `textUri` dan `textSha256` sengaja TIDAK disimpan atau digambar (URI "simulated" menurut kontrak; tidak ada tautan ke teks kebijakan sampai kontrak nyata). Tidak ada perubahan persetujuan.

**AccountMenu:** sudah memuat satu entri "Pengaturan" → `/app/settings` (tidak diubah; diuji satu entri dan Profil Komunitas `/app/profile` tidak berubah). Profil akun dan profil Komunitas tidak berbagi state, model, atau import (diuji arsitektur).

**Tautan notifikasi (Task H):** `/settings/devices` kini dipetakan ke `/app/settings?tab=devices`. Query adalah KONSTANTA tabel `deepLink.js` (tidak pernah disalin dari input); semua aturan penolakan input (query, fragmen, skema, host, encoded, dll.) tetap dan allowlist server tidak diperluas (`/settings/billing` tetap bukan tautan). Tes lama `deepLink.test.js` disesuaikan secara eksplisit (hanya `?tab=devices` yang boleh ada pada hasil).

**Mock:** `mocks/data/settings.js`, `settingsState.js` (perangkat stateful; satu perangkat `current`), `handlers/settings.js` (GET perangkat, POST revoke, GET preferensi, GET kebijakan; TIDAK ada handler PUT preferensi atau POST persetujuan), domain skenario `settings`, `bionsMock.resetSettings()`. Kasus "tanpa current", "dua current", "jawaban hilang", "timeout", "currentSessionEnded", dan "perangkat tak dikenal" dibuat dengan `server.use()` (mekanisme tes, bukan perilaku backend yang terbukti).

**Keterbatasan:** bukan integrasi backend nyata; `current` pada backend nyata untuk sesi lama (sebelum slice E1) bisa tidak ada, dan UI menanganinya (tidak ada pencabutan); nama tampilan akun CONTRACT PENDING; "Keluar dari perangkat ini" tidak diduplikasi di Pengaturan (sudah di menu akun, auth tidak disentuh); `PATCH /me/devices` (ganti nama), persetujuan, preferensi per kategori, dan preferensi server ditunda; teks 150% dan pembaca layar nyata tidak diuji.

