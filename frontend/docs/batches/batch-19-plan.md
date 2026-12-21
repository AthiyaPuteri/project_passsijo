# Batch 19 — Customer Support (jurnal implementasi)

**Status:** 19a APPROVED (discovery) · 19b APPROVED (fondasi baca) · 19c APPROVED FOR FRONTEND MOCK SCOPE (buka kasus dan balas) · **19d READY FOR REVIEW** (integrasi dan hardening). Batch 19 BELUM production-ready; tidak ada verifikasi backend nyata.
Semua bukti adalah mock, jsdom, dan browser mock. Bukan backend nyata. Batch 19 belum production-ready. Verifikasi backend nyata ditunda ke Batch 22.

## 19b: apa yang dibangun (hanya baca)

| Bagian | Berkas | Catatan |
|---|---|---|
| Kontrak | `src/utils/supportContract.js` | Memeriksa `SupportCase`, halaman, dan detail. Menjatuhkan field staf; pesan `visibility` selain CUSTOMER tidak disimpan. |
| Service | `src/services/supportApi.js`, `getSupportApi` di `readTransport.js` | Hanya `listCases` (page, pageSize) dan `getCase`. Id dan halaman divalidasi sebelum kirim; jawaban halaman atau kasus lain = INVALID_RESPONSE. Tidak ada POST. |
| Rute | `src/app/pages/SupportRoute.jsx`, `SupportCaseRoute.jsx` | Menggantikan placeholder. Halaman ada di alamat (`?page=`); id rute divalidasi sebelum membaca. |
| Fitur | `src/features/support/*` | Page → Organism → Molecule → Atom. `SupportPage` (s45), `SupportCaseList`, `SupportCaseRow`, `SupportCasePage` (turunan), `SupportThread`, `SupportMessage`, `SupportCaseFormShell` (cangkang nonaktif), `supportModel`, `useSupportCases`, `useSupportCase`. |
| Mock | `src/mocks/supportState.js`, `handlers/support.js`, `data/support.js` | Per pengguna, **fail-closed** (memakai `authenticateBearer`, bukan fallback A40). Domain skenario baru `support`. |

## Desain: yang persis dari FigCraft dan yang turunan

- **s45 (persis):** judul "Bantuan", dua kolom (Pertanyaan saya kiri, Kirim pertanyaan kanan), keadaan kosong "Belum ada pertanyaan", tiga bidang, peringatan data sensitif.
- **Turunan (tanpa layar FigCraft):** daftar berisi kasus, paginasi, loading, galat, halaman detail kasus (D-S2), keadaan "tidak ditemukan".
- **Tidak digambar:** pemilih akun s45 (kontrak tidak punya akun pada kasus, D-S6). Daftar Topik tidak ditampilkan (label menunggu D-S4).
- Form "Kirim pertanyaan" adalah **cangkang nonaktif**: `fieldset disabled`, alasan tertulis dan terhubung `aria-describedby`, tombol `type="button"` nonaktif, tanpa handler kirim.

## Kepemilikan dan keamanan (mock)

Urutan jawaban handler (mengikuti `authenticate` lalu service backend): tanpa token 401 `AUTH_REQUIRED`; token tak dikenal 401 `TOKEN_INVALID`; kedaluwarsa 401 `TOKEN_EXPIRED`; sesi berakhir 401 `SESSION_ENDED`; validasi 400; peran bukan CUSTOMER 403 `CUSTOMERS_ONLY`; lalu hanya kasus milik pemanggil. Kasus pelanggan lain dan kasus yang tidak ada sama-sama 404 `CASE_NOT_FOUND`. Pelanggan demo memiliki kasus 1 (RESOLVED) dan 2 (ASSIGNED), cocok dengan dua notifikasi demo. Pelanggan baru dan pengguna fixture lain mulai kosong. Hook `seedSupportCasesFor` hanya untuk tes (tidak di `window.bionsMock`).

**A40:** tetap OPEN untuk handler bisnis lama. Support tidak memakai fallback itu, jadi tidak menambah paparan.

## Render teks

Teks pesan dan subjek ditampilkan sebagai teks biasa: tanpa `dangerouslySetInnerHTML`, tanpa Markdown, tanpa auto-link; baris baru dipertahankan (`whitespace-pre-wrap`), string panjang dibungkus, karakter bidi dan tak terlihat dibuang di sisi tampilan (tidak bergantung pada server).

## Batas yang diketahui

- Tidak ada lampiran (kontrak tidak punya; D-S7). Tidak ada idempotensi Support (D-S3, lihat 19c). Tidak ada pembukaan ulang atau penutupan oleh pelanggan.
- Tidak ada polling atau push (kontrak tidak punya). Hanya tombol "Muat ulang percakapan".
- Responsif: 320, 375, 768, 1280, 1440 diukur di browser mock (tanpa overflow pada konten Support). Pada 320 px dengan teks 150%, halaman meluap karena header layout dan strip Pantauan (ONB-12, sudah ada, ditunda ke 16b–16d); konten Support sendiri tidak.
- Tes lama yang memakai `/app/support` sebagai placeholder dialihkan ke `/app/funding` (tujuan tes sama, placeholder lain): `routes.test`, `exitUi.test`, `mainSessionGate.test`, `sessionRestore.test`. Tes yang mendaftar importir (`mocks/auth/architecture.test`) menambah `handlers/support.js`. Tidak ada yang dilonggarkan.
- D-04, ONB-06, A40, ONB-12, F-17/F-25/F-26 tetap OPEN.


## 19c: buka pertanyaan dan balas (READY FOR REVIEW)

Keputusan yang dipakai: D-S1 (dua kolom s45), D-S2 (detail turunan), D-S3 (tanpa replay dan tanpa kunci buatan; baca-ulang jujur), D-S4 (tujuh topik, tanpa APPEAL), D-S5 (tanpa pemilih order/transfer), D-S6 (tanpa pemilih akun), D-S7 (tanpa lampiran), D-S8 (transport tulis tersendiri), D-S9 ("Pertanyaan"), D-S10 (teks biasa), D-S11 (tanpa syarat akun PAPER), D-S12 (muat ulang eksplisit).

| Bagian | Berkas | Catatan |
|---|---|---|
| Kontrak | `utils/supportContract.js` (bagian tulis) | Badan `{subject, category, message}` dan `{body}`; batas 5..400 dan 1..4000 diukur seperti server (dibersihkan, karakter **dan** byte). Ukuran hanya untuk memeriksa; teks yang dikirim persis seperti diketik. |
| Policy | `services/supportWritePolicy.js` | Daftar tertutup: `POST /support/cases` dan `POST /support/cases/{id}/messages`. Tanpa header, tanpa `Idempotency-Key`. 5xx ditandai tak pasti. |
| Transport | `services/supportWriteTransport.js` | Bearer, `replay: 'never'`, terikat `generation`, dedupe in-flight, jawaban terlambat dibuang, jawaban tak sesuai = INVALID_RESPONSE tak pasti. |
| API dan setup | `supportWriteApi.js`, `supportWriteSetup.js` | `openCase`, `replyCase`, dan dua pembacaan pemeriksaan. Berkas ketujuh yang boleh mengimpor `authServices.js`. |
| UI | `SupportCaseForm`, `SupportReplyForm`, `useOpenSupportCase`, `useReplySupportCase` | Form aktif (menggantikan cangkang 19b, `SupportCaseFormShell.jsx` dihapus). Draf hanya di memori, terikat generasi auth. |
| Mock | `supportState.js`, `handlers/support.js` | Kasus dan pesan per pengguna, id penghitung (demo 1 dan 2 tidak berubah), batas 5 OPEN/ASSIGNED (409), CASE_CLOSED (409), jawaban hilang (hook uji). |

**Hasil tak pasti (D-S3):** pesan "Status pengiriman pertanyaan belum dapat dipastikan. Periksa daftar pertanyaan sebelum mencoba mengirim kembali." Draf dipertahankan. "Periksa daftar pertanyaan" membaca `GET /support/cases` dan menampilkan kasus yang **mungkin** cocok (judul dan topik sama, masih berjalan, dibuka dalam 10 menit): itu bukti, bukan pembuktian, dan tidak pernah dibuka otomatis. "Kirim" menunggu pemeriksaan; mengirim lagi adalah keputusan pelanggan dan bisa membuat kasus ganda (dinyatakan). Untuk balasan: kasus dibaca ulang, layar memuat ulang, dan pemberitahuan menyebut apakah ada pesan dengan kata yang sama, dengan catatan itu belum tentu kiriman ini.

**Balasan:** hanya OPEN dan ASSIGNED. RESOLVED/CLOSED tidak punya form. 409 CASE_CLOSED membaca ulang kasus (tampil selesai) dan tidak membuka kasus baru.

**Batas yang diketahui:** tanpa idempotensi tidak ada pembuktian pasti; pemeriksaan hanyalah heuristik. Batas lima kasus dan perilaku 5xx setelah komit di backend nyata belum diverifikasi (Batch 22). Pengukuran 150% pada 320 px: konten Support tanpa overflow (header layout dan Pantauan tetap ONB-12). D-04, ONB-06, A40, ONB-12, F-17/F-25/F-26 tetap OPEN.

**Koreksi inventaris:** inventaris SHA-256 19b ikut memuat `.env.local`. Mulai 19c berkas `.env.local`, `.env.*.local`, kunci, dan `node_modules`/`dist` dikecualikan dari inventaris dan tidak pernah dibaca.

## 19d: integrasi dan hardening (READY FOR REVIEW)

Tidak ada kemampuan bisnis baru. Yang dikerjakan: membuktikan perjalanan penuh dengan UI nyata dan MSW, memperketat batas yang ditemukan audit, dan mencatat kejujuran bukti.

**Perubahan kode (semua dalam lingkup Batch 19):**
1. **Cakupan pemeriksaan buka-pertanyaan:** `checkCases` mengembalikan `{ items, total }`. Pemeriksaan hanya membaca halaman pertama (sepuluh terbaru), jadi bila server punya lebih banyak kasus layar menulis "Hanya N pertanyaan terbaru yang diperiksa dari M pertanyaan Anda; kiriman ini bisa saja ada di luar yang diperiksa." Tidak pernah menyimpulkan bahwa kasus tidak ada.
2. **"Muat ulang daftar"** (D-S12): tombol eksplisit pada daftar (baca saja, tanpa polling). Menampilkan data basi bila pembaruan gagal.
3. **Nada pemberitahuan:** penolakan yang dibuat server (batas lima, `CASE_CLOSED`, 429) kini berawalan "Gagal:", bukan "Belum pasti:" (ditemukan di browser pada 19c-nya). "Belum pasti" hanya untuk hasil yang memang tak pasti.
4. **Pesan sukses balasan** tidak lagi mengklaim "dimuat ulang dari server" (pembacaan ulang bisa gagal): "Balasan terkirim. Bila belum tampil di percakapan, pakai \"Muat ulang percakapan\"."
5. **Fokus:** setelah kirim (berhasil, ditolak, atau tak pasti) fokus mendarat pada hasil (kontrol sempat nonaktif dan fokus hilang); "Buang draf" mengembalikan fokus ke Topik.

**Bukti baru:** `supportHardening.integration.test.jsx` (42 tes: perjalanan A, siklus hidup OPEN/ASSIGNED/RESOLVED/CLOSED, pelanggan tanpa akun PAPER, notifikasi dan tautan, paginasi dan muat ulang, hasil tak pasti buka dan balas, keamanan data dengan spy `console`, fokus dan pengumuman, papan ketik) dan `mocks/supportOwnershipMatrix.test.js` (4 tes).

**Matriks hasil tak pasti (D-S3, SUP-06 OPEN):**

| Kasus | Perilaku |
|---|---|
| Diproses, jawaban hilang | Tak pasti; pemeriksaan menampilkan kandidat "belum tentu kiriman ini" |
| Tidak diproses, koneksi putus | Tak pasti (aplikasi tak bisa tahu); pemeriksaan: tidak ada yang cocok, "belum membuktikan" |
| 500, 502, 504 | Tak pasti; satu POST; draf tetap |
| 201 cacat | Tak pasti; tidak navigasi |
| Pemeriksaan gagal | Tetap tak pasti; kirim ulang tetap keputusan pelanggan |
| Beberapa kasus mirip | Semua ditawarkan, tidak ada yang dipilih |
| Kasus dari permintaan lain | Hanya kandidat; tidak dibuka otomatis |
| Kasus di halaman lain | Cakupan dinyatakan; kandidat lemah tidak ditebak |
| Balasan: kata sama sudah ada | Catatan "belum tentu kiriman ini" |
| Balasan: pesan dari perangkat lain | Muncul berurutan, tidak hilang atau ganda |
| Balasan: pembacaan ulang gagal | Sukses tetap dinyatakan, data basi ditandai, "Muat ulang" membawa pesannya |
| Sesi kedaluwarsa | Tidak ada klaim sukses; server tidak menerima |

**Notifikasi:** mock tidak membuat notifikasi dari balasan staf; tidak diciptakan. Balasan tim terlihat hanya lewat "Muat ulang percakapan" (diuji: jumlah belum dibaca notifikasi tidak berubah).

**Kesetiaan kontrak (mock vs sumber):**

| Hal | OpenAPI (jaminan) | Backend (pengamatan kode) | Mock (asumsi) |
|---|---|---|---|
| Badan buka | `subject` 5..400, `category` (tujuh), `message` 1..4000, opsional `orderId`/`paperTransferId`, strict | Teks dibersihkan, lalu karakter dan byte (batas sama) | Menghitung karakter saja; klien mengukur byte |
| Badan balas | `body` 1..4000, strict | sama | sama |
| Respons buka | 201 `SupportCase` (skema tanpa `messages`) | Mengembalikan pesan pertama juga | Mengembalikan pesan; klien membuangnya |
| Respons balas | 201 kasus dengan pesan | sama | sama |
| Galat | 400, 401, 403 `CUSTOMERS_ONLY`, 404, 409 | Urutan: otentikasi, validasi, peran, logika | Urutan yang sama |
| Batas | 409 `TOO_MANY_OPEN_CASES` (lima) | OPEN/ASSIGNED saja | Sama |
| `CASE_CLOSED` | 409 | RESOLVED (CLOSED belum diisi backend) | RESOLVED dan CLOSED |
| Kasus orang lain | 404 `CASE_NOT_FOUND` | 404 sama | 404 sama |
| Urutan | daftar terbaru dulu (OpenAPI) | `opened_at DESC, case_id DESC`; pesan terlama dulu | sama |
| Idempotensi | tidak ada untuk Support | tidak dibaca | tidak ada |
| Tidak dimodelkan | | 415 (jenis media), batas laju, pembersihan teks, hitungan byte server | |

**Batas dan risiko yang diketahui:** SUP-06 (tanpa idempotensi) OPEN; pemeriksaan adalah bukti; perilaku backend nyata belum diverifikasi (Batch 22). ONB-12: pada 320 px dengan teks 150% header layout dan strip Pantauan meluap; konten Support tidak (diukur). D-04, ONB-06, A40, F-17/F-25/F-26 OPEN.

**Catatan operasional (F-26):** satu lari suite penuh pada mesin yang kehabisan memori (18 MB bebas) macet dengan banyak batas-waktu 5 detik; penyebabnya dua server dev saya yang tidak ikut mati dan lari yang macet. Setelah dibersihkan, lari ulang dilakukan satu kali (hasil di `acceptance.md`). Tidak ada timeout dinaikkan.
