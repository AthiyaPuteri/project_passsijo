# Batch 6 — Store dan Hook Baca (Zustand)

**Status:** DONE / APPROVED WITH NOTES (keputusan reviewer). Catatan di bagian "Known issues dan cleanup tertunda". Batch 7 belum dimulai.

## Isi
- **Dependensi:** `zustand` 5.1.0 (dipin). Immer tidak dipasang (tidak dibutuhkan). Tanpa TypeScript.
- **`src/stores/useAuthStore.js`:** status (`unknown` | `authenticated` | `anonymous`), profil allowlist, access token, `generation`. Hanya di memori; tanpa persist. `setSession`, `markAnonymous`, `clearSession` menaikkan generation; `acceptRefreshedToken` dan `updateUser` menolak hasil dari generation lama.
- **`src/stores/useWorkspaceStore.js`:** daftar akun, akun dan run terpilih, `generation`. `selectAccount` / `selectRun` menolak pilihan di luar daftar atau run milik akun lain. `setRuns` mengabaikan data akun yang sudah tidak terpilih. Berlangganan ke auth store: sign-in/sign-out mengosongkan workspace.
- **`src/stores/usePreferencesStore.js`:** satu-satunya store yang di-persist (`localStorage`, kunci `bions.preferences`) dengan allowlist `theme`, `compactLayout`, `maskBalances`. Data dari storage divalidasi per field; JSON rusak, storage penuh/terblokir tidak melempar error.
- **`src/hooks/requestContext.js`:** konteks request = `authGeneration:workspaceGeneration:account:run` (`readRequestContext()` dan `useRequestContext()`).
- **`src/hooks/useReadResource.js`:** hook baca generik (loading/data/error/refresh/stale, abort, cek konteks saat respons datang, tanpa retry otomatis).
- **`src/hooks/createPoller.js`** dan **`usePolling.js`:** loop polling tanpa overlap, berhenti saat tab hidden dan lanjut saat visible, abort dan bersih saat stop, backoff terbatas setelah gagal, cek konteks.

## Keputusan dan asumsi
- `authTransport.js` **belum dibuat**: tidak ada token yang dikirim, login/refresh adalah Batch 8. Store dan `httpClient` tidak saling mengimpor (dites).
- Allowlist preferences mengikuti FE guide §7.1 (tema, layout ringkas, penyamaran saldo). Nilai `theme` (`light`/`dark`/`system`, default `light`) adalah ASUMSI; belum ada tema gelap di design system.
- Relasi akun-run hanya yang ada di kontrak: `Account.activeRun` dan `runs` dari detail akun. Tidak ada endpoint daftar run.
- Backoff polling (x2 per kegagalan, batas 8x interval) mengikuti anjuran FE guide §10.3 "bounded backoff".

## Verifikasi
Lihat laporan akhir Batch 6: lint bersih; 49 file, 1.481 test lulus (1.331 lama + 150 baru); build berhasil. Bundle produksi tidak berubah (store belum dipakai aplikasi).

## Known issues dan cleanup tertunda
- **m1 (known issue, ditunda ke Batch 9):** di `useWorkspaceStore.setAccounts`, bila run terpilih sebelumnya dilepas oleh `setRuns` (`runId` menjadi `null`), pemanggilan `setAccounts` berikutnya memilih run aktif akun walaupun run itu tidak ada di daftar `runs` yang sudah dimuat. Risiko kecil karena kontrak menyatakan run aktif selalu ada di `runs` akun. Perbaikan (pakai run aktif hanya bila ada di `runs`) dikerjakan di Batch 9, saat `setRuns` dipakai nyata.
- **m2 (cleanup tertunda):** `resetAuthStoreForTests` dan `resetWorkspaceStoreForTests` berada di modul produksi. Aman, tetapi sebaiknya dipindah ke `src/test/`. Dikerjakan pada batch yang menyentuh store tersebut.
- **Asumsi `theme` tetap asumsi.** Nilai `light` / `dark` / `system` dan default `light` bukan keputusan guide. **Dark mode belum diimplementasikan**: belum ada tema gelap di design system, dan `theme` hanya mencatat pilihan pengguna.
- **Catatan reviewer (informasional):** satu test ("generation berubah saat request berjalan") lemah sendirian, tetapi dilengkapi test "live context check"; guard `controller !== null` dan `mounted/id` bersifat pertahanan berlapis; hook belum diverifikasi di browser karena belum dipakai UI.
- **ADR:** Zustand 5.1.0 disetujui dan Immer tidak dipakai, dicatat di ADR 0001 dan ADR 0003.

## Perubahan oleh Batch 8a
`useAuthStore` diperluas (lima status, `accessTokenExpiresAt`, `sessionExpiresAt`, `challenge`) dan status `unknown` menjadi `checking`; `toSafeProfile` digantikan `normalizeUser`/`normalizeProfile`. Test store diperbarui dengan semua perilaku lama dipertahankan. Rinciannya di [batch-08-auth-session.md](batch-08-auth-session.md) dan [ADR 0004](../decisions/0004-auth-store-and-role-authorization.md).
