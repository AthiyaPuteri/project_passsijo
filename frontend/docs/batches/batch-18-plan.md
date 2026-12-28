# Batch 18 — Registrasi & Onboarding (rencana dan hasil per sub-batch)

**Status:** 18a DISCOVERY APPROVED · 18b, 18c, 18d APPROVED FOR FRONTEND MOCK SCOPE · **18e READY FOR REVIEW**.
**Onboarding penuh oleh pelanggan baru: BISA di demo (mock) sejak 2026-12-22, dengan draf ketentuan yang ditandai. Dengan backend nyata tetap BLOCKED — AUTHORITATIVE LEGAL CONTENT REQUIRED (D-04). Batch 18 BELUM production-ready; verifikasi backend nyata ditunda (Batch 22).**
Batch 16b–16d tetap DEFERRED. Integrasi backend nyata tetap Batch 22: semua bukti di sini adalah bukti mock (MSW) dan jsdom, bukan bukti backend.

## 1. Sumber (read only)

`backend/docs/openapi.yaml` (`/auth/register`, `/auth/login`, `/auth/login/verify`, `/me`, `/accounts`, `/me/consents`, `/risk-questionnaire`, `/risk-assessments`, `/applications`); kode backend `identity` (register, kebijakan sandi), `onboarding`, `consent` (dibaca langsung, bukan kontrak); FigCraft **s8** Daftar, **s9/s10** Onboarding 1 Persetujuan, **s11** Onboarding 2 Profil risiko, **s12** Onboarding 3 Pengajuan akun, **s13** Onboarding 4 Akun aktif (alur 2 di s0).

## 2. Perjalanan yang didukung kontrak (hasil 18a)

```text
POST /auth/register (201 User, TANPA token)
  → POST /auth/login (pengguna baru = perangkat baru → 202 CODE_REQUIRED)
  → POST /auth/login/verify (200 token; email terverifikasi)
  → GET /accounts kosong            (tidak ada flag "onboarding selesai")
  → POST /me/consents TERMS_ACCEPTANCE        [18c]
  → GET /risk-questionnaire → POST /risk-assessments   [18d]
  → POST /applications (Idempotency-Key wajib; disetujui langsung)   [18d]
  → /app
```

## 3. Keputusan

| ID | Keputusan | Status |
|---|---|---|
| D-01 | Form daftar memakai `username` (wajib di kontrak); tanpa "Nama tampilan" (kontrak tidak punya; `PUT /me/profile` milik profil Komunitas) | **DISETUJUI** |
| D-02 | Aturan sandi mengikuti server; klien tidak berjanji panjang minimum (default backend 15, belum terverifikasi untuk produksi); klien hanya memeriksa batas 72 byte | **DISETUJUI** |
| D-03 | Tidak ada kotak centang yang tampak mencatat persetujuan saat daftar; catatan teks menyatakan daftar belum mencatat persetujuan apa pun | **DISETUJUI** |
| D-04 | Tidak ada teks Syarat atau Kebijakan privasi yang dikarang; isi hukum adalah ketergantungan 18c. **Direvisi user 2026-12-22:** draf yang ditandai jelas boleh dipakai, hanya dengan API mock (server pengembangan dan demo publik) | **DISETUJUI** (teks yang disetujui tim hukum: **BELUM ADA**) |
| D-07 | Transport tulis publik tersendiri, sempit; `accountWriteTransport` tidak diperluas | **DISETUJUI** |
| D-09 | Setelah 201 ke `/login`; tanpa auto-login; sandi tidak disimpan atau dipakai ulang | **DISETUJUI** |
| D-05 | `/app` (index) mengarah ke `/onboarding` hanya bila server MENGONFIRMASI tidak ada akun (`GET /accounts` terbaca dan kosong); rute pelanggan lain tidak dialihkan | **DISETUJUI** (18c) |
| D-06 | Kemajuan onboarding diturunkan dari keadaan server; jawaban kuesioner yang belum lengkap tidak disimpan di localStorage/sessionStorage | **DISETUJUI** (18c) |
| D-07 (lanjutan) | Transport tulis onboarding berbasis sesi tersendiri; allowlist 17a tidak diperluas; 18c hanya `POST /me/consents` (TERMS_ACCEPTANCE, ACCEPT) | **DISETUJUI** (18c) |
| D-10 | Saldo awal tidak pernah ditulis dari FigCraft; hanya nilai terkonfirmasi server (dibutuhkan di 18d) | **DISETUJUI** |
| D-11 | Langganan email riset mingguan ditunda; tidak dipetakan ke `MARKETING_COMMUNICATIONS` tanpa persyaratan produk | **DISETUJUI** (ditunda) |
| D-12 | Panduan order pertama dan pengalih bahasa ditunda | **DISETUJUI** (ditunda) |
| D-08 | Satu `Idempotency-Key` per niat pengajuan, di memori selama niat aktif; tanpa replay otomatis, tanpa penyimpanan, tanpa kunci pengganti saat hasil belum pasti; rekonsiliasi lewat GET | **DISETUJUI** (18d) |

## 4. Pembagian sub-batch

| Sub-batch | Isi | Status |
|---|---|---|
| 18a | Discovery dan perencanaan (read only) | APPROVED |
| 18b | Fondasi registrasi: `/register`, transport tulis publik, mock stateful, serah-terima ke Login | APPROVED FOR FRONTEND MOCK SCOPE |
| 18c | Gerbang onboarding (`/app` → `/onboarding`), keadaan onboarding turunan server, pembacaan akun dan consent, transport tulis onboarding (`POST /me/consents`), langkah Ketentuan (cangkang; **penerimaan nonaktif sampai ada teks resmi**), isolasi pengguna mock (REG-07), klasifikasi 5xx registrasi (REG-08) | APPROVED FOR FRONTEND MOCK SCOPE |
| 18d | Profil risiko, pengajuan akun, aktivasi; transport tulis onboarding tiga operasi; mock per pengguna; rekonsiliasi hasil tak pasti | APPROVED FOR FRONTEND MOCK SCOPE |
| **18e** | Integrasi, hardening keamanan, dan peninjauan acceptance (perjalanan A pelanggan biasa, B fixture sintetis) | **READY FOR REVIEW** |

## 5. Hasil 18b

### 5.1 Layar (`/register`, turunan s8 sejauh didukung kontrak)
Nama pengguna, Email, Sandi (tombol Tampilkan/Sembunyikan, `autocomplete="new-password"`), tombol "Buat akun". Tidak ada: nama tampilan, kotak centang persetujuan, tautan atau teks hukum, tombol bahasa. Teks s8 "Setelah akun dibuat…" dipertahankan dan diselaraskan dengan alur nyata (masuk dulu). Pengguna yang sudah masuk diarahkan keluar dari `/register` (`SignedInRedirect`).

### 5.2 Validasi klien (`utils/registerContract.js`)
Username persis `^[a-z0-9._]{3,50}$` (tanpa trim dan tanpa huruf kecil otomatis; backend menerima lebih longgar, klien lebih ketat dan jujur); email berbentuk alamat tanpa spasi, maks 400; sandi wajib, maks 200 karakter dan 72 byte. Panjang minimum sandi TIDAK diperiksa klien (D-02): server menjawab `TOO_SHORT`. Server tetap otoritas.

### 5.3 Transport tulis publik (D-07)
`services/registrationWritePolicy.js` (allowlist satu entri: `POST /auth/register`), `registrationWriteTransport.js`, `registerApi.js`, `registrationWriteSetup.js` (memakai `getHttpClient()`, pabrik dan konfigurasi yang sama dengan klien aplikasi; **tidak mengimpor modul auth apa pun**). Aturan: tanpa Bearer, tanpa header dari pemanggil, tanpa `Idempotency-Key`, `credentials: 'omit'`, tanpa retry dan replay, badan persis tiga field yang valid, jawaban harus 201 dengan User CUSTOMER yang sama (selain itu `INVALID_RESPONSE` dengan hasil tak pasti), satu permintaan sekaligus (yang sama berbagi, yang lain ditolak). Daftar tolak diuji: `/auth/login`, `/auth/login/verify`, `/auth/refresh`, `/auth/logout`, `/orders`, `/applications`, `/me/consents`, `/risk-assessments`, jalur/metode lain. Allowlist 17a tetap enam operasi (diuji).

### 5.4 Alur kirim dan hasil tak pasti
Satu `POST`; 201 → sandi dikosongkan → `/login` (router state `{registered, username}`, divalidasi pola username, dibersihkan dari entri riwayat setelah dibaca). 400/409 → pesan di field (teks ditulis di aplikasi; teks server tidak pernah ditampilkan), sandi dipertahankan. 429 → pesan waktu, klik sebelum waktu itu tidak mengirim. 5xx dengan amplop → "akun belum dibuat". **Hasil tak pasti** (timeout, koneksi putus, 502/504 non-JSON, 201 tak terbaca): "Belum pasti" dengan teks "Status pendaftaran belum dapat dipastikan. Coba masuk menggunakan akun yang baru dibuat…", sandi dikosongkan, isian username dan email tidak diubah, tidak ada kirim ulang otomatis; tindakan pertama "Buka halaman masuk", "Coba buat akun lagi" menjadi tombol sekunder.

### 5.5 Login
`LoginRoute` membaca handoff sekali (nama pengguna dan notice), `LoginPage` mendapat prop `initialUsername`. Alur 200/202, `/verify-device`, siklus hidup auth: tidak diubah.

### 5.6 Mock stateful (A37–A39 di `mock-assumptions.md`)
`POST /auth/register` membuat pengguna mock yang dikenali auth mock (id berikutnya, CUSTOMER, perangkat NEW, email belum terverifikasi); masuk dengan sandi yang dipilih (sidik jari satu arah milik mock, bukan milik aplikasi) → 202 → kode → sesi → `GET /me`. Pengguna fixture tidak berubah. `resetAuthMock` melupakan pengguna terdaftar. 400 (kunci tak dikenal, pola, TOO_SHORT, TOO_LONG), 409 `USERNAME_TAKEN` lalu `EMAIL_TAKEN`; 429/503 lewat skenario domain `auth`; "jawaban hilang" lewat TEST HOOK `setRegistrationResponseLost`.
**Keterbatasan mock yang sudah ada sebelumnya (bukan diubah di 18b):** handler bisnis (akun, pasar, order, dst.) tidak dibatasi per pengguna dan memberi data demo kepada siapa pun yang masuk, jadi pengguna yang baru mendaftar melihat akun demo. Ini dikerjakan di 18c (mock `GET /accounts` kosong untuk pengguna tanpa akun).

### 5.7 Di luar 18b (tidak dikerjakan)
ConsentStep, RiskStep, ApplicationStep, ActivationStep, pengalihan onboarding, pembuatan akun trading, `POST /me/consents`, `/risk-assessments`, `/applications`.

## 6. Hasil 18c (gerbang onboarding, fondasi consent, isolasi mock)

### 6.1 Gerbang (D-05)
`DashboardRoute` (`/app`) mengalihkan ke `/onboarding` (`replace`) hanya bila `accountsConfirmedEmpty(sections)`: `GET /accounts` sudah terbaca dan kosong. Pembacaan yang gagal, belum selesai, atau akun tanpa run TIDAK mengalihkan. Halaman lain (`/app/orders`, `/portfolio`, `/documents`, `/watchlists`, dst.) tidak dialihkan dan memakai status "belum ada akun" masing-masing. `/onboarding` tetap di bawah `RequireSession area="customer"`: tamu ke login, staf "Anda tidak memiliki akses". `OnboardingRoute` mengalihkan ke `/app` hanya bila server mendaftar akun. Tidak ada loop (dua arah memakai fakta server yang sama; tidak ada polling). `/onboarding` tidak pernah menjadi tujuan `?next=`. Header `/onboarding` memakai `PublicLayout` dengan "Masuk sebagai {email}" dan "Keluar" (`useExit`, layanan keluar yang sama dengan menu akun; siklus hidup auth tidak diubah).

### 6.2 Keadaan onboarding (`features/onboarding/onboardingModel.js`, murni)
`sessionUnavailable`, `accountLoading`, `accountError`, `existingAccount`, `consentLoading`, `consentError`, `consentUnavailable`, `consentPending`, `readyForRiskAssessment` (= consent selesai). **Tidak ada field `onboardingCompleted`**: pada 18c "selesai" berarti `GET /accounts` mendaftar akun; consent saja tidak pernah berarti selesai. Status aplikasi terverifikasi baru dibaca di 18d.

### 6.3 Consent (kontrak)
`GET /me/consents` (kebijakan terkini + posisi saya), `POST /me/consents` `{purposeCode, version, action}`: 201 keputusan ditambah, 200 sudah keputusan saya, 400 `VALIDATION_FAILED`/`CONSENT_ACTION_NOT_ALLOWED`, 404 `POLICY_NOT_FOUND`, 409 `POLICY_VERSION_OUTDATED` (`details.currentVersion`). Backend hanya mewajibkan `TERMS_ACCEPTANCE` saat `POST /applications`. Tidak ada purpose code kebijakan privasi (REG-02); email riset tidak dipetakan (D-11).

### 6.4 Transport tulis onboarding (D-07)
`services/onboardingWritePolicy.js` (satu entri: `recordConsent`; hanya `TERMS_ACCEPTANCE` + `ACCEPT`), `onboardingWriteTransport.js` (Bearer, `generation` wajib, `replay: 'never'`, tanpa header, hasil sesi lama dibuang), `onboardingWriteApi.js` (`acceptTerms` dengan baca-balik `GET /me/consents`; `checkTerms` hanya baca), `onboardingWriteSetup.js` (berkas keenam yang mengimpor `authServices`; daftar di `authArchitecture.test.js` diperbarui). Tidak terjangkau lewat transport ini: `/risk-assessments`, `/applications`, order, dana, komunitas, perangkat, penonton lain. Allowlist 17a tetap enam operasi.

### 6.5 Langkah Ketentuan dan keselamatan konten hukum (D-04)
> **Diganti 2026-12-22.** `termsContent.js` sudah dihapus. Teks kini datang dari `features/legal/legalContent.js`: draf (`draftLegalText.js`) bila `VITE_API_MODE=mock`, selain itu `null`. Perilaku `null` di bawah tetap berlaku untuk build dengan backend nyata, dan build itu tidak memuat draf. `/terms` dan `/privacy` memakai sumber yang sama.
>
> **Diganti lagi 2026-12-28.** Teks datang dari `GET /legal`, setelah ADMIN menyetujuinya di Kontrol Simulasi.

`termsContent.js` `getTermsContent()` mengembalikan `null` (tanpa flag, query, penyimpanan, atau rute yang mengubahnya). Selama `null`: ringkasan metadata kebijakan DARI SERVER (versi, waktu terbit, posisi), catatan "Isi ketentuan belum tersedia", **tanpa kotak centang**, tombol "Setujui dan lanjutkan" **nonaktif** dengan alasan tertulis (`aria-describedby`), dan `useConsentAcceptance` menolak bekerja (`contentAvailable` false). Kebijakan privasi dan email riset tidak ditampilkan. Kemampuan (kotak centang, satu POST, baca-balik, konflik versi, hasil tak pasti, logout saat POST) diuji dengan teks palsu yang tidak pernah diberikan route produksi. **Alur ini CONTRACT PENDING sampai teks resmi ada.**

### 6.6 Isolasi pengguna mock (REG-07)
`mocks/handlers/owner.js` (identitas = sesi mock dari token) dan `mocks/handlers/ownership.js` (gerbang, didaftarkan PERTAMA di antara handler bisnis). Pelanggan yang mendaftar: `GET /accounts` kosong; `/accounts/{id}` dan semua di bawahnya, `/orders*`, `/requests/*`, `/documents/*`, notifikasi, pantauan, perangkat, `/me/profile` menjawab kosong atau 404 seperti pemilik tanpa data; tulis ke penyimpanan bersama demo ditolak `403 MOCK_NEW_USER_UNSUPPORTED` (jawaban MOCK, bukan backend). Token kedaluwarsa atau sesi berakhir milik pengguna terdaftar tetap "tidak memiliki apa pun", tidak menjadi data demo. Pelanggan demo dan pengguna fixture lain tetap mendapat dataset demo (A40); tanpa token atau token yang tak pernah diterbitkan mock = dataset demo (perilaku sebelum 18c, dibutuhkan tes lama). `mocks/consentState.js` menyimpan keputusan per pengguna.

### 6.5b Klasifikasi 5xx registrasi (REG-08)
Kontrak mendokumentasikan hanya 400, 409, 429 untuk registrasi. Semua 5xx kini `outcomeUncertain` (transport) dan "belum pasti" (model); backend mengkomit pengguna lalu membacanya kembali, jadi 500 setelah komit mungkin sudah membuat akun. Tidak ada replay.

### 6.7 Di luar 18c
RiskStep, ApplicationStep, ActivationStep, pembuatan akun, `POST /risk-assessments`, `POST /applications`, saldo awal.

## 7. Hasil 18d (profil risiko, pengajuan akun, aktivasi)

### 7.1 Kontrak (terverifikasi di OpenAPI; catatan backend adalah bukti kode, bukan kontrak)
`GET /risk-questionnaire` (versi, soal, opsi, tanpa poin), `GET/POST /risk-assessments` (`{questionnaireVersion, answers{id: A-Z}}`; 201 baru, 200 jawaban sama masih berlaku, 400 `VALIDATION_FAILED` MISSING/UNKNOWN_QUESTION/UNKNOWN_OPTION, 403 `CUSTOMERS_ONLY`, 409 `QUESTIONNAIRE_OUTDATED`; skor dan band dihitung SERVER; berlaku 12 bulan: CURRENT/EXPIRED/SUPERSEDED), `GET /applications[/{id}]`, `POST /applications` (header `Idempotency-Key` WAJIB; badan `{}` atau `{accountLabel ≤80}`; 201 Application + `account{startingCash}`; 403 `TERMS_NOT_ACCEPTED`/`RISK_PROFILE_REQUIRED`/`RISK_PROFILE_EXPIRED`, 409 `ACCOUNT_ALREADY_EXISTS`/`IDEMPOTENCY_KEY_REUSED`; 403 tidak disimpan untuk kunci). Status aplikasi di kontrak: DRAFT, SUBMITTED, UNDER_REVIEW, ACTION_REQUIRED, APPROVED, REJECTED, WITHDRAWN; backend menyetujui seketika (bukti kode). Kas hanya dari `GET /accounts/{id}/cash`.

### 7.2 Transport tulis onboarding (D-07) — tiga operasi
`onboardingWritePolicy.js`: `recordConsent` (tanpa kunci), `submitRiskAssessment` (tanpa kunci; kontrak tidak punya), `submitApplication` (tepat satu `Idempotency-Key` UUID). Satu-satunya header yang dipasang transport adalah kunci aplikasi (`headers: {'Idempotency-Key'}`); operasi `idempotency: 'none'` MENOLAK kunci. `uncertainOn5xx` untuk risiko dan aplikasi: semua 5xx ditandai `outcomeUncertain` (kontrak tidak mendokumentasikan 5xx), lalu dibaca balik. `generation` wajib, `replay: 'never'`, jawaban sesi lama dibuang. Allowlist 17a, `orderWritePolicy`, `communityWritePolicy`, registrasi tidak berubah.

### 7.3 Langkah Profil risiko (s11)
`RiskStep`/`RiskQuestion`: soal dan opsi dari server (tidak ada teks soal di kode aplikasi), satu jawaban per soal (radio asli; panah berpindah), "Pertanyaan n dari N" dan progressbar, Kembali/Lanjut, fokus pindah ke judul soal, jawaban hanya di memori langkah (tanpa storage), "Kirim jawaban" hanya di soal terakhir dan hanya bila semua terjawab. Mengirim versi yang DITAMPILKAN. 409 dan 400 memuat ulang kuesioner (jawaban yang masih cocok dipertahankan). Hasil: `recorded` (baca-balik `GET /risk-assessments` menunjukkan hasil CURRENT dengan jawaban itu), `recorded-after-uncertain`, `recorded-unverified`, `mismatch` (bukan "selesai"). Hasil tak pasti: "Belum pasti" + "Periksa lagi" (baca saja). Skor tidak dihitung di klien.

### 7.4 Langkah Pengajuan (s12) dan niat pengajuan (D-08)
`ApplicationStep`: jenis akun, ketentuan (versi dari server), profil risiko (band dari server + masa berlaku), nama akun opsional (≤80), "Saldo awal: ditentukan server, tampil setelah akun dibuat" (tanpa angka). Tombol aktif hanya bila `describeEligibility` mengizinkan (ketentuan terverifikasi, asesmen CURRENT, belum ada akun, sesi valid, tidak sedang kirim/tak pasti). `applicationIntent.js` membuat satu kunci per penekanan tombol (UUID v4) di memori; kunci tidak disimpan dan tidak diganti selama hasil tak pasti. **Tidak ada tombol kirim ulang**: hanya "Periksa lagi" (membaca `GET /applications` dan `GET /accounts`). Penolakan definitif (403/409/400) mengakhiri niat; penekanan berikutnya adalah niat baru dengan kunci baru. Kesalahan server tak dikenal dan 5xx TIDAK dibaca "belum dibuat".

### 7.5 Rekonsiliasi hasil pengajuan
`confirmed` (aplikasi APPROVED dan akunnya terbaca), `confirmed-after-uncertain`, `account-pending` (APPROVED, akun belum terbaca: keadaan verifikasi, bukan "aktif"), `pending` (belum diputuskan: status dalam kata, tanpa akun), `not-approved`, `created-unverified`, `mismatch`. Jawaban 201 saja bukan bukti akun aktif.

### 7.6 Langkah Aktivasi (s13)
`ActivationStep`: "Akun simulasi Anda aktif" hanya setelah server mengonfirmasi akun; nama akun, "Run ke-{runNumber dari akun}", kas dari `GET /accounts/{id}/cash` ("Kas belum dapat dibaca" bila gagal; tidak ada angka bawaan atau dari desain). "Buka Beranda" ke `/app`. Keadaan `pending` dan `accountPending` tersendiri. Tidak ada "panduan order pertama" (D-12). Layar aktivasi hanya tampil di sesi yang mengonfirmasi akun; setelah dimuat ulang, pelanggan beralih ke `/app` (turunan server, D-06).

### 7.7 Mesin keadaan
Server: `accountLoading/accountError/existingAccount/consentLoading/consentError/consentUnavailable/consentPending/riskLoading/riskError/readyForRiskAssessment/readyForApplication/applicationPending/accountPending`. Konseptual (`describeJourney`, server + interaksi lokal): `consentBlocked` (teks hukum tidak tersedia), `consentVerified`, `questionnaireLoading`, `riskIncomplete`, `riskSubmitting`, `riskUncertain`, `riskVerified`→`applicationReview`, `applicationSubmitting`, `applicationUncertain`, `applicationPending`, `accountConfirmed`, `activationAvailable`. Tidak ada `onboardingCompleted` dan tidak ada storage.

### 7.8 Keselamatan consent (D-04) dipertahankan
`getTermsContent()` tetap `null`; langkah Ketentuan nonaktif; langkah risiko dan pengajuan hanya tercapai bila SERVER melaporkan ketentuan disetujui. Tes menyiapkan persetujuan sebagai FIXTURE per pengguna uji (`recordConsentFor`); tidak ada default universal, tidak ada bypass UI, tidak ada POST consent saat mount. **Pelanggan baru belum dapat menyelesaikan onboarding lewat UI biasa sampai teks hukum resmi ada (D-04).**

### 7.9 Mock per pengguna (A43–A46)
`mocks/onboardingState.js` + `handlers/onboarding.js`; gerbang kepemilikan (18c) diperluas hanya untuk akun yang DIMILIKI pelanggan itu (daftar, detail, kas, posisi, kinerja, dokumen, order kosong dari "run segar"); akun lain tetap 404. Order, estimasi, dan tulis lain pada akun sintetis ditolak `403 MOCK_NEW_USER_UNSUPPORTED` (diubah 2026-12-22: order, transfer, dan run baru kini berjalan pada akun milik sendiri, dan pantauan disimpan per pelanggan; lihat ACCT-04). Tulis ke penyimpanan bersama demo tetap ditolak (perlindungan 18c dipertahankan).

### 7.10 Di luar 18d
Integrasi dan hardening (18e), pembuatan run baru, pendanaan, order untuk akun sintetis, Support, Riset, Konsol Staf.

## 8. Hasil 18e (integrasi, hardening, peninjauan acceptance)

### 8.1 Dua perjalanan yang berbeda (jangan dicampur)
- **Perjalanan A, pelanggan biasa (UI):** Registrasi → Login → verifikasi perangkat (202 + kode) → `/app` → `/onboarding`. Berakhir di keadaan "Isi ketentuan belum tersedia": tombol persetujuan nonaktif, tanpa kotak centang, tanpa POST consent, tanpa pembacaan kuesioner. **Onboarding TIDAK selesai** (`e2e.integration.test.jsx`, Journey A).
- **Perjalanan B, fixture sintetis eksplisit:** tes mencatat persetujuan untuk SATU pengguna sintetis di server mock sebelum halaman onboarding dibuka (`recordConsentFor`), lalu Risiko → Pengajuan → Aktivasi → Beranda; akun baru dimiliki pengguna yang benar. Ini **cakupan integrasi berbasis fixture, bukan perjalanan yang dapat ditempuh pelanggan baru**. Fixture tidak terjangkau dari kontrol, parameter alamat, atau hook yang terekspos (diuji: `window.bionsMock` tidak memuat hook consent/asesmen/aplikasi/registrasi; hook hanya diimpor lapisan mock dan tes; bundel real tidak memuatnya).

### 8.2 Peta matriks galat (bukti uji; semua pada mock)
| Area | Kasus | Berkas tes |
|---|---|---|
| Registrasi | 400, 409, 429 (dengan waktu), 5xx = belum pasti, timeout/koneksi putus, jawaban cacat, uncertain lalu login berhasil | `register.integration.test`, `registrationWrite.test`, `e2e.integration.test` |
| Autentikasi | login ditolak, 202 butuh kode, kode salah, sesi berakhir | `authFlow.integration.test` (sudah ada), `e2e.integration.test` (401 `SESSION_ENDED` saat tulis) |
| Consent | kebijakan tidak ada, versi berubah (409), keputusan sudah tercatat (200), hasil tak pasti | `onboarding.integration.test`, `onboardingWrite.test`, `consentMock.test` |
| Risiko | kuesioner gagal/kosong, jawaban kurang, kuesioner usang, asesmen ada, asesmen kedaluwarsa, hasil tak pasti | `journey.integration.test`, `onboardingMock.test`, `onboardingWriteRiskApplication.test` |
| Pengajuan | terms belum, risiko belum/kedaluwarsa, akun sudah ada, kunci dipakai ulang, hasil tak diketahui, akun belum terbaca | `journey.integration.test`, `onboardingMock.test`, `onboardingWriteRiskApplication.test` |
| Aktivasi | akun terkonfirmasi, akun belum terbaca, kas gagal, metadata run kosong, navigasi terputus | `journey.integration.test`, `e2e.integration.test` |
| Sesi/identitas | logout saat POST, pergantian pengguna, kedaluwarsa, reload, mundur/maju | `e2e.integration.test`, `onboarding.integration.test` |

### 8.3 Konsistensi keadaan onboarding (turunan server)
Tanpa akun → `/onboarding`; akun ada → `/app`; consent belum → langkah Ketentuan; consent terverifikasi → langkah risiko; asesmen CURRENT → pengajuan; asesmen EXPIRED → kuesioner; aplikasi belum diputuskan → keadaan pending; APPROVED tanpa akun terbaca → keadaan verifikasi; APPROVED dan akun terbaca → aktivasi (sesi yang mengonfirmasi) atau `/app` (setelah dimuat ulang). Tidak ada `onboardingCompleted`; tidak ada flag di storage; tidak ada loop (diuji mundur/maju dan jumlah pembacaan dibatasi).

### 8.4 Kompatibilitas akun baru dan kepemilikan
Akun yang dibuka aplikasi dibaca dengan benar oleh Beranda, Portofolio, Order, Dokumen, kartu posisi Detail saham, Pantauan: pembacaan memakai id akun dan run milik sendiri; daftar kosong tampil sebagai keadaan kosong yang sah; "Run 1" dari `runNumber`, bukan id run; tidak ada angka demo. Tidak ada perubahan mock yang dibutuhkan. **MOCK NEW-ACCOUNT TRADING — NOT SUPPORTED**: order pada akun sintetis ditolak 403 (batas mock), tidak pernah dialihkan ke fixture demo. Matriks kepemilikan (`mocks/ownershipMatrix.test.js`): A, B, demo, pengguna fixture lama, tanpa token, token tak dikenal, token kedaluwarsa; tidak ada akses lintas pengguna.

### 8.5 Koreksi kecil yang ditemukan (bukan siklus hidup auth)
- `ActivationStep`: akun tanpa `activeRun` tidak lagi memuat kas selamanya ("Kas belum dapat dibaca: akun ini belum punya run aktif"); nama akun panjang membungkus.
- `VerifyDevicePage`: kalimat berisi email tersamar yang panjang membungkus (`break-words`); sebelumnya melebihi layar 320 px (halaman 8e, terdampak karena registrasi kini memungkinkan email panjang). Header `/onboarding` memberi `title` pada email yang dipotong.
- Siklus hidup auth: tidak diubah.

### 8.6 Klarifikasi lingkup produk
`User` adalah identitas login simulator. `Account` yang dibuat lewat onboarding adalah akun **PAPER**; Paper Run milik akun simulasi itu. Kontrak saat ini TIDAK membangun federasi login dengan akun BIONS nyata yang terpisah, dan aplikasi tidak mengasumsikannya: tidak ada integrasi akun live, tidak ada SSO, tidak ada penggabungan identitas PAPER dan live, dan registrasi tidak mengasumsikan akun live yang ada. Integrasi akun live adalah **keputusan produk/arsitektur terpisah** (lihat backend-dependencies ACCT-03).

### 8.7 Status terbuka (tidak diselesaikan di 18e)
D-04 teks hukum (OPEN); ONB-06 balapan setelah muat ulang (OPEN sampai perilaku backend diverifikasi); trading akun sintetis di mock (didukung sejak 2026-12-22: order, top-up/tarik dana, run baru; lihat ACCT-04); batas kepemilikan lama A40 (tidak diselesaikan: pengguna fixture selain demo, tanpa token, dan token tak dikenal tetap mendapat dataset demo, hanya data demo, tidak pernah data pelanggan lain); verifikasi backend nyata (Batch 22); teks 150% pada Beranda dan header pelanggan (lihat findings ONB-12).

