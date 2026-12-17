# ADR 0001 — Frontend stack

- **Status:** ACCEPTED untuk Batch 1. Bagian bahasa **diubah oleh [ADR 0003](0003-javascript-instead-of-typescript.md)** (JavaScript, bukan TypeScript). Library pendukung berstatus **PENDING** sampai disetujui tim, kecuali yang tercatat disetujui di tabel di bawah (saat ini: Zustand di Batch 6 dan React Router di Batch 7).
- **Tanggal:** 2026-12-14

## Keputusan

| Area | Pilihan | Status |
|---|---|---|
| UI | React 19 + JSX | Confirmed (FE guide §3.1) |
| Bahasa | JavaScript ES6+ | Lihat ADR 0003 |
| Build | Vite 8 | Proposed default, terpasang |
| Styling | Tailwind CSS v4 lewat `@tailwindcss/vite` | Proposed default (FE guide §3.1) |
| Test | Vitest + React Testing Library + user-event + jsdom | Proposed default (FE guide §3.1, §23) |
| Lint | ESLint + react-hooks + react-refresh | Proposed default (FE guide §22.6) |
| State management | Zustand **5.1.0** (dipin) | **APPROVED** (reviewer, Batch 6: DONE / APPROVED WITH NOTES). Terpasang di Batch 6 |
| Immutable update helper | Immer | **Tidak digunakan.** Belum dibutuhkan: update store cukup dengan salinan dangkal. Dipasang hanya bila nanti ada state bersarang yang membutuhkannya, lewat keputusan baru |
| Routing | React Router (paket `react-router`) **7.18.7** (dipin) | **APPROVED** (pengguna, Batch 7). Satu `BrowserRouter`; tanpa versi `latest` atau rentang |
| HTTP | fetch manual (`src/services/httpClient.js`) | Terpasang di Batch 4 dan disetujui bersama batch tersebut; tidak ada library HTTP |

## Penyimpangan dari scaffold dan alasannya

- **ESLint menggantikan oxlint.** Template `create-vite` terbaru menyertakan oxlint. Guide meminta ESLint dengan aturan React Hooks.
- **Versi dependency dikunci eksak** sesuai FE guide §22.2.
- Scaffold awal sempat memakai template TypeScript; sudah dimigrasikan ke JavaScript (ADR 0003).

## Konflik dokumentasi yang diketahui (belum diputuskan)

BE guide §13.1 menyebut TanStack Query, React Hook Form + Zod, CSS Modules, generated client, dan react-i18next. FE guide v1.2 §3.2 menyatakan dirinya menggantikan arahan itu. ADR ini mengikuti FE guide v1.2; kesepakatan dengan pemilik backend masih perlu dicatat.
