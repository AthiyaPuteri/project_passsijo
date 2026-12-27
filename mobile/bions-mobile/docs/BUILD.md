# Membuat APK BIONS Mobile

Guide v1.3 §15.4. Selama pengembangan app tetap dijalankan lewat Expo Go; APK hanya untuk uji akhir dan demo.

## 1. Identitas app (`app.json`)

| Hal | Nilai | Catatan |
| --- | --- | --- |
| Nama di HP | BIONS Simulasi | Dibedakan dari app BIONS yang asli. |
| Package Android | `com.passsijo.bions` | Dipilih pemilik 23 Des 2026. Tidak memakai pola guide `id.co.bni.odp.<squad>`, karena nama BNI butuh persetujuan. Tidak bisa diganti setelah unggahan pertama ke Play. |
| Versi | `1.0.0`, `versionCode` 1 | `versionCode` di sini hanya nilai awal; setelah build pertama, EAS yang mencatat dan menaikkannya (`appVersionSource: remote`). |
| Ikon dan gambar pembuka | `assets/icon.png`, `android-icon-*.png`, `splash-icon*.png` | Gambar pembuka punya versi terang dan gelap. Expo Go tidak menampilkannya. |

Izin Android: internet, getar, notifikasi (ditanyakan saat pengguna menyalakan "Notifikasi order di HP"), dan jalan setelah HP dinyalakan ulang (supaya jadwal notifikasi tidak hilang). Izin penyimpanan dan tampil di atas app lain dimatikan di `app.json`; tidak ada lokasi, kontak, atau SMS.

## 2. Profil build (`eas.json`)

| Profil | Hasil | Untuk |
| --- | --- | --- |
| `development` | APK dengan alat pengembang | Bila perlu modul yang tidak ada di Expo Go. Pasang `expo-dev-client` dulu; sengaja belum dipasang karena `npx expo start` lalu tidak lagi membuka Expo Go secara bawaan. |
| `preview` | APK | Uji di HP dan demo. |
| `production` | AAB | Play. Selalu memakai backend BIONS dan `versionCode` naik sendiri. |

## 3. Variabel untuk EAS

File `.env` tidak ikut terkirim ke EAS. Isi di expo.dev → proyek → Environment variables, untuk lingkungan `preview` atau `production`. Pilih salah satu:

| Backend | Variabel |
| --- | --- |
| BIONS | `EXPO_PUBLIC_API_BASE_URL`, harus `https://` dan bisa dibuka dari internet. Alamat `http://` laptop ditolak Android di APK. |
| Firebase (hanya `preview`) | `EXPO_PUBLIC_BACKEND` = `firebase`, `EXPO_PUBLIC_FIREBASE_API_KEY`, `EXPO_PUBLIC_FIREBASE_PROJECT_ID` |

`FIREBASE_SEED_PASSWORD` jangan dimasukkan ke EAS.

## 4. Urutan

```
npm test
npm run test:jest
npx expo install --check
npx expo-doctor
npx eas-cli login
npx eas-cli build:configure
npx eas-cli build --platform android --profile preview
```

`build:configure` menambahkan ID proyek ke `app.json`. Perintah terakhir berjalan di server Expo dan memakai kuota build akun itu.

## 5. Setelah APK terpasang

- [ ] Ikon dan nama benar; gambar pembuka benar di mode terang dan gelap.
- [ ] Metro dimatikan, app ditutup, lalu dibuka lagi: bisa masuk dan memuat data.
- [ ] Alur utama di `docs/UJI-ALUR.md` §2.
- [ ] Catat commit, profil, ID build, dan hasilnya.

Bila antrean EAS terlalu lama: `npx expo export --platform android` dan demo lewat Expo Go, seizin mentor. Catat bahwa itu bukan APK.

## 6. Yang perlu diketahui

- `npx expo prebuild` tidak diperlukan untuk EAS. Di Windows perintah itu berhenti lama di "Running prebuild", karena langkah ganti nama package ikut mencari ke seluruh `node_modules`. Build EAS berjalan di Linux.
- iOS belum disiapkan: belum ada bundle ID dan akun Apple.
