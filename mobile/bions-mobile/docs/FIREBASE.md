# Firebase sebagai backend sementara (mode dev)

`npx expo start` memakai proyek Firebase, bukan backend BIONS. App yang dibangun memakai backend BIONS, kecuali profil `preview-firebase` ([BUILD.md](BUILD.md)).

## 1. Menyiapkan proyek Firebase (sekali saja)

1. **Kunci.** Project settings → General → Your apps → Web app (`</>` bila belum ada; Hosting tidak perlu). Salin `apiKey` dan `projectId` ke `.env.development.local`:

   ```
   EXPO_PUBLIC_FIREBASE_API_KEY=
   EXPO_PUBLIC_FIREBASE_PROJECT_ID=
   ```

2. **Masuk.** Authentication → Sign-in method → Email/Password → Enable.
3. **Database.** Firestore Database → Create database → ID `(default)`, production mode.
4. **Aturan.** Firestore Database → Rules → tempel seluruh isi `firebase/firestore.rules` → Publish.

Kunci web Firebase ikut di dalam app dan bukan rahasia; yang melindungi data adalah aturan di langkah 4. Jangan pernah menaruh kunci *service account* di folder ini.

## 2. Mengisi data contoh

```
npm run seed:firebase
```

Membuat `raka_demo` (portofolio, riwayat order, pantauan, bantuan), `nadia_p`, `arif_s`, dan `dimas_w` (profil, postingan, balasan, suka). Kata sandinya `FIREBASE_SEED_PASSWORD` di `.env.development.local`; bila kosong, dibuatkan dan disimpan di sana. Aman dijalankan lagi: yang sudah ada dilewati, tidak ada yang dihapus.

## 3. Menjalankan

`npx expo start -c`, lalu pindai QR. HP hanya perlu internet untuk datanya; alamat IP laptop hanya dipakai untuk memuat app.

Kembali ke backend BIONS: tulis `EXPO_PUBLIC_BACKEND=api` di `.env.development.local`, lalu jalankan ulang dengan `-c`.

## 4. Cara kerjanya

`services/apiClient.js` meneruskan permintaan ke `src/firebase/backend.js`, yang menjawab path dan bentuk data yang sama seperti backend. Layar dan service tidak berubah.

| Data | Tempat |
| --- | --- |
| Akun, order, transfer, pengaturan, bantuan | `users/{uid}`, hanya bisa dibaca pemiliknya |
| Profil, postingan, balasan, suka, ikuti, blokir, laporan | koleksi `profiles`, `handles`, `posts`, `replies`, `reactions`, `follows`, `blocks`, `reports` |
| Harga, grafik, jam bursa | dihitung di app dari tanggal dan jam (`src/firebase/market.js`), sama di semua HP |

Nama pengguna disimpan di Authentication sebagai `u-<nama>@users.bions.example`, karena Firebase masuk dengan email.

### Notifikasi order

Saklarnya di Pengaturan → "Notifikasi order di HP" (bawaan: mati). Harga dihitung dari jam, jadi app sudah tahu kapan order akan terisi atau berakhir dan menjadwalkan notifikasinya di HP (`src/store/orderNotices.js`). Tidak ada server, FCM, atau kunci tambahan.

- Muncul juga saat app tertutup, tetapi Android boleh menundanya sampai satu jam.
- Order yang diubah dari HP lain baru ikut dijadwalkan ulang saat app di HP ini memuat data lagi. Keluar menghapus semua jadwal.
- Expo Go 58.0.7 di Android (dicoba 27 Des 2026 di emulator Android 17): notifikasinya muncul, tetapi mengetuknya membuat Expo Go tertutup atau membuka beranda Expo Go. Ketukan yang membuka Detail order hanya bisa diuji di APK.
- Dengan backend BIONS saklarnya masih "Belum tersedia": perlu pengirim FCM di backend, `google-services.json`, dan APK.

## 5. Batasnya

- Paket gratis tidak punya kode server. Saldo dan pemeriksaan order dihitung di HP, jadi pengguna yang paham teknis bisa mengubah saldo virtualnya sendiri. Cukup untuk dev, tidak untuk produksi.
- Tidak ada kode verifikasi email, pemulihan password, ganti sandi, moderator, atau petugas bantuan.
- Dokumen dan laporan bulanan belum tersedia; riset contoh tidak punya PDF.
- Asisten belajar hanya punya jawaban tetap untuk pertanyaan contoh, tanpa AI.
- Gambar tidak bisa dilampirkan di postingan, karena penyimpanan file Firebase tidak dipakai.
- Order terisi sekaligus, tidak sebagian. Libur bursa hanya libur bertanggal tetap.
- Balasan komunitas tidak membuat notifikasi.

## 6. Bila gagal

| Pesan di app | Yang perlu dicek |
| --- | --- |
| Kunci Firebase belum diisi | Langkah 1.1, lalu `npx expo start -c` |
| Kunci API Firebase salah atau dibatasi | Nilai `apiKey`, atau pembatasan kunci di Google Cloud |
| Metode masuk Email/Password belum diaktifkan | Langkah 1.2 |
| Database Firestore belum dibuat | Langkah 1.3 |
| Firestore menolak akses ini | Langkah 1.4: aturan belum diterbitkan atau versinya lama |
