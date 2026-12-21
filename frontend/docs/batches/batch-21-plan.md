# Batch 21: Konsol staf

Status: 21a APPROVED, **21b READY FOR REVIEW**, 21c sampai 21g NOT STARTED. Backend nyata belum diverifikasi (Batch 22).

## Inventori endpoint Staf (rekonsiliasi 21b)
Dihitung dari `backend/docs/openapi.yaml` saat ini: **31 operasi (metode + path) pada 26 path unik**.

| Domain | Operasi | Path unik |
|---|---|---|
| Ops | 5 | 5 |
| Support | 5 | 5 |
| Moderasi | 7 | 6 |
| Riset | 14 | 10 |
| **Jumlah** | **31** | **26** |

Koreksi laporan 21a: angka per domain (5, 5, 7, 14) benar, tetapi ringkasan "22 operasi" salah hitung; jumlah yang benar adalah 31 operasi. Tidak ada operasi yang ditambah atau dikurangi. Di luar prefix `/staff`, staf riset memakai `GET /uploads/{fileId}` (status pindai) yang sudah ada di tag Uploads. Tidak ada endpoint Staf untuk log audit, administrasi peran, atau ringkasan.

## Model peran (diverifikasi dari kode backend, read only)
Pengguna `role: STAFF` dengan **grant** independen (`staffRoles`): SUPPORT, MODERATOR, RESEARCH_PUBLISHER, TRADING_OPS, AI_OPS, SECURITY_OPS, ADMIN. Tidak ada hierarki. ADMIN bukan superuser: route moderasi hanya menerima MODERATOR dan route riset hanya RESEARCH_PUBLISHER. Kode lain (mis. COMPLIANCE) tidak memberi apa pun. Urutan cek backend: `authenticate`, `STAFF_ONLY`, `MFA_REQUIRED`, `ROLE_REQUIRED`, lalu validasi.

## Batch 21b (fondasi; tanpa mutasi dan tanpa operasi bisnis)
- Model izin murni `utils/staffPermissions.js`: grant aktif, halaman per grant, menu, kartu landing. Fail-closed untuk profil rusak, grant kedaluwarsa, kode tak dikenal, pengguna non-STAFF.
- Menu staf mengikuti grant (`visibleStaffNav`); guard per halaman `RequireStaffGrant` di dalam layout (tampil "tidak memiliki akses" tanpa menyebut isi halaman). Menu dan guard hanya UX; server tetap otoritatif dan 403 `ROLE_REQUIRED` biasa tidak mengakhiri sesi.
- Batas baca Staf `services/staffReadTransport.js`: GET saja, daftar tertutup (satu entri: `GET /staff/ops/status`), tanpa header, body, atau opsi lain. Transport baca pelanggan kini menolak semua path `/staff`.
- Fixture mock staf (`mocks/auth/staffUsers.js`, id 901 ke atas, terpisah dari `MOCK_USERS`) dan gerbang `handlers/staffGate.js` dengan urutan backend (401, STAFF_ONLY, MFA_REQUIRED, ROLE_REQUIRED). Hook tes `setStaffGrantsForTests` mengubah grant yang terbaca `/me` dan rute staf seketika.
- Landing (s59): hanya kartu halaman yang boleh dibuka, tanpa angka; satu bacaan (`attention` dari status ops) untuk TRADING_OPS, SECURITY_OPS, ADMIN. Peran dan akses (s64): baca saja, dari `/me`. Log audit (s63): "Belum tersedia".
- Halaman domain (Moderasi, Dukungan, Riset, Kontrol simulasi, Status layanan) tetap placeholder untuk 21c sampai 21f, kini di belakang guard grant.

## Batch 21c (operasi staf: lima operasi, dua tulis)
Operasi (OpenAPI Staff dan kode backend `modules/ops`, dibaca ulang): GET `/staff/ops/service-controls`, GET `/staff/ops/status`, GET `/staff/ops/outbox/dead`, PUT `/staff/ops/service-controls/{serviceCode}`, POST `/staff/ops/outbox/{outboxEventId}/replay`. Tidak ada operasi lain.

**Matriks grant (cerminan backend; server tetap penentu):**
| Kemampuan | TRADING_OPS | AI_OPS | SECURITY_OPS | ADMIN |
|---|---|---|---|---|
| Baca saklar | ya | ya | ya | ya |
| Baca status ops, baca outbox gagal | ya | tidak | ya | ya |
| Ubah saklar | ORDER_SUBMISSION, SIMULATED_TRANSFERS, MARKET_DATA | AI | semua enam | semua enam |
| Kirim ulang outbox | ya | tidak | **tidak** | ya |
Membaca bukan menulis; ADMIN bukan superuser (tetap tanpa moderasi dan riset); banyak grant = gabungan. SUPPORT, MODERATOR, RESEARCH_PUBLISHER, dan COMPLIANCE tidak mendapat apa pun di Ops.

**Kontrak tulis:** PUT body `{action: ENABLE|DISABLE, reason 10..400 (dipangkas; juga maks 400 byte), expiresAt?}`; `expiresAt` hanya untuk DISABLE dan harus di masa depan (400 `ONLY_FOR_DISABLE`, `NOT_IN_FUTURE`). POST body `{reason}`; 404 `OUTBOX_EVENT_NOT_FOUND`, 409 `OUTBOX_EVENT_NOT_DEAD` (`details.status`). Tidak ada Idempotency-Key pada keduanya; tidak ada yang dibuat. Urutan backend: autentikasi, STAFF_ONLY, MFA_REQUIRED, ROLE_REQUIRED (grant yang diterima route), validasi, lalu (khusus PUT) peran per layanan.

**Batas tulis staf (`staffOpsWritePolicy.js`, `staffOpsWriteTransport.js`, `staffOpsWriteApi.js`):** daftar tertutup berisi dua operasi; body persis; tanpa header, query, opsi lain; Bearer, `replay: 'never'`, terikat generasi sesi; panggilan identik yang sedang berjalan berbagi satu permintaan. Kebijakan tulis pelanggan tidak berubah. Baca staf: daftar `staffReadTransport.js` kini tiga GET.

**Hasil tak pasti:** hanya status yang didokumentasikan untuk operasi (PUT: 400, 401, 403; POST: 400, 401, 403, 404, 409) dibaca sebagai "ditolak, tidak ada yang diubah". Putus koneksi, timeout, 5xx, 429, sukses yang tidak terbaca atau tidak sesuai permintaan, dan sesi yang berganti saat permintaan di jalan adalah **belum pasti**: tidak dikirim ulang, tidak dibaca ulang otomatis, hanya baca-ulang manual yang ditawarkan, dan layar tidak menyimpulkan dari status yang sama atau dari daftar.

**Layar:** Kontrol simulasi (kartu per layanan, tombol hanya bila grant mengizinkan, dialog konfirmasi menyebut layanan dan aksi), Status layanan (angka apa adanya dari server, kode tak dikenal sebagai teks biasa), Antrean gagal permanen di halaman yang sama (paginasi 20, tanpa payload, dialog kirim ulang dengan peringatan efek berulang). Semua pembaruan manual; tanpa polling.

## Batch 21d (Dukungan staf: lima operasi, tiga tulis)
Operasi (OpenAPI Staff Support dan kode `modules/support`, dibaca ulang): GET `/staff/support/cases?scope=queue|mine|all`, GET `/staff/support/cases/{id}`, POST `.../assign`, POST `.../messages` (`{body, visibility: CUSTOMER|INTERNAL}`), POST `.../resolve` (`{note}`, 10..4000). Tidak ada operasi lain: tidak ada buka ulang, tutup, ganti petugas, atau lampiran.

**Otorisasi (cerminan backend; server tetap penentu):** route Support menerima SUPPORT atau ADMIN (setelah autentikasi, STAFF_ONLY, MFA_REQUIRED, ROLE_REQUIRED). Aturan per kasus (`staffAccess`): *lihat* = kasus OPEN tanpa petugas, kasus yang ditugaskan kepada saya, dan (hanya ADMIN) kasus apa pun; *ambil* = hanya kasus OPEN tanpa petugas (409 `CASE_NOT_ASSIGNABLE`, diperiksa SEBELUM visibilitas); *kerja* (balas, catatan, selesaikan) = hanya petugas yang ditugaskan, saat ASSIGNED (409 `CASE_NOT_ASSIGNED_TO_YOU`). Daftar `all` = antrean ditambah kasus saya yang ASSIGNED; daftar ADMIN sama, bukan "semua kasus". ADMIN membaca kasus petugas lain lewat alamat/ID tetapi tidak dapat mengambil, membalas, atau menyelesaikannya (bukan agen). Detail kasus petugas lain (bagi SUPPORT) = 404, sama dengan kasus yang tidak ada. Urutan validasi: gerbang, validasi param/body (400), baru kasus.

**Visibilitas:** pesan `CUSTOMER` atau `INTERNAL` (persis); nilai lain membuat jawaban ditolak seluruhnya (fail-closed), tidak pernah dianggap terlihat nasabah. Catatan penyelesaian adalah pesan `CUSTOMER`.

**Kerahasiaan catatan internal:** state mock Support nasabah yang sama dipakai (tanpa basis kasus kedua). Semua jawaban untuk nasabah melewati `customerView` di `supportState.js`: daftar putih bidang kontrak `SupportCase` dan hanya pesan yang visibilitasnya persis `CUSTOMER` dengan empat bidang (id, jenis penulis, isi, waktu); tanpa petugas, tanpa nama staf, tanpa visibilitas. Dibuktikan pada payload nyata API nasabah (kasus, daftar, nasabah lain, notifikasi, kesalahan), bukan hanya pada komponen.

**Notifikasi (backend: worker dari outbox, `SUPPORT_REPLY`):** balasan `CUSTOMER` dan penyelesaian membuat satu notifikasi yang menyebut nomor kasus, tidak mengulang isi, dengan tautan `/support/cases/{id}`; catatan `INTERNAL` tidak membuat apa pun. Mock membuatnya seketika (jeda worker tidak dimodelkan) dan hanya untuk nasabah demo, karena notifikasi mock milik nasabah demo saja. Tidak ada push, polling, atau WebSocket.

**Batas tulis staf (`staffSupportWritePolicy.js`, `staffSupportWriteTransport.js`, `staffSupportWriteApi.js`):** daftar tertutup berisi tiga POST; body persis (assign tanpa body); isi pesan harus sudah berupa hasil pembersihan server (`checkMessageText`); tanpa header, query, opsi lain; Bearer, `replay: 'never'`, terikat generasi sesi; panggilan identik yang sedang berjalan berbagi satu permintaan; jawaban diperiksa terhadap permintaan (kasus, pesan yang ditulis, visibilitas, status). Daftar baca staf kini lima GET. Batas tulis Ops dan Dukungan nasabah tidak berubah.

**Hasil tak pasti:** hanya 400, 401, 403, 404, 409 yang dibaca "ditolak, tidak ada yang diubah"; putus koneksi, timeout, 5xx, 429, sukses yang tidak terbaca atau tidak sesuai, dan sesi berganti saat permintaan di jalan adalah **belum pasti**: tidak dikirim ulang, tidak dibaca ulang otomatis, hanya baca-ulang manual yang ditawarkan. Ambil kasus: tampak ditugaskan kepada saya = petunjuk. Balasan: pesan yang sama di percakapan = petunjuk, dan draf tetap ada; mengirim lagi adalah keputusan baru. Selesaikan: status Selesai bukan bukti, catatan tetap ada. Jawaban 404 pada pembacaan ulang menyembunyikan isi lama (kasus sudah milik petugas lain).

**Layar:** Dukungan (s69): cakupan Semua/Antrean/Milik saya, urutan server, tanpa teks pesan; ADMIN punya "Buka kasus menurut ID". Detail kasus (s70): metadata, percakapan dengan tiga jenis pesan dibedakan dengan kata ("Nasabah", "Petugas · Terlihat oleh nasabah", "Internal — Tidak terlihat oleh nasabah"; catatan internal berbingkai putus-putus), panel tindakan menurut status dan kepemilikan. Pilihan Balas nasabah / Catatan internal tidak dipilih di awal, dikosongkan setelah tiap kirim sukses, dan tombol menyebut tujuannya. Teks pesan digambar sebagai teks (tanpa HTML, tanpa tautan otomatis).

## Batch 21e (Moderasi staf: tujuh operasi, tiga tulis)
**Path mengikuti OpenAPI, bukan catatan perencanaan.** GET `/staff/moderation/queue?page&pageSize` (tanpa `scope`), GET `/staff/moderation/revisions/{postRevisionId}`, GET `.../revisions/{id}/attachments/{attachmentId}` (lampiran berada di bawah revisi), POST `.../revisions/{id}/actions` (keputusan berada di bawah revisi, bukan `/actions` polos), GET dan POST `/staff/moderation/users/{userId}/restrictions`, POST `/staff/moderation/restrictions/{restrictionId}/revoke`. Daftar pembatasan tidak berhalaman.

**Otorisasi:** hanya grant MODERATOR (`requireStaffRole('MODERATOR')`; komentar kode: ADMIN saja tidak cukup). Urutan: autentikasi, STAFF_ONLY, MFA_REQUIRED, ROLE_REQUIRED, validasi, baru revisi. Multi-grant boleh bila MODERATOR salah satunya yang aktif.

**Keputusan (`planDecision`):** KEEP menolak ditampilkan ulang pada revisi lama dari kiriman yang ditahan atau disembunyikan (409 REVISION_NOT_CURRENT, `details.currentRevisionNo`); pada revisi lama dari kiriman tampil, KEEP hanya menolak laporan revisi itu. HIDE dan REMOVE menutup laporan seluruh kiriman, lainnya hanya revisi itu. REMOVE final: keputusan berikutnya 409 POST_REMOVED. RESTRICT wajib memuat `restriction` (POSTING atau COMMENTING, 1 sampai 365 hari atau tanpa batas), jenis lain tidak boleh. Alasan: dipangkas, 10 sampai 400 karakter dan paling banyak 400 byte (tidak dibersihkan server). Penulis menerima CONTENT_MODERATED (teks tidak memuat alasan), kecuali KEEP yang tidak mengubah apa pun.

**Kerahasiaan:** pelapor, teks laporan, tanda otomatis, keputusan dan pembatasan hanya ada di jawaban staf. Nasabah memakai route Community yang tidak berubah; hanya penulis melihat keputusan terakhir dan alasannya (kontrak).

**Batas klien:** transport baca staf: sembilan GET (empat baru; lampiran dibaca sebagai Blob, hanya untuk diunduh). Transport tulis sendiri dengan daftar tertutup tiga POST, `replay: 'never'`, tanpa Idempotency-Key, jawaban diperiksa terhadap permintaan, status di luar 400/401/403/404/409 dianggap belum pasti. Konkurensi: server mengunci baris kiriman; mock bersifat serial. Konfirmasi dibuka pada `stamp` keadaan dan tidak dapat mengirim bila keadaan berubah.

## Batch 21f (Penerbitan riset staf: 14 operasi staf dan satu pembacaan status unggahan)
**Inventaris (OpenAPI dan kode `modules/research`, `modules/files`, dibaca ulang).** Tulis (9): POST `/staff/research/uploads` (badan PDF mentah, Content-Type application/pdf, 202), POST dan PATCH `/staff/research/documents[/{id}]`, POST `.../versions`, PATCH `.../versions/{no}`, POST `.../versions/{no}/workflow`, POST `.../grants`, POST `.../grants/{grantId}/revoke`, POST `/staff/research/authors`. Baca (6): GET `/staff/research/documents` (query `status` = status DOKUMEN: DRAFT, APPROVED, WITHDRAWN), GET `.../documents/{id}`, GET `.../versions/{no}/download`, GET `.../grants`, GET `/staff/research/authors`, dan **GET `/uploads/{fileId}` di luar /staff**. Penghitungan: 14 operasi di bawah `/staff` (15 pasangan metode dan path berbeda dengan GET status unggahan).

**Otorisasi:** hanya grant RESEARCH_PUBLISHER (`requireStaffRole`; urutan: autentikasi, STAFF_ONLY, MFA_REQUIRED, ROLE_REQUIRED, validasi, dokumen). `GET /uploads/{fileId}` hanya meminta masuk (`authenticate`) dan berkas milik pemanggil sendiri (milik orang lain 404): tidak ada pemeriksaan grant atau MFA di sana (STF-BE-17).

**Alur kerja (`planTransition`):** submit (DRAFT atau CHANGES_REQUESTED ke IN_REVIEW), requestChanges dan approve (hanya dari IN_REVIEW dan **bukan oleh yang mengajukan**: 403 SECOND_PERSON_REQUIRED), publish (APPROVED ke PUBLISHED; versi terbit sebelumnya menjadi SUPERSEDED; 409 NOT_YET_DUE sebelum jadwal), withdraw (PUBLISHED ke WITHDRAWN; dokumen WITHDRAWN bila tak ada versi terbit). submit, approve, publish memerlukan berkas CLEAN (409 FILE_NOT_CLEAN). Satu dokumen hanya satu versi dalam persiapan (409 VERSION_IN_PROGRESS). Empat mata dijalankan **server**; UI hanya tidak menawarkan langkah yang pasti ditolak.

**Berkas:** PENDING bukan aman. Pemindaian oleh worker; tanpa pemindai, unggahan 503 UPLOADS_DISABLED. Tidak ada polling: status dibaca saat diminta. Unduhan tinjauan hanya berkas CLEAN, sebagai unduhan, dengan SHA-256.

**Batas klien:** transport baca staf menjadi 15 GET (enam baru; PDF tinjauan dibaca sebagai Blob). Transport tulis sendiri dengan daftar tertutup sembilan tulis (POST dan PATCH), `replay: 'never'`, tanpa Idempotency-Key, jawaban diperiksa terhadap permintaan, status di luar yang terdokumentasi dianggap belum pasti. Unggahan dikirim sebagai Blob `application/pdf` apa adanya (bukan multipart). Ide trading tidak disunting (tetap seperti di server; hanya dibaca).

## Batch 21g (integrasi dan hardening; tanpa fitur bisnis baru)
**Yang diperiksa.** (1) Matriks otorisasi: 31 operasi staf (5 Ops, 5 Support, 7 Moderasi, 14 Riset) kali 11 identitas staf dan 5 jenis non-staf, dicocokkan dengan tabel grant yang ditulis di tes dan dengan berkas rute backend (dibaca saja): ADMIN hanya Ops dan Support, tidak pernah Moderasi atau Riset. (2) Inventaris dari sumber: 15 baca, 17 tulis di empat batas yang tidak tumpang tindih (2 + 3 + 3 + 9), halaman staf per grant, dan lapisan. (3) Tiga perjalanan lintas domain lewat HTTP nyata: Support, Moderasi, Riset (17 langkah). (4) Isolasi sesi lintas domain di UI. (5) Responsif: 10 halaman staf pada 320, 375, 768, 1280, 1440 dan 320 dengan teks 150%; fokus dialog dengan keyboard.

**Perbaikan (dua, beralasan bukti).** (a) Pembacaan ulang yang dijawab 403 sebelumnya meninggalkan data lama sebagai "usang" di layar: kini 403 menjadi keadaan galat tanpa data (lima hook baca staf, satu baris tiap hook). (b) OPS-03: `outbox.dead` pada status mock kini sama dengan ukuran antrean mati yang ditampilkan di halaman yang sama (sebelumnya 0 di atas daftar 23), dan turun setelah kirim ulang.

**Tidak diubah:** semua kode bisnis, allowlist, transport, state nasabah. GET `/uploads/{id}` (STF-BE-17): backend hanya meminta masuk dan kepemilikan berkas; pemilik tanpa langkah kode tetap dapat membaca status berkasnya sendiri, orang lain 404 (diuji).

## Rencana sub-batch (dari 21a, tidak diubah)
21c Operasional; 21d Dukungan staf; 21e Moderasi; 21f Penerbitan riset; 21g Integrasi dan hardening. Keputusan terbuka S3, S4, S6, S8, S10, S11, S13 dari 21a tetap berlaku.
