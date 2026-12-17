# Batch 8 — Autentikasi dan Manajemen Sesi

**Scope resmi (Batch Plan):** login, verifikasi kode, bootstrap sesi, guard customer/staf, logout dengan pembersihan state. Register dan onboarding tetap di Batch 18. `/me/devices` di luar Batch 8.

Batch 8 dibagi menjadi sub-batch yang dibahas satu per satu:

| Sub-batch | Isi | Status |
|---|---|---|
| **8a** Penyelarasan kontrak dan auth store | lima status, normalisasi profil dan role, guard menurut kontrak, `authApi.js`, pemetaan error | **DONE / APPROVED** |
| 8b | Mock auth (MSW, dev dan test saja). **8b-1** state, pengguna, kredensial, jam, reset: APPROVED; **8b-2** handler login dan verifikasi: APPROVED; **8b-3** refresh dan logout: APPROVED; **8b-4** `GET /me` dan Bearer: **READY FOR REVIEW**; 8b-5 test dan arsitektur, 8b-6 dokumentasi dan verifikasi: belum dimulai | 8b-3 READY FOR REVIEW (direvisi) |
| 8c | `authTransport.js` dan refresh. **8c-1** fondasi transport (Bearer, klasifikasi, generation): **READY FOR REVIEW**; **8c-2** single-flight refresh (satu tab): **READY FOR REVIEW**; **8c-3** koordinasi lintas tab (Web Locks): **APPROVED**; **8c-4** refresh otomatis dan replay aman (GET): **READY FOR REVIEW**; 8c-5a sampai 8c-5g selesai dan APPROVED untuk scope yang disepakati | 8c-5 selesai |
| 8d | Bootstrap sesi. 8d-1 entry point dan marker gate. 8d-2 pemulihan sesi | 8d-1 APPROVED, 8d-2 APPROVED. **Batch 8d selesai.** |
| 8e | `LoginPage`, `VerifyDevicePage`. **8e-1** tampilan login dan perilaku form lokal: APPROVED. **8e-2** tampilan Verifikasi Perangkat (kode 6 digit) dan perilaku form lokal: APPROVED. **8e-3** integrasi login, verifikasi kode, `/me`, store, dan redirect: APPROVED | 8e-1 APPROVED; 8e-2 APPROVED; 8e-3 APPROVED. **Batch 8e selesai untuk scope yang disepakati.** |
| 8f | Logout dan UI sesi berakhir. **8f-1** APPROVED. **8f-2** APPROVED. Batch 8f selesai untuk scope yang disepakati | 8f selesai |
| 8g | Pengerasan dan verifikasi browser. **8g-1** (E2E satu tab): APPROVED untuk Browser + MSW (backend nyata NOT EXECUTED / BLOCKED). **8g-2** (multi-tab, Web Locks, marker): APPROVED. **8g-3a** (Security Assessment & Design): DESIGN APPROVED. **8g-3b** (Approved Frontend Security Fixes, FE-BE-01): APPROVED. **Batch 8 selesai dan disetujui untuk scope frontend; bukan production-ready; integrasi backend DEFERRED** | 8 selesai (scope frontend) |

Keputusan Phase 1 (D1–D12) yang berlaku: login dengan `username` (bukan email); satu halaman `/login` untuk customer dan staf; tidak ada resend kode; mock auth di 8b; `staffRoles` berupa objek `{ code, expiresAt }`; role kedaluwarsa tidak berlaku; role `SYSTEM` ditolak dari kedua area; Web Locks di 8c; logout dan UI sesi berakhir di 8f.

---

## Batch 8a — Contract Alignment & Auth Store

### Acuan kontrak (backend hanya dibaca)
`backend/docs/openapi.yaml` v0.11.0 dan modul `identity` backend. Ringkasannya:
- `User`: `userId`, `username`, `role` (`CUSTOMER | STAFF | SYSTEM`, satu per pengguna), `status`, `email`, `emailVerified`.
- `Profile` = `User` + `staffRoles: [{ code, expiresAt|null }]` (hanya terisi untuk role STAFF).
- `TokenResponse`: `accessToken`, `tokenType: Bearer`, `accessTokenExpiresAt`, `refreshTokenExpiresAt` (akhir **sesi**, absolut), `refreshToken` (hanya MOBILE), `user` (User, tanpa `staffRoles`).
- `CodeRequired` (HTTP 202): `challengeId`, `purpose`, `method: EMAIL`, `sentTo` (tersamar), `expiresAt`, `attemptsLeft`.

### Auth store (`src/stores/useAuthStore.js`)
| | Sebelum (Batch 6) | Sesudah (8a) |
|---|---|---|
| Status | `unknown`, `anonymous`, `authenticated` | `checking`, `anonymous`, `verificationRequired`, `authenticated`, `temporarilyUnavailable` (FE Guide §9.1) |
| State | `user`, `accessToken`, `generation` | + `accessTokenExpiresAt`, `sessionExpiresAt`, `challenge` |
| Aksi | `setSession`, `acceptRefreshedToken`, `updateUser`, `markAnonymous`, `clearSession` | + `requireVerification`, `updateAttemptsLeft`, `markUnavailable`, `startChecking`; `setSession` kini menerima kedua waktu akhir; `acceptRefreshedToken` menerima waktu baru (opsional) |

- Semua hanya di memori. Tanpa `persist`, `localStorage`, atau `sessionStorage`. Password, kode verifikasi, dan refresh token tidak pernah disimpan.
- Setiap perubahan konteks menaikkan `generation` (login, challenge baru, anonymous, tidak tersedia, mulai cek ulang, logout). `acceptRefreshedToken`, `updateUser`, dan `updateAttemptsLeft` menolak hasil dari generation lama atau dari sesi yang sudah bukan `authenticated`. `updateUser` juga menolak profil milik pengguna lain.
- `markUnavailable` menyembunyikan data privat (sesi yang tidak bisa dicek tidak dipertahankan).
- Pengguna dari jawaban login (`User`) memiliki `staffRoles: null` ("belum dimuat"); peran staf datang dari `GET /me`.

### Normalisasi (`src/utils/authContract.js`, fungsi murni)
`normalizeUser`, `normalizeProfile`, `normalizeStaffRole`, `activeStaffRoleCodes`, `normalizeTokenResponse`, `normalizeChallenge`, `parseSessionTimes`.
- Field di luar kontrak dibuang; `refreshToken` dari body tidak pernah disimpan.
- `staffRoles` wajib berupa daftar objek `{ code, expiresAt }`; waktu harus UTC berakhiran `Z`.
- Role dibedakan: `CUSTOMER`, `STAFF`, `SYSTEM`; role lain ditolak. Peran staf hanya berlaku untuk `STAFF`; untuk `CUSTOMER` dan `SYSTEM` daftarnya dikosongkan walaupun server mengirim isi.
- Role staf dengan `expiresAt` sekarang atau lampau **tidak aktif**; `null` berarti tanpa akhir.
- Field opsional (`status`, `email`) dipakai hanya bila valid, selain itu `null` (`emailVerified`: `false`).

### Otorisasi route (`src/app/routePolicy.js`, `guards.jsx`)
- `canAccess(area, user, requiredStaffRoles, now)`: `CUSTOMER` hanya area customer; `STAFF` hanya area staf dan harus punya minimal satu role **aktif** (kode dari objek); `SYSTEM` ditolak dari keduanya; pengguna `SUSPENDED` atau `CLOSED` ditolak; status tak dikenal diserahkan ke server. Tidak ada pengguna yang menjadi customer sekaligus staf.
- `RequireSession`: `checking` → "Memeriksa sesi…"; `temporarilyUnavailable` → pesan layanan tidak dapat dihubungi (bukan redirect login); `verificationRequired` → `/verify-device`; `anonymous` → `/login?next=` (allowlist Batch 7 tetap); `authenticated` → halaman bila peran cocok, jika tidak "Anda tidak memiliki akses". Untuk staf, selama `staffRoles` belum dimuat guard tetap menampilkan "Memeriksa sesi…".

### Service (`src/services/authApi.js`, `authErrors.js`)
- `createAuthApi(client)`: `login`, `verifyCode`, `refresh`, `logout`, `me` di atas `httpClient.js` (tidak diubah). `getAuthApi()` membuat service dari konfigurasi saat pertama dipakai (base relatif memakai credentials `same-origin`, base absolut `include`).
- Login mengirim persis `{ username, password, clientType: 'WEB' }` (tanpa `deviceKey`); 200 → `signedIn`, 202 → `verificationRequired`. `refresh` tanpa body (cookie HttpOnly). `logout` dan `me` menerima `headers` dari pemanggil.
- Jawaban yang tidak sesuai kontrak menjadi `INVALID_RESPONSE`; input yang jelas salah ditolak sebelum request (`INVALID_REQUEST`).
- `describeAuthError(error)` memetakan kode backend ke `{ kind, message (Indonesia), retryAfterSeconds, attemptsLeft, restartLogin, endsSession, fieldErrors, requestId }`. Teks server tidak pernah ditampilkan. Semua kegagalan sandi tetap satu jenis (`INVALID_CREDENTIALS`). `TOKEN_EXPIRED` ditandai dapat di-refresh; `TOKEN_INVALID`, `AUTH_REQUIRED`, `SESSION_ENDED`, `SESSION_EXPIRED`, `REFRESH_TOKEN_INVALID` mengakhiri sesi; `REFRESH_TOKEN_REUSED` mengakhiri sesi dengan pemberitahuan keamanan; 403 lain tidak mengakhiri sesi (tidak ada loop login).
- **Sengaja tidak ada** (8b–8f): handler MSW auth, Bearer otomatis, refresh orkestrasi, retry otomatis, bootstrap, `authTransport.js`, halaman Login/Verifikasi, UI logout.

### Dampak pada batch sebelumnya
- **Batch 5:** tidak ada perubahan kode. Catatan untuk 8b: kode 401 asli pada rute bearer adalah `AUTH_REQUIRED`, `TOKEN_EXPIRED`, `TOKEN_INVALID`, `SESSION_ENDED`, dan pada refresh `REFRESH_TOKEN_INVALID`, `REFRESH_TOKEN_REUSED`, `SESSION_EXPIRED` (asumsi A22 di `mock-assumptions.md` hanya memakai `SESSION_EXPIRED`).
- **Batch 6:** status `unknown` diganti `checking`; `setSession`/`acceptRefreshedToken` bertambah argumen; `toSafeProfile` digantikan `normalizeUser`/`normalizeProfile`. Test store diperbarui dengan semua perilaku lama dipertahankan. Tiga store lain tidak berubah.
- **Batch 7:** `canAccess` dan guard mengikuti kontrak (objek `staffRoles`, role aktif, `SYSTEM`, lima status). Fixture `CUSTOMER_AND_STAFF` dihapus karena kombinasi itu tidak valid menurut backend; matriks guard diperluas (SYSTEM, role kedaluwarsa, status tidak aktif, role staf pada customer diabaikan, lima status sesi).

### Asumsi (diberi label di kode dan dokumen)
- Role staf yang sudah dimuat dianggap benar sampai `GET /me` berikutnya; server tetap menegakkan.
- `status` pengguna tidak dikenal tidak menolak akses di FE.
- `username` 1–50 karakter pada normalisasi (pola `^[a-z0-9._]{3,50}$` ditegakkan server dan form).

### Temuan terbuka untuk sub-batch berikutnya
- Mock auth harus meniru rotasi sekali pakai dan deteksi reuse (8b).
- Bootstrap harus dipicu di luar React (StrictMode menjalankan efek dua kali; dua refresh serentak mematikan sesi) (8d).
- Logout dengan access token kedaluwarsa membutuhkan refresh lebih dulu (8f).
- Test arsitektur Batch 5 ("semua handler GET") harus diperbarui secara sadar di 8b.

---

## Batch 8b-1 — Mock Authentication State & Users

Hanya memori dan fixture untuk mock auth. **Belum ada handler** (login, verify, refresh, logout), `GET /me` tidak diubah, dan Bearer enforcement tidak ada (default mati; baru ada di 8b-4).

### Struktur (`src/mocks/auth/`)
| File | Isi |
|---|---|
| `constants.js` | TTL dan batas (lihat tabel asumsi di bawah) |
| `credentials.js` | satu frasa masuk dan satu kode verifikasi, keduanya `MOCK_ONLY_...` |
| `users.js` | delapan pengguna fiktif, pencarian, bentuk `User` dan `Profile`, `maskEmail` |
| `clock.js` | jam yang dapat dikendalikan (`authClock`) |
| `state.js` | sesi, token akses, token refresh, cookie jar, kepercayaan perangkat, challenge, penghitung gagal masuk dan kunci akun, `resetAuthMock` |
| `index.js` | re-export |

### State
- **Sesi:** `ACTIVE`, `REVOKED`, `EXPIRED` (kedaluwarsa dihitung dari jam, tanpa request). Masa berlaku absolut. Dapat dipakai bila ACTIVE, belum berakhir, dan pengguna ACTIVE.
- **Token akses:** teks opaque jelas palsu (`mock-access.<sesi>.<n>`), TTL 900 dtk. `UNKNOWN` (backend: `TOKEN_INVALID`), `EXPIRED` (`TOKEN_EXPIRED`), `VALID`. Token valid tetap valid setelah logout; **sesi** yang menentukan (`SESSION_ENDED`).
- **Token refresh:** status `ACTIVE`, `ROTATED`, `REVOKED`, tidak pernah melampaui sesinya. `rotateRefreshToken` meniru keputusan backend berurutan: `INVALID` (tak dikenal), `REUSED` (sudah dipakai atau dicabut: seluruh sesi dicabut), `EXPIRED`, `ROTATED`. Hanya mengubah state, tidak menyentuh cookie jar, tidak membuat jawaban HTTP.
- **Cookie jar:** variabel memori yang mewakili cookie HttpOnly `bions_refresh`. **Bukan cookie sungguhan**, tanpa header `Set-Cookie`, tidak ada di `document.cookie` atau `window`. Hook uji `setRefreshCookie`/`clearRefreshCookie` memainkan tab lain, salinan lama, atau penyerang.
- **Perangkat:** `TRUSTED`, `NEW`, `REVOKED` untuk satu browser simulasi; awalnya sesuai deklarasi pengguna. Perangkat yang dihapus tidak bisa dipercaya lagi. `codePurposeFor` memberi tahu kapan kode diperlukan: staf selalu, lainnya bila perangkat bukan `TRUSTED`.
- **Challenge:** `PENDING`, `VERIFIED`, `FAILED`, `CANCELED`, `EXPIRED` (dihitung dari jam), id 43 karakter sesuai kontrak, TTL 600 dtk, 5 percobaan (percobaan salah kelima mengakhiri challenge), kode baru membatalkan yang lama, maksimal 5 kode per 15 menit per pengguna.
- **Gagal masuk:** penghitung per pengguna; percobaan kelima mengunci akun 900 dtk; kunci yang sudah berakhir dilupakan (penghitung mulai lagi); sandi benar mereset penghitung.

### Pengguna (semua email `@example.test`, tanpa data nyata)
| Username | Role | Perilaku yang akan ditunjukkan |
|---|---|---|
| `raka_demo` (id 1, orang yang sama dengan dataset Batch 5) | CUSTOMER | perangkat tepercaya: login 200 |
| `pengguna_baru` | CUSTOMER | perangkat baru: 202 `NEW_DEVICE_SIGN_IN` |
| `sinta_ops` | STAFF (`SUPPORT`) | 202 `STAFF_SIGN_IN` setiap login |
| `staf_kedaluwarsa` | STAFF | role `SUPPORT` berakhir 2026-11-01: masuk, tetapi role tidak aktif |
| `perangkat_dihapus` | CUSTOMER | 403 `DEVICE_REVOKED` |
| `tanpa_email` | CUSTOMER | 403 `VERIFICATION_UNAVAILABLE` |
| `akun_tersuspensi` | CUSTOMER (SUSPENDED) | 401 `INVALID_CREDENTIALS` |
| `sistem_internal` | SYSTEM | 401 `INVALID_CREDENTIALS` |

### Kredensial mock (A32)
`MOCK_ONLY_SIGN_IN_PHRASE` (satu frasa untuk semua pengguna mock) dan `MOCK_ONLY_VERIFICATION_CODE` (satu kode tetap). Hanya ada di `src/mocks/auth/credentials.js`; tidak diimpor kode aplikasi, tidak masuk dataset Batch 5, tidak dicatat di log, dan tidak masuk build (diuji). Nilainya ada di file itu dan dipakai pengembang untuk mencoba mode mock.

### Jam mock (`authClock`)
Secara default waktu nyata (sesi dev berjalan seperti sungguhan). `set(waktu)` membekukan jam; `advance(ms)` memajukan (jam beku tetap beku); `reset()` kembali ke waktu nyata. Semua kedaluwarsa (token akses, token refresh dan sesi, kode verifikasi, kunci akun) membandingkan dengan jam ini, sehingga tes mencapai akhir masa berlaku dalam satu panggilan tanpa timer. `orderSimulation.js` Batch 5 tidak diubah dan terbukti tidak terpengaruh.

### Reset dan hook uji
- `resetAuthMock({ now })` melupakan semuanya (sesi, token, cookie, kepercayaan perangkat, challenge, kunci, penghitung, jam).
- Dipanggil otomatis di `setupMockServer()` setelah setiap test (`src/test/mockServer.js`) dan saat `startMockWorker()`; di browser tersedia lewat `window.bionsMock.resetAuth()`. Tidak ada state, token, atau cookie jar di `window`, tidak ada endpoint debug, tidak ada storage browser.
- Hook uji (`setRefreshCookie`, `revokeDevice`, `authClock`) hanya diekspor dari modul untuk test dan pengembangan mock.

### Perubahan pada batch sebelumnya (terbatas)
- **Batch 5:** `scenarios.js` menerima status error **403** (kode generik `FORBIDDEN`, tidak didokumentasikan backend); `browser.js` dan `test/mockServer.js` memanggil reset auth dan `window.bionsMock` bertambah satu fungsi `resetAuth`. Dataset, handler, dan `orderSimulation.js` tidak berubah.
- Test: `scenarios.test.js` (403), `setup.test.js` (kontrol window dan reset saat start), `productionIsolation.test.js` (string baru tidak boleh ada di build).

### Asumsi (lihat `mock-assumptions.md`: A31 dan A32)
TTL dan batas meniru default backend (`ACCESS_TOKEN_TTL_SECONDS` 900, `SESSION_TTL_SECONDS` 7 hari, `SIGN_IN_CODE_TTL_SECONDS` 600, 5 percobaan kode, 5 kode per 15 menit, kunci akun setelah 5 gagal selama 900 dtk); deployment nyata dapat mengubahnya. Perilaku kunci yang berakhir (penghitung mulai lagi) adalah perkiraan. Cookie sungguhan diverifikasi di Batch 22.

### Belum dikerjakan (8b-2 dan seterusnya)
Handler `POST /auth/login`, `/auth/login/verify`, `/auth/refresh`, `/auth/logout`; `GET /me` dari state; pemeriksaan Bearer; domain skenario `auth`; pembaruan test arsitektur Batch 5 ("semua handler GET").

---

## Batch 8b-2 — Handler Login dan Verifikasi

`src/mocks/handlers/auth.js`, terdaftar di `handlers/index.js`. Hanya dua endpoint (keduanya POST): **tidak ada** refresh, logout, perubahan `GET /me`, atau Bearer enforcement (diuji: refresh dan logout masih gagal keras sebagai `NETWORK_ERROR`, `/me` tetap menjawab tanpa token).

### `POST /api/v1/auth/login` (clientType WEB)
Urutan keputusan mengikuti `auth.service.js` backend:

| Kondisi | Jawaban |
|---|---|
| Body tidak valid | 400 `VALIDATION_FAILED` dengan `details[]` per field (juga 400 `MALFORMED_JSON`, 415 `UNSUPPORTED_MEDIA_TYPE`) |
| Nama tak dikenal, sandi salah, akun terkunci, akun tidak aktif, role SYSTEM | **401 `INVALID_CREDENTIALS`**, satu bentuk jawaban yang sama untuk semuanya |
| Sandi benar tetapi perangkat dicabut | 403 `DEVICE_REVOKED` |
| Perlu kode, akun tanpa email | 403 `VERIFICATION_UNAVAILABLE` |
| Perlu kode, sudah 5 kode dalam 15 menit | 429 `TOO_MANY_CODES` (tanpa header `Retry-After`: backend tidak mengirimnya) |
| Perlu kode, pengiriman gagal | 503 `CODE_NOT_SENT` (challenge dibatalkan; tanpa `Retry-After`) |
| Perlu kode | **202** `CodeRequired`: `status`, `challengeId`, `purpose` (`NEW_DEVICE_SIGN_IN` atau `STAFF_SIGN_IN`), `method: EMAIL`, `sentTo` (email tersamar), `expiresAt` (+600 dtk), `attemptsLeft: 5` |
| Customer di perangkat tepercaya | **200** `TokenResponse`: `accessToken`, `tokenType: Bearer`, `accessTokenExpiresAt` (+900 dtk), `refreshTokenExpiresAt` (akhir sesi, +7 hari), `user` (schema User) |

- Nama dipangkas dan dibaca huruf kecil; `clientType` default WEB; `deviceKey` untuk WEB ditolak (400), persis seperti backend.
- Sandi salah milik akun yang boleh masuk dihitung; percobaan kelima mengunci akun 900 dtk (jam mock). Percobaan pada akun yang tidak boleh masuk atau tidak ada tidak mengubah state apa pun.
- 200: sesi, token akses, dan token refresh dibuat lewat state `src/mocks/auth`; token refresh masuk **cookie jar memori**, **bukan** body dan **bukan** header `Set-Cookie`. Jawaban memakai `Cache-Control: no-store`.
- 202: hanya challenge `PENDING`; tanpa sesi dan tanpa cookie. Kode baru membatalkan kode lama pengguna yang sama.
- Staf selalu 202, juga di perangkat yang sudah tepercaya.

### `POST /api/v1/auth/login/verify`
Urutan pemeriksaan mengikuti backend:

| Kondisi | Jawaban |
|---|---|
| Body tidak valid (id 43 karakter, kode 6 digit) | 400 `VALIDATION_FAILED` |
| Challenge tidak dikenal, atau milik perangkat lain | 401 `CODE_CHALLENGE_INVALID` |
| Masa berlaku kode habis (terdeteksi saat dipakai) | 401 `CODE_EXPIRED`; sesudahnya `CODE_CHALLENGE_ENDED` |
| Challenge tidak lagi pending (terpakai, dibatalkan, digantikan, gagal) | 401 `CODE_CHALLENGE_ENDED` |
| Pengguna tidak aktif atau SYSTEM | 401 `CODE_CHALLENGE_ENDED` (challenge dibatalkan) |
| Perangkat dicabut | 403 `DEVICE_REVOKED` (challenge dibatalkan) |
| Kode salah | 401 `CODE_INVALID` dengan `details.attemptsLeft` (4, 3, 2, 1) |
| Kode salah kelima | 401 `TOO_MANY_ATTEMPTS`; challenge berakhir |
| Kode benar | **200** `TokenResponse`: challenge `VERIFIED`, perangkat dipercaya, email terkonfirmasi (`emailVerified` jadi `true`), sesi dengan `mfaVerified`, token refresh ke cookie jar |

User pada jawaban 200 untuk staf tetap schema User: **tanpa** `staffRoles` (itu datang dari `GET /me`).

### Skenario dan hook uji
- Domain skenario baru `auth`: `setScenario({ name: 'error', status: 503, domains: ['auth'] })` mengenai kedua endpoint, tidak mengenai domain lain.
- Hook uji baru di `src/mocks/auth/state.js` (tidak di `window`): `setBrowserDevice` (memainkan perangkat lain), `setCodeDeliveryFailing` (layanan email mati), `expireChallengeIfDue`, `cancelChallenge`, `markEmailVerified`, `getMockUser`.
- Menjalankan test: `npx vitest run src/mocks/authHandlers.test.js` (handler lewat MSW dan klien HTTP Batch 4 serta `authApi` Batch 8a), `npx vitest run src/mocks/auth` (state), atau `npm run test:run`.

### Batasan dan asumsi (lihat A33 di `mock-assumptions.md`)
- **Cookie jar memori bukan cookie HttpOnly sungguhan.** Ia hanya meniru bahwa refresh token tidak ada di body; atribut cookie (HttpOnly, SameSite, Path) tidak terbukti oleh mock (diuji dengan backend asli di Batch 22).
- Nama `details[].issue` pada 400 memakai nama kode Zod huruf besar dan `UNKNOWN_FIELD:nama` seperti `validate.js` backend; asumsi bahwa versi Zod backend memberi nama yang sama.
- Klien MOBILE tidak dilayani mock: permintaan MOBILE yang valid dijawab 400 `UNSUPPORTED_BY_MOCK`.
- Batas laju per IP (429 `TOO_MANY_REQUESTS`, `Retry-After` 900) tidak disimulasikan; dapat ditiru lewat skenario `error` 429 pada domain `auth`.
- Satu browser simulasi: kepercayaan perangkat per pengguna, dan "perangkat lain" hanya lewat `setBrowserDevice`.
- Perbedaan dengan laporan dan kode sebelumnya: tidak ada yang bertentangan dengan kontrak backend; state 8b-1 hanya ditambah fungsi (browser, email, pembatalan challenge).

### Perubahan pada batch sebelumnya (terbatas)
- **Batch 5:** `mocks/architecture.test.js` kini mengizinkan POST hanya di `handlers/auth.js` untuk dua jalur sign-in (PUT, PATCH, DELETE dan POST domain bisnis tetap dilarang, diuji); `scenarios.js` menambah domain `auth`; `handlers/index.js` mendaftarkan handler. Dataset dan `orderSimulation.js` tidak berubah.
- **Batch 8a:** `authArchitecture.test.js` tidak lagi melarang `mocks/handlers/auth`; yang lain tetap (tanpa `authTransport`, halaman login, atau bootstrap).
- **Batch 8b-1:** `mocks/auth/architecture.test.js` menyesuaikan dua pemeriksaan (file handler ada, dan ia salah satu pengimpor state).

### Belum dikerjakan
8b-3 refresh dan logout; 8b-4 `GET /me` dari state dan Bearer opsional; 8b-5 dan 8b-6.

---

## Batch 8b-3 — Handler Refresh dan Logout

Di `src/mocks/handlers/auth.js` (file yang sama; tidak ada handler file kedua). Tidak ada perubahan `GET /me`, Bearer enforcement global, `authTransport.js`, atau bootstrap. State `src/mocks/auth/state.js` **tidak diubah**: `rotateRefreshToken`, `revokeSession`, dan cookie jar dari 8b-1 sudah cukup.

### `POST /api/v1/auth/refresh` (browser: tanpa body, kredensial = cookie)
| Kondisi | Jawaban |
|---|---|
| Body berisi sesuatu selain objek kosong (`refreshToken` = bentuk MOBILE, atau field asing) | 400 `VALIDATION_FAILED` (`UNSUPPORTED_BY_MOCK` / `UNKNOWN_FIELD:nama`); cookie tidak disentuh |
| Tidak ada cookie, atau token tidak dikenal | 401 `REFRESH_TOKEN_INVALID`; cookie jar dikosongkan |
| Token yang sudah dirotasi atau dicabut dipakai lagi | 401 `REFRESH_TOKEN_REUSED`; **seluruh sesi dicabut**, semua token refresh sesi itu `REVOKED`, jar dikosongkan |
| Sesi atau token berakhir, atau pengguna tidak aktif | 401 `SESSION_EXPIRED`; jar dikosongkan |
| Token ACTIVE | **200** `TokenResponse`: token akses baru, `refreshTokenExpiresAt` = akhir sesi yang **tidak berubah**, `user` = pengguna sesi (schema User). Token lama jadi `ROTATED`, token baru `ACTIVE` dan masuk **cookie jar**, bukan body, tanpa `Set-Cookie`, `Cache-Control: no-store` |

Seperti backend, refresh yang gagal juga menghapus cookie.

### Rotasi, reuse, dan permintaan bersamaan
- Satu token ACTIVE hanya dapat dipakai sekali. Masa berlaku absolut sesi tidak diperpanjang oleh refresh (token baru memakai akhir sesi).
- Handler **membaca cookie di awal, sebelum await apa pun**, lalu memutuskan satu macrotask kemudian (`delay(0)`). Dua refresh yang mulai bersamaan membawa cookie yang sama: yang pertama merotasi, yang kedua menemukan token sudah terpakai. Tanpa lock buatan, sama dengan backend (percobaan di fase inspeksi 8b menunjukkan hasil ini).
- Test serentak (`Promise.all`): dua request → tepat satu 200 dan satu `REFRESH_TOKEN_REUSED`; lima request → satu menang, empat `REUSED`; sesi `REVOKED` (`REFRESH_REUSE`), tidak ada token ACTIVE, jar kosong, token akses sesi tidak dapat dipakai, dan refresh berikutnya `REFRESH_TOKEN_INVALID`. Sesi pengguna lain tidak terpengaruh. Dijalankan lima kali berturut-turut: stabil.
- **Dua mutasi yang sebelumnya lolos (dievaluasi di revisi 8b-3):** menghapus `delay(0)` saja, atau memindahkan pembacaan cookie ke setelah `await` body saja, tidak mengubah hasil karena **dua pengaman itu independen dan saling menutupi**. (a) Cookie dibaca di awal: kedua handler sudah membawa nilai yang sama sebelum ada rotasi, apa pun yang terjadi sesudahnya. (b) `delay(0)` menunda keputusan satu macrotask: kedua handler sudah selesai membaca cookie sebelum keputusan mana pun diambil, walau pembacaan terjadi setelah await. Scheduler MSW memulai kedua handler pada tick yang sama, tetapi menyelesaikan `request.text()` sesudahnya, sehingga hanya salah satu pengaman yang cukup. **Kedua mutasi sekaligus membuat 4 test gagal** (kedua request sukses karena yang kedua membaca cookie hasil rotasi pertama): jadi test benar-benar menjaga invariannya, dan tiap pengaman dipertahankan. Tidak ada mutasi tunggal yang dipaksa gagal.
- **Test menguji invarian, bukan sekadar `Promise.all`:** ditambah test bahwa kedua request benar-benar sedang berjalan bersamaan (`request:start` dua kali sebelum jawaban mana pun, lewat `server.events`) dan test invarian akhir (satu pemenang, token bersama dirotasi sekali, token baru milik pemenang ikut `REVOKED`, semua sesi `REVOKED`, tidak ada token ACTIVE, jar kosong).

### `POST /api/v1/auth/logout` (Bearer wajib)
| Kondisi | Jawaban |
|---|---|
| Tanpa header `Bearer <token>` | 401 `AUTH_REQUIRED` |
| Token tidak pernah diterbitkan | 401 `TOKEN_INVALID` |
| Token sudah lewat waktunya | 401 `TOKEN_EXPIRED` (sesi **tidak** diakhiri: pemanggil harus refresh dahulu) |
| Token valid tetapi sesi sudah dicabut, berakhir, atau pengguna tidak aktif | 401 `SESSION_ENDED` |
| Token valid dan sesi aktif | **204 tanpa body**; sesi `REVOKED` (`LOGOUT`) beserta semua token refresh-nya; jar dikosongkan bila memegang token sesi ini (atau token tak dikenal) |

Keempat kegagalan dibedakan (diuji dalam satu test). **Idempotensi (diverifikasi terhadap backend, revisi 8b-3):** rute backend adalah `router.post('/auth/logout', checkOrigin, authenticate, controller.logout)` (`auth.routes.js`). `authenticate` memanggil `resolveSession`, yang melempar `401 SESSION_ENDED` bila sesi tidak lagi `ACTIVE`, **sebelum** controller berjalan. Idempotensi backend ada di level service (`authService.logout`: "Safe to call twice"; `revokeSession` memakai `UPDATE ... WHERE status = 'ACTIVE'`, jadi pengulangan tidak mengubah apa pun dan tidak error), bukan di level HTTP: logout kedua dengan token yang sama **bukan 204** melainkan `401 SESSION_ENDED`. Bukti: backend sendiri (`test/api/auth.test.js`, "logout ends the session at once") menegaskan `/me` setelah logout adalah `SESSION_ENDED`; saya menjalankan aplikasi Express backend dengan repositori in-memory dari luar repo (skrip di folder scratchpad, tanpa menulis ke backend):

| Skenario | Backend | Mock |
|---|---|---|
| 1. logout, Bearer valid | 204 tanpa body | 204 |
| 2. logout lagi, token akses yang sama | 401 `SESSION_ENDED` | 401 `SESSION_ENDED` |
| 3. logout, token sesi lain yang sudah dicabut | 401 `SESSION_ENDED` | 401 `SESSION_ENDED` |
| 4. token tak dikenal / tanpa header | 401 `TOKEN_INVALID` / `AUTH_REQUIRED` | sama |
| 5. token kedaluwarsa, sesi masih hidup | 401 `TOKEN_EXPIRED`; refresh sesudahnya tetap 200 | sama (sesi tidak diakhiri) |

Dua logout serentak dengan token yang sama: backend (repositori in-memory yang menserialkan) menjawab `204` lalu `401 SESSION_ENDED`; mock sama. Perilaku di database Oracle sungguhan untuk dua logout yang benar-benar serentak tidak terbukti (Batch 22). **Keputusan:** mock tidak diubah; permintaan "204 pada pengulangan" tidak berlaku karena backend tidak menjaminnya.

### Perbedaan dengan permintaan dan backend (didokumentasikan sebelum diputuskan)
- Permintaan menulis "sesi berakhir atau dicabut → `SESSION_EXPIRED`". Backend: token berstatus REVOKED atau ROTATED → `REFRESH_TOKEN_REUSED`; `SESSION_EXPIRED` hanya untuk sesi/token yang waktunya habis atau pengguna tidak aktif. Mock mengikuti backend. Sesi yang dicabut lewat logout tidak dapat di-refresh dari cookie (cookie dihapus, jadi `REFRESH_TOKEN_INVALID`); salinan lama token itu → `REFRESH_TOKEN_REUSED`.
- Backend menghapus cookie browser pada setiap logout; mock menghapus jar bila berisi token sesi yang di-logout (sesuai permintaan). Beda hanya bila jar memegang token sesi lain.
- **Origin (`ORIGIN_NOT_ALLOWED`) tidak disimulasikan:** MSW tidak melihat Origin browser sungguhan (di Node `Origin` selalu kosong, di browser selalu same-origin pada dev server). Untuk melihat reaksi layar: `setScenario({ name: 'error', status: 403, code: 'ORIGIN_NOT_ALLOWED', domains: ['auth'] })`. Pemeriksaan sungguhan (CORS_ORIGINS, cookie lintas-origin) dilakukan di Batch 22.
- Cookie jar memori bukan cookie HttpOnly sungguhan; tidak ada `Set-Cookie`; atribut cookie tidak terbukti oleh mock.

### Perubahan pada batch sebelumnya (terbatas)
- `mocks/architecture.test.js`: POST kini diizinkan untuk empat jalur auth (`/auth/login`, `/auth/login/verify`, `/auth/refresh`, `/auth/logout`) hanya di `handlers/auth.js`; PUT/PATCH/DELETE dan POST domain bisnis tetap dilarang.
- `authHandlers.test.js`: test "refresh dan logout belum di-mock" dihapus karena kini tidak benar; digantikan `authRefreshLogout.test.js` (50 test) yang juga menegaskan PUT ke jalur auth tetap tidak di-mock.
- Menjalankan: `npx vitest run src/mocks/authRefreshLogout.test.js`.

### Belum dikerjakan
8b-4 `GET /me` dari state dan Bearer opsional; 8b-5; 8b-6.

---

## Batch 8b-4 — GET /me dan Bearer enforcement

**File:** `src/mocks/handlers/bearer.js` (baru: `authenticateBearer(request)`), `handlers/user.js` (ditulis ulang), `handlers/auth.js` (logout memakai helper yang sama, perilaku tidak berubah), test `src/mocks/authMe.test.js` (52 test). Helper uji `src/test/mockSignIn.js`. State `src/mocks/auth/` tidak diubah.

### Bearer enforcement hanya di `GET /me` (dan logout, seperti sebelumnya)
Handler bisnis (accounts, instruments, market, orders, positions, cash, performance) tetap menjawab tanpa token (diuji untuk semua endpoint). Login, verify, dan refresh tidak butuh token. Tidak ada refresh otomatis dari `/me`: token kedaluwarsa hanya dijawab `TOKEN_EXPIRED`.

### Urutan validasi (diverifikasi terhadap `middleware/authenticate.js`, `tokens.js`, `authService.resolveSession`)
| Urutan | Kondisi | Jawaban |
|---|---|---|
| 1 | Header tidak ada, skema bukan `Bearer` (huruf besar-kecil persis), atau token kosong | 401 `AUTH_REQUIRED` |
| 2 | Token tidak pernah diterbitkan (termasuk token refresh dan JWT asing) | 401 `TOKEN_INVALID` |
| 3 | Token lewat waktunya (jam mock; batas tepat 900 dtk) | 401 `TOKEN_EXPIRED` (sesi tidak diakhiri) |
| 4 | Token baik, tetapi sesi dicabut, berakhir, atau pengguna tidak aktif | 401 `SESSION_ENDED` |
| 5 | Lainnya | **200** `Profile` |

Jadi token yang pernah valid tetapi sesinya dicabut menjawab `SESSION_ENDED` (bukan `TOKEN_INVALID`), dan token kedaluwarsa tetap dibedakan dari yang tidak dikenal. Token lama dari sesi yang masa berlakunya habis dijawab `TOKEN_EXPIRED` karena waktu token diperiksa lebih dulu, persis seperti backend.

### Jawaban 200
`Profile` = `userId`, `username`, `role`, `status`, `email`, `emailVerified`, `staffRoles` (tepat tujuh field). Pengguna diambil dari **sesi yang dinamai token**, bukan dari apa pun yang dikirim pemanggil (diuji dengan parameter dan header palsu). `staffRoles`: objek `{ code, expiresAt }` untuk STAFF (peran yang sudah berakhir tetap tampil dengan tanggal akhirnya; guard FE yang memutuskan tidak aktif), kosong untuk lainnya. `emailVerified` ikut berubah setelah kode benar. Tanpa token, kata sandi, kode, atau info perangkat; tanpa `Set-Cookie`. Dipahami `authApi.me()` dan normalizer 8a.

### Hubungan token dan sesi (diuji)
| Peristiwa | Token akses sesi itu di `/me` |
|---|---|
| Login atau verify | 200 |
| Refresh | token baru 200; **token lama tetap 200 sampai waktunya sendiri** (backend tidak mengakhiri token akses karena refresh) |
| Logout | `SESSION_ENDED` |
| Reuse token refresh lama (juga dua refresh serentak) | sesi dicabut: `SESSION_ENDED` untuk semua token sesi itu |
| Pengguna lain | tidak terpengaruh; token tiap pengguna selalu menjawab profilnya sendiri |

### Skenario
`/me` kini termasuk domain skenario **`auth`** (pindah dari domain `user` Batch 5, yang tak dipakai handler mana pun; skenario berdomain `["user"]` kini tidak mengubah apa-apa). Skenario error menggantikan jawaban sebelum token diperiksa (seperti semua handler): 401, 403, 500, 503 (dengan `Retry-After: 2`), dan kegagalan jaringan diuji; skenario domain lain (`orders`) tidak mengenai `/me`, dan skenario `auth` tidak mengenai handler bisnis.

### Perubahan pada batch sebelumnya (terbatas, disengaja)
- Handler `/me` Batch 5 (profil statis tanpa token) digantikan. Test Batch 5 yang memakai `/me` sebagai endpoint contoh tanpa token diubah: `handlers.test.js` (masuk dulu lewat `signInForBearer`, dan pemeriksaan X-Request-Id memakai `/accounts`), `scenarios.test.js` dan `setup.test.js` (endpoint contoh `/accounts`, atau masuk dulu), `authHandlers.test.js` dan `authRefreshLogout.test.js` (test "`/me` tanpa token tetap 200" diganti "butuh token"). Tidak ada test yang dihapus tanpa pengganti.
- `mocks/auth/architecture.test.js`: daftar pengimpor state bertambah (`handlers/bearer.js`, `handlers/user.js`, `test/mockSignIn.js`).
- Dataset Batch 5 (`data/users.js`: `user`) tetap, dipakai sebagai orang yang sama dengan `raka_demo`; `orderSimulation.js` tidak berubah.

### Asumsi dan batasan
- Token mock adalah teks simulasi: mock **tidak** membuktikan validasi JWT HS256 (tanda tangan, issuer, audience) backend. Perbedaan `TOKEN_INVALID` vs `TOKEN_EXPIRED` ditiru dari registri token.
- Pengguna tidak aktif memang tidak bisa masuk, jadi `SESSION_ENDED` karena pengguna tidak aktif hanya dicapai lewat sesi yang dibuat langsung oleh tes.
- Sesi yang sama dipakai bersama semua tab (satu state); tidak ada pemisahan per perangkat selain yang dijelaskan di 8b-2.

### Belum dikerjakan
8b-5 test dan arsitektur akhir; 8b-6 dokumentasi dan verifikasi browser; Batch 8c (`authTransport.js`, refresh tunggal, Web Locks).

---

## Batch 8c-1 — Fondasi `authTransport`

Status: **APPROVED** (disetujui pengguna; 8c-3 termasuk revisi kebijakan fail-closed).

### Pemeriksaan awal (kode aktual vs dokumen)
- `httpClient.js` (Batch 4) tidak tahu auth: opsi `headers` per request menang atas header bawaan; opsi yang tidak dikenal diabaikan. Tidak ada perbedaan dengan dokumen.
- `useAuthStore` menyimpan `status`, `accessToken`, `generation`; semua status selain `authenticated` mengosongkan token (`emptyContext`) dan menaikkan generation.
- Panduan FE §4.3 dan §7.4: store dan HTTP client tidak boleh saling mengimpor; token diberikan lewat callback saat transport dibuat. Rencana batch menyebut `services/authTransport.js`.
- `authApi.getAuthApi()` sebelumnya membuat klien sendiri; kini memakai transport (pembuatan klien dipindah ke `authTransportSetup.js`, aturan `credentials` tetap sama).
- Dua test arsitektur (`app/architecture.test.js`, `services/authArchitecture.test.js`) melarang adanya file `authTransport`; larangan itu dicabut dengan sengaja karena batch ini memang membuatnya. Larangan terhadap halaman login, verifikasi, dan bootstrap tetap.

### Desain
```
authApi ──► authTransport ──► httpClient (Batch 4, tidak berubah)
                 ▲
          getAuth() callback
                 │
        authTransportSetup.js ──► useAuthStore (hanya getState)
```
- **`src/services/authTransport.js`**: `createAuthTransport({ client, getAuth })` mengembalikan objek beku dengan enam pemanggilan yang sama dengan klien (`request`, `get`, `post`, `put`, `patch`, `delete`). Hanya mengimpor `appError.js` dan `errorNormalizer.js`; tidak mengimpor store maupun modul klien.
- **`src/services/authTransportSetup.js`**: satu-satunya tempat transport dan store bertemu. `readAuthSnapshot()` membaca `{ status, accessToken, generation }` saat itu juga; `getAuthTransport()` membuat klien dari konfigurasi, sekali, saat pertama dipakai.
- **`authApi.js`**: setiap panggilan menyebut `auth`; `getAuthApi()` memakai transport. Parameter `headers` untuk `logout` dan `me` tetap diterima.

### Klasifikasi request
Setiap panggilan **wajib** menyebut opsi `auth`; tidak ada nilai bawaan dan URL tidak pernah ditebak. Tanpa `auth` yang sah: `INVALID_REQUEST`, tidak ada yang dikirim.

| Endpoint | `auth` | Alasan |
|---|---|---|
| `/auth/login` | `none` | publik |
| `/auth/login/verify` | `none` | publik |
| `/auth/refresh` | `none` | kredensialnya cookie HttpOnly, bukan Bearer (publik khusus transport) |
| `/auth/logout` | `bearer` | backend memakai `authenticate` |
| `/me` | `bearer` | idem |
| endpoint bisnis | `bearer` | backend menegakkan token di semua rute bisnis (service bisnis menyebutnya saat dibuat) |

### Perilaku `auth: 'bearer'`
1. `getAuth()` dibaca **sekali** di awal panggilan (token dan generation bersama), tidak disimpan.
2. Token hanya dipasang bila `status === 'authenticated'` dan teksnya ASCII tercetak tanpa spasi. Status lain (`checking`, `anonymous`, `verificationRequired`, `temporarilyUnavailable`) tidak mendapat Bearer; request tetap dikirim tanpa header dan server menjawab `AUTH_REQUIRED` (transport tidak membuat error sendiri dan tidak mengubah state).
3. Header `Authorization` buatan pemanggil (huruf apa pun, objek biasa atau `Headers`) tidak pernah diganti. Objek milik pemanggil tidak dimodifikasi.
4. `auth: 'none'` tidak pernah menambah Bearer.

### Perlindungan generation
- Token dan generation dibaca bersamaan lalu header ditetapkan sebelum request keluar, jadi satu request tidak pernah memakai campuran sesi lama dan baru. Request yang sudah berjalan tetap membawa token sesinya; jawaban terlambatnya tidak mengubah state apa pun karena transport tidak pernah menulis ke store.
- Opsi `generation` (khusus `bearer`): pemanggil yang memulai pekerjaan pada generation tertentu menyebutkannya; bila generation saat ini berbeda, request **tidak dikirim** dan gagal `REQUEST_ABORTED` (`outcomeUncertain: false`). Ini dipakai oleh refresh dan replay di sub-batch berikutnya.
- Mekanisme pembatalan dan konteks Batch 6 (`readRequestContext`, `getContext` milik `useReadResource`) tidak diganti dan tidak diduplikasi: pembaca tetap membuang jawaban lama dengan membandingkan konteks.

### Yang tidak diubah
`httpClient.js`, `useAuthStore.js`, `errorNormalizer.js`, `authErrors.js`, handler mock, dataset Batch 5, `orderSimulation.js`. Respons sukses dan kontrak error dikembalikan apa adanya (diuji dengan membandingkan dengan klien langsung).

### Batasan dan temuan terbuka
- **Belum ada:** refresh tunggal, Web Locks, retry, replay, refresh proaktif, bootstrap, penyedia React, UI. `TOKEN_EXPIRED` dari server diteruskan ke pemanggil apa adanya; `accessTokenExpiresAt` tidak dibaca.
- Tanpa sesi `authenticated`, request `bearer` tetap dikirim (tanpa header). Bila nanti diputuskan untuk gagal lokal, itu perubahan di sub-batch berikutnya.
- Handler bisnis mock belum menegakkan Bearer (A23/A35); header sudah terpasang dan terbukti oleh test, tetapi tidak ada penolakan di mock.
- Service bisnis (Batch 9 dan seterusnya) harus menyebut `auth` pada setiap panggilan.
- Temuan review 8b-4 (F-01: `/me` mock masih mengembalikan role staf kedaluwarsa) belum ditangani; di luar scope 8c-1.

---

## Batch 8c-2 — Single-flight refresh

Status: **APPROVED** (disetujui pengguna; 8c-3 termasuk revisi kebijakan fail-closed).

### Pemeriksaan awal (kode aktual vs dokumen)
- `authApi.refresh({ signal })` memanggil `POST /auth/refresh` tanpa body dengan `auth: 'none'` (8c-1) dan mengembalikan `normalizeTokenResponse`: `{ accessToken, accessTokenExpiresAt, sessionExpiresAt, user }`. Cookie `bions_refresh` tidak pernah terlihat JavaScript.
- Action store yang sudah ada dan cukup: `acceptRefreshedToken(token, startedAtGeneration, times)`. Ia menolak (`false`) bila status bukan `authenticated` atau generation berbeda, dan hanya mengganti token dan waktu; user, status, dan generation tidak diubah. **Tidak ada action store baru dan tidak ada perubahan store.**
- Mock refresh (8b-3) membaca cookie di awal lalu menunda `delay(0)`, sehingga dua refresh serentak tanpa koordinasi benar-benar menghasilkan `REFRESH_TOKEN_REUSED` dan sesi dicabut (terbukti di test). Itu alasan koordinator ada.
- Tidak ada perbedaan dokumen dan kode yang memengaruhi desain. Transport sudah menerima callback `getAuth`, jadi koordinator memakai pola injeksi yang sama.

### Desain
```
pemanggil ──► refreshCoordinator.refreshSession() ──► authApi.refresh() ──► authTransport (auth:'none') ──► httpClient
                         │  getAuth()  (status, generation)
                         └─ accept(answer, generation) ──► acceptRefreshedSession ──► useAuthStore.acceptRefreshedToken
```
- **`src/services/refreshCoordinator.js`**: `createRefreshCoordinator({ refresh, getAuth, accept })` mengembalikan `{ refreshSession, isRefreshing }`. Hanya mengimpor `errorNormalizer.js`; tidak mengenal store, klien HTTP, authApi, maupun transport.
- **`src/services/authRefreshSetup.js`**: satu-satunya tempat koordinator, `authApi.refresh`, dan store bertemu. `acceptRefreshedSession` memakai satu action saja (`acceptRefreshedToken`) dan menolak jawaban untuk pengguna lain. `getRefreshCoordinator()` dibuat sekali, saat pertama dipakai.
- **Shared Promise:** satu Promise per refresh. Pemanggil yang datang saat refresh dengan generation yang sama sedang berjalan mendapat Promise yang sama dan, bila berhasil, objek hasil beku yang sama `{ status: 'refreshed', generation }`. Hasil tidak memuat token.
- **Dibersihkan** begitu selesai, berhasil maupun gagal; Promise yang ditolak tidak dipakai ulang. Penangan kosong pada rantai pembersihan mencegah *unhandled rejection* bila semua pemanggil sudah membatalkan penantiannya.
- **Hanya satu refresh di jaringan:** pemanggil dari generation lain tidak bergabung dengan refresh lama dan tidak berjalan di sebelahnya; ia menunggu refresh lama selesai (hasilnya diabaikan), memeriksa ulang bahwa generation dan statusnya masih berlaku, baru mengirim. Pemanggil dari generation yang sama dengan yang mengantre berbagi refresh yang mengantre itu.
- **Tidak mengirim bila tidak ada sesi:** status selain `authenticated` ditolak sebelum mengirim, karena cookie refresh sekali pakai akan terbuang untuk jawaban yang tidak bisa disimpan.
- **AbortSignal pemanggil** hanya mengakhiri penantian pemanggil itu (`REQUEST_ABORTED`); refresh bersama berjalan terus untuk yang lain. Batas waktu 30 detik milik klien HTTP tetap berlaku untuk refresh itu sendiri.

### Perlindungan generation
Generation dibaca saat `refreshSession()` dipanggil (sebelum `await` apa pun) dan dipakai selama seluruh proses. Jawaban ditulis hanya lewat `acceptRefreshedToken(token, generation)`; bila generation atau status sudah berubah (logout, ganti akun, ganti status), jawaban dibuang sebagai basi dan semua penunggu menerima `REQUEST_ABORTED` (`outcomeUncertain: false`). Kegagalan terlambat dari sesi lama diteruskan ke penunggunya tetapi tidak menyentuh store, jadi sesi baru tidak dihapus atau diubah. Tidak ada counter generation kedua.

### Kegagalan refresh
`REFRESH_TOKEN_INVALID`, `REFRESH_TOKEN_REUSED`, `SESSION_EXPIRED`, HTTP 500/503, kegagalan jaringan, dan abort diteruskan sebagai **objek `AppError` yang sama** ke semua penunggu (kode, status, dan request id tidak diubah; tidak disamarkan sebagai `TOKEN_EXPIRED`). Koordinator tidak mengubah store, tidak logout, tidak mengulang, dan memanggil `refresh` tepat sekali; panggilan berikutnya memulai refresh baru.

### Batasan
- Berlaku **dalam satu runtime (satu tab)**. Dua tab tetap bisa saling memicu `REFRESH_TOKEN_REUSED`; Web Locks belum ada.
- Belum ada: retry atau replay request yang menemukan `TOKEN_EXPIRED` (8c-4), refresh proaktif atau berbasis timer, kebijakan akhir sesi setelah refresh gagal (8c-5), bootstrap, provider React, UI. Transport dan koordinator belum terhubung; pemanggil sementara harus memanggil `refreshSession()` sendiri lalu mengulang sendiri.
- Tidak ada tombol, UI, atau pemanggil di aplikasi yang memakai koordinator, sehingga bundel produksi belum memuatnya.

### Temuan terbuka
1. Setelah refresh gagal (`REUSED`, `INVALID`, `SESSION_EXPIRED`) sesi di store tetap `authenticated`. Apakah sesi diakhiri otomatis adalah kebijakan 8c-5 (`clearSession` sudah tersedia).
2. `sessionExpiresAt` dari jawaban refresh dipakai apa adanya (backend: nilainya mutlak dan tidak berubah; mock sama). Koordinator tidak membatasi lebih jauh.
3. Pemanggil yang menunggu giliran (generation lain) dapat tertunda selama refresh lama berjalan (paling lama batas waktu klien).
4. Temuan review 8b-4 (F-01 dan seterusnya) tetap belum ditangani.

---

## Batch 8c-3 — Koordinasi refresh lintas tab (Web Locks)

Status: **APPROVED** (disetujui pengguna; 8c-3 termasuk revisi kebijakan fail-closed).

### Pemeriksaan awal
- Setiap tab punya runtime, auth store, dan koordinator single-flight sendiri, tetapi semua tab satu origin berbagi **satu** cookie refresh HttpOnly yang sekali pakai. Single-flight (8c-2) tidak melihat tab lain; dua tab yang refresh bersamaan menyajikan token yang sama dan salah satunya mendapat `REFRESH_TOKEN_REUSED` (sesi dicabut). Mock 8b-3 meniru ini, dan test membuktikannya.
- Sebelum batch ini, kode tidak memakai `navigator.locks` maupun `BroadcastChannel`.
- **Draf yang ditemukan di disk:** saat batch dimulai, `refreshLock.js`, parameter `runExclusive` di `refreshCoordinator.js`, dan pemasangan di `authRefreshSetup.js` sudah ada (tanpa test). Draf itu dipakai sebagai dasar. **Satu perilakunya diubah** karena bertentangan dengan aturan batch ini: bila Web Locks tidak ada atau ditolak, draf menjalankan refresh **tanpa** lock. Sekarang refresh **tidak dijalankan** (lihat Fallback). Tidak ada perubahan lain pada draf selain batas tunggu lock dan kode error.
- `navigator.locks` tidak ada di jsdom. Node 26 punya implementasi asli, jadi `fakeLocks.js` (pengelola lock untuk test) diuji dengan skenario yang sama terhadap Node asli.

### Desain
```
pemanggil ─► refreshCoordinator (satu Promise per tab, 8c-2)
                 └─ runExclusive ─► refreshLock ─► navigator.locks.request('bions:auth:refresh', exclusive)
                                         └─ di dalam lock: cek ulang generation+status ─► authApi.refresh() ─► acceptRefreshedToken
                                                 lock dilepas browser saat Promise selesai (sukses atau gagal)
```
- **Single-flight vs lintas tab:** single-flight mencegah refresh bersamaan dalam satu runtime; lock mencegahnya antar-tab. Keduanya dipertahankan; koordinator tidak diganti dan tidak ada koordinator kedua. `runExclusive` disuntikkan (koordinator tidak mengenal `navigator`); tanpa itu (test unit) perilakunya persis 8c-2.
- **Nama lock:** `bions:auth:refresh`, konstanta aplikasi. Tidak memuat user, sesi, atau token, dan sama di semua tab.
- **Urutan:** (1) pemanggil meminta refresh; (2) single-flight: bergabung bila sudah ada di tab ini; (3) cek konteks, lalu minta lock eksklusif; (4) setelah lock diperoleh, **cek ulang** generation dan status; (5) `authApi.refresh()` (publik, cookie); (6) `acceptRefreshedToken` untuk generation awal; (7) lock dilepas; (8) Promise pemanggil selesai. Tidak ada request refresh sebelum lock diperoleh. Lock hanya dipegang selama refresh, tidak pernah selama request bisnis.
- **Batas tunggu lock:** 45 detik (lebih panjang dari batas 30 detik request refresh milik tab lain). Lewat itu: `REQUEST_TIMEOUT`, refresh tidak pernah dikirim, antrean dibersihkan. Batas ini dibuat dengan `AbortSignal.timeout` (aturan Batch 6: timer hanya di `createPoller` dan `httpClient`, jadi tidak ada timer baru); di browser tanpa `AbortSignal.timeout` menunggu tidak dibatasi (lock tetap aman). Batas ini hanya untuk menunggu; bukan jadwal refresh, dan lock yang sudah dipegang tidak dipotong.

### Yang dilakukan setelah tab lain selesai refresh
Tab kedua **tidak** tahu token baru milik tab pertama (token ada di memori masing-masing; tidak ada yang dibagikan). Ia tetap melakukan refresh sendiri, tetapi bergiliran dan dengan cookie hasil rotasi terbaru, sehingga tidak ada `REFRESH_TOKEN_REUSED`. Hasilnya satu refresh tambahan per tab; ini diterima dan tidak diklaim lebih dari itu. Tidak ada sinkronisasi store, tidak ada `BroadcastChannel`, tidak ada token di antar-tab, `localStorage`, `sessionStorage`, URL, atau `window`.

### Generation
Perlindungan 8c-2 tetap: generation dibaca saat pemanggilan, diperiksa sebelum meminta lock, **diperiksa lagi saat lock diperoleh**, dan sekali lagi oleh `acceptRefreshedToken`. Logout atau pergantian akun saat menunggu lock berarti request tidak pernah dikirim (cookie sekali pakai tidak terbuang); perubahan saat refresh berjalan berarti jawabannya dibuang dan lock tetap dilepas. Kegagalan sesi lama tidak menyentuh sesi baru. Tidak ada counter generation kedua.

### Fallback bila Web Locks tidak tersedia
**Approved policy: Fail-closed when Web Locks API is unavailable.** Disetujui pengguna (revisi 8c-3) sesuai FE Guide §9.3 ("A fallback may require explicit re-login rather than weakening reuse detection").

Bila `navigator.locks` tidak ada (browser lama, atau konteks tidak aman: Web Locks butuh HTTPS atau `localhost`) atau browser menolak memberi lock (`SecurityError`, dan sejenisnya):
- Refresh **dihentikan**: tidak ada request `/auth/refresh`, cookie refresh tidak dipakai (jadi tidak terbuang), dan store tidak berubah.
- Errornya `REFRESH_LOCK_UNAVAILABLE`, diteruskan apa adanya ke semua pemanggil (objek yang sama; bukan `TOKEN_EXPIRED`, bukan `REFRESH_TOKEN_*`). `describeAuthError` mengenalinya sebagai `refreshUnavailable` dengan `endsSession: true`: pengguna harus masuk lagi.
- **Tidak ada fallback** refresh tanpa koordinasi lintas tab, tidak ada localStorage, dan tidak ada lock buatan sendiri.
- **Penghapusan sesi dan redirect ke `/login` ditangani di Batch 8c-5.** Batch ini hanya mengenali dan meneruskan error: tidak memanggil `clearSession()`, tidak mengarahkan, tidak membuat dialog.

Catatan referensi: dokumen ini mencantumkan keputusan Phase 1 sebagai D1–D12 tanpa teks terpisah untuk D6; dasar kebijakan di sini adalah FE Guide §9.3.

Dukungan browser: Web Locks adalah fitur browser modern (Chrome, Edge, Firefox, Safari 15.4+) dan hanya di konteks aman. Daftar browser target resmi belum ditetapkan di repositori; verifikasi di browser sungguhan dijadwalkan di 8g.

### Pengujian dan batas pembuktian
- `refreshLock.test.js`: semantik lock (eksklusif, FIFO, lepas saat sukses dan gagal, abort hanya saat menunggu), dijalankan pada fake dan pada `navigator.locks` asli Node; batas tunggu; tanpa lock.
- `refreshCrossTab.test.js`: "tab" adalah kumpulan modul independen (`vi.resetModules()`), dengan store dan koordinator sendiri; yang dibagi hanya cookie (mock), server (MSW), dan pengelola lock. Dua dan tiga tab, urutan dan jumlah request dihitung dari server.
- **Tidak dibuktikan:** perilaku Web Locks di beberapa tab/jendela browser sungguhan, dan tab yang dibekukan atau ditutup saat memegang lock. Dua tab dalam satu proses uji adalah simulasi yang jujur terhadap semantik API, bukan pengganti uji browser.

### Belum ada
Retry dan replay request yang menemukan `TOKEN_EXPIRED` (8c-4), kebijakan akhir sesi setelah refresh gagal (8c-5), refresh proaktif atau timer, bootstrap, penyedia React, UI.

### Temuan terbuka
1. Penanganan `REFRESH_LOCK_UNAVAILABLE` oleh sesi dan UI (hapus sesi, arahkan ke `/login`) menunggu Batch 8c-5. Kebijakan fail-closed sudah disetujui; `authErrors.js` kini mengenalinya (`refreshUnavailable`, `endsSession: true`).
2. Refresh tambahan per tab (lihat di atas) memutar cookie lebih sering; aman, tetapi bukan optimasi.
3. Tab yang dibekukan saat memegang lock membuat tab lain menunggu sampai batas 45 detik, lalu gagal `REQUEST_TIMEOUT`.
4. Temuan review 8b-4 (F-01 dan seterusnya) tetap belum ditangani.

### Revisi 8c-3: penyelarasan kebijakan fail-closed
- Pengguna menyetujui kebijakan fail-closed (FE Guide §9.3). Status "menunggu persetujuan" dihapus dari dokumen ini dan ADR 0005.
- Kode `refreshLock.js` sudah fail-closed dan tidak perlu diubah. Perubahan: `authErrors.js` memetakan `REFRESH_LOCK_UNAVAILABLE` ke `refreshUnavailable` (`endsSession: true`, teks Indonesian) agar 8c-5 mengenalinya; sebelumnya jatuh ke `unknown`.
- Test ditambah: pemetaan error, dua tab tanpa Web Locks, dan lock yang ditolak sekali lalu tersedia lagi.

---

## Batch 8c-4 — Refresh otomatis dan replay aman

Status: **READY FOR REVIEW** (belum disetujui). Audit pra-implementasi dan keputusan D-1 sampai D-5 telah disetujui pengguna.

### Keputusan yang berlaku
| ID | Keputusan |
|---|---|
| D-1 | Request tulis (POST, PUT, PATCH, DELETE), termasuk yang ber-`Idempotency-Key`, tidak di-refresh dan tidak di-replay otomatis. |
| D-2 | Bila refresh gagal, error refresh itu sendiri diteruskan ke pemanggil asli. |
| D-3 | Composition root untuk menghindari siklus impor. |
| D-4 | `Authorization` buatan pemanggil: tanpa refresh dan tanpa replay. |
| D-5 | Token percobaan pertama hanya disimpan di variabel lokal selama satu panggilan. |

### Pemeriksaan ulang sebelum implementasi
Hasil audit masih sesuai kode: `adapt()` membaca `getAuth()` setiap percobaan, koordinator membaca generation saat dipanggil, dan `getAuthApi()` mengimpor `authTransportSetup.js` (siklus bila transport butuh koordinator). Fakta backend yang mendasari: `authenticate` berjalan sebelum `requireIdempotencyKey` dan handler (`trading.routes.js`), jadi 401 `TOKEN_EXPIRED` berarti handler tidak pernah dijalankan.

### Kebijakan (di `authTransport.js`)
Refresh dan replay hanya bila **semua** berikut benar: `auth: 'bearer'`; metode **GET** (HEAD tidak ikut, lihat revisi di bawah); `replay` bukan `'never'`; jawaban 401 dengan kode `TOKEN_EXPIRED` dan `outcomeUncertain` bukan `true`; request itu memang membawa token sesi (bukan `Authorization` buatan pemanggil); generation masih yang dipakai saat request mulai; fungsi `refreshSession` disuntikkan.

Alur satu panggilan:
1. Percobaan pertama: `adapt()` membaca token dan generation sekaligus; token disimpan di variabel lokal panggilan.
2. Gagal 401 `TOKEN_EXPIRED` dan memenuhi syarat: cek bahwa sesi dan generation masih sama dan signal belum batal; bila tidak, `REQUEST_ABORTED` tanpa refresh.
3. Bila token di store sudah berbeda dari yang dipakai (refresh lain sudah selesai): **tidak ada refresh**, langsung replay. Bila masih sama: `refreshSession({ signal })` (single-flight dan Web Locks, 8c-2 dan 8c-3).
4. Refresh gagal: error refresh itu sendiri (objek yang sama) dilempar. Tidak ada replay, store tidak diubah, tidak dibungkus menjadi `TOKEN_EXPIRED`.
5. Refresh berhasil: cek ulang sesi, generation, dan signal; bila token masih yang lama, error asli dikembalikan; jika tidak, **satu** replay lewat klien yang sama dengan token terbaru dan `generation` percobaan pertama (dipaksakan lagi oleh `adapt`).
6. Hasil replay, error termasuk, dikembalikan apa adanya. `TOKEN_EXPIRED` kedua tidak memulai apa pun. Replay memanggil klien langsung, bukan jalur publik, jadi tidak bisa memicu refresh.

Opsi baru per panggilan: `replay: 'safe' | 'never'` (hanya `bearer`; default `'safe'`; tidak ada `'always'`).

**HEAD tidak di-refresh dan tidak di-replay** (revisi 8c-4): respons HEAD tidak punya body, sehingga kode `TOKEN_EXPIRED` tidak dapat dibaca; transport tidak berasumsi apa pun tentangnya. Hanya GET yang dipulihkan.

### Composition root (D-3)
```
authTransportSetup.js   klien aplikasi, readAuthSnapshot, transport DASAR (tanpa replay)
authRefreshSetup.js     authApi untuk refresh (di atas transport dasar), koordinator, lock
authServices.js         transport aplikasi (refreshSession disuntikkan) dan getAuthApi()
```
`getAuthApi()` dipindah dari `authApi.js` ke `authServices.js` (satu test diubah importnya). `authApi.js` dan `authTransport.js` tidak mengimpor file wiring mana pun; transport tidak mengimpor koordinator; panggilan refresh melewati transport dasar sehingga tidak bisa memulai refresh sendiri. Tanpa `import()` dinamis.

### Dampak pada batch sebelumnya
- `authArchitecture.test.js`: larangan kata `refresh|retry|replay` pada `authTransport.js` diganti dengan larangan yang relevan (tanpa store, koordinator, lock, timer, storage, `import()`); ditambah batas 8c-4.
- `authApi.test.js`: `getAuthApi` diimpor dari `authServices.js`.
- Tidak berubah: `refreshCoordinator.js`, `refreshLock.js`, `useAuthStore.js`, `httpClient.js`, handler mock, dataset Batch 5.

### Ditunda
- **8c-5:** penghapusan sesi, redirect, dan dialog untuk semua kegagalan refresh (termasuk `refreshUnavailable`, `REFRESH_TOKEN_*`, `SESSION_EXPIRED`); penanganan `TOKEN_EXPIRED` yang muncul lagi sesudah refresh berhasil.
- **8g:** verifikasi di browser sungguhan (beberapa tab, Web Locks, alur nyata); penegakan Bearer di handler bisnis mock bila diputuskan; pemeriksaan jalur unduhan biner.
- **Di luar scope:** retry untuk 503 dan `Retry-After`; pemulihan transaksi lewat `GET /requests/{key}`; replay tulis dengan `Idempotency-Key` (butuh keputusan baru; kini tidak ada).

### Batasan yang tercatat
- Anggaran waktu: timeout klien berlaku per percobaan, jadi satu panggilan bisa memakan percobaan pertama + penantian lock (45 detik) + refresh + replay.
- Handler bisnis mock tidak menolak `TOKEN_EXPIRED` (A35): test bisnis memakai handler uji; alur nyata memakai `/me`.

### Revisi terbatas 8c-4: GET saja, dan pengujian generation
- **Hanya GET** yang di-refresh dan di-replay. HEAD diperlakukan seperti request lain yang tidak layak: error dikembalikan apa adanya, tanpa refresh dan tanpa replay. Kebijakan request tulis tidak berubah.
- **Generation:** ditambah pengujian terpisah untuk (A) generation berubah **sebelum** refresh dimulai dan (B) generation berubah **setelah** refresh dimulai tetapi sebelum replay, termasuk orang yang sama login ulang dengan token yang sama. Dua lapisan perlindungan di transport (cek sebelum refresh, dan paksaan `generation` saat replay dibuat) **tetap dua-duanya** dan masing-masing kini diuji sendirian lewat `getAuth` berskrip.


## Batch 8c-5a - APPROVED

Bagian ini memperbarui catatan historis 8b-3 dan 8c-2 sampai 8c-4. Login dan verify WEB tetap membutuhkan user. Refresh WEB mengembalikan access token dan kedua waktu akhir tanpa user. Cookie jar MSW tetap merotasi refresh token sekali pakai. Logout 204 mencabut sesi Bearer dan mengosongkan jar walaupun cookie berasal dari sesi lain. Penolakan sebelum controller mempertahankan jar.

Gunakan skenario `refreshServiceError` (500/503, dengan kode service yang sesuai) untuk kegagalan service setelah validasi request refresh. Respons error itu mengosongkan jar. Skenario generik `error` memotong request sebelum handler. Asumsi lama bahwa refresh berikutnya dapat berhasil setelah service 500/503 tidak berlaku. Pada OUTCOME_UNCONFIRMED mock merepresentasikan respons dan efek cookie saja. Cookie jar tidak membuktikan hasil commit, penerimaan Set-Cookie oleh browser, atau keadaan cookie setelah koneksi putus maupun timeout.

Pada snapshot 8c-5a, API berhasil membaca respons refresh tetapi coordinator menolak penerimaan tanpa identitas (REQUEST_ABORTED). Store mempertahankan token lama dan GET yang memicu refresh tidak di-replay. Test replay dengan hasil refresh terverifikasi yang disuntikkan tetap mencakup kebijakan GET-only. Verifikasi identitas memakai /me adalah pekerjaan 8c-5b. B-4 (ownership saat logout) dan B-9 (cookie saat refresh gagal) masih terbuka di backend.


## Batch 8c-5b - APPROVED

Koordinator meneruskan generation yang ditangkap sebelum operasi asynchronous. Di dalam Web Lock refresh, verifier membaca userId sesi, menjalankan POST refresh dan memverifikasi token baru melalui GET /me. Kedua request memakai base transport. Request /me membawa Authorization eksplisit dan timeout 10 detik. Setelah userId cocok, koordinator memeriksa kembali generation sebelum aksi store yang memeriksa identitas dan generation. Aksi tersebut memperbarui access token dan waktu kedaluwarsa. Profile dan staff roles tetap berasal dari state sesi. GET asal kemudian dapat diulang satu kali sesuai kebijakan 8c-4.

R4 menyimpan satu kandidat dalam memori modul, terikat pada generation. Satu flight menjalankan paling banyak satu GET /me. Retry-After dihormati dengan notBefore. Flight berikutnya mendapatkan lock baru. Kode tidak menahan lock selama backoff dan tidak menjadwalkan retry. Batas tiga percobaan mencakup GET /me pertama. Perubahan generation membersihkan slot dan status penghentian lokal. Saat token atau sesi kedaluwarsa, pemeriksaan waktu membersihkan slot sebelum pemakaian berikutnya, termasuk saat respons /me tiba.

| Kondisi | Error yang diteruskan dan tindakan 8c-5b |
|---|---|
| POST refresh ditolak definitif atau service gagal dengan hasil yang diketahui | AppError asli. Flight selesai tanpa token pending dan tanpa retry di flight tersebut. |
| POST refresh putus jaringan, timeout, respons sukses malformed, atau OUTCOME_UNCONFIRMED | AppError asli dengan outcomeUncertain jika hasil mutasi tidak dapat diketahui. Hentikan POST otomatis untuk generation itu, tanpa memegang token. |
| GET /me gagal sementara karena network, timeout, 429, atau 5xx | Teruskan AppError asli selama anggaran percobaan masih ada. Flight berikutnya memakai token R4. VERIFICATION_DEFERRED membawa sisa Retry-After. |
| Tiga kegagalan sementara | VERIFICATION_EXHAUSTED membawa error terakhir sebagai cause. Slot dibuang dan refresh berikutnya ditahan untuk generation tersebut. |
| GET /me menolak token atau sesi, atau respons tidak valid | Teruskan kode asli. Buang slot dan tahan refresh untuk generation tersebut. Kedaluwarsa yang terdeteksi lokal memakai TOKEN_EXPIRED atau SESSION_EXPIRED. |
| Identitas berbeda | REFRESH_USER_MISMATCH. Buang slot. Token, profile, dan sesi aktif di store tidak berubah. |
| Generation berubah atau caller membatalkan penantian | REQUEST_ABORTED untuk hasil basi atau caller yang berhenti menunggu. Shared flight dapat diteruskan bagi caller lain selama generation masih cocok. |

Kecocokan userId membuktikan identitas access token yang diverifikasi. Kontrak belum menyediakan session ID dan cookie dapat berganti di tab lain setelah lock dilepas. Dilarang menggunakan R4 sebagai bukti untuk sign-out. Batch 8c-5c menentukan kebijakan sesi atas kode-kode di atas, termasuk refresh hold dan pemulihan. B-4 dan B-9 tetap merupakan pekerjaan backend terpisah.


## Batch 8c-5c - APPROVED

### Session failure matrix

| Konteks | Hasil | Aksi |
|---|---|---|
| Flight pemulihan sesi | REFRESH_TOKEN_INVALID, REFRESH_TOKEN_REUSED, SESSION_EXPIRED, SESSION_ENDED, REFRESH_USER_MISMATCH | Akhiri konteks lokal pada generation asal. Caller menerima error asli. |
| GET /me untuk verifikasi token baru | 401 TOKEN_INVALID, AUTH_REQUIRED, atau TOKEN_EXPIRED | Akhiri konteks lokal. Jika masa berlaku token R4 habis berdasarkan waktu lokal, buang token dan tahan refresh. Jika masa sesi habis, akhiri konteks lokal. |
| Request dengan access token aplikasi yang masih aktif | 401 TOKEN_INVALID, AUTH_REQUIRED, SESSION_EXPIRED, SESSION_ENDED | Akhiri konteks lokal. Setelah refresh berhasil, 401 TOKEN_EXPIRED pada satu-satunya replay GET juga mengakhiri konteks lokal. |
| Request publik atau Authorization eksplisit dari caller | Error autentikasi | Teruskan error tanpa menerapkan kebijakan penghentian sesi aplikasi. |
| Pemulihan sesi tanpa Web Lock | REFRESH_LOCK_UNAVAILABLE | Jangan kirim refresh. Akhiri konteks lokal dan siapkan notice untuk login ulang sesuai kebijakan 8c-3. Timeout menunggu lock tetap REQUEST_TIMEOUT dan mempertahankan sesi. |
| Sign-out kelak tidak memperoleh Web Lock | Kebijakan L2 pada 8c-5f | Sign-out batal sebelum pengiriman dan sesi lokal dipertahankan. |
| Gangguan sementara, pembatalan, atau penolakan non-definitif | Network error, timeout, REQUEST_ABORTED, 403 biasa, 500/503, TOKEN_EXPIRED tanpa replay yang memenuhi syarat | Pertahankan konteks lokal. Error flight refresh yang definitif diproses satu kali di koordinator. |

### endSession dan notice

Store memakai satu update untuk mengosongkan user beserta role dan staffRoles, access token, waktu kedaluwarsa, dan challenge. endSession(reason, expectedGeneration) hanya menerima sesi authenticated pada generation yang sama dan reason dari allowlist. Store berpindah ke anonymous, menaikkan generation, dan menyimpan notice in-memory dengan field kind, reason, message dan generation. Pesan berasal dari kode aplikasi. consumeSessionNotice(expectedGeneration) mengembalikan dan menghapus notice hanya pada generation anonymous yang memilikinya. Pembentukan konteks baru menghapus notice lama.

Transport aplikasi melaporkan kegagalan hanya bila request membawa access token aplikasi yang masih aktif pada generation asal. Koordinator melaporkan kegagalan refresh satu kali untuk shared flight. Jalur base untuk POST refresh dan GET /me tetap memakai transport tanpa replay dan tanpa callback terminasi request. Flag endsSession dan restartLogin dari describeAuthError tetap sebagai petunjuk tampilan. Kebijakan yang mengubah store berasal dari sessionPolicy.

### Refresh hold dan R4

Hold hanya menyimpan metadata error yang diperlukan, terikat pada generation di memori modul. Outcome POST yang tidak pasti, respons refresh yang malformed, dan kegagalan POST 5xx menahan refresh otomatis berikutnya. 5xx diperlakukan secara konservatif karena frontend tidak dapat membedakan kegagalan service yang bisa menghapus cookie dari respons perantara. Selama R4 valid, flight berikutnya boleh mengulang GET /me sesuai Retry-After. VERIFICATION_DEFERRED mempertahankan slot. VERIFICATION_EXHAUSTED atau kegagalan verifikasi terminal membuang slot dan menahan POST untuk generation itu. Error awal diteruskan dengan kode dan metadata asal. Generation baru membersihkan slot dan hold. Tidak ada timer yang memulai refresh.

Tidak ada logout backend dari kebijakan kegagalan. R4 tetap hanya membuktikan identitas access token. Integrasi notice dengan UI pada 8c-5g dan kebijakan saat reload pada bootstrap masih menunggu batch masing-masing. Backend B-4 dan B-9 masih terbuka.


## Batch 8c-5d - APPROVED

Operasi WEB yang menyentuh refresh cookie memakai Web Lock eksklusif bernama bions:auth:refresh. appLock.runExclusive menunggu lock dan menjalankan fungsi core di dalam callback Web Locks. Browser melepas lock ketika Promise callback selesai, baik ketika berhasil maupun gagal. Koordinator mewajibkan lock runner. Test dapat menginjeksi adapter tanpa membuka jalur refresh tanpa lock pada aplikasi.

| Operasi | Pemilik lock | Critical section |
|---|---|---|
| POST /auth/login | Service aplikasi getAuthApi().login | Periksa generation, kirim dan normalisasi respons 200 atau 202, periksa generation lagi. |
| POST /auth/login/verify | Service aplikasi getAuthApi().verifyCode | Akuisisi terpisah dari login, periksa generation, kirim dan normalisasi TokenResponse, periksa generation lagi. WEB tetap memakai device key dari cookie. |
| POST /auth/refresh | Koordinator single-flight | Periksa generation, refresh core, GET /me dengan token baru, terima token terverifikasi. R4 memperoleh lock untuk verifikasi ulang tanpa POST tambahan. |
| POST /auth/logout | Internal raw API untuk 8c-5f | Primitive tersedia. Jalur sign-out nantinya memegang lock dari pemeriksaan ownership, penulisan marker, sampai logout. |
| GET /me dari aplikasi | Transport aplikasi | Pemulihan token hanya lewat koordinator jika layak. GET replay berlangsung setelah callback lock refresh selesai. |

createAuthApi adalah API core tanpa penguncian. Login dan verify yang digunakan aplikasi dibungkus di composition root dan memanggil base transport. HTTP transport aplikasi menolak POST langsung ke jalur cookie auth. getAuthApi mengekspos login, verifyCode, dan me. Login dan verify mengembalikan hasil kontrak tanpa menulis store. Integrasi UI kelak tetap perlu memvalidasi generation saat menerapkan hasil.

Web Locks bersifat non-reentrant. Kode di dalam critical section hanya memanggil core. Alur logout 8c-5f perlu memakai core untuk pemeriksaan ownership dan logout, karena koordinator refresh mengambil lock sendiri. Token Bearer dan R4 tidak membuktikan kepemilikan cookie. B-4 dan B-9 masih menjadi pekerjaan backend.

| Kegagalan | Perilaku |
|---|---|
| Web Locks tidak tersedia atau ditolak dengan SecurityError | Tidak ada request. Login dan verify mengembalikan AUTH_LOCK_UNAVAILABLE dan mempertahankan store. Recovery refresh tetap REFRESH_LOCK_UNAVAILABLE dan mengikuti kebijakan 8c-5c. |
| Waktu antre habis | REQUEST_TIMEOUT dengan outcomeUncertain false. Callback core tidak dimulai. |
| Caller membatalkan penantian | REQUEST_ABORTED dengan outcomeUncertain false. Callback memeriksa sinyal lagi saat grant. Caller yang berhenti menunggu refresh tidak membatalkan shared flight. |
| Request selesai gagal, timeout, atau abort setelah grant | Lock mengikuti penyelesaian Promise core. HTTP client tetap menentukan outcomeUncertain dari request yang sudah dikirim. Pembatalan di sisi klien tidak mengonfirmasi apakah server telah menyelesaikan mutasi atau browser menerapkan Set-Cookie. |

Pengujian lintas tab menggunakan MSW dan adapter simulasi. Pengujian browser nyata menunggu Batch 8g. Lock mengoordinasikan tab satu origin yang memakai primitive ini.


## Batch 8c-5e - APPROVED

Marker sign-out adalah satu record localStorage dengan key tetap bions:auth:signout-pending. Versi 1 hanya menyimpan field v bernilai 1 dan at berupa timestamp ISO-8601 UTC. writeSignOutMarker mengambil waktu aktual dari browser. Marker tidak menyimpan token, cookie, identifier, atau konteks sesi.

TTL adalah tujuh hari. Pada batas tepat tujuh hari marker diklasifikasikan stale. Field tambahan, versi asing, JSON tidak valid, tanggal tidak valid, serta timestamp yang lebih baru dari waktu browser diklasifikasikan malformed. Pembacaan mengklasifikasikan record tanpa menghapusnya. Marker stale dan malformed tetap menghalangi pemulihan otomatis sampai lifecycle yang berwenang menanganinya. allowsAutomaticRecovery hanya menyatakan apakah marker menghalangi pemulihan. Nilainya true ketika getItem mengonfirmasi bahwa key tidak ada, dan bootstrap tetap harus menjalankan pemeriksaan lainnya.

### Hasil akses storage

| Operasi | Hasil | Kontrak untuk pemanggil |
|---|---|---|
| readSignOutMarker | absent, valid, stale, malformed, unavailable | Hanya absent menghilangkan penghalang marker. Ketika storage tidak dapat dibaca, fail-closed dan pertahankan sesi lokal yang sedang aktif. |
| writeSignOutMarker | written atau unavailable | D-P mewajibkan written sebelum logout boleh dikirim. Jika write gagal, batalkan pengiriman dan pertahankan auth state. |
| removeSignOutMarker | removed atau unavailable | Jika remove gagal, anggap penghalang belum dibersihkan. Kegagalan ini tidak memicu retry logout. Marker yang tertinggal setelah login atau verify baru dapat mengharuskan login eksplisit setelah reload. |

Status unavailable menyertakan reason yang aman berupa STORAGE_UNAVAILABLE, SECURITY_ERROR, QUOTA_EXCEEDED, atau STORAGE_ERROR. Nilai mentah yang gagal diparse dan detail exception tidak diteruskan. localStorage adalah satu-satunya penyimpanan marker.

### Pemilik lock dan lifecycle berikutnya

Ketiga fungsi marker sinkron dan mengharuskan pemanggil sudah memegang shared Web Lock bions:auth:refresh. Wrapper tidak mengakuisisi lock. Ini memungkinkan Batch 8c-5f menjalankan akuisisi, verifikasi ownership, penulisan marker, dan pengiriman logout dalam satu critical section. Gagal memperoleh lock menjalankan L2, dengan pengiriman dibatalkan dan auth state dipertahankan. Bila logout sudah dikirim dan hasilnya tidak pasti, L3 mengakhiri sesi lokal dan mempertahankan marker.

D-L menetapkan marker sebagai penghalang pemulihan otomatis. Marker tidak memerintahkan logout, retry logout, refresh, atau pemulihan diam-diam. Batch 8d akan membaca dan menangani klasifikasi marker di bawah shared lock. Lifecycle yang berwenang dapat menghapus marker di dalam lock setelah logout definitif, login atau verify baru yang berhasil, atau keputusan penanganan marker lama.

D-O tetap mengharuskan bukti ownership sebelum pengiriman logout. R4 memverifikasi identitas access token dan tidak membuktikan ownership cookie. sessionEnd tidak dijamin unik dan tidak dipakai sebagai fingerprint. Backend B-4 dan B-9 masih terbuka. Batch ini menyediakan primitive dan pengujian dengan test double. Integrasi sign-out dan bootstrap menunggu batch masing-masing.


## Batch 8c-5f - APPROVED

Aplikasi memanggil getAuthApi().signOut untuk aksi eksplisit. Transport generik tetap memblokir POST logout. Pipeline memakai base auth API di dalam satu Web Lock bions:auth:refresh. Koordinator refresh dan slot R4 tidak ikut dalam pembuktian identitas.

```mermaid
flowchart TD
    A[Capture generation dan userId] --> B[Acquire shared Web Lock]
    B --> C[Cek konteks dan baca marker]
    C -->|Absent| D[Fresh POST refresh]
    D --> E[GET /me dengan token baru]
    E -->|User cocok| F[Tulis marker dan cek ulang konteks]
    F -->|Written| G[POST logout dengan token baru]
    G --> H[Klasifikasi hasil dan endSession pada generation asal]
    H --> I[Cleanup sesuai hasil dan release lock]
    C -->|Terhalang| J[Batalkan pengiriman]
    E -->|User berbeda| K[Akhiri sesi lokal tanpa logout]
```

Generation dan userId diperiksa saat masuk lock, sesudah refresh, sesudah verifikasi, dan tepat sebelum dispatch. Token fresh diberikan secara eksplisit ke /me dan logout tanpa memasangnya di store. Percobaan untuk generation yang sama berbagi satu flight dan menggunakan sinyal pemanggil pertama. Respons terlambat dari sesi A dapat melaporkan hasil operasi A, sementara store sesi B tetap dijaga oleh endSession.

### Hasil sign-out

| Kondisi | serverConfirmed | logoutStarted | Local session dan marker |
|---|---|---|---|
| Lock, marker, atau pemeriksaan ownership gagal sebelum dispatch | unknown | false | L2. Pertahankan sesi. Jika identitas terverifikasi berbeda, akhiri hanya konteks lokal generation asal dengan REFRESH_USER_MISMATCH. |
| Batal setelah marker ditulis atau HTTP client menolak sebelum mengirim | unknown | false | Pertahankan sesi. Coba hapus marker yang baru ditulis di dalam lock. |
| Logout 204 | true | true | Akhiri sesi lokal generation asal dan coba hapus marker. Cleanup gagal dilaporkan melalui markerCleanup. |
| Logout 401 SESSION_ENDED definitif | alreadyEnded | true | Akhiri sesi lokal. Pertahankan marker karena autentikasi terjadi sebelum controller dan status cookie belum pasti. |
| Transport telah menerima request dan hasil tidak dapat dikonfirmasi | unknown | true | L3. Akhiri sesi lokal generation asal dengan SIGN_OUT_UNCONFIRMED, pertahankan marker, dan laporkan warning. |

localCleared menyatakan apakah transisi lokal benar-benar terjadi. Error mengembalikan metadata aman. Kegagalan refresh preflight menghentikan sign-out tanpa menggunakan Bearer lama sebagai fallback. Hasil refresh yang tidak pasti dan 5xx meneruskan hold yang sama ke pemulihan otomatis untuk generation tersebut. Kegagalan verifikasi /me menghentikan pemeriksaan tanpa mencoba refresh atau logout lagi di dalam operasi. Marker valid, stale, malformed, atau storage unavailable memblokir sign-out sebelum preflight. D-P mengharuskan status written sebelum dispatch. D-L melarang marker memerintahkan logout atau retry. Pembacaan marker saat bootstrap menunggu 8d.

Login 200 dan verify berhasil membersihkan marker di bawah lock yang sama setelah cek generation. Login 202 membiarkan marker tetap ada. Kegagalan cleanup dikembalikan sebagai markerCleanup. Caller masih dapat memakai sesi baru pada runtime aktif, sementara reload dapat memerlukan login eksplisit. UI logout dan penanganan notice menunggu batch UI, termasuk 8c-5g.

Kecocokan userId adalah pemeriksaan konsistensi terbaik yang tersedia, tanpa bukti auth session ID atau kepemilikan cookie di luar tab yang mengikuti lock. Fresh refresh dapat merotasi atau menghapus cookie sebelum identitas diketahui. B-4 masih diperlukan agar backend dapat mencocokkan sesi Bearer dengan sesi cookie saat logout. B-9 masih diperlukan untuk penanganan cookie pada kegagalan refresh. Tes memakai MSW dan Web Lock simulasi.


## Batch 8c-5g - APPROVED

### Neutral screen dan dialog

D9 dan FE Guide ?9.4 diterapkan pada guard yang berada di luar CustomerLayout dan StaffLayout. Ketika policy telah mengakhiri sesi lokal, guard mengganti Outlet dengan StandaloneScreen. Layout dan halaman privat dilepas dari DOM. Layar netral hanya menyediakan banner simulasi dan dialog, tanpa request bisnis, login, logout, atau refresh otomatis.

Acuan visual adalah BIONS Prototype Visual Enhancement.html, section s34. Kartu di tengah memakai surface putih, shadow BIONS, tombol primer selebar kartu, judul "Sesi Anda berakhir", isi prototype, dan tombol "Masuk lagi". Prototype memakai copy yang berbeda dari contoh pada permintaan. Latar dashboard prototype diganti dengan latar netral tanpa konten privat. Catatan kembali ke halaman asal hanya tampil jika rutenya di-allowlist. REFRESH_TOKEN_REUSED dan REFRESH_LOCK_UNAVAILABLE memakai pesan aman yang lebih spesifik. Dialog memakai alertdialog dengan accessible name dan description. Fokus awal masuk ke tombol primer dan Tab tetap di dalam dialog. Escape dan backdrop tidak menutup pemberitahuan.

### Transisi guard dan notice

| State | Perilaku |
|---|---|
| checking | StandaloneScreen untuk pemeriksaan sesi. |
| temporarilyUnavailable | Pesan layanan belum dapat dihubungi. Tetap pada rute saat ini. |
| verificationRequired | Redirect ke placeholder /verify-device. |
| anonymous dengan notice sessionEnded pada generation saat ini | Layar netral dan dialog. |
| anonymous tanpa notice yang sesuai | Redirect login yang sudah berlaku. |
| authenticated | Aturan CUSTOMER, STAFF, status akun, dan staffRoles tetap berlaku. SYSTEM ditolak. |

Policy autentikasi tetap memutuskan penghentian sesi. Gangguan sementara dan refresh hold tidak membuat dialog selama sesi aktif. Public route tidak merender guard privat. Notice tidak dikonsumsi saat render. Pada aksi dialog, guard memeriksa bahwa notice masih sama lalu memakai consumeSessionNotice dengan generation yang diharapkan sebelum replace navigation. Store juga memeriksa generation yang melekat pada notice. Guard memiliki satu jalur replace navigation setelah notice dikonsumsi. Pembentukan sesi baru menghapus notice lama.

Customer dan staff memakai route /login yang sama sesuai keputusan Batch 8. loginPathFor hanya mengingat route internal yang di-allowlist dan menyaring query sensitif, nested next, dan fragment. Route privat yang tidak dikenal memakai /login polos. Halaman login dan verifikasi masih placeholder sampai Batch 8e.

Logout eksplisit menghasilkan jenis signedOut atau signOutUnconfirmed. Ini mencakup SESSION_ENDED yang dilaporkan oleh middleware saat aksi logout eksplisit. REFRESH_USER_MISMATCH tetap merupakan penghentian keamanan lokal dan dapat menampilkan dialog sesi berakhir. Perbedaan jenis notice tidak mengubah hasil signOut atau marker lifecycle. UI aksi logout dan penyampaian warning logout eksplisit menunggu 8f.

Bootstrap menunggu 8d. Browser E2E lintas tab menunggu 8g. Pengujian dialog memeriksa DOM, interaksi keyboard dan batas layout dari kelas responsif. Backend B-4 dan B-9 tetap terbuka.


## Batch 8d-1 - APPROVED

Batch 8c-5a sampai 8c-5g telah selesai dan disetujui untuk scope yang disepakati. Batch 8d-1 menambahkan entry point dan marker gate. Pemulihan sesi melalui refresh tetap menjadi pekerjaan 8d-2.

### Lifecycle dan kontrak hasil

Setelah validasi konfigurasi dan kesiapan worker mock bila digunakan, main.jsx memulai bootstrap sebelum render root tanpa menunggu hasilnya. Entry point berada di luar lifecycle React, sehingga StrictMode, re-render, atau perpindahan route tidak memulai bootstrap lagi. Guard tetap mengikuti `checking` saat lock belum diperoleh. Koordinator berbagi satu Promise per generation yang sedang diperiksa. Panggilan untuk generation baru menunggu flight lama selesai. Bootstrap melewatkan konteks yang sudah authenticated, verificationRequired, atau selesai diperiksa.

| Pemeriksaan | Hasil gate | Transisi lokal 8d-1 |
|---|---|---|
| Marker absent | recoveryPermitted | anonymous. Belum ada implementasi restore di batch ini. |
| Marker valid, stale, atau malformed | markerBlocked dengan markerStatus asli | anonymous. Marker dipertahankan dan pemulihan otomatis diblokir. |
| Storage unavailable | storageUnavailable dengan reason dari wrapper | temporarilyUnavailable. Tanpa session-ended notice. |
| Web Locks tidak tersedia atau ditolak | lockUnavailable dengan AUTH_LOCK_UNAVAILABLE. SecurityError menambahkan reason SECURITY_ERROR. | temporarilyUnavailable. Tanpa terminasi refresh. |
| Timeout saat antre | lockUnavailable dengan REQUEST_TIMEOUT | temporarilyUnavailable. |
| Status atau generation berubah saat antre maupun sesudah pemeriksaan | generationChanged | Tidak menerapkan hasil ke store. |

Status anonymous pada gate yang selesai hanya menyatakan bahwa aplikasi belum memiliki sesi lokal terverifikasi pada 8d-1. Guard memakai route login yang telah tersedia. Storage atau lock failure tetap memakai layar layanan sementara agar tidak disalahartikan sebagai akhir sesi definitif.

### Lock dan generation

Pembacaan marker dilakukan oleh wrapper read-only dari 8c-5e di dalam shared Web Lock bions:auth:refresh. Koordinator memeriksa status dan generation sebelum antre, saat lock diperoleh, dan setelah lock dilepas. Aksi completeBootstrap memvalidasi kembali generation asal dan status checking pada saat memperbarui store. Gate tidak memanggil refresh, logout, atau penghapusan marker dan tidak membuat session notice.

recoveryPermitted hanya melaporkan hasil pembacaan pada saat itu. Batch 8d-2 wajib membaca ulang marker di dalam critical section yang sama dengan request berbasis cookie. Perubahan marker antar-tab setelah lock 8d-1 dilepas membuat hasil sebelumnya tidak dapat dipakai sebagai izin. Gunakan API core di dalam lock agar tidak terjadi akuisisi bersarang.

Backend B-4 dan B-9 tetap terbuka. Batch ini tidak menyentuh cookie server maupun perubahan pada mekanisme keamanan sign-out.


## Batch 8d-2 - APPROVED

Startup tetap berasal dari main.jsx setelah konfigurasi dan mock worker bila digunakan. Satu Promise dibagi per generation. Ketika masuk shared Web Lock bions:auth:refresh, bootstrap memeriksa generation dan membaca ulang sign-out marker. Hanya marker absent yang dapat melanjutkan POST refresh. Pembacaan marker, POST refresh, GET /me, dan commit profil berlangsung di critical section yang sama. Private route tetap pada checking sampai hasil siap diterima. Hasil gate parsial 8d-1 tidak berlaku sebagai izin untuk flight baru.

Bootstrap memakai base transport dan kontrak refresh WEB dari 8c-5a. Respons refresh tidak memuat user. GET /me memakai Bearer token baru secara eksplisit dan timeout 10 detik, tanpa auto-refresh atau replay. Bootstrap belum memiliki identitas lokal. Profil terverifikasi berasal dari /me, termasuk userId, role, staffRoles dan expiry menurut normalisasi Batch 8a. Protected guard tetap memisahkan CUSTOMER dan STAFF, menolak SYSTEM, serta mengabaikan staff grant kedaluwarsa.

### Hasil bootstrap

| Kondisi | Hasil | State |
|---|---|---|
| Refresh berhasil, profil /me valid, generation cocok | restored | authenticated. Profil, token, dan waktu akhir diterima secara atomik. |
| Cookie tidak ada, 401 definitif, atau batas mutlak sesi terlampaui | noSession | anonymous dan redirect login melalui allowlist lama. |
| Marker valid, stale, atau malformed | markerBlocked | anonymous. Marker dipertahankan dan POST tidak dikirim. |
| Storage gagal, lock ditolak/tidak tersedia, atau antrean lock timeout | storageUnavailable atau lockUnavailable | temporarilyUnavailable. Tidak ada POST. |
| Refresh 5xx, network error, timeout, respons malformed, atau outcome uncertain | sessionUnavailable | temporarilyUnavailable. Kode error dan outcome uncertainty tersedia. Tidak ada retry POST. |
| /me gagal sementara, verifikasi tertunda, token pending habis, atau batas verifikasi tercapai | sessionUnavailable | temporarilyUnavailable. Tidak ada retry POST. |
| Generation atau konteks berubah | generationChanged | Hasil lama tidak diterapkan. |

Bootstrap tidak membuat session-ended notice. Kegagalan yang bukan bukti akhir sesi, termasuk profil yang tidak sesuai kontrak, tetap gagal tertutup. Tidak ada logout atau penghapusan marker otomatis.

### R4 dan generation

Bootstrap memakai instance verifier R4 terpisah dari refresh sesi aktif supaya pending token, hold, dan pemeriksaan pemilik sesi tidak tercampur. Logika TTL, Retry-After dan maksimal tiga verifikasi tetap dipakai bersama. temporarilyUnavailable mempertahankan generation bootstrap tanpa memasukkan token atau user ke store, sehingga retryBootstrapVerification dapat dipanggil secara eksplisit untuk token pending pada generation yang sama. Setiap percobaan kembali mengambil shared lock dan membaca marker. Retry ini hanya mengizinkan GET /me. Jika token habis, slot kosong, atau hold aktif, retry tidak dapat berubah menjadi POST refresh. Tidak ada caller UI, timer, atau polling yang menjadwalkan retry. Perubahan generation membersihkan slot.

UserId dari /me menegaskan identitas access token, tanpa membuktikan kepemilikan cookie lintas auth session ID. Pending token dan hold hanya berada di memori runtime. Login dan verifikasi final menunggu 8e, UI logout menunggu 8f, dan browser E2E lintas tab menunggu 8g. Backend B-4 dan B-9 masih terbuka, termasuk risiko perubahan atau penghapusan cookie saat refresh gagal.


## Batch 8e-1 - APPROVED

Tampilan halaman Masuk dan perilaku form lokal. Halaman **belum** terhubung ke layanan autentikasi: tidak ada login, tidak ada perubahan store, tidak ada request. Integrasi menunggu 8e-3.

**Keputusan yang disetujui bersama 8e-1:**
- **D-8e-1-A:** label kolom adalah "Nama pengguna" (bukan "Email"), sesuai keputusan D1 dan kontrak `authApi.login`.
- **D-8e-1-B:** "Hubungi Bantuan" tidak interaktif (teks biasa) sampai ada route bantuan publik.

### Sumber visual
`Figcraft\BIONS Prototype Visual Enhancement.html` (44 MB, read only, tidak diubah). Berkas ini berupa 75 gambar layar dengan hotspot, bukan DOM. Layar Masuk yang dipakai: s1 (normal), s2 (memeriksa), s3 (kredensial salah), s4 (terlalu banyak percobaan). Hanya versi desktop 1440 yang ada, jadi tata letak mobile adalah adaptasi (lihat perbedaan).

### Pemetaan prototype ke React
| Prototype | Implementasi |
|---|---|
| Header, strip lime, footer | `PublicLayout` yang sudah ada (tidak diubah) |
| Panel hero (judul, 3 kartu, ilustrasi) | `public/assets/illustrations/masuk-panel.webp`, salinan WebP 1200 px dari `ilustrasi-figcraft/masuk-panel.png` (PNG asli tidak diubah). Teks ada di dalam gambar; `alt` memuat seluruh teksnya. Tampil mulai `lg`. |
| Kartu Masuk (lebar 478, radius besar, ikon candlestick) | `src/features/auth/LoginPage.jsx`; ikon `candlestick-kecil.webp` di atas `bg-pillar-invest` |
| Label dan kotak input, "Tampilkan" | `FormField` + `TextInput` (`endAdornment`) |
| Tombol Masuk / "Memeriksa..." | `Button` (`loading`, `loadingLabel`, `disabled`) |
| Banner galat merah, banner batas percobaan kuning | `Notice` lokal dengan token `loss-soft` dan `warning-soft` |
| Kotak sandi bertepi merah saat kredensial salah | `TextInput invalid` hanya pada sandi |
| Teks galat | `describeAuthError` (`authErrors.js`); teks server tidak pernah ditampilkan |

### Perilaku
- Validasi wajib isi (`Nama pengguna wajib diisi.`, `Sandi wajib diisi.`); fokus ke kolom pertama yang kosong; pesan hilang saat kolom diedit.
- Tombol tampil/sembunyikan sandi dengan `aria-pressed`.
- Loading: tombol sibuk, pengiriman kedua diabaikan (guard `useRef`), `aria-live` pada teks status, `AbortController` dibatalkan saat halaman dilepas.
- Kontrak ke 8e-3: prop `onSubmit({ username, password, signal })` yang menolak dengan `AppError`. Tanpa `onSubmit` (keadaan 8e-1), form valid hanya menampilkan pemberitahuan "Layanan masuk sedang disiapkan", mengosongkan sandi, dan tidak membuat sesi atau request.
- Batas percobaan (429): peringatan dengan jam coba lagi (WIB) dari `Retry-After`, tombol nonaktif. Tanpa timer: pemblokiran dilepas oleh pengeditan pertama setelah waktunya lewat.
- Tidak ada `localStorage`, `sessionStorage`, timer, atau polling.

### Perbedaan dari prototype (perlu persetujuan)
1. **Label "Nama pengguna", bukan "Email".** Keputusan D1 (login memakai `username`) dan kontrak `authApi.login` bertentangan dengan teks prototype. Subjudul dan pesan galat mengikuti ("Nama pengguna atau sandi tidak cocok.").
2. **Tidak ada sakelar ID/EN.** Aplikasi hanya berbahasa Indonesia (architecture test Batch 7).
3. **"Hubungi Bantuan" bukan tautan.** Satu-satunya tujuan, `/app/support`, adalah area privat sehingga pengguna anonim akan terlempar kembali ke login. Menunggu rute bantuan publik.
4. **Label "(wajib)"** muncul karena `FormField required` (pola komponen yang ada); prototype tidak menampilkannya.
5. **Radius kartu 40 px** diukur dari prototype; belum ada token radius untuk nilai itu.
6. **Mobile/tablet:** hero disembunyikan di bawah `lg` karena teksnya berada di dalam gambar dan menjadi tidak terbaca; kartu Masuk tampil sendiri. Prototype tidak memiliki layar Masuk mobile.
7. Balasan s2 menampilkan tombol "Memeriksa..." tanpa spinner; `Button` menambahkan spinner dekoratif.

### Ditunda
- 8e-3: memanggil `getAuthApi().login`, menulis store (`setSession`/`requireVerification`), `/me` setelah login untuk `staffRoles`, redirect `?next=`, pengalihan pengguna yang sudah `authenticated` dari `/login`.
- `VerifyDevicePage` (kode 6 digit): dikerjakan di 8e-2 (tampilan) dan 8e-3 (integrasi).
- Teks di dalam gambar hero tidak dapat dilokalisasi atau diubah tanpa ekspor ulang; disarankan memisahkan lapisan teks bila FigCraft menyediakannya.

### Pengujian
`LoginPage.test.jsx` dan `LoginPage.architecture.test.js` (lingkup: tanpa service/store/fetch/storage/timer, tanpa OTP, tanpa bypass). Dua penjaga lama diperbarui secara sempit: `architecture.test.js` dan `authArchitecture.test.js` kini mengizinkan hanya berkas login 8e-1; halaman verifikasi tetap dicadangkan.

### Risiko backend yang masih terbuka
B-4 dan B-9 tidak tersentuh batch ini.

## Batch 8e-2 - APPROVED

Tampilan halaman Verifikasi Perangkat (`/verify-device`) dan perilaku form lokal. Halaman **belum** terhubung ke layanan autentikasi: tidak ada pemanggilan `verifyCode`, tidak ada perubahan store, tidak ada `/me`, tidak ada request. Integrasi menunggu 8e-3. Batch 8e secara keseluruhan **belum** APPROVED.

### Sumber visual
`Figcraft\BIONS Prototype Visual Enhancement.html` (read only, tidak diubah). Layar yang dipakai, diverifikasi dari gambar aktual (bukan dari nama):
- **s5**: kode terisi sebagian (4, 8, 2), fokus di kotak ke-4, tombol Verifikasi tampak redup. Keadaan dasar.
- **s6**: tata letak sama, empat digit terisi, tombol penuh (aktif/hover). Hanya variasi keadaan tombol dan isi kode, bukan layar baru.
- **s7**: banner galat merah di atas kolom kode, kotak kosong, fokus di kotak pertama, "Kode lama tidak berlaku lagi. Kirim kode baru". Keadaan galat.
Tidak ada layar loading, mobile, "challenge hilang", atau kedaluwarsa terpisah di prototype; keadaan itu adalah adaptasi.

### Kontrak yang dipakai (read only)
OpenAPI `CodeRequired` dan `POST /auth/login/verify`: `challengeId` 43 karakter URL-safe, `code` tepat **6 digit angka** (`authApi.verifyCode`), `purpose` `NEW_DEVICE_SIGN_IN` atau `STAFF_SIGN_IN`, `sentTo` alamat tersamar, `expiresAt`, `attemptsLeft` (bilangan bulat 0-20; mock 5). Kode galat: `CODE_INVALID` (dengan `details.attemptsLeft`), `TOO_MANY_ATTEMPTS`, `CODE_EXPIRED`, `CODE_CHALLENGE_ENDED`, `CODE_CHALLENGE_INVALID`, `CODE_NOT_SENT`. `deviceKey` tidak dikirim dari browser (cookie). Teks galat dari `describeAuthError`; pesan server tidak pernah ditampilkan.

### Pemetaan prototype ke React
| Prototype | Implementasi |
|---|---|
| Header, strip lime, footer | `PublicLayout`; pada `/verify-device` header menampilkan "Bukan akun Anda?" dan tombol "Ganti akun" (tautan ke `/login`) sebagai ganti "Belum punya akun? Daftar" |
| Kartu (lebar 478, radius 40) | `src/features/auth/VerifyDevicePage.jsx`; route lewat `src/app/pages/VerifyDeviceRoute.jsx` |
| Judul "Masukkan kode dari email" | `<h1>`; penjelasan memakai `sentTo` dari challenge |
| Enam kotak kode | Enam `<input>` dalam `role="group"` berlabel "Kode verifikasi"; tiap kotak berlabel "Digit n dari 6" |
| Tombol Verifikasi | `Button` (`loading`, `loadingLabel`) |
| Banner galat merah | `Notice` lokal (token `loss-soft`); kotak kode bertepi merah |
| "Jangan bagikan kode ini..." | teks petunjuk di bawah kotak |
| Blok "Tidak bisa membuka email ini?" | teks biasa; "Hubungi Bantuan" noninteraktif (D-8e-1-B) |

### Perilaku
- **Kotak kode:** satu digit mengganti isi kotak dan fokus pindah ke kotak berikutnya; non-digit diabaikan; isi kotak dipilih saat fokus; **paste** kode lengkap mengisi semua kotak dari kotak pertama (spasi dan tanda baca diabaikan); autofill `one-time-code` di kotak pertama menyebar ke semua kotak; **Backspace** pada kotak kosong menghapus kotak sebelumnya dan mundur; panah kiri/kanan berpindah; Enter mengirim.
- **Validasi:** kosong ("Kode verifikasi wajib diisi."), kurang dari 6 digit ("Kode verifikasi terdiri dari 6 digit angka."). Fokus ke kotak yang perlu diisi; digit yang sudah diketik tidak dihapus. Pesan hilang saat kode diedit.
- **Pengiriman:** prop `onSubmit({ challengeId, code, signal })` menolak dengan `AppError`. Pengiriman ganda diblokir (`useRef`), kotak menjadi `readOnly` selama pemeriksaan, `AbortController` dibatalkan saat halaman dilepas.
- **Kode salah** (`CODE_INVALID`): banner galat, sisa percobaan dari `details.attemptsLeft` (atau hitungan sebelumnya bila tidak ada), kode **tetap** terisi agar satu digit bisa diperbaiki, fokus ke kotak terakhir. Galat jaringan juga mempertahankan kode.
- **Akhir langkah:** `TOO_MANY_ATTEMPTS`, `CODE_EXPIRED`, `CODE_CHALLENGE_ENDED`, `CODE_CHALLENGE_INVALID`, `CODE_NOT_SENT` (`restartLogin`) mengganti form dengan layar "Verifikasi tidak dapat dilanjutkan" dan tombol "Kembali ke halaman masuk".
- **Challenge:** dibaca (hanya baca) dari store selama status `verificationRequired`; prop `challenge` menimpa (untuk tes). Tanpa challenge: "Verifikasi tidak dapat dilanjutkan. Silakan masuk kembali untuk mendapatkan kode verifikasi baru." dan tautan ke `/login`; pengguna **tidak** dianggap masuk. Challenge yang `expiresAt`-nya sudah lewat saat pengiriman tidak dikirim: layar yang sama dengan teks kedaluwarsa. Jam dibaca hanya di event handler (tanpa timer).
- **Tanpa `onSubmit`** (keadaan 8e-2): kode 6 digit hanya menampilkan "Layanan verifikasi sedang disiapkan...", mengosongkan kotak, tanpa request dan tanpa sesi.
- Challenge tidak dipersistensi (sesuai keputusan Batch 8): muat ulang browser menghilangkan challenge, sehingga layar "tidak dapat dilanjutkan" tampil. Tidak ada resend. Kode tidak ditulis ke storage, URL, atau console.

### Batas arsitektur
Hanya `src/app` boleh memakai router (guard Batch 7). Halaman menerima komponen tautan lewat prop `LoginLink` (default `<a>`); `VerifyDeviceRoute` meneruskan `<Link>`. Halaman mengimpor `useAuthStore` hanya untuk **membaca** challenge; test arsitektur melarang penulisan store, `getAuthApi`, transport, mock, storage, timer, `console`, resend, dan sign-out.

### Perbedaan dari prototype (perlu persetujuan)
1. **Tanpa "Kirim ulang dalam 45 detik" / "Kirim kode baru".** Resend di luar scope; diganti "Belum menerima kode? Masuk lagi untuk meminta kode baru."
2. **Teks perangkat** "(Chrome di Windows)" tidak ada: kontrak tidak membawa nama perangkat. Untuk `STAFF_SIGN_IN` teksnya adalah adaptasi ("Akun staf memerlukan kode dari email setiap kali masuk.").
3. **Tombol Verifikasi selalu aktif** (kecuali sedang memeriksa). Prototype meredupkannya saat kode belum lengkap; di sini kode yang kurang dijelaskan lewat pesan validasi agar pengguna tahu sebabnya.
4. **Pesan galat** mengikuti `authErrors.js` yang membedakan kode salah, kedaluwarsa, dan terlalu banyak percobaan; prototype memakai satu kalimat gabungan ("Kode tidak cocok atau sudah kedaluwarsa...").
5. **Sisa percobaan** ("Sisa percobaan: n.") ditambahkan; prototype tidak menampilkannya, tetapi kontrak menyediakan `attemptsLeft`.
6. **Tidak ada sakelar ID/EN**, "(wajib)" pada label, ikon tanpa: sama dengan 8e-1.
7. **Ukuran kotak:** 56 px di desktop (prototype sekitar 59 px); di 375 px kotak 44 px (padding kartu dikurangi); di bawah sekitar 360 px menyempit di bawah 44 px.
8. **Tidak ada ilustrasi** di layar ini (prototype juga tidak memilikinya), sehingga tidak ada aset baru.

### Ketergantungan Batch 8e-3
- `onSubmit` untuk `VerifyDevicePage` yang memanggil `getAuthApi().verifyCode({ challengeId, code, signal })`, lalu `setSession` / `/me` untuk `staffRoles`, `updateAttemptsLeft(attemptsLeft, generation)` pada kode salah, dan redirect akhir.
- Pengisian challenge ke store dari login (`requireVerification`) oleh `LoginPage`, dan penghapusan challenge saat "Ganti akun".
- Tinjau apakah `/verify-device` perlu dialihkan bagi pengguna `authenticated`.

### Pengujian
`VerifyDevicePage.test.jsx` (tampilan, route, entri kode, validasi, pengiriman, galat, kedaluwarsa, privasi, urutan Tab) dan `VerifyDevicePage.architecture.test.js`. Test lama diperbarui: `routes.test.jsx` dan `guardMatrix.test.jsx` (judul baru), `authArchitecture.test.js` (berkas 8e-2 diizinkan).

### Risiko backend yang masih terbuka
B-4 dan B-9 tidak tersentuh batch ini.

## Batch 8e-3 - APPROVED

Integrasi UI 8e-1 dan 8e-2 dengan service autentikasi, store Zustand, dan React Router: **Login (200/202) -> kode perangkat bila diminta -> verifikasi identitas (`GET /me`) -> authenticated -> redirect sesuai role**. Batch 8e secara keseluruhan dan Batch 8 **belum** APPROVED; logout UI (8f) dan verifikasi browser (8g) belum dikerjakan.

### Alur
1. `LoginPage` memanggil `onSubmit` dari `LoginRoute` -> `submitCredentials` (`features/auth/authActions.js`, satu-satunya pintu UI ke service) -> `getSignInFlow().signIn`.
2. `signIn` menunggu pemeriksaan sesi awal selesai (status bukan `checking`, tanpa timer: berlangganan store), menangkap `generation`, lalu dalam **satu critical section** lock `bions:auth:refresh`: `POST /auth/login` -> (a) **202**: `acceptChallenge(challenge, generation)` -> status `verificationRequired`, navigasi `replace` ke `/verify-device` (membawa `?next=` yang valid); (b) **200**: `GET /me` dengan `Authorization: Bearer <token baru>` -> cek `userId` cocok dan profil punya area di aplikasi web -> `acceptSignedInSession` -> hapus marker sign-out.
3. `VerifyDevicePage` -> `submitCode` -> `verifyDevice({challengeId, code})`: hanya dikirim untuk challenge yang dipegang store; lalu langkah yang sama (`/me`, commit).
4. Setelah store `authenticated`, `SignedInRedirect` (membungkus `/login` dan `/verify-device`) mengarahkan ke `signedInDestination(user, search)`.

### Mengapa bukan `getAuthApi().login/verifyCode`
Keduanya mengambil lock sendiri dan melepasnya sebelum identitas diperiksa dan sebelum commit ke store. Lock tidak boleh bersarang, jadi `/me` dan commit tidak bisa dipindahkan ke dalamnya tanpa mengubah semantik yang sudah disetujui. Maka `getSignInFlow()` (`services/signInFlow.js`, disusun di `authServices.js`) memakai API mentah yang sama (`createAuthApi(getBaseTransport())`) di bawah lock yang sama dan menjalankan seluruh langkah dalam satu critical section. `getAuthApi()` tidak diubah (sebuah test arsitektur menjaga baris `login`/`verifyCode`).

### Verifikasi identitas pasca-login (`GET /me`)
- Memakai token yang baru diterbitkan (header eksplisit), **base transport** (tanpa refresh/replay), timeout 10 detik, normalizer profil yang ada (`staffRoles` wajib).
- Sesi dipasang hanya bila `userId` profil = `userId` jawaban login/verify dan `canOpenWebApp(profile)` (CUSTOMER aktif, atau STAFF aktif dengan minimal satu role aktif). SYSTEM, akun tidak ACTIVE, STAFF tanpa role aktif atau role kedaluwarsa ditolak dengan `ACCOUNT_NOT_ALLOWED` ("Akun ini tidak dapat membuka aplikasi web BIONS.") dan **tidak dipasang**.
- `/me` gagal (jaringan, timeout, 5xx, 4xx, jawaban tidak terbaca, `userId` beda): tidak ada profil buatan, tidak ada login ulang, tidak ada refresh; pesan aman dari `describeAuthError`. Pada jalur kode, challenge yang kodenya sudah terpakai dibuang (status `anonymous`) karena tidak bisa dijawab ulang.

### Aksi store baru (semua generation-safe, mengembalikan boolean)
`acceptChallenge(challenge, generation)`, `acceptSignedInSession(session, generation)` (dari `anonymous`, `verificationRequired`, `temporarilyUnavailable`; ditolak untuk `checking`/`authenticated`/generation lain/profil tanpa `staffRoles`), `cancelVerification()` (hanya saat `verificationRequired`). `requireVerification`, `setSession`, dan `updateAttemptsLeft` yang lama tidak diubah. Jembatan store ada di `services/signInSetup.js`, sehingga `authRefreshSetup.js` tidak tersentuh.

### Challenge dan "Ganti akun"
Challenge hanya di memori. "Ganti akun", "Masuk lagi", dan "Kembali ke halaman masuk" memanggil `leaveVerification()` sebelum navigasi: challenge dibuang, generation naik, jawaban `verify` yang masih di jalan ditolak (tidak ada `/me`, tidak ada sesi). Tidak ada request ke backend dan tidak ada logout. Navigasi tanpa tautan (tombol Back) tidak membuang challenge, yang kedaluwarsa sendiri. Muat ulang `/verify-device` menghilangkan challenge: layar aman dari 8e-2.

### Redirect
Memakai `readRedirectParam`/`safeRedirectTarget` dan `canAccess` yang ada; tidak ada mekanisme kedua. Tujuan = `?next=` hanya bila berada di area role pengguna (`/app...` untuk CUSTOMER, `/staff...` untuk STAFF), selain itu `/app` atau `/staff`. Pengguna tanpa area (SYSTEM dll.) tidak dialihkan (tanpa loop). `checking` dan `temporarilyUnavailable` tidak dianggap anonymous maupun authenticated.

### Penanganan galat
Login: kredensial salah, 429 (jam coba lagi), perangkat dihapus, tanpa email, jaringan (hasil tidak pasti: saran muat ulang), `/me` gagal. Kode: `CODE_INVALID` (sisa percobaan dari server, disimpan ke store), `TOO_MANY_ATTEMPTS`, `CODE_EXPIRED`, `CODE_CHALLENGE_ENDED/INVALID`, `CODE_NOT_SENT`, jaringan, timeout, abort (tidak menampilkan apa pun), generation mismatch (diabaikan).

### Perbaikan responsif
Kotak OTP: di bawah 360 px berubah menjadi grid 3x2 (kotak ~74 px); mulai 360 px enam kotak sebaris dengan jarak 4 px (sekitar 46 px; 43 px bila ada scrollbar klasik 15 px); dari `sm` jarak 12 px. Tidak ada overflow horizontal di 320, 360, dan 375 px.

### Keterbatasan dan risiko
- Sesi server tetap terbentuk bila UI membuangnya (Ganti akun saat verifikasi berjalan, `/me` gagal, role tidak sah, halaman ditutup). Cookie refresh yang tersisa dapat dipulihkan bootstrap saat muat ulang. Ini terkait B-4/B-9 (belum ada pencabutan sesi sisi klien tanpa token).
- Challenge yang dibuat di tab lain tidak terlihat (memori per tab).
- `RequireSession` mengarahkan ke `/verify-device` tanpa `?next=`; target asal tidak dipertahankan pada jalur itu.

### Dependensi Batch 8f dan 8g
- 8f: UI logout memakai `getAuthApi().signOut` (sudah ada); halaman Masuk setelah keluar dan dialog sesi berakhir sudah memakai `LoginRoute`.
- 8g: verifikasi browser sungguhan: Web Locks lintas tab saat login/verifikasi, perilaku cookie WEB, urutan login -> `/me`, pemulihan setelah muat ulang, dan keadaan cookie yang tersisa (B-4/B-9).

### Pengujian
`signInFlow.test.js` (flow dengan dependensi tiruan: urutan lock, generation, race), `authFlow.integration.test.jsx` (UI nyata + store nyata + mock API + Web Locks tiruan), tambahan di `useAuthStore.test.js`, `routePolicy.test.js`, `authContract.test.js`, `authErrors.test.js`, dan guard arsitektur baru. Dua guard lama diperbarui secara sempit: hanya `features/auth/authActions.js` boleh mengimpor `authServices.js`, dan daftar impor `authServices.js` bertambah (`signInFlow`, `signInSetup`, `authContract`).

### Risiko backend yang masih terbuka
B-4 dan B-9 tidak tersentuh batch ini.

## Batch 8f-1 - APPROVED

Tombol **Keluar** di UI customer dan staff, terhubung ke `getAuthApi().signOut()` (Batch 8c-5f). UI tidak mengimplementasikan ulang lifecycle: lock, refresh dan `/me` segar, marker, satu request logout, dan terminasi lokal dimiliki service. Batch 8 secara keseluruhan **belum** APPROVED.

### Pemetaan FigCraft
| Prototype | Implementasi |
|---|---|
| **s15** Beranda, menu akun terbuka: item "Keluar" (ikon logout) setelah pemisah, di bawah Profil, Dana virtual, Dokumen, Bantuan; tautannya langsung ke s33, **tanpa dialog konfirmasi** | `AccountMenu.jsx`: tombol "Keluar" sebagai item terakhir setelah garis pemisah. Tidak ada dialog konfirmasi baru (prototype tidak memilikinya) |
| **s33** Masuk, sesudah keluar: kotak teal-soft di atas kolom: "Anda sudah keluar." / "Order yang sudah dikirim tetap berjalan. Statusnya bisa dicek saat Anda masuk lagi." | `LoginPage` (prop `notice`), diisi `LoginRoute` dari notice store |
| **s34** Sesi berakhir (dialog) | Hanya pembeda: dialog ini tetap milik guard untuk sesi yang berakhir; keluar atas permintaan pengguna tidak pernah menampilkannya |
| Staff: prototype tidak memiliki layar logout staff; sidebar sudah punya "Keluar" (dinonaktifkan sejak Batch 7) | `StaffLayout.jsx`: tombol yang sama diaktifkan, tanpa "(segera tersedia)" |

### Pembagian tanggung jawab
- **Service** (`signOutService.js`): seluruh lifecycle dan hasil `{ serverConfirmed, localCleared, logoutStarted, markerCleanup?, warning?, error? }`. Tidak diubah.
- **UI**: `useExit` (state tombol), `exitFeedback.describeExit` (pembaca hasil, fungsi murni), `authActions.performExit` (satu-satunya pintu: `getAuthApi().signOut`). Tidak mengubah store, tidak menavigasi, tidak memanggil API mentah.
- **Guard** (`RequireSession`): pemilik navigasi. Setelah sesi lokal berakhir store menjadi `anonymous`, layout privat di-unmount, dan guard mengarahkan ke `/login` (dengan `?next=` yang di-allowlist, perilaku 8c-5g yang sudah disetujui). Tidak ada pemilik navigasi kedua.
- **Notice**: `signedOut` dan `signOutUnconfirmed` bukan `sessionEnded`, jadi guard tidak menampilkan dialog. Kotak notice di `/login` dibaca dari store (selama generation sama) dan tetap tampil sampai sesi baru dipasang.

### Matriks hasil logout
| Hasil service | Arti | UI |
|---|---|---|
| `serverConfirmed: true`, `localCleared: true` | Keluar terkonfirmasi | Guard menuju `/login`; notice "Anda sudah keluar." + catatan order |
| `serverConfirmed: 'alreadyEnded'`, `localCleared: true` | Server: sesi sudah berakhir | Menuju `/login`; notice "Sesi Anda berakhir. Masuk lagi untuk melanjutkan." (tanpa dialog, tanpa catatan order, tanpa klaim cookie terhapus); marker dipertahankan service; tidak ada logout kedua |
| `serverConfirmed: 'unknown'`, `logoutStarted: true`, `localCleared: true` | Hasil server tidak pasti (5xx, jaringan, timeout setelah dispatch) | Menuju `/login`; notice peringatan "...Server belum mengonfirmasi bahwa sesi telah berakhir."; tanpa retry otomatis, tanpa bootstrap, marker dipertahankan |
| `logoutStarted: false`, `localCleared: false` | Gagal/batal sebelum dispatch (marker diblokir/tidak terbaca/tidak bisa ditulis, lock tidak tersedia atau timeout, refresh atau `/me` gagal) | Tetap di halaman, tetap masuk; pesan "Keluar belum ... Anda masih masuk." sesuai penyebab; tanpa fallback lokal, tanpa kirim ulang otomatis; tombol bisa ditekan lagi (keluar baru, bukan retry tersembunyi) |
| `logoutStarted: false`, `localCleared: true` (`REFRESH_USER_MISMATCH`) | Cookie milik pengguna lain; tidak ada yang dikirim | Sesi lokal berakhir sebagai masalah sesi: dialog sesi berakhir yang sudah disetujui (perilaku 8c-5g) |
| `localCleared: false` karena generation berganti (`logoutStarted: true`, atau `REQUEST_ABORTED` sebelum dispatch) | Jawaban lama untuk sesi lama | Tidak ada pesan, tidak ada navigasi, sesi baru tidak disentuh |

### Umpan balik galat
Pesan hanya berbasis hasil service (bukan status HTTP), tanpa token, cookie, stack, pesan server, atau request id. Setiap pesan "belum dijalankan" menyatakan bahwa pengguna **masih masuk**.

### Antarmuka
Customer: item terakhir menu akun; menu tetap terbuka selama proses dan pesan galat tampil di dalam menu. Staff: tombol di footer sidebar, pesan tepat di bawahnya. Keduanya: `aria-busy` dan `aria-disabled` saat berjalan (fokus tidak hilang), teks "Sedang keluar…", target sentuh 44 px, bisa dengan Enter dan Space. Penekanan kedua diabaikan di UI dan satu flight per sesi dijaga service. Tidak ada `AbortSignal`: berpindah halaman tidak membatalkan keluar yang diminta pengguna.

### Dependensi
- **8f-2**: pengerasan UI sesi berakhir dan notice (mis. kapan notice keluar dibersihkan; saat ini tetap tampil di `/login` sampai sesi baru dipasang), kemungkinan pesan khusus untuk `sessionEnded` saat mismatch identitas.
- **8g**: verifikasi browser sungguhan: Web Locks lintas tab saat keluar, perilaku cookie WEB nyata (smoke test di sini memakai MSW, bukan cookie browser nyata), dan pemulihan setelah muat ulang dengan marker tertinggal.

### Risiko dari 8e-3 dan backend yang masih terbuka
Sesi server dapat tertinggal ketika UI membuang hasilnya (Ganti akun saat verifikasi berjalan, `/me` gagal, role tidak sah). Keluar yang tidak terkonfirmasi mempertahankan marker, tetapi cookie refresh di server tidak dicabut dari sisi klien. Backend B-4 dan B-9 tetap terbuka dan tidak disentuh.

### Pengujian
`exitFeedback.test.js` (matriks hasil), `exitUi.test.jsx` (layar dengan service tiruan: busy, duplikat, keyboard, setiap bentuk hasil, kedua layout), `exit.integration.test.jsx` (tumpukan nyata: store, guard, router, service sign-out, MSW, Web Locks tiruan: 204, SESSION_ENDED, 500, 503, jaringan, refresh/`/me` gagal, marker tidak terbaca/terblokir/tidak bisa ditulis, lock tidak tersedia, mismatch identitas, generation berganti, penekanan ganda, tanpa retry), guard arsitektur baru, dan tambahan di `LoginPage.test.jsx` dan `layouts.test.jsx` (dua assertion placeholder lama "belum ada sign-out" diganti, bukan dilemahkan).

## Batch 8f-2 - APPROVED

Penyempurnaan lifecycle notice keluar. Protokol sign-out, `endSession`, generation guard, dan konsumsi tunggal dialog sesi berakhir tidak berubah.

**Lifecycle notice (sebelum -> sesudah)**
- Sebelum: notice keluar tampil di `/login` pada setiap kunjungan selama sesi baru belum dipasang.
- Sesudah: `useExitNotice` (`src/app/pages`) menampilkan notice **sekali per peristiwa**. Notice yang baru saat layar dirender ditahan selama kunjungan itu (tetap terbaca saat mengetik, gagal login, atau kembali dari layar kode), lalu ditandai sudah tampil (`WeakSet` di memori, bukan persistensi, tanpa timer). Kunjungan berikutnya tidak menampilkannya lagi. Sesi baru menghapusnya lewat store; notice generation lama tidak tampil; keluar berikutnya adalah peristiwa baru dengan notice baru. Layar tidak menulis atau mengonsumsi store; hanya guard yang memanggil `consumeSessionNotice`.

**Klasifikasi notice** (`describeExitNotice`, murni, di `exitFeedback.js`, berdasarkan `kind`)
| kind | /login |
|---|---|
| `signedOut` + SIGNED_OUT | "Anda sudah keluar." + catatan order; tanpa klaim lintas perangkat |
| `signedOut` + SESSION_ENDED | kata-kata server saja, tanpa catatan order, tanpa klaim cookie |
| `signOutUnconfirmed` | peringatan (server belum mengonfirmasi) |
| `sessionEnded` | bukan urusan layar ini; dialog guard |
| kind lain / tidak valid | tidak ditampilkan |

**Matriks umpan balik hasil**: tidak berubah dari 8f-1 (lihat bagian itu); generation lama tidak menghasilkan umpan balik.

**Kepemilikan navigasi**: guard tetap satu-satunya pemilik redirect; `useExit`, layout, dan `useExitNotice` tidak memanggil `navigate`. `next` tetap dari `loginPathFor`.

**Aksesibilitas**: pesan staf putih tebal di atas `teal-deep` (9,95:1 menurut token); tombol tetap bisa difokus saat `aria-disabled`; target 44 px; notice login `role="status"`.

**Dependensi 8g**: verifikasi di browser nyata (cookie refresh sungguhan, Web Locks lintas tab, marker). **Risiko tertinggal**: sesi backend dapat tertinggal setelah keluar yang tidak terkonfirmasi atau sign-in 8e-3 yang terputus; B-4 dan B-9 tetap terbuka. Batch 8 secara keseluruhan belum APPROVED.

## Batch 8g-1 - APPROVED (Browser + MSW; backend nyata NOT EXECUTED / BLOCKED)

Validasi autentikasi satu tab di **browser sungguhan**. Tidak ada kode aplikasi yang diubah (tidak ada bug yang ditemukan); batch ini hanya menambah bukti dan dokumentasi.

### Tiga jenis bukti (tidak setara)
| Jenis | Status | Catatan |
|---|---|---|
| jsdom unit/integration (Vitest + MSW) | dijalankan: 96 file / 3.103 test | bukan browser E2E |
| Browser + MSW (mode mock) | dijalankan, manual-terpandu | membuktikan rendering, alur UI, Web Locks browser, navigasi; **tidak** membuktikan HttpOnly cookie |
| Browser + backend nyata | **BLOCKED / NOT EXECUTED** | lihat Lingkungan |

### Lingkungan
- Tidak ada fasilitas browser E2E di repo (tanpa Playwright/Cypress/Puppeteer; tidak ditambah). Dipakai: browser pratinjau bawaan (Chromium) lewat skrip evaluasi di halaman. Skrip sementara hanya membungkus `fetch` untuk **mencatat** metode, path, ada/tidaknya header Authorization, dan status (tanpa nilai token atau body); sesudah itu tidak ada kode uji yang disimpan di repo.
- Dev server Vite 8, `VITE_API_MODE=mock`, viewport 1280 dan 390 px.
- Backend nyata (Node, `project_passsijo/backend`, port 3000): tidak berjalan (tidak ada listener di 3000/8080/8081), Docker daemon tidak aktif, tidak ada layanan PostgreSQL terlihat. Menjalankannya membutuhkan DB, seed, dan `.env` di luar scope yang diizinkan, jadi tidak dicoba.
- **Batasan mock:** status auth mock hidup di memori halaman; reload penuh mengosongkannya (termasuk cookie simulasi). Karena itu "reload dengan sesi valid" tidak dapat dibuktikan dengan MSW.

### Skenario browser + mock (expected vs actual: semua sesuai)
| # | Skenario | Hasil |
|---|---|---|
| 1 | Submit kosong; sandi kosong | validasi lokal, tanpa request |
| 2 | Kredensial salah | `POST /auth/login` 401, pesan aman, tanpa teks mentah backend |
| 3 | Customer: loading, login 200, `/me`, redirect | tombol `aria-busy`, tanpa nav privat selama loading; `login` 200 lalu `/me` dengan Bearer, lalu `/app` |
| 4 | Staff: login 202, kode salah/pendek, kode benar | pesan aman, "Sisa percobaan" turun; kode benar: `verify` 200, `/me` Bearer, `/staff` |
| 5 | Percobaan kode habis | "Terlalu banyak percobaan kode", halaman buntu dengan "Ganti akun" |
| 6 | Ganti akun; challenge hilang | kembali ke `/login`; `/verify-device` tanpa challenge: "Verifikasi tidak dapat dilanjutkan" |
| 7 | Reload saat verificationRequired | challenge tidak dipersistensi; halaman "tidak dapat dilanjutkan"; satu `POST /auth/refresh` |
| 8 | Throttle kode (429) | "Terlalu banyak kode yang diminta" setelah 5 permintaan kode |
| 9 | SYSTEM, tersuspensi, device dihapus, tanpa email | 401 generik / 403 pesan aman; tanpa teks mentah |
| 10 | Role: customer ke `/staff`, staff ke `/app` | "Anda tidak memiliki akses"; tanpa nav area lain |
| 11 | Sudah login membuka `/login`, `/verify-device` | diarahkan ke beranda role-nya |
| 12 | `next`: `/app/portfolio` sah; `https://...`, `//evil`, `\evil`, `/staff` untuk customer | sah dihormati; sisanya ditolak ke beranda |
| 13 | Keluar customer dan staff (desktop dan 390 px) | refresh, `/me`, `logout` (Bearer) 204; notice s33; tanpa dialog; tanpa nav privat; marker dihapus; storage kosong |
| 14 | Back navigation dan kunjungan ulang ke area privat setelah keluar | tetap `/login`, tanpa konten privat |
| 15 | Notice 8f-2: kunjungan kedua | tidak tampil; keluar berikutnya: notice baru tampil |
| 16 | Keluar tidak pasti (respons logout dibuang oleh skrip uji, setelah server mengembalikan 204) | sesi lokal berakhir, peringatan "Server belum mengonfirmasi", marker `{v:1, at}` dipertahankan, tanpa retry, tanpa bootstrap |
| 17 | Reload dengan marker tertinggal | nol request API (tanpa refresh), anonymous, `/login` |
| 18 | Keluar gagal sebelum dispatch (marker menghalangi) | nol request, tetap di `/app`, pesan "Anda masih masuk." |
| 19 | Reload tanpa sesi di rute privat | satu `POST /auth/refresh`, anonymous, `/login?next=...`, tanpa dialog, tanpa konten privat |
| 20 | Refresh 5xx saat bootstrap (`?mockScenario=error`) | "Layanan belum dapat dihubungi", satu refresh, tanpa dialog, tanpa konten privat |
| 21 | Overflow dan target sentuh di 390 px | tanpa horizontal overflow di login, verifikasi, `/app`, `/staff`; tombol Keluar 44 px |

**MOCK-ONLY / tidak dapat dijalankan di browser:** OTP kedaluwarsa, challenge invalid, dan timeout (butuh jam mock; diuji hanya di jsdom); lock akun lewat 401 generik meniru backend, tanpa pesan khusus; reload dengan sesi valid (state mock hilang saat reload).

### Temuan
- Tidak ada bug frontend. Tidak ada token, sandi, atau kode di URL maupun `localStorage`/`sessionStorage` pada semua skenario; satu-satunya key penyimpanan adalah marker `bions:auth:signout-pending` dengan bentuk `{v, at}`.
- Catatan perilaku (bukan bug): sandi tidak dikosongkan setelah kredensial ditolak (sesuai prototype, fokus pindah ke sandi); notice keluar tetap tampil selama kunjungan `/login` yang sama, termasuk setelah percobaan gagal (desain 8f-2).
- Satu anomali tidak terjelaskan dan tidak dapat direproduksi: pada satu percobaan skrip uji, marker uji yang saya tulis sendiri tampak hilang sebelum diperiksa. Setelah itu marker bertahan di semua pengecekan ulang (termasuk 3 detik tanpa aksi). Kemungkinan besar itu akibat urutan skrip (sign-in yang terlambat menghapus marker lewat jalur sign-in yang disetujui), tetapi ini tidak saya buktikan.

### Dependensi backend dan yang belum diuji
- **Belum diuji (butuh backend nyata, 8g selanjutnya):** pengiriman cookie HttpOnly sesuai atribut keamanan, rotasi dan replay refresh token, bootstrap setelah reload dengan sesi valid, SameSite/Secure/Path cookie, header CORS dan Origin.
- **Belum diuji (8g-2):** multi-tab dan Web Locks lintas tab.
- **Risiko sesi backend tertinggal:** keluar yang tidak terkonfirmasi atau sign-in 8e-3 yang terputus dapat meninggalkan sesi di server; B-4 dan B-9 tetap terbuka.
- Batch 8 secara keseluruhan belum APPROVED.

## Batch 8g-2 - APPROVED

Validasi concurrency multi-tab di **browser nyata dua tab** (pratinjau Chromium, profil yang sama). Tidak ada kode aplikasi yang diubah; ditambah satu test regresi jsdom (`src/services/markerCrossTab.integration.test.jsx`). Backend nyata: NOT EXECUTED / BLOCKED (sama dengan 8g-1).

### Lingkungan dan jenis bukti
- Dua tab dalam satu profil/konteks: terbukti berbagi `localStorage` dan Web Locks (satu tab menulis key, tab lain membacanya; `navigator.locks.query()` di tab B melihat lock yang dipegang tab A).
- **Batasan penting:** state auth mock (sesi, token, cookie simulasi) hidup di memori **masing-masing halaman**, jadi dua tab **tidak berbagi cookie refresh**. Yang nyata dan bersama: Web Locks dan marker di `localStorage`. Semantik cookie bersama (rotasi, replay, pencabutan lintas tab) tidak dapat dibuktikan tanpa backend nyata.
- Instrumen sementara di halaman: pembungkus `fetch` untuk mencatat waktu, metode, path, status, dan ada/tidaknya Bearer; untuk mensimulasikan token kedaluwarsa, satu GET `/me` pertama dijawab 401 `TOKEN_EXPIRED` oleh instrumen (refresh sesudahnya nyata terhadap mock); untuk "keluar tidak pasti", respons logout dibuang setelah server mengembalikan 204. Tidak ada token, cookie, atau body dicatat.

### Hasil browser dua tab (expected vs actual: sesuai)
| # | Skenario | Hasil |
|---|---|---|
| C1 | Tab A memegang `bions:auth:refresh`, tab B meminta | B antre (`pending`), lalu memperoleh lock setelah A melepas |
| C3 | A menahan lock, B menekan Keluar | nol request selama menunggu; setelah ~45 dtk: "Keluar belum dijalankan karena terlalu lama menunggu. Anda masih masuk." Tanpa request, tanpa marker, sesi tetap |
| C4 | Tab pemegang lock ditutup saat login di B menunggu | lock dilepas browser; login B berjalan tepat sekali (`login` 200, `/me`) |
| D1 | Dua tab memerlukan refresh bersamaan (jawaban auth dilambatkan 2 dtk) | tidak ada overlap: POST refresh B dimulai tepat setelah critical section A selesai (refresh + `/me` verifikasi). Total **dua** POST refresh (satu per tab); replay GET terjadi setelah lock dilepas |
| D2 | Reload dua tab | masing-masing satu `POST /auth/refresh`; mock kehilangan cookie saat reload, jadi keduanya anonymous. Tidak ada private flash |
| D3 | Refresh gagal di A (`REFRESH_TOKEN_INVALID`) | A: satu refresh, tanpa retry, dialog "Sesi Anda berakhir", tanpa marker. B tidak terpengaruh dan refresh-nya berhasil: kegagalan/hold bersifat **per tab** |
| E1 | Refresh A berjalan, Keluar di B | refresh/`/me`/`logout` B dimulai setelah lock A dilepas; 204; marker dihapus; notice s33 di B |
| E2 | Keluar A tidak pasti (marker dipertahankan), lalu B mencoba refresh | B menunggu lock; sesudah A selesai, **refresh B tetap berjalan (200): jalur refresh sesi aktif tidak membaca marker** (lihat risiko) |
| E2' | Keluar B menunggu keluar A yang tidak pasti | B membaca marker setelah memperoleh lock: "Keluar belum dapat dijalankan karena proses keluar sebelumnya belum selesai di browser ini. Anda masih masuk."; nol request; B tetap masuk |
| E3 | Reload tab B saat marker ada | nol request API, anonymous, tanpa notice |
| E4 | Gagal sebelum dispatch | sudah di 8g-1 (satu tab): sesi tetap, nol request |

### Investigasi anomali marker 8g-1
- **Direproduksi mekanismenya, bukan kejadian historisnya.** Marker yang ada (termasuk yang ditulis skrip uji) **dihapus saat sign-in yang sedang menunggu/berjalan selesai dengan sukses** (`install` / `runSignInOperation` memanggil `removeSignOutMarker` di dalam lock, setelah pemeriksaan identitas). Dibuktikan di browser: tab A menahan lock, tab B submit login, marker ditulis saat menunggu, A melepas lock, login selesai, marker hilang. Dibuktikan juga di jsdom (`markerCrossTab.integration.test.jsx`), termasuk bahwa sign-in yang gagal tidak menghapus marker. Reload (bootstrap) tidak menghapus marker; keluar yang diblokir marker tidak menghapus marker; hasil sign-in basi (generation berubah) tidak menyentuh marker (test 8e-3 yang sudah ada).
- **Penilaian:** sesuai kontrak (marker milik browser, bukan sesi; sign-in sukses menggantikan). Marker yang ditulis oleh sign-out sungguhan tidak dapat muncul di antara request login dan penghapusan karena keduanya di dalam satu lock; hanya penulisan manual di luar lock (seperti skrip 8g-1) yang menghasilkan urutan itu.
- Catatan: format marker menuntut `at` berupa string waktu UTC; skrip 8g-1 menulis angka (dibaca "malformed", tetap memblokir). Kejadian persis di 8g-1 tidak dapat dipastikan: **kemungkinan besar** sign-in yang terlambat (login lambat melewati batas tunggu skrip), tetapi itu tidak terbukti. Status: **mekanisme dijelaskan dan direproduksi; kejadian asli UNRESOLVED (tidak dibuktikan)**. Tidak ada bug yang ditemukan, jadi tidak ada perbaikan.

### Perilaku lintas tab (aktual)
- Keluar di tab A tidak mengeluarkan tab B: B tetap `authenticated` secara lokal, tidak menerima notice A, dan hanya marker (`{v, at}`, `at` string UTC) yang dibagi. Tidak ada token di storage atau URL.
- Tab B baru tahu bila ia sendiri refresh/reload/keluar. Tidak ditambahkan BroadcastChannel atau storage listener.

### Risiko dan dependensi untuk 8g-3 (tidak diperbaiki di 8g-2; roadmap terbaru membaginya menjadi 8g-3a dan 8g-3b)
1. **Refresh sesi aktif tidak membaca marker.** Setelah keluar tidak pasti di tab A, tab B (sesi aktif) tetap dapat refresh. Bila server tidak benar-benar mencabut sesi, refresh B dapat melanjutkan sesi yang pengguna anggap sudah keluar; bila server mencabutnya, refresh B gagal `SESSION_ENDED` dan B berakhir normal. Membaca marker di jalur refresh aktif mengubah protokol dan butuh keputusan 8g-3.
2. Tab B tidak diberi tahu keluar di tab A (butuh keputusan soal sinkronisasi lintas tab).
3. Pembagian cookie nyata antar tab, rotasi, replay, dan B-4/B-9: butuh backend nyata.
4. Tab yang menunggu lock memakai batas 45 dtk; setelah itu operasi berakhir tanpa request (aman), tanpa pesan khusus untuk refresh otomatis.

Batch 8 secara keseluruhan belum APPROVED.

## Batch 8g-3a - DESIGN APPROVED

Assessment READ-ONLY untuk FE-BE-01..04. Klasifikasi: FE-BE-01 FE-SAFE (dikerjakan di 8g-3b); FE-BE-02 DEFERRED; FE-BE-03 dan FE-BE-04 BE-DEPENDENT. Roadmap: 8g-3a (Security Assessment & Design) dan 8g-3b (Approved Frontend Security Fixes). Rincian risiko ada di `docs/backend-dependencies.md`.

## Batch 8g-3b - APPROVED

Mitigasi FE-BE-01: refresh sesi aktif membaca sign-out marker di dalam critical section yang sudah dimiliki koordinator. Tidak ada perubahan di koordinator, `refreshLock`, `verifiedRefresh`, marker, sign-out service, bootstrap, store, atau route guard.

### Perilaku gate (`src/services/refreshMarkerGate.js`, dipasang di `authRefreshSetup.js`)
- Urutan aktual jalur refresh aktif: generation ditangkap, shared Web Lock diperoleh, `ensureContext` memeriksa ulang generation/status, **gate marker (sinkron, tanpa lock kedua)**, `verifiedRefresh.run`, `ensureContext` lagi, `accept` (cek userId, R4), lock dilepas. Kegagalan lewat `onFailure` lalu `sessionEndReason` lalu `endSession(reason, generation)`.
- `absent`: lanjut persis seperti sebelumnya (refresh, `/me`, R4, hold).
- `valid` / `stale` / `malformed`: `REFRESH_SIGN_OUT_PENDING` (lokal, `status: null`, bukan outcome uncertain). Tanpa POST, `/me`, logout, atau penghapusan marker. Kebijakan mengakhiri sesi lokal tab ini sekali, dijaga generation.
- `unavailable` (termasuk SecurityError, quota, reader melempar, status tak dikenal): `REFRESH_MARKER_UNAVAILABLE`. Tanpa POST; sesi **tidak** diakhiri (kebijakan tidak memetakannya); tidak ada hold dan tidak ada retry otomatis. Kebutuhan refresh berikutnya membaca storage lagi.
- Perubahan terkontrol: satu kode di `sessionPolicy.js`, satu entri allowlist di `sessionNotice.js`, dan nama alasan di daftar pesan khusus `SessionEndedScreen.jsx` supaya dialog yang sama menampilkan teks yang akurat.

### Notice
Jenis `sessionEnded` (dialog yang ada). Teks: "Sesi tidak dapat diperbarui karena proses keluar belum selesai di browser ini. Masuk lagi untuk melanjutkan." Tidak mengklaim logout dari tab lain, pencabutan server, cookie terhapus, atau logout semua perangkat. Notice keluar eksplisit tidak berubah.

### Generation safety dan R4
- Generation diperiksa sebelum gate (di dalam lock) dan lagi sebelum menerima hasil; gate sinkron, jadi tidak ada `await` di antaranya. Tab yang generation-nya berubah saat menunggu berhenti di cek generation (`REQUEST_ABORTED`) dan sesi baru tidak disentuh.
- **R4 dengan token tertunda:** gate yang sama berlaku. Bila marker muncul saat verifikasi `/me` tertunda, tidak ada `/me` atau POST lagi; sesi lokal berakhir dan token tertunda tidak pernah dipasang (store menghapus verifier saat generation berubah). Alasan: token itu berasal dari cookie bersama yang proses keluarnya sedang tertunda di browser ini. Tanpa marker, verifikasi tertunda berjalan seperti sebelumnya (tetap satu POST).

### Bukti
- jsdom: `refreshMarkerGate.test.js` (matriks status, termasuk SecurityError dan reader yang melempar), `refreshMarkerGate.integration.test.js` (harness multi-"tab" jsdom dengan localStorage bersama, kunci palsu, dan mock): absent, valid/stale/malformed (0 POST), unavailable, marker muncul saat menunggu lock, generation berubah, R4, tanpa notice ganda; test `sessionPolicy` dan arsitektur. Mutation check: tanpa pemanggilan gate, 10 test gagal.
- Browser nyata dua tab (dengan mock; bukan backend nyata): E2 diulang. Tab A keluar tidak pasti (respons logout dibuang instrumen), tab B butuh refresh (token kedaluwarsa disimulasikan instrumen). B menunggu lock; setelah A selesai, **tidak ada POST refresh dari B**, error `REFRESH_SIGN_OUT_PENDING`, dialog "Sesi Anda berakhir" dengan teks akurat, konten privat hilang, marker tidak berubah, lock bebas.

### Risiko sisa
- Marker bukan identitas sesi (FE-BE-06): sign-in sukses di tab mana pun menghapusnya; R4 melindungi hanya untuk akun berbeda.
- Keluar yang dikonfirmasi (204): marker dihapus; server yang menegakkan pada refresh berikutnya.
- Tab B tetap menampilkan konten sampai butuh refresh/401/reload (FE-BE-02 DEFERRED).
- Semantik pencabutan access token belum diketahui (FE-BE-05). Kepemilikan sesi cookie belum terbukti (FE-BE-03). Sesi yatim (FE-BE-04). B-4 dan B-9 terbuka.
- Backend integration tetap DEFERRED; Batch 8 belum production-ready.

---

## Catatan penempatan: Batch 9, 10, dan 11

Catatan Batch 9a sampai Batch 11c semula ditaruh di akhir berkas ini. Sesuai struktur dokumentasi, isinya (tanpa diedit) dipindahkan ke dokumen batch masing-masing pada pemulihan dokumentasi 2026-12-16:

- Batch 9 (9a, 9b, 9c, Final Closeout): [batch-09-dashboard.md](batch-09-dashboard.md)
- Batch 10 (10a, 10b, 10c + tindak lanjut, 10d): [batch-10-market.md](batch-10-market.md)
- Batch 11 (11a, 11b, 11c): [batch-11-orders.md](batch-11-orders.md)

Batch 8 berakhir di bagian 8g-3b di atas. Audit temuan lintas batch: [findings-audit.md](findings-audit.md).
