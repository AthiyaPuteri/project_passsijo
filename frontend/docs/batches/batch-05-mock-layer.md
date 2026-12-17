# Batch 5 — Mock Layer dan Dataset Dummy

**Status:** DONE / APPROVED (disetujui pengguna sebelum Batch 6).

## Tujuan
Menyediakan API palsu berbasis MSW dengan dataset dummy fiktif, skenario (success/slow/error/empty), dan simulasi status order, supaya UI Batch 6+ dapat dibangun tanpa backend. Tidak ada UI, store, hook, routing, atau service fitur.

## Isi
- **Dependensi:** `msw` 3.0.10 (devDependency, versi dipin). Tidak ada TypeScript. File worker **tidak** disimpan di `public/`: plugin Vite `tools/mswWorkerPlugin.js` menyajikannya di dev server langsung dari `node_modules/msw` (isi tidak diubah), sehingga tidak ikut tersalin ke `dist/`.
- **`src/mocks/data/`:** user, akun dan 2 run, 4 instrumen (DEMO-A..D), quote, bar harian, 11 order (9 status), positions, cash, performance. Semua `deepFreeze`.
- **`src/mocks/handlers/`:** 12 endpoint `GET` (lihat daftar di laporan akhir) dengan pola `*/api/v1/...`.
- **`scenarios.js`:** pengaturan skenario terpusat dan ketat (nama/status/domain tidak dikenal → `RangeError`).
- **`orderSimulation.js`:** plan deterministik per order, jam dapat diganti; tidak menyentuh cash/positions/performance.
- **`browser.js`:** `startMockWorker()` + `window.bionsMock` + `?mockScenario=`. Dimuat lewat `import()` dinamis di `src/main.jsx` hanya saat `import.meta.env.DEV` dan mode `mock` (atau tidak ditentukan).
- **`unhandled.js`:** request ke `/api/...` tanpa handler gagal keras (`NETWORK_ERROR`), tidak pernah diteruskan ke backend asli.
- **`tools/mswWorkerPlugin.js`:** plugin Vite: menyajikan worker di dev, dan menggagalkan `vite build` bila `VITE_API_MODE=mock`.
- **`src/test/mockServer.js`:** `setupMockServer()` untuk test (listen, reset handler/skenario/simulasi/request id, close).

## Kebijakan environment
| Environment | API Mode | Perilaku |
|---|---|---|
| Development | `mock` | MSW aktif |
| Development | tidak ditentukan | MSW aktif |
| Development | `real` | MSW tidak aktif |
| Test | Vitest | `setupServer` (`setupMockServer()`) |
| Production | `real` | Build berhasil tanpa kode MSW dan tanpa file worker |
| Production | `mock` | Build ditolak dengan error yang jelas |

MSW tidak boleh digunakan di production.

## Cara pakai
Lihat bagian "Mode mock" di README (perintah dev mock/real, test, build produksi). Asumsi: [../mock-assumptions.md](../mock-assumptions.md).

## Perubahan pada file lama
- `src/main.jsx`: bootstrap async yang memuat mock hanya di development (`import.meta.env.DEV`); bundle production dengan mode `mock` melempar error.
- `vite.config.js`: mendaftarkan plugin worker.
- `eslint.config.js`: global Node untuk `tools/` dan beberapa file test.
- `package.json` / `package-lock.json`: hanya `msw`.
- Batch 1–4 (HTTP client, config, utilitas, komponen) tidak diubah.

## Verifikasi
- `npm run lint` bersih; `npm run test:run`: 41 file, 1.331 test lulus (1.124 lama + 207 baru); `npm run build` berhasil.
- Build mode `real` tidak memuat kode mock dan tidak berisi `mockServiceWorker.js` (grep pada `dist/` dan test `productionIsolation.test.js`); build `VITE_API_MODE=mock` ditolak (exit 1).
- Browser Chrome asli (headless, dev server): service worker (disajikan plugin) aktif, `fetch('/api/v1/me')` mengembalikan data mock, skenario error 503 membawa `Retry-After: 2`.

## Keputusan tertunda
Lihat bagian 3 di `mock-assumptions.md`. Temuan m5 (validasi konfigurasi saat startup) tetap di Batch 7.
