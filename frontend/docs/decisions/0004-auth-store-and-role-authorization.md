# ADR 0004 — Auth store dan otorisasi role (Batch 8a)

- **Status:** ACCEPTED (keputusan pengguna pada tinjauan desain Batch 8, 14 Des 2026; implementasi 8a menunggu review)
- **Tanggal:** 2026-12-14
- **Terkait:** ADR 0001 (Zustand), FE Guide §7, §9; `backend/docs/openapi.yaml` v0.11.0 (hanya dibaca)

## Konteks
Auth store Batch 6 dan guard Batch 7 dibuat sebelum kontrak backend diperiksa. Pemeriksaan Batch 8 menemukan: satu pengguna punya tepat satu role (`CUSTOMER | STAFF | SYSTEM`); `staffRoles` berupa objek `{ code, expiresAt }`; refresh token berotasi sekali pakai dan ada di cookie HttpOnly; FE Guide §9.1 meminta lima status sesi.

## Keputusan
1. **Lima status** di `useAuthStore`: `checking`, `anonymous`, `verificationRequired`, `authenticated`, `temporarilyUnavailable`. Status awal `checking`; halaman privat tidak dirender sebelum sesi dipastikan.
2. **Hanya di memori.** Access token, waktu akhir token dan sesi, profil, dan konteks challenge verifikasi tidak pernah masuk `localStorage`/`sessionStorage`. Password, kode verifikasi, dan refresh token tidak disimpan di FE.
3. **Generation counter** naik pada setiap perubahan konteks; hasil yang datang terlambat harus menyebut generation awalnya dan ditolak bila sudah berbeda.
4. **Profil dinormalisasi** di satu tempat (`utils/authContract.js`): field di luar kontrak dibuang, `staffRoles` wajib daftar objek, waktu wajib UTC `Z`.
5. **Otorisasi area:** `CUSTOMER` hanya area customer; `STAFF` hanya area staf dan butuh minimal satu role staf **aktif** (`expiresAt` kosong atau di masa depan); `SYSTEM` tidak masuk area mana pun; pengguna `SUSPENDED`/`CLOSED` ditolak. Tidak ada pengguna yang sekaligus customer dan staf. Server tetap menegakkan semuanya; guard FE hanya membentuk antarmuka.
6. **Pemisahan lapisan:** store tidak memanggil API dan tidak mengimpor service; service (`authApi.js`) tidak mengimpor store. Pemasangan Bearer, refresh, dan retry adalah `authTransport.js` (Batch 8c), bukan bagian store maupun service domain.

## Konsekuensi
- `staffRoles: null` pada pengguna dari jawaban login berarti "belum dimuat"; guard staf menunggu `GET /me`.
- Perubahan terbatas pada keputusan Batch 6 (store) dan Batch 7 (guard) tercatat di `docs/batches/batch-08-auth-session.md`.
- Peran per halaman staf belum dipetakan; backend memetakannya per endpoint (`MODERATOR`, `SUPPORT`/`ADMIN`, `RESEARCH_PUBLISHER`, `TRADING_OPS`/`SECURITY_OPS`/`ADMIN`) dan pemetaan di FE diputuskan saat halaman staf dikerjakan.
- Deploy: cookie refresh memakai `SameSite=Strict` dan `Path=/api/v1/auth`, sehingga aplikasi dan API harus same-site dan base API `/api/v1`.
