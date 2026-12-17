# ADR 0002 — Mock-first development

- **Status:** ACCEPTED (keputusan pengguna, 14 Des 2026). Detail teknis mock: **MSW 3.0.10** dipilih di Batch 5 (`setupWorker` di browser hanya di dev server pada mode mock, `setupServer` di test; handler `*/api/v1/...`; MSW tidak pernah masuk build, dan build mode `mock` ditolak). Menunggu persetujuan Batch 5.
- **Tanggal:** 2026-12-14

## Konteks

Frontend dikerjakan lebih dulu tanpa integrasi backend. Backend repo (`project_passsijo`) memiliki `backend/docs/openapi.yaml` (v0.11.0), tetapi integrasi belum dilakukan.

## Keputusan

1. UI dibangun dengan data dummy yang bersumber dari lapisan service/mock, bukan ditulis langsung di komponen.
2. Bentuk data dummy mengikuti kontrak API (uang sebagai string desimal, `{data,page,pageSize,total}`, envelope error).
3. Mode dikendalikan `VITE_API_MODE` (`mock` | `real`), default `mock`.
4. Aplikasi bermode mock tidak boleh diklaim sebagai integrasi backend.

## Tambahan 2026-12-17: build demo

Satu pengecualian untuk aturan "MSW tidak pernah masuk build": `npm run build:demo` (Vite mode `demo`, nilai di `.env.demo`) membuat situs mockup publik tanpa backend, misalnya di Netlify. Build ini wajib `VITE_API_MODE=mock`, menolak `VITE_APP_ENV=production`, menampilkan banner demo, dan memakai `noindex`. Build biasa (`npm run build`) tetap menolak mode `mock` dan tetap bebas dari kode mock (diuji di `productionIsolation.test.js`).

## Konsekuensi

- Syarat CP3 "integrasi REST API dan login" baru terpenuhi setelah tahap integrasi (Batch 22).
- Asumsi kontrak yang dibuat selama mock dicatat di `docs/mock-assumptions.md` (dibuat di Batch 5) dan diverifikasi terhadap OpenAPI saat integrasi.
