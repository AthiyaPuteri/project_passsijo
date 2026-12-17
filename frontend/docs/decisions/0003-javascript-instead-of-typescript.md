# ADR 0003 — React + JavaScript (ES6+), bukan TypeScript

- **Status:** ACCEPTED (keputusan tim, 14 Des 2026). Menggantikan bagian bahasa pada ADR 0001.
- **Tanggal:** 2026-12-14

## Keputusan

**BIONS Frontend menggunakan React + JavaScript (ES6+) karena diselaraskan dengan materi pembelajaran BNI ODP IT Sesi 1–12.**

## Alasan

1. Materi pelatihan berfokus pada JavaScript ES6+.
2. Materi React memakai JSX dan JavaScript.
3. TypeScript hanya muncul sebagai roadmap pembelajaran lanjutan (Implementation Guide, Sesi 12 §16).
4. Implementasi BIONS ingin tetap selaras dengan teknologi yang dipelajari.

## Dampak

- Komponen `.jsx`; utilitas, service, hook, store, dan konfigurasi `.js`.
- Tidak ada `tsc`, `tsconfig*`, atau script `typecheck`. Kualitas dijaga ESLint (termasuk aturan React Hooks), tes, dan validasi data runtime di batas komunikasi API.
- Kontrak data (DTO, union status) didokumentasikan lewat JSDoc seperlunya dan divalidasi saat runtime. Aturan FE guide tentang `unknown` dan narrowing diterapkan sebagai validasi runtime.
- FE guide v1.2 (§3.1, §4.4, §22) masih menulis TypeScript; dibaca sebagai JavaScript untuk bagian itu. Perbedaan ini dicatat di sini, dokumen referensi asli tidak diubah.
- Mobile (React Native) berada di luar repo ini; keputusan bahasanya tidak diatur oleh ADR ini.
- Pin TypeScript 6.0.3 pada ADR 0001 tidak lagi relevan.

## Yang dipertahankan

Vite, Tailwind CSS v4, ESLint, Vitest, React Testing Library, user-event, jsdom. Zustand 5.1.0 dipasang di Batch 6 **tanpa Immer** (belum dibutuhkan; lihat ADR 0001). React Router v7 dipasang di batch routing.
