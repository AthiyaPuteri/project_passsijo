# Batch 4 — HTTP client dan penanganan error

**Status:** DONE / APPROVED (14 Des 2026). Implementasi dan perbaikan hasil review (§11) selesai. Batch 5 belum dimulai dan menunggu instruksi eksplisit.
**Hasil validasi akhir:** ESLint lolos; Vitest 33 file, 1.124 test lolos; build lolos; tanpa dependency baru; tanpa file TypeScript; backend dan FigCraft tidak berubah; tanpa commit atau push.
**Acuan:** Batch Plan §Batch 4, FE guide §8.2–8.3 dan §22.4, BE guide §4.4 dan §11.3, `backend/docs/openapi.yaml` (hanya dibaca).

## 1. Tujuan
Satu lapisan transport yang sama untuk semua layanan API berikutnya: base path terpercaya, `AbortSignal`, pemeriksaan `response.ok`, penanganan 204 dan respons non-JSON, serta satu jenis error (`AppError`) untuk semua kegagalan. Tidak ada UI, tidak ada endpoint bisnis.

## 2. Cakupan
**Dikerjakan:** konfigurasi environment, HTTP client, `AppError`, normalizer error, parser `Retry-After`, helper unduh Blob, tes.
**Sengaja tidak dikerjakan:** retry otomatis, autentikasi dan refresh token (`authTransport.js`, Batch 8), mock dan MSW (Batch 5), store dan hook (Batch 6), routing (Batch 7), service fitur apa pun. `config.js` belum diimpor oleh aplikasi; ia akan dipakai pertama kali oleh lapisan mock dan layout, jadi kesalahan konfigurasi baru muncul saat `getConfig()` dipanggil.

## 3. File
| File | Fungsi |
|---|---|
| `src/config.js` | `parseConfig(env)` murni, `getConfig()`, `parseBoolean`, `normalizeApiBaseUrl`, `ConfigError` |
| `src/services/appError.js` | `AppError`, `ERROR_CODES`, `isAbortError`, `emptyDetails` |
| `src/services/errorNormalizer.js` | `normalizeDetails`, `createApiError`, `normalizeError`, `cleanRequestId`, `defaultMessageForStatus` |
| `src/services/retryAfter.js` | `parseRetryAfter` |
| `src/services/httpClient.js` | `createHttpClient`, `getHttpClient`, `buildRequestUrl` |
| `src/services/download.js` | `downloadBlob`, `downloadFromResult`, `parseContentDisposition`, `resolveDownloadFilename`, `sanitizeFilename` |
| `*.test.js` di samping tiap file | Tes (fetch tiruan, tanpa backend). Perbaikan review menambah `httpClient.safety.test.js` (path ter-encode, header, opsi, base URL), `httpClient.timeout.test.js` (timeout), dan `outcomeUncertain.test.js` (aturan outcome uncertain). |
| `.env.example`, `README.md` | `VITE_API_BASE_URL=/api/v1`, komentar dan tabel variabel diperbarui |

Batch 1–3 tidak diubah (selain dua berkas dokumentasi konfigurasi di atas). Tidak ada dependency baru.

## 4. Alur kerja

```text
service (batch berikutnya)
   │  client.get('/orders', { query, signal })
   ▼
httpClient.request
   ├─ validasi: metode, path relatif, query, body, parseAs      → AppError INVALID_REQUEST (fetch tidak dipanggil)
   ├─ signal sudah dibatalkan?                                  → AppError REQUEST_ABORTED (fetch tidak dipanggil)
   ├─ fetch(url, init)
   │     ├─ gagal tanpa respons (TypeError)                     → AppError NETWORK_ERROR
   │     └─ dibatalkan / timeout                                → REQUEST_ABORTED / REQUEST_TIMEOUT
   ├─ response.ok === false → baca body → createApiError        → AppError (status, code, message, details, requestId, retryAfterSeconds)
   └─ response.ok
         ├─ 204 / 205 / HEAD / body kosong                      → data: null
         ├─ JSON                                                → data: objek
         ├─ bukan JSON                                          → data: teks
         ├─ JSON rusak                                          → AppError INVALID_RESPONSE
         └─ parseAs 'blob'                                      → data: Blob
```

Hasil sukses: `{ data, status, headers, requestId }`. Kegagalan selalu `AppError`, tidak pernah `Response` mentah atau galat dari `fetch`.

## 5. Model error

`AppError` (turunan `Error`; `cause` menyimpan error asli):

| Field | Arti |
|---|---|
| `message` | Teks aman untuk pengguna. Dari `error.message` backend bila valid, kalau tidak teks bawaan per status. Isi HTML atau teks proxy tidak pernah dipakai. |
| `status` | Status HTTP, atau `null` bila tidak ada respons |
| `code` | Kode backend (mis. `VALIDATION_FAILED`) atau kode frontend di `ERROR_CODES` |
| `details` | Selalu satu bentuk: `{ kind: 'none' \| 'array' \| 'object' \| 'unknown', fieldErrors: [...], values: {...} }` |
| `requestId` | Dari `error.requestId`, kalau tidak ada dari header `X-Request-Id` |
| `retryAfterSeconds` | Hasil `parseRetryAfter` (detik) atau `null` |
| `outcomeUncertain` | Hanya untuk POST/PUT/PATCH/DELETE; aturan lengkap di §11 (M1). GET dan HEAD tidak pernah. |

Dasar kontrak: backend mengirim `{ "error": { code, message, details, requestId } }` (BE guide §4.4). `details` berbentuk **array** di OpenAPI (`location`, `field`, `issue`, `message`) dan **object** di contoh BE guide §11.3 (`required`, `available`). Keduanya dibaca:
- array → `fieldErrors`, entri yang bukan objek atau string dilewati;
- object → `values`, hanya nilai primitif (objek bersarang dibuang);
- selain itu → kosong, tidak pernah dilempar atau ditampilkan. Teks dibersihkan dari karakter kontrol, dipotong, dan jumlah entri dibatasi.

Kode buatan frontend (`ERROR_CODES`): `NETWORK_ERROR`, `REQUEST_ABORTED`, `REQUEST_TIMEOUT`, `INVALID_REQUEST`, `INVALID_RESPONSE`, `NON_JSON_ERROR_RESPONSE`, `INVALID_ERROR_RESPONSE`, `HTTP_ERROR`, `UNKNOWN_ERROR`, `DOWNLOAD_FAILED`, `DOWNLOAD_UNSUPPORTED`. Ini nama dari frontend, bukan klaim tentang backend.

## 6. Cara memakai

```js
import { getHttpClient } from './services/httpClient.js';
import { isAbortError } from './services/appError.js';

const client = getHttpClient();              // base dari konfigurasi tervalidasi
const controller = new AbortController();

try {
  const { data, requestId } = await client.get('/orders', {
    query: { page: 1, pageSize: 20 },
    signal: controller.signal,
  });
} catch (error) {                            // selalu AppError
  if (isAbortError(error)) return;           // pembatalan bukan galat untuk pengguna
  if (error.retryAfterSeconds !== null) { /* tampilkan "coba lagi dalam N detik" */ }
  for (const f of error.details.fieldErrors) { /* tandai kolom f.field */ }
}

await client.post('/orders', { instrumentId: 3, quantity: 5, limitPrice: '5500.00' },
                  { headers: { 'Idempotency-Key': key } });   // uang tetap string
```
Timeout: bawaan 30.000 ms (`DEFAULT_TIMEOUT_MS`); `{ timeoutMs: 60_000 }` mengubahnya, `{ timeoutMs: 0 }` mematikannya (disarankan untuk unduhan besar). Opsi yang sama ada pada `createHttpClient`.

Unduhan: `const result = await client.get(path, { parseAs: 'blob' }); downloadFromResult(result, 'dokumen.pdf');` (nama file dari `Content-Disposition`, kalau tidak ada dari argumen).

Aturan path: harus diawali satu `/`, tanpa URL absolut, `?`, `#`, spasi, `..`, dan bentuk ter-encode `%2e`, `%2f`, `%5c` (huruf besar atau kecil); tidak boleh mengulang base (`/api/v1/api/v1` ditolak); parameter dinamis di path dikodekan pemanggil dengan `encodeURIComponent`.

## 7. Konfigurasi

| Variabel | Aturan |
|---|---|
| `VITE_API_MODE` | `mock` atau `real`. Wajib di build produksi; di development kosong berarti `mock`. |
| `VITE_API_BASE_URL` | Path (`/api/v1`) atau URL http(s) mutlak tanpa kredensial, query, atau hash. Wajib bila `real`. Di mode `mock` yang kosong memakai `/api/v1`. Nilai yang ditolak tidak pernah dicetak di pesan galat. |
| `VITE_APP_ENV` | `development`, `test`, `staging`, `production` (alias `dev`, `prod`, tidak peka huruf besar). Wajib di build produksi. |
| `VITE_ENABLE_AI`, `VITE_ENABLE_PUSH` | `true`, `false`, `1`, `0`. Kosong berarti `false`. Selain itu galat; string `"false"` tidak pernah menjadi true. |

Semua masalah dikumpulkan dan dilaporkan sekaligus dalam satu `ConfigError`. `VITE_DEV_PROXY_TARGET` hanya dibaca `vite.config.js`.

## 8. Konflik dokumen, asumsi, dan keputusan

| Hal | Temuan | Keputusan |
|---|---|---|
| Nama file | Batch Plan: `services/errors.js`. Prompt Batch 4: `appError.js`. | Mengikuti prompt. Batch Plan diperbarui. |
| Bahasa | Prompt Batch 4 pertama menyebut `.ts`. | JavaScript sesuai ADR 0003 dan audit stack. |
| `details` | Array di OpenAPI, object di BE guide §11.3. | Keduanya didukung. |
| `VITE_APP_ENV` | FE guide contoh `DEV`, `.env.example` `development`; himpunan nilai **NOT DOCUMENTED**. | Alias di atas diterima; ini asumsi. |
| `VITE_API_BASE_URL` | `.env.example` kosong dengan komentar "diisi saat Batch 4"; FE guide §22.4 `/api/v1`. | Diisi `/api/v1`. Mode `real` tanpa nilai gagal, tidak ada fallback ke localhost (FE guide §22.4). |
| Timeout | FE guide §8.2 menyebut kebijakan timeout terdokumentasi; nilainya **NOT DOCUMENTED**. | **Diputuskan pengguna (14 Des 2026, review m4):** bawaan 30.000 ms, opsi `timeoutMs` per request dan per client, `0` mematikan. Hasilnya `REQUEST_TIMEOUT`, bukan `REQUEST_ABORTED`. |
| `Retry-After` | RFC 9110 mengizinkan tiga format tanggal. | Format IMF-fixdate dan RFC 850 (GMT) dibaca. Format `asctime` ditolak karena tanpa zona waktu, sehingga hasilnya `null`. |
| `outcomeUncertain` | Field frontend di FE guide §8.2; aturan penentuannya tidak ditulis. | **Diputuskan pengguna (review M1):** lihat §11. Berlaku hanya untuk method yang menulis dan hanya bila request sudah terkirim. |

## 9. Hasil quality gate
Dijalankan 14 Des 2026, setelah perbaikan review (§11).

| Perintah | Hasil |
|---|---|
| `npm run lint` | Lolos, 0 error dan 0 warning |
| `npm run test:run` | Lolos: **33 file, 1124 test**, 0 gagal, 0 dilewati. Batch 4: 721 test (config 91, appError 7, retryAfter 47, errorNormalizer 75, httpClient 97, httpClient.safety 108, httpClient.timeout 42, outcomeUncertain 137, download 117). Tes Batch 1–3 (403) tetap lolos tanpa perubahan. |
| `npm run build` | Lolos (bundel JS 219 kB tidak berubah karena modul baru belum diimpor aplikasi) |
| Typecheck | Tidak berlaku (proyek JavaScript, tidak ada script `typecheck`); tidak ada file `.ts`/`.tsx` |

Sebelum perbaikan review: 776 test (373 di Batch 4). Semuanya tetap ada; tiga di antaranya diubah karena perilakunya memang berubah (lihat §11). Alat coverage tidak terpasang, jadi tidak ada angka persentase.

**Mutation check.** Total 48 kerusakan sengaja pada kode, semuanya terdeteksi tes (kode selalu dikembalikan dan suite hijau lagi):
- 17 pada implementasi awal (204 diparse sebagai JSON, `response.ok` diabaikan, abort dianggap network error, `"false"` menjadi true, `Retry-After` tanggal diabaikan, details object atau array dibuang, object URL tidak dibersihkan, base path boleh berulang, signal yang sudah dibatalkan tetap mengirim, `Content-Type` JSON dipaksa untuk FormData, isi body non-JSON bocor ke pesan, `filename*` diabaikan, body kosong diparse, base URL tidak wajib di mode real, timeout disamakan dengan abort).
- 31 pada perbaikan review, ditambah 8 pada koreksi karakter nol-lebar (rentang U+200B–200F, U+200C, U+200D, bidi) (daftar kode uncertain, aturan 502/504, method baca, flag "belum terkirim", encoded path, validasi header dan opsi, aturan base URL tunggal, timer dan listener timeout, klasifikasi timeout, rentang karakter bidi).
- Dua mutan dari putaran kedua awalnya **lolos** dan menunjukkan celah tes: jaring pengaman `prepare` yang tidak pernah dilatih, dan klasifikasi timeout untuk engine yang menolak `fetch` dengan `AbortError` generik. Keduanya kini punya tes dan terdeteksi.

## 10. Keterbatasan dan catatan untuk batch berikutnya
- Semua tes memakai fetch tiruan; belum ada verifikasi terhadap backend sungguhan atau CORS (Batch 22).
- Belum ada token akses, refresh, atau cookie sesi: `headers` dan `credentials` sudah bisa diteruskan, logikanya masuk `authTransport.js` (Batch 8). Klien tidak boleh mengimpor store (FE guide §4.1).
- Retry otomatis tidak ada. Untuk POST finansial, pemanggil harus memakai `Idempotency-Key` yang sama (FE guide §12); `outcomeUncertain` dan `retryAfterSeconds` tersedia untuk keputusan itu.
- Pesan bawaan memakai bahasa Indonesia. Pemetaan kode backend ke teks (`messageKey`) menjadi tugas lapisan UI.
- Mock (Batch 5) harus mengembalikan bentuk error yang sama (amplop, `X-Request-Id`, `Retry-After`) agar jalur ini ikut teruji.

## 11. Perbaikan hasil review (14 Des 2026)

Dasar: Final Code Review Batch 4 dan persetujuan pengguna atas M1 serta m1, m2, m3, m4, m6.

### M1: `outcomeUncertain` (`errorNormalizer.js`)
`isOutcomeUncertain({ code, method, status, sent })` kini diekspor dan memakai satu aturan:

| Kondisi | Hasil |
|---|---|
| Method GET atau HEAD | selalu `false` |
| Request belum terkirim (`sent: false`, mis. signal sudah dibatalkan sebelum `fetch`) | `false` |
| POST/PUT/PATCH/DELETE dengan kode `NETWORK_ERROR`, `REQUEST_TIMEOUT`, `REQUEST_ABORTED` (setelah terkirim), `INVALID_RESPONSE`, `OUTCOME_UNCONFIRMED`, `REQUEST_IN_PROGRESS`, `ORDER_STATUS_UNCERTAIN` | `true` |
| POST/PUT/PATCH/DELETE dengan status 502 atau 504 yang tidak dapat diinterpretasikan (`NON_JSON_ERROR_RESPONSE`, `INVALID_ERROR_RESPONSE`, `HTTP_ERROR`) | `true` |
| 502/504 dengan kode backend yang valid; 400, 401, 403, 404; penolakan bisnis (mis. `INSUFFICIENT_BUYING_POWER`); 500; 503 `DATABASE_BUSY`; non-JSON pada status selain 502/504 | `false` (mengikuti kontrak backend) |

Dasar: FE guide §12.3 langkah 9 (timeout, koneksi putus, respons sukses rusak, OUTCOME_UNCONFIRMED) dan OpenAPI, parameter `Idempotency-Key` (409 `REQUEST_IN_PROGRESS` dan `ORDER_STATUS_UNCERTAIN` bukan jawaban final, request boleh dikirim ulang dengan key yang sama). Perubahan perilaku: `OUTCOME_UNCONFIRMED` pada GET tidak lagi uncertain. Klien tetap tidak pernah mengulang request; `Idempotency-Key` hanya diteruskan.

### m1: path ter-encode (`httpClient.js`, `config.js`)
Path ditolak bila mengandung `%2e`, `%2f`, atau `%5c` (tidak peka huruf besar). Alasannya, browser memperlakukan `%2e%2e` seperti `..` sehingga `/api/v1/%2e%2e/admin` menjadi `/api/admin`. Aturan yang sama berlaku untuk base URL. Akibatnya segmen dinamis yang memuat `/` (`encodeURIComponent('a/b')` menjadi `a%2Fb`) juga ditolak; ID di BIONS berupa angka, jadi tidak terdampak. `%252e` (satu `%` literal yang di-encode) tetap boleh.

### m2: header dan opsi (`httpClient.js`)
- Tidak ada `TypeError` mentah yang keluar dari API publik. Pembuatan `Headers`, validasi opsi, dan seluruh tahap persiapan dibungkus; semua gagal sebagai `AppError` `INVALID_REQUEST` dengan `cause` asli.
- Nilai header harus string atau angka berhingga. `null`, `undefined`, boolean, objek, array, `NaN`, dan `bigint` ditolak, supaya `Idempotency-Key` yang hilang tidak lolos diam-diam. Pesan galat menyebut nama header tetapi tidak pernah nilainya.
- `headers` boleh objek biasa atau `Headers`; header bawaan klien divalidasi saat `createHttpClient`.
- `options` yang bukan objek (`null`, string, angka, array) selalu ditolak dengan pesan yang sama: `options must be an object.` (termasuk lewat `post/put/patch/delete`). `signal` harus berupa AbortSignal dan `credentials` salah satu dari `omit`, `same-origin`, `include`.

### m3: aturan base URL tunggal
`checkBaseUrl` memakai `normalizeApiBaseUrl` dari `config.js`, jadi klien dan konfigurasi tidak bisa berbeda pendapat. Port tidak valid (`host:abc`, `host:99999`) kini ditolak klien sebagai `INVALID_REQUEST` (bukan lolos lalu menjadi `NETWORK_ERROR`), dan di konfigurasi sebagai `ConfigError`. Perubahan perilaku: base kosong `''` kini ditolak (gunakan `'/'` untuk root).

### m4: timeout (`httpClient.js`)
- Bawaan 30.000 ms (`DEFAULT_TIMEOUT_MS`); `timeoutMs` per request dan per client; `0` mematikan. Nilai harus angka 0 sampai 2.147.483.647.
- Timeout menghasilkan `REQUEST_TIMEOUT`; abort manual tetap `REQUEST_ABORTED`. Timeout mencakup pembacaan body.
- Signal milik pemanggil digabung lewat `AbortController` sendiri (tanpa `AbortSignal.any`): membatalkan signal pemanggil membatalkan `fetch` dengan alasan yang sama. Dengan `timeoutMs: 0`, signal pemanggil diteruskan apa adanya.
- Timer dan listener dibersihkan setelah sukses, error HTTP, error jaringan, body rusak, abort, dan timeout. Keputusan "timeout atau abort" memakai penanda dari timer sendiri, sehingga benar juga pada engine lama yang menolak `fetch` dengan `AbortError` generik.
- Tidak ada retry.

### m6: nama file (`download.js`)
`sanitizeFilename` membuang U+200B (zero-width space), U+200E dan U+200F (tanda arah), U+202A–U+202E, dan U+2066–U+2069 (mis. `invoice<U+202E>gpj.exe` menjadi `invoicegpj.exe`). **U+200C (zero-width non-joiner) dan U+200D (zero-width joiner) sengaja dipertahankan** karena bagian dari teks normal (emoji gabungan seperti keluarga, kata Persia dan Hindi); ini koreksi atas rentang awal U+200B–U+200F yang merusak nama tersebut. Berlaku untuk `filename`, `filename*`, nama cadangan, dan nama yang diberikan ke `downloadBlob`. Nama UTF-8 biasa (é, 日本語, emoji, Indonesia, Arab, Persia) tidak berubah.

### Perubahan pada tes yang sudah ada (perilaku memang berubah)
1. `OUTCOME_UNCONFIRMED` pada GET tidak lagi uncertain (M1).
2. `buildRequestUrl('', ...)` diganti `buildRequestUrl('/', ...)` karena base kosong ditolak (m3).
3. "passes the signal to fetch" kini memeriksa signal yang mengikuti signal pemanggil (m4).

### Ditunda (sesuai keputusan pengguna; tetap terbuka setelah persetujuan Batch 4)
- **m5:** validasi konfigurasi saat startup. Bergantung pada bootstrap aplikasi: dikerjakan di Batch 7 (`getConfig()` dipanggil sebelum render, dengan layar galat konfigurasi).
- **m7:** batas 64 KB body error hanya berlaku setelah seluruh body terbaca. Keterbatasan yang diketahui; pengaruhnya hanya tekanan memori oleh proxy yang salah.
