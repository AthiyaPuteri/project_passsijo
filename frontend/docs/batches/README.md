# Dokumentasi per Batch

Setiap batch punya satu dokumen berisi tujuan, isi, cara pakai, cara uji, hasil quality gate, asumsi, dan keputusan yang tertunda. Dokumen dibuat **saat batch selesai** dan diperbarui jika ada revisi.

Rencana lengkap 22 batch ada di `BIONS-Frontend-Batch-Plan.md` (di luar repo ini).

| Batch | Nama | Status | Dokumen |
|---|---|---|---|
| 1 | Setup project dan tooling | DONE / APPROVED (+ migrasi TS → JS) | [batch-01-setup.md](batch-01-setup.md) |
| 2 | Utilitas murni | DONE / APPROVED | [batch-02-utilities.md](batch-02-utilities.md) |
| 3 | Design token, atom, molekul | DONE / APPROVED | [batch-03-design-system.md](batch-03-design-system.md) |
| 4 | HTTP client dan penanganan error | DONE / APPROVED (1.124 test) | [batch-04-http-client.md](batch-04-http-client.md) |
| 5 | Mock layer dan dataset dummy | DONE / APPROVED (1.331 test) | [batch-05-mock-layer.md](batch-05-mock-layer.md) |
| 6 | Store dan hook baca (Zustand) | DONE / APPROVED WITH NOTES (1.481 test) | [batch-06-stores-and-hooks.md](batch-06-stores-and-hooks.md) |
| 7 | Layout, routing, dan komponen state | DONE / APPROVED (1.741 test) | [batch-07-layout-routing.md](batch-07-layout-routing.md) |
| 8a | Autentikasi: penyelarasan kontrak dan auth store | DONE / APPROVED | [batch-08-auth-session.md](batch-08-auth-session.md) |
| 8b-1 | Mock auth: state, pengguna, kredensial, jam, reset | DONE / APPROVED |
| 8b-2 | Mock auth: handler login dan verifikasi | DONE / APPROVED |
| 8b-3 | Mock auth: handler refresh dan logout | DONE / APPROVED |
| 8b-4 | Mock auth: `GET /me` dan Bearer enforcement | READY FOR REVIEW | [batch-08-auth-session.md](batch-08-auth-session.md) |
| 8c-1 | `authTransport.js`: Bearer, klasifikasi request, perlindungan generation | DONE / APPROVED | [batch-08-auth-session.md](batch-08-auth-session.md) |
| 8c-2 | Single-flight refresh (satu tab) | DONE / APPROVED | [batch-08-auth-session.md](batch-08-auth-session.md) |
| 8c-3 | Koordinasi refresh lintas tab (Web Locks); kebijakan fail-closed disetujui | DONE / APPROVED | [batch-08-auth-session.md](batch-08-auth-session.md) |
| 8c-4 | Refresh otomatis dan replay aman (GET satu kali) | READY FOR REVIEW (revisi) | [batch-08-auth-session.md](batch-08-auth-session.md) |
| 8c-5a–8c-5g | Kontrak refresh, R4, kebijakan sesi, Web Locks atomik, sign-out marker, sign-out service, UI sesi berakhir | DONE / APPROVED | [batch-08-auth-session.md](batch-08-auth-session.md) |
| 8d-1, 8d-2 | Bootstrap sesi: marker gate dan pemulihan sesi | DONE / APPROVED (Batch 8d selesai) | [batch-08-auth-session.md](batch-08-auth-session.md) |
| 8e-1 | Tampilan Masuk dan perilaku form lokal (belum terhubung ke API) | APPROVED | [batch-08-auth-session.md](batch-08-auth-session.md) |
| 8e-2 | Tampilan Verifikasi Perangkat (kode 6 digit) dan perilaku form lokal (belum terhubung ke API) | APPROVED | [batch-08-auth-session.md](batch-08-auth-session.md) |
| 8e-3 | Integrasi login, kode perangkat, `/me`, store, dan redirect (Batch 8e selesai) | APPROVED | [batch-08-auth-session.md](batch-08-auth-session.md) |
| 8f-1 | Tombol Keluar (customer dan staff) dan integrasi `signOut` | APPROVED | [batch-08-auth-session.md](batch-08-auth-session.md) |
| 8f-2 | Lifecycle notice keluar, klasifikasi notice, pengerasan umpan balik (Batch 8f selesai) | APPROVED | [batch-08-auth-session.md](batch-08-auth-session.md) |
| 8g-1 | Validasi browser satu tab (Browser + MSW; backend nyata NOT EXECUTED / BLOCKED) | APPROVED | [batch-08-auth-session.md](batch-08-auth-session.md) |
| 8g-2 | Validasi multi-tab: Web Locks, marker, logout vs refresh | APPROVED | [batch-08-auth-session.md](batch-08-auth-session.md) |
| 8g-3a | Security Assessment & Design (FE-BE-01..04) | DESIGN APPROVED | [batch-08-auth-session.md](batch-08-auth-session.md) |
| 8g-3b | Marker gate untuk refresh sesi aktif (FE-BE-01). **Batch 8 selesai dan disetujui untuk scope frontend; bukan production-ready; integrasi backend DEFERRED** | APPROVED FOR FRONTEND SCOPE | [batch-08-auth-session.md](batch-08-auth-session.md) |
| 9a | Beranda Customer (visual FigCraft s14) | APPROVED | [batch-09-dashboard.md](batch-09-dashboard.md) |
| 9b | Beranda Customer: data layer (service, read hooks, MSW), state per kartu, data mengikuti sesi | APPROVED | [batch-09-dashboard.md](batch-09-dashboard.md) |
| 9c | Beranda Customer: keamanan context akun/run, state, integritas angka, aksesibilitas, visual | APPROVED | [batch-09-dashboard.md](batch-09-dashboard.md) |
| 9 | **Batch 9 — APPROVED FOR FRONTEND SCOPE** (Beranda Customer 9a, 9b, 9c, Final Closeout). Account Selector DEFERRED; integrasi backend DEFERRED; belum production-ready | APPROVED FOR FRONTEND SCOPE | [batch-09-dashboard.md](batch-09-dashboard.md) |
| 10a | Pasar dan Detail Saham: implementasi visual dan struktur komponen | APPROVED | [batch-10-market.md](batch-10-market.md) |
| 10b | Pasar dan Detail Saham: data layer (instruments, quote, indices, posisi) via MSW, paging server, pencarian CONTRACT PENDING, keselamatan konteks | APPROVED | [batch-10-market.md](batch-10-market.md) |
| 10c | Grafik harga historis (bars), rentang waktu, tabel alternatif, kesegaran quote; tindak lanjut: referensi tanggal dari server, bukan jam perangkat | APPROVED | [batch-10-market.md](batch-10-market.md) |
| 10d | Ticker Pantauan (satu `GET /watchlists`, baca saja), status pantauan di Pasar/Detail, hardening UX Pasar | APPROVED | [batch-10-market.md](batch-10-market.md) |
| 10 | **Batch 10 — APPROVED FOR FRONTEND SCOPE** (10a–10d). Watchlist Management DEFERRED (Batch 17); integrasi backend DEFERRED; belum production-ready | APPROVED FOR FRONTEND SCOPE | [batch-10-market.md](batch-10-market.md) |
| 11a | Daftar Order dan Detail Order: implementasi visual dan struktur komponen | APPROVED | [batch-11-orders.md](batch-11-orders.md) |
| 11b | Daftar Order dan Detail Order: data layer (orders + lot size) via MSW, paging server, filter status/halaman di URL, isolasi akun/run, kebijakan status | APPROVED | [batch-11-orders.md](batch-11-orders.md) |
| 11c | Polling status order (Daftar dan Detail); events/fills/reservation CONTRACT PENDING (DEFERRED) | APPROVED FINAL (setelah follow-up rate limit dan pemulihan dokumentasi) | [batch-11-orders.md](batch-11-orders.md) |
| 11d | UX, aksesibilitas, dan hardening akhir Order (paging dan tab dideskripsikan untuk pembaca layar, target nav 44 px, validasi responsif/keyboard) | APPROVED | [batch-11-orders.md](batch-11-orders.md) |
| 11 | **Batch 11 — APPROVED FOR FRONTEND SCOPE** (11a, 11b, 11c, 11d). Events/fills/reservation CONTRACT PENDING; temuan terbuka tetap di `findings-audit.md`; integrasi backend DEFERRED; belum production-ready | APPROVED FOR FRONTEND SCOPE | [batch-11-orders.md](batch-11-orders.md) |
| 12a | Portofolio: implementasi visual dan arsitektur komponen Atomic Design (tanpa data layer) | APPROVED | [batch-12-portfolio.md](batch-12-portfolio.md) |
| 12b | Portofolio: data layer GET-only (performance, cash, positions, runs, lot size) via MSW, normalisasi kontrak, isolasi akun/run/sesi, state per kartu | APPROVED | [batch-12-portfolio.md](batch-12-portfolio.md) |
| 12c | Portofolio: integritas holdings dan valuasi (posisi 0 lembar, identitas kontrak, pembacaan tidak atomik), tautan holding ke Detail Saham | APPROVED | [batch-12-portfolio.md](batch-12-portfolio.md) |
| 12d | Portofolio: UX, aksesibilitas, integritas keuangan, dan hardening akhir (pemulihan kegagalan parsial, landmark, aturan valuasi tambahan) | APPROVED | [batch-12-portfolio.md](batch-12-portfolio.md) |
| 12 | **Batch 12 — APPROVED FOR FRONTEND MOCK SCOPE** (12a, 12b, 12c, 12d). Temuan terbuka tetap di `findings-audit.md` (PORT-02, 14, 16, 18, 20 dan lainnya); integrasi backend DEFERRED | APPROVED FOR FRONTEND MOCK SCOPE | [batch-12-portfolio.md](batch-12-portfolio.md) |
| 13a | Order Ticket Beli/Jual: tampilan dan arsitektur komponen (di dalam Detail Saham; tanpa pengisian, validasi, perhitungan, peninjauan, atau pengiriman) | APPROVED | [batch-13-order-ticket.md](batch-13-order-ticket.md) |
| 13b | Order Ticket: pengisian lokal, data instrumen, daya beli / bisa dijual, validasi yang didukung kontrak, keamanan kontrak (aturan harga dan perkiraan tetap CONTRACT PENDING; Review belum pernah layak; tanpa order) | APPROVED | [batch-13-order-ticket.md](batch-13-order-ticket.md) |
| 13c | Order Ticket: dialog Tinjau order beli/jual sebagai komponen presentasi yang terkunci (tidak dapat dicapai dari tiket sampai TKT-01/02 terverifikasi), model Review, 10 pemeriksaan kelayakan, siklus status; tombol kirim selalu nonaktif; tanpa order | APPROVED | [batch-13-order-ticket.md](batch-13-order-ticket.md) |
| 13d | Order Ticket: hardening akhir (fokus dialog ke judul, spasi pada harga, lebar tombol +/− di 320 px, investigasi stabilitas test F-17/F-25/F-26, audit temuan); tanpa fungsi trading baru; follow-up F-26: batas tunggu lokal pada dua asersi pertama | APPROVED | [batch-13-order-ticket.md](batch-13-order-ticket.md) |
| 13 | **Batch 13 — APPROVED FOR FRONTEND MOCK SCOPE (CONTRACT-GATED)** (13a, 13b, 13c, 13d APPROVED). Review/Kirim tetap terkunci (TKT-01, TKT-02, TKT-20). Integrasi backend DEFERRED | APPROVED FOR FRONTEND MOCK SCOPE (CONTRACT-GATED) | [batch-13-order-ticket.md](batch-13-order-ticket.md) |
| 14a | Pengiriman order: audit kontrak `POST /orders`, idempotency (`Idempotency-Key`), pemulihan (`GET /requests/{key}`), mesin status, klasifikasi galat, rencana arsitektur; tanpa kode runtime, tanpa POST | APPROVED | [batch-14-order-submission.md](batch-14-order-submission.md) |
| 14b | Transport kirim dan integrasi mock terisolasi: pemetaan permintaan, kunci idempotency di memori, mesin status, servis `POST /orders` yang tidak dapat dicapai dari aplikasi, tes MSW terisolasi | APPROVED | [batch-14-order-submission.md](batch-14-order-submission.md) |
| 14c | Pemulihan hasil tidak pasti: `GET /requests/{key}` + `GET /orders/{id}`, status RECOVERING, siklus niat/kunci, panel hasil (pratinjau dev), tanpa POST baru, tanpa jalur pelanggan | APPROVED | [batch-14-order-submission.md](batch-14-order-submission.md) |
| 14d | Hardening akhir pengiriman dan pemulihan: audit kontrak/idempotency, matriks kehilangan kunci, opsi desain SUB-04/SUB-12 (A/B), aksesibilitas panel hasil (keyboard Chromium), validasi responsif, penghalang aktivasi produksi; tanpa fungsi transaksi baru | READY FOR REVIEW | [batch-14-order-submission.md](batch-14-order-submission.md) |
| 14e | Review dan Kirim aktif untuk pelanggan: estimasi biaya dari server, kelipatan harga, dialog Review dan hasil, kirim ulang dengan kunci yang sama, catatan order tanpa jawaban di `sessionStorage`, mock POST `/orders` | READY FOR REVIEW | [batch-14-order-submission.md](batch-14-order-submission.md) |
| 14 | **Batch 14 — IN PROGRESS** (14a, 14b, 14c APPROVED; 14d, 14e READY FOR REVIEW). Pengiriman order aktif sejak 14e; pembatalan order = Batch 15 | IN PROGRESS | [batch-14-order-submission.md](batch-14-order-submission.md) |
| 20 (sebagian) | Komunitas: feed (`/app/community`: Terbaru/Diikuti, topik, halaman) dan detail postingan (`/app/community/posts/:postId`); menulis, membalas, mengedit, reaksi, laporan. Kode di `src/features/community`. Belum: lampiran, riwayat revisi, tautan riset saat menulis, halaman riset | READY FOR REVIEW | Tes: `src/app/pages/communityRoutes.test.jsx`; dicoba manual dengan backend nyata 2026-12-17 |
| 15 | **Batch 15 — IN PROGRESS**: pembatalan order dan run baru dibuat terisolasi (hanya pratinjau dev); belum aktif untuk pelanggan (CAN-03, RUN-02, RUN-11 OPEN) | IN PROGRESS | [batch-15-cancellation-reset.md](batch-15-cancellation-reset.md) |
| 16 | Acceptance matrix dan evidence mapping; persyaratan kursus | IN PROGRESS | [../acceptance.md](../acceptance.md), [../course-implementation-map.md](../course-implementation-map.md) |
| 8b-5–8b-6, 17–19, sisa 20, 21–22 | Lihat batch plan ([rencana Batch 17](batch-17-plan.md)) | Belum dimulai | — |

Audit temuan Batch 8–11 (kategori, bukti, next action): [findings-audit.md](findings-audit.md).

Ketergantungan backend dan backlog integrasi (BE-01..BE-12, FE-BE-01..04, INT-01..15): [../backend-dependencies.md](../backend-dependencies.md).

## Template dokumen batch

Gunakan struktur ini untuk batch berikutnya (salin `_template.md`).
