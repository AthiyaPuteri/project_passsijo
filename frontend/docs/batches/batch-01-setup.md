# Batch 1 — Setup project dan tooling

**Status:** DONE / APPROVED (14 Des 2026) | **Acuan:** Batch Plan §Batch 1, FE guide §22

## 1. Tujuan
Menyiapkan fondasi FE-BIONS yang bisa dijalankan, di-lint, di-test, dan di-build. Tanpa fitur bisnis.

## 2. Cakupan
**Dikerjakan:** scaffold Vite, Tailwind v4, ESLint, Vitest + React Testing Library, struktur folder, `.env.example`, README, ADR.
**Tidak dikerjakan:** utilitas, token desain, HTTP client, mock, store, routing, halaman apa pun.

Setelah Batch 1, stack direvisi dari TypeScript ke **JavaScript (ES6+)** (ADR 0003). Semua file `.ts/.tsx` diganti `.js/.jsx`, dependensi TypeScript dan script `typecheck` dihapus.

## 3. File utama
- `package.json`, `package-lock.json` (versi dependensi dipin persis)
- `vite.config.js` (plugin React + Tailwind, proxy `/api`, konfigurasi Vitest jsdom)
- `eslint.config.js`, `index.html`, `.env.example`, `.gitignore`
- `src/main.jsx`, `src/app/App.jsx`, `src/styles/index.css`
- `src/test/setup.js`, `src/test/tooling.test.jsx` (smoke test)
- Folder kosong dengan `.gitkeep`: `components`, `features`, `services`, `stores`, `hooks`
- `docs/decisions/0001–0003`, `docs/BIONS-Frontend-Developer-Guide.md` (v1.3-JS)

## 4. Cara memakai
```bash
npm ci
npm run dev        # http://localhost:5173
npm run lint
npm run test:run
npm run build
```

## 5. Hasil quality gate (setelah migrasi JS)
| Perintah | Hasil |
|---|---|
| `npm ci` | Lolos, 0 vulnerabilities |
| `npm run lint` | Lolos |
| `npm run test:run` | Lolos, 1 test |
| `npm run build` | Lolos |

## 6. Keputusan dan penyimpangan
- ESLint dipakai menggantikan oxlint bawaan scaffold (sesuai FE guide).
- Konflik BE guide §13.1 vs FE guide: mengikuti FE guide; perlu persetujuan pemilik backend (ADR 0001).
- `App` ditempatkan di `src/app/` mengikuti FE guide §4.2.

## 7. Belum diputuskan
Pilihan MSW vs adapter mock (Batch 5), bahasa mobile, penggantian `favicon.svg`.
