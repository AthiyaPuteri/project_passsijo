# Batch 2 — Utilitas murni

**Status:** DONE / APPROVED (14 Des 2026) | **Acuan:** Batch Plan §Batch 2, FE guide §11.1–11.4 dan §17.3

> **Diperbarui di Batch 3 (keputusan 14 Des 2026).** Format *tampilan* disesuaikan dengan prototype FigCraft:
> - `formatIDR`: `Rp10.484.250,00` (tanpa spasi), dengan opsi `{ symbol, signed }`.
> - `formatInstant`: `14.06 WIB` (titik, bukan titik dua); `formatTime` baru untuk jam saja.
> - Tanda minus tampilan U+2212 diterapkan di komponen (`MoneyText`), bukan di utilitas.
> - `parseMoneyInput` menolak simbol `Rp` (lihat §8).
>
> Perhitungan nominal, validasi, ID, batas byte, dan CSV tidak berubah. Contoh di bagian 4 sudah mengikuti format baru.
>
> **Penambahan fungsi (Batch 3, Fase 4).** Dua pembantu murni baru; fungsi yang sudah ada tidak berubah perilakunya:
> - `moneyDirection(value)` di `money.js`: `'up' | 'down' | 'flat'` untuk nilai kanonik (melempar `INVALID_MONEY` untuk `null` atau nilai tak valid). Dipakai MoneyText dan QuoteSummary lewat `atoms/direction.js`.
> - `isSameJakartaDay(value, reference)` di `dates.js`: apakah dua instan jatuh pada hari kalender yang sama di Asia/Jakarta (menerima string UTC atau `Date`; melempar `INVALID_INSTANT`). Tidak membaca jam; "sekarang" selalu diberikan pemanggil.

## 1. Tujuan
Menyediakan fungsi murni (tanpa React, tanpa jaringan) untuk uang, tanggal, ID, batas teks, dan CSV yang akan dipakai batch berikutnya.

## 2. Cakupan
**Dikerjakan:** lima modul di `src/utils/` beserta unit test.
**Tidak dikerjakan:** komponen UI, store, HTTP, mock, perhitungan tanggal settlement T+2.

## 3. File
`src/utils/` → `money.js`, `dates.js`, `identifiers.js`, `textLimits.js`, `csv.js`, dan `*.test.js` untuk masing-masing.

## 4. Fungsi dan contoh

### money.js
Uang adalah string desimal 2 digit (`"5000.00"`); hitungan memakai BigInt. `null` tidak pernah menjadi 0.
```js
import { moneyToMinor, minorToMoney, formatIDR, parseMoneyInput, compareMoney, moneyDirection } from './src/utils/money.js';
moneyToMinor('5000.00');            // 500000n
minorToMoney(500000n);              // '5000.00'
formatIDR('10484250.00');           // 'Rp10.484.250,00'
formatIDR('5500.00', { symbol: false });   // '5.500,00'
formatIDR('492500.00', { signed: true });  // '+Rp492.500,00'
parseMoneyInput('1.234.567,89');    // { ok: true, value: '1234567.89' }
parseMoneyInput('1.5');             // { ok: false, code: 'INVALID_FORMAT' }
compareMoney('1.00', '0.99');       // 1
moneyDirection('-0.01');            // 'down'
formatIDR(null);                    // throws Error('INVALID_MONEY')
```
Aturan `parseMoneyInput`: `.` = pemisah ribuan (kelompok 3 digit), `,` = desimal (1–2 digit), simbol mata uang (`Rp`) **tidak** diterima, negatif hanya jika `allowNegative`, input ambigu ditolak. Kode galat: `EMPTY`, `INVALID_FORMAT`, `NEGATIVE_NOT_ALLOWED`.


### dates.js
Instant (UTC `Z`) dan business date (`YYYY-MM-DD`) dipisah.
```js
formatInstant('2026-12-14T08:30:00Z');   // '14 Des 2026, 15.30 WIB'
formatInstant('2026-12-31T20:00:00Z');   // '1 Jan 2027, 03.00 WIB'
formatTime('2026-12-10T07:05:00Z');      // '14.05 WIB'
isSameJakartaDay('2026-12-10T16:59:00Z', '2026-12-10T17:01:00Z'); // false (23.59 vs 00.01 WIB)
formatInstant(null);                      // null
formatInstant('2026-12-14T08:30:00');     // throws INVALID_INSTANT
formatBusinessDate('2026-12-14');         // '14 Des 2026' (tanpa pergeseran timezone)
isValidBusinessDate('2027-02-29');        // false
parseUtcInstant('x');                     // null
```

### identifiers.js
```js
parseRouteId('42');                 // 42
parseRouteId('0');                  // null (juga '-1', '01', '1.5', '', 'abc')
parseRouteId('9007199254740993');   // null (di atas safe integer)
isValidId(5);                       // true
```

### textLimits.js
```js
utf8ByteLength('€');                // 3
utf8ByteLength('😀');               // 4
fitsByteLimit('abcd', 4);           // true
truncateToByteLimit('😀😀', 5);     // '😀'
```
Batas byte tiap field harus datang dari kontrak; tidak ada batas global.

### csv.js
```js
buildCsv([
  ['Keterangan', 'Jumlah'],
  ['Beli, BBRI', csvMoney('-5000.00')],
  ['=cmd|calc', null],
]);
// 'Keterangan,Jumlah\r\n"Beli, BBRI",-5000.00\r\n\'=cmd|calc,'
```
String biasa selalu dianggap teks tidak tepercaya (diberi awalan `'` jika diawali `= + - @`, tab, atau CR, setelah spasi/karakter kontrol). Angka tervalidasi lewat `csvMoney`/`csvInteger` tidak diubah. Sel `null` menjadi kosong. Opsi `{ bom: true }` menambah UTF-8 BOM.

## 5. Cara menguji
```bash
npx vitest run src/utils
```
173 test pada 6 file utilitas (termasuk `cx.js` dari Batch 3 dan pembantu `moneyDirection` serta `isSameJakartaDay`): uang (positif, nol, desimal, kosong, invalid, format Rupiah, nilai besar), tanggal (UTC→WIB, pergantian hari, invalid, null), ID (valid, kosong, negatif, non-angka, di atas safe integer), teks (ASCII, Indonesia, Unicode, emoji, kosong), CSV (biasa, koma, kutip, newline, formula injection, angka negatif).

## 6. Hasil quality gate
| Perintah | Hasil |
|---|---|
| `npm run lint` | Lolos |
| `npm run test:run` | Lolos. Saat Batch 2 selesai: 6 file, 141 test. Pada 14 Des 2026 (setelah Batch 3 Fase 4): seluruh suite 24 file, 403 test, di antaranya 173 pada 6 file utilitas |
| `npm run build` | Lolos (bundle tidak berubah karena utilitas belum diimpor) |

## 7. Asumsi dan perbedaan dokumen
- Aturan `parseMoneyInput` (di atas) ditentukan di sini karena guide hanya meminta kebijakan separator yang jelas. Perlu konfirmasi pengguna.
- Format uang: contoh FE guide v1.2 memakai `Rp 10.484.250,00` (berspasi). **Diselesaikan 14 Des 2026:** prototype memakai `Rp10.492.500,00` (tanpa spasi); diterapkan di Batch 3.
- Materi kursus memakai `Number`/`Intl` untuk format uang; FE guide §11 mewajibkan string + BigInt. Yang diikuti: FE guide.
- Format tampilan tanggal (`14 Des 2026, 15.30 WIB`) dan nama bulan ditulis di kode agar tidak bergantung versi ICU. Guide tidak menetapkan format. **Diselesaikan 14 Des 2026:** prototype memakai `14.06 WIB`; diterapkan di Batch 3 (lihat catatan di atas).
- T+2 settlement tidak dihitung di browser (FE guide §11.4).
- Batas byte per field: `NOT DOCUMENTED` sampai pemetaan kontrak (Batch 22).

## 8. Keputusan pengguna

Warna final sudah diputuskan (token FigCraft, 14 Des 2026). Format tampilan uang dan waktu dijadwalkan di Batch 3 (lihat catatan di atas).

### Keputusan `parseMoneyInput` (disetujui 14 Des 2026)

**Aturan:**
- Titik (`.`) hanya pemisah ribuan, dan harus berkelompok tiga digit.
- Koma (`,`) hanya pemisah desimal, satu pemisah saja, 1–2 digit di belakangnya.
- Input ambigu seperti `1.5` ditolak, tidak diinterpretasikan otomatis.
- Simbol mata uang tidak termasuk format input (`Rp1.500` ditolak).
- Input tidak sesuai format menghasilkan hasil galat `{ ok: false, code }` (`INVALID_FORMAT`; `EMPTY` untuk input kosong; `NEGATIVE_NOT_ALLOWED` untuk negatif bila tidak diizinkan).

**Contoh valid:**

| Input | Hasil (string kanonik) |
|---|---|
| `1500` | `1500.00` |
| `15000` | `15000.00` |
| `1.500` | `1500.00` |
| `10.000` | `10000.00` |
| `1.500,50` | `1500.50` |
| `10.000,75` | `10000.75` |
| `1500,50` | `1500.50` |
| `1.000.000,00` | `1000000.00` |

**Contoh tidak valid:**

| Input | Alasan |
|---|---|
| `1.5` | Ambigu |
| `1,500` | Bagian desimal lebih dari 2 digit |
| `10..000` | Pemisah ribuan tidak valid |
| `10,00,50` | Lebih dari satu pemisah desimal |
| `abc` | Bukan angka |
| `Rp1.500` | Simbol mata uang bukan bagian format input |

**Perubahan kode akibat keputusan ini:** sebelumnya `parseMoneyInput` mengabaikan awalan `Rp`. Sekarang awalan itu ditolak sebagai `INVALID_FORMAT`. Tidak ada perubahan lain pada `money.js`. Semua contoh di atas ada di `money.test.js` (blok "decided contract examples").
