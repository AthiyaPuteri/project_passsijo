# Batch 20 — Research dan Community (jurnal implementasi)

**Status:** 20a APPROVED (audit kesenjangan, read only) · **20b READY FOR REVIEW** (Research) · 20c NOT STARTED (Community) · 20d NOT STARTED (integrasi dan hardening). Batch 20 BELUM selesai dan BELUM production-ready. Semua bukti adalah mock, jsdom, dan browser mock; tidak ada verifikasi backend nyata (ditunda ke Batch 22).

## 20b: Research (hanya baca)

Keputusan yang dipakai: **D-R1** detail berbasis metadata (backend tidak punya teks artikel), **D-R2** daftar tanpa ringkasan, **D-R3** ide trading ditunda (tidak ditampilkan), **D-R4** saham terkait lewat pencarian instrumen yang sudah ada (kode yang tidak dikenal tidak diberi tautan), **D-R5** asisten AI tetap "Segera hadir".

| Bagian | Berkas | Catatan |
|---|---|---|
| Kontrak | `utils/researchContract.js`, `utils/researchFilters.js` | Memeriksa `ResearchListItem`, `ResearchDocument`, `ResearchVersion`, penulis. `tradingIdeas` hanya diperiksa sebagai daftar lalu dibuang; `canonicalUrl` dibuang. Filter alamat: `type`, `symbol`, `page`; `version` pada detail. |
| Service | `services/researchApi.js`, `getResearchApi` di `readTransport.js` | `listResearch`, `getDocument`, `getVersion`, `downloadVersion`. Tanpa tulis. |
| Rute | `app/pages/ResearchRoute.jsx`, `ResearchDetailRoute.jsx`, dua baris di `routes.jsx` | Menggantikan dua placeholder. `ResearchPlaceholderPage.jsx` dihapus (tidak dipakai lagi). Id rute divalidasi sebelum membaca. |
| Fitur | `features/research/*` (16 berkas) | Page → Organism → Molecule → Atom: `ResearchPage`, `ResearchList`, `ResearchCard`, `ResearchFilters`, `ResearchDetailPage`, `ResearchAuthors`, `ResearchDownload`, `ResearchStocks`, `ResearchVersionList`, `researchModel`, tiga hook. |
| Mock | `mocks/researchState.js`, `data/researchDocuments.js`, `handlers/research.js` | Dokumen sintetis 101–105 dengan akses PUBLIC, ENTITLED (hibah untuk pelanggan demo), INTERNAL (staf), versi, penulis, dan PDF kecil dengan SHA-256 nyata. |

**Desain (FigCraft s25, s26).** s25 punya kartu unggulan dengan ringkasan dan s26 punya isi artikel; keduanya tidak ada di kontrak. Daftar dibangun dari metadata (jenis, penerbit, versi, tanggal, periode, saham, status PDF). Detail: metadata, penulis, "Lampiran" (PDF), saham terkait, riwayat versi, dan satu kartu yang menjelaskan bahwa isi riset dibaca lewat PDF, agar halaman tidak terlihat seperti artikel yang gagal dimuat. Tidak ada teks artikel, ringkasan, catatan per versi, atau ide trading.

**Keamanan unduh PDF.** Unduh lewat transport baca (bearer), `parseAs: 'blob'`, tanpa token di URL, tanpa storage, tanpa cache, tanpa percobaan ulang (kegagalan otorisasi tidak dijadikan percobaan kedua). Pemeriksaan sebelum berkas diserahkan ke browser: tipe `application/pdf`, tidak kosong, diawali `%PDF-`, header `X-Document-SHA256` sama dengan hash versi dari dokumen, dan (bila peramban bisa: SubtleCrypto dan `Blob.arrayBuffer`) SHA-256 dari byte yang diterima sama dengan hash itu. Batas yang didokumentasikan: bila byte tidak bisa di-hash di peramban, pemeriksaan itu dilewati dan yang tersisa adalah pemeriksaan server (kontrak: server hanya mengirim file CLEAN yang hash-nya masih cocok). Unduhan yang selesai setelah sesi berganti atau layar ditinggalkan tidak disimpan. Nama berkas tetap lewat `services/download.js`.

**Akses mock.** PUBLIC untuk semua pembaca yang masuk; ENTITLED hanya dengan hibah; INTERNAL hanya staf. Dokumen yang tidak boleh dibaca menjawab 404 `RESEARCH_NOT_FOUND` yang sama persis dengan dokumen yang tidak ada (daftar, detail, versi, PDF). PDF fail-closed untuk semua kasus tanpa sesi; detail dan versi fail-closed kecuali token sentinel. **Tanpa pengecualian token (20b-R, RES-02 terselesaikan di mock):** token yang tidak pernah diterbitkan mock = 401 `TOKEN_INVALID` di daftar, detail, versi, dan PDF.

**Tautan notifikasi.** Dua notifikasi demo menunjuk `/research/5` dan `/research/2`, padahal dokumen mock bernomor 101 dan 102. Fixture notifikasi diselaraskan menjadi `/research/101` dan `/research/102` (dua baris, tanpa mengubah fitur Notifikasi). Kartu Beranda sudah menaut ke `/app/research/{id}`.

**Community dan Profile dilindungi.** 58 berkas (fitur, service, mock, tes, kontrak) tidak diubah: hash identik sebelum dan sesudah. Tidak ada berkas Community yang mengimpor Research atau sebaliknya (dijaga oleh tes arsitektur).

**Berkas bersama yang disentuh (semua minimal):** `app/routes.jsx` (dua rute, penghapusan helper `resource` yang tak terpakai), `services/readTransport.js` (satu getter), `mocks/handlers/research.js` dan `mocks/data/notifications.js` (dua baris), `test/mockServer.js` (reset), `mocks/auth/architecture.test.js` (satu entri daftar importir), `mocks/productionIsolation.test.js` (penanda baru).

**Batas dan risiko yang diketahui.** Tidak ada teks artikel di kontrak (D-R1 adalah keputusan produk, bukan kekurangan UI). Ide trading ditunda (D-R3). `ResourcePlaceholderPage.jsx` kini tidak dipakai (tetap ada, tidak dihapus). ONB-12 tetap: header layout dan strip Pantauan pada 320 px dengan teks 150% meluap; konten Research tidak. D-04, ONB-06, A40, ONB-12, SUP-06, SUP-16, F-17/F-25/F-26 tetap OPEN.


## Batch 20b-R (remediasi RES-02)
- Pengecualian sentinel dihapus dari `handlers/research.js`. Akar masalah: `sessionOf()` memberi token karangan `test-only-token`, dan Beranda (kartu Riset) membaca `/research`; 401 pada pembacaan mengakhiri sesi.
- Perbaikan fixture (bukan kode produksi): `renderApp` menerbitkan token dari mock auth untuk pengguna fixture yang dikenal mock (id, username, peran sama); pengguna lain tetap memakai token karangan. Helper baru: `currentBearer`, `issuedTokenForSwitch`, `sessionFor`.
- Tes yang menegaskan header `Bearer test-only-token` sekarang membandingkan dengan token sesi saat ini (`currentBearer()`), tidak dilonggarkan. Tes pergantian sesi memakai token terbitan mock.
- Berkas Community/Profile (58 berkas terlindungi): hash identik.

## Batch 20c (Komunitas, melengkapi celah)
- Perubahan ke berkas tim (patch minimal, hash sebelum/sesudah di laporan): `mocks/handlers/community.js` (fail-closed, peran, rute revisi), `mocks/communityState.js` (penghitung per pelanggan, catatan revisi, `listRevisions`), `features/community/writing.js` (kandidat, bukan bukti), `features/community/communityModel.js` (pesan kandidat), `features/community/PostDetailPage.jsx` (satu prop `history` dan satu baris render), `app/pages/PostDetailRoute.jsx` (merakit riwayat). Berkas bersama: `handlers/ownership.js` (Community dilepas dari gerbang), `readTransport.js` (`getPostRevisionsApi`).
- Berkas baru: `utils/revisionContract.js`, `services/postRevisionsApi.js`, `features/community/usePostRevisions.js`, `PostRevisionHistory.jsx`, tes (kontrak/service, kepemilikan mock, integrasi layar, arsitektur).
- Tes tim yang diubah (menyematkan perilaku lama): dua tes "lost answer" di `communityRoutes.test.jsx` (kandidat, bukan sukses) dan satu daftar impor di `community.architecture.test.js` (hook baru). Tes bersama: `ownership.test.js` dan `ownershipMatrix.test.js` (Community bukan lagi bagian gerbang), `mocks/auth/architecture.test.js` (daftar importir).
- Ditunda: lampiran, tautan riset di penulisan, moderasi staf (Batch 21), AI.

## Batch 20d (integrasi dan hardening; tanpa fitur baru)
- Patch ke berkas tim (minimal): `mocks/handlers/community.js` (urutan: masuk, id, bentuk body, peran), `mocks/communityState.js` (`refuseInvalidWrite` dan dua fungsi bentuk yang dibagi dengan `saveMyProfile` dan `reportPost`), `utils/profileContract.js` (`versionNo` pada tautan riset), `features/profile/PostCard.jsx` (tautan `?version=`, dan `min-w-11` pada dua kontrol Edit). Tes tim yang diubah: dua ekspektasi (`profileContract.test.js`, `profileRoutes.test.jsx`).
- Tes baru: `app/pages/integration20d.test.jsx` (13 tes: perjalanan Riset, perjalanan Komunitas, hasil tulis tak pasti, target sentuh) dan tambahan urutan penolakan pada `mocks/communityOwnership.test.js`.
- Tidak ada perubahan hook Profile, kebijakan tulis Community, auth lifecycle, backend, OpenAPI, atau FigCraft.
