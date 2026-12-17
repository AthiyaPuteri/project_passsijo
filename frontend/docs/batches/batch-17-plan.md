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

## 8. Di luar lingkup Batch 17

Funding (DEFERRED), registrasi/onboarding (18), support (19), riset/komunitas/profil komunitas (20), konsol staf (21), push notification, `PUT /me/push-registration`, Asisten AI, Akun asli, mengaktifkan Review/Submit/Cancel/New Run, backend nyata (22), QA komprehensif (16b–16d).

## 9. Acceptance yang disentuh (status awal dari `docs/acceptance.md`)

FE-FILE-02 (PDF + file hilang), FE-NOTICE-01 (tanpa switch menyesatkan/tanpa prompt browser), FE-AUTH-05 (tanpa sisa data pengguna lain), FE-DATA-01/02/03, FE-ROUTE-02 (ID tak valid), FE-UI-01/02/03, FE-API-01/02. FE-FILE-01 (upload), FE-CSV-01 tetap DEFERRED.
