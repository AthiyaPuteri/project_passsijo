# ADR 0005 — Auth transport (Batch 8c-1)

- **Status:** ACCEPTED untuk butir 1–13 (8c-1 sampai 8c-3 disetujui); butir 14–20 (8c-4) menunggu review
- **Tanggal:** 2026-12-14
- **Terkait:** ADR 0004 (butir 6), FE Guide §4.3 dan §8.2, `backend/src/middleware/authenticate.js` (hanya dibaca)

## Konteks
Backend menegakkan `Authorization: Bearer` di semua rute privat; refresh memakai cookie HttpOnly. Klien HTTP Batch 4 sengaja tidak tahu auth, dan store dan klien tidak boleh saling mengimpor.

## Keputusan
1. **Lapisan tipis di atas klien**, `services/authTransport.js`, dengan antarmuka yang sama dengan klien. Status autentikasi diberikan sebagai callback; hanya `authTransportSetup.js` yang menghubungkannya ke `useAuthStore` (hanya `getState`).
2. **Klasifikasi eksplisit per panggilan** lewat opsi `auth: 'bearer' | 'none'`, wajib, tanpa nilai bawaan dan tanpa menebak dari URL. Alasan: lupa menandai publik membocorkan token ke endpoint yang salah, lupa menandai privat menghasilkan 401 yang terlihat; keduanya diubah menjadi kesalahan pemrograman yang langsung gagal.
3. **Token dibaca sekali per panggilan bersama generation**, tidak disimpan, hanya dipasang saat status `authenticated`, dan tidak menimpa `Authorization` buatan pemanggil.
4. **Opsi `generation`** menolak (tanpa mengirim) request dari konteks sesi yang sudah berganti. Tidak ada mekanisme pembatalan kedua; konteks Batch 6 tetap dipakai pembaca.
5. **Ditunda ke sub-batch berikutnya:** refresh tunggal, Web Locks, retry dan replay, refresh proaktif, bootstrap.

## Konsekuensi
- Setiap service baru wajib menyebut `auth`.
- Refresh (8c-2) akan memanggil `/auth/refresh` dengan `auth: 'none'` dan memakai `generation` untuk menolak hasil yang basi.

## Tambahan Batch 8c-2 (single-flight refresh)
6. **Koordinator terpisah dari transport:** `services/refreshCoordinator.js` tidak mengimpor store, klien, authApi, maupun transport; state dan panggilan nyata disuntikkan. `authRefreshSetup.js` adalah satu-satunya tempat ketiganya bertemu dan hanya memakai action `acceptRefreshedToken`.
7. **Satu Promise bersama per generation, dan paling banyak satu refresh di jaringan.** Refresh token backend sekali pakai, jadi dua refresh bersamaan mengakhiri sesi. Pemanggil dari generation lain menunggu refresh lama selesai, bukan berjalan di sebelahnya.
8. **Tidak ada refresh tanpa sesi `authenticated`**, dan jawaban hanya ditulis untuk generation awalnya.
9. **Kegagalan diteruskan apa adanya**; koordinator tidak mengubah store, tidak mengulang, tidak logout. Kebijakan itu milik 8c-5. Retry dan replay milik 8c-4; Web Locks (lintas tab) milik sub-batch lain.

## Tambahan Batch 8c-3 (lintas tab)
10. **Web Locks, satu lock eksklusif bernama `bions:auth:refresh`**, disuntikkan ke koordinator sebagai `runExclusive`. Single-flight tetap untuk satu tab; lock untuk antar-tab. Di dalam lock: cek ulang konteks, refresh, tulis hasil; lock lepas otomatis.
11. **Tidak ada pembagian token antar-tab** (tanpa `BroadcastChannel`, storage, atau URL). Tab yang menunggu tetap refresh sendiri dengan cookie terbaru.
12. **Approved policy: Fail-closed when Web Locks API is unavailable** (disetujui pengguna, FE Guide §9.3). Tanpa Web Locks, atau bila browser menolak memberi lock: refresh dihentikan, tidak ada request `/auth/refresh`, cookie tidak dipakai, error `REFRESH_LOCK_UNAVAILABLE` diteruskan (dikenali `authErrors` sebagai `refreshUnavailable`, `endsSession: true`). Tidak ada fallback refresh tanpa koordinasi lintas tab, tanpa localStorage, tanpa lock buatan sendiri. Pengguna harus masuk lagi; penghapusan sesi dan redirect adalah Batch 8c-5.
13. **Batas tunggu lock 45 detik** (> 30 detik klien); hanya batas menunggu.

## Tambahan Batch 8c-4 (refresh otomatis dan replay aman)
14. **Refresh reaktif di transport**, lewat `refreshSession` yang disuntikkan (transport tidak mengimpor koordinator). Pemicunya hanya 401 `TOKEN_EXPIRED`, tidak ada refresh proaktif atau timer.
15. **Refresh dan replay hanya untuk GET, satu kali** (HEAD tidak ikut: respons tanpa body tidak membawa kode error, revisi 8c-4) (FE Guide §9.3). POST, PUT, PATCH, dan DELETE tidak pernah di-refresh atau di-replay, juga bila ber-`Idempotency-Key` (keputusan D-1); transport tidak pernah membuat, mengubah, atau menghapus key. Opsi `replay: 'never'` mematikannya per panggilan; tidak ada `'always'`.
16. **Tidak dilakukan** bila pemanggil memberi `Authorization` sendiri (D-4), bila `outcomeUncertain`, atau bila konteks sesi berubah.
17. **Kegagalan refresh diteruskan apa adanya** ke pemanggil asli (D-2); transport tidak mengubah store.
18. **Generation dikunci per panggilan**: refresh dan replay hanya untuk sesi dan generation percobaan pertama; replay memaksakan `generation` lagi lewat `adapt()`.
19. **Token percobaan pertama disimpan hanya di variabel lokal panggilan** (D-5). Bila store sudah memegang token lain, tidak ada refresh kedua, hanya replay.
20. **Composition root** (D-3): `authTransportSetup.js` (klien, transport dasar), `authRefreshSetup.js` (koordinator, memakai transport dasar), `authServices.js` (transport aplikasi dan `getAuthApi()`). Tidak ada siklus dan tidak ada `import()` dinamis. Penghapusan sesi, redirect, dan dialog tetap 8c-5.

