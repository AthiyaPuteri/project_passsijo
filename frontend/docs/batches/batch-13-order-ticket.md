# Batch 13 — Order Ticket Beli/Jual (Order Ticket)

> **Sejak Batch 14e** Review dan Kirim tidak lagi terkunci: TKT-01, TKT-02, TKT-17, dan TKT-20 selesai. Bagian di bawah adalah catatan keadaan saat Batch 13. Lihat §21 di [batch-14-order-submission.md](batch-14-order-submission.md).

**Status keseluruhan Batch 13: IN PROGRESS.** 13a **APPROVED (visual scope)** · 13b **APPROVED (frontend mock scope)** · 13c **APPROVED** · 13d **APPROVED**. **Batch 13: APPROVED FOR FRONTEND MOCK SCOPE (CONTRACT-GATED)** (disetujui pengguna 2026-12-17; Review/Kirim tetap terkunci: TKT-01, TKT-02, TKT-20). Lanjutan: [batch-14-order-submission.md](batch-14-order-submission.md).
**Tanggal:** 13a dan 13b dikerjakan 2026-12-16 | **Acuan:** BIONS-Frontend-Batch-Plan.md (Batch 13 — Order ticket dan review; Batch 14 — kirim dan pemulihan), FigCraft s17/s35 (dan dialog s18, s19, s36–s38), `backend-dependencies.md` §5e (TKT-BE-01..07), `findings-audit.md` (TKT-01..24)

Integrasi backend **DEFERRED** (backend nyata NOT EXECUTED / BLOCKED). 13a adalah tampilan; **13b (bagian 15 di bawah) menambah pengisian lokal, pembacaan data tiket, dan validasi yang didukung kontrak.** Tidak ada peninjauan, pengiriman, endpoint baru, atau mutasi di 13a maupun 13b. Bagian 1–14 menggambarkan 13a; bagian yang berubah di 13b ditandai di bagian 15.

## 1. Tujuan
Tiket order Beli/Jual pada Detail Saham mengikuti FigCraft, dibangun dengan komponen Atomic Design yang sudah dipakai repositori; Beli/Jual hanya mengubah tampilan secara lokal; tidak ada ilusi bahwa order terkirim.

## 2. Cakupan dan yang sengaja tidak dikerjakan
**Dikerjakan:** kartu tiket (judul, sisi Beli/Jual, jenis order, harga, jumlah, ringkasan, tombol), tiga molekul, satu organisme, plumbing ke Detail Saham, pratinjau dev berangka ilustratif, test komponen/rute/arsitektur, dokumentasi.
**Tidak dikerjakan:** pengisian dan langkah +/−, validasi (lot/tick/daya beli/bisa dijual), perkiraan nilai dan biaya, dialog peninjauan (13c), pengiriman dan hasil (Batch 14), pembatalan, Account Selector, rute tiket, pembacaan data tiket (daya beli, bisa dijual, aturan harga).

## 3. Pemetaan layar FigCraft (diurai dari `BIONS Prototype Visual Enhancement.html`; ID tidak diasumsikan)
| ID | Layar | Dimensi | Elemen | Interaksi (hotspot) | Lingkup |
|---|---|---|---|---|---|
| s17 | Detail saham · DEMO-A · Desktop 1440 | 1440×1817 | kartu "Order DEMO-A": Beli\|Jual, Jenis order, Harga limit per lembar (−/+), Jumlah (lot) (−/+), Perkiraan nilai/Biaya/Daya beli, "Tinjau order beli", catatan dana | "Jual" (s35); "Tinjau order beli" (s18) | **IN SCOPE 13a (tampilan)** |
| s35 | Detail saham · Tiket jual · Desktop 1440 | 1440×1817 | sama; "Jual" terpilih; baris ketiga "Bisa dijual"; "Tinjau order jual"; catatan saham ditahan | "Tinjau order jual" (s36) | **IN SCOPE 13a (tampilan)** |
| s18 | Detail saham · Tinjau order beli (dialog) | 1440×1817 | dialog peninjauan (scrim; dua tombol) | → s17 / s19 | **DEFERRED 13c** |
| s36 | Detail saham · Tinjau order jual (dialog) | 1440×1817 | dialog peninjauan jual | → s35 / s37 | **DEFERRED 13c** |
| s19 | Detail saham · Order diterima (dialog) | 1440×1817 | hasil sukses | → s17 / s20 | **DEFERRED Batch 14** |
| s37 | Detail saham · Order jual diterima (dialog) | 1440×1817 | hasil sukses jual | → s17 / s20 | **DEFERRED Batch 14** |
| s38 | Detail saham · Hasil order belum pasti (dialog) | 1440×1817 | hasil UNKNOWN | → s17 / s19 | **DEFERRED Batch 14** |
Tiket tidak punya layar atau rute sendiri: ia kartu di kolom kanan Detail Saham. Bukti visual: tangkapan s17 dan s35 diekstrak dari berkas prototipe (hanya dibaca; berkas sumber tidak diubah) dan dibandingkan dengan tangkapan browser.

## 4. Arsitektur Atomic Design (konvensi repositori yang ADA dipertahankan)
Atom/molekul/organisme **bersama** di `src/components`; fitur menyimpan molekul dan organismenya sebagai berkas datar di `src/features/<fitur>/`. Tiket adalah kartu di dalam halaman yang sudah ada, jadi tidak punya template atau page sendiri: page = `StockDetailPage` (sudah ada), template/grid = grid dua kolom `StockDetailPage` (sudah ada).

### Inventaris komponen
| Komponen | Level | Ada/Baru | Lokasi | Tanggung jawab | Bergantung pada |
|---|---|---|---|---|---|
| `Button`, `TextInput`, `FormField`, `MoneyText` | Atom/molekul bersama | Ada (dipakai ulang) | `src/components` | tombol, kolom teks, label+hint+"(wajib)", uang berpresisi | - |
| `SideSelector` | Molekul | Baru (fitur) | `features/ticket` | Beli/Jual sebagai radio native bernama (`fieldset`/`legend`), kontrol penuh | - |
| `StepperField` | Molekul | Baru | idem | `FormField` + `TextInput` nonaktif + dua `Button` −/+ nonaktif, dengan alasan terbaca | atom bersama |
| `TicketRow` | Molekul | Baru | idem | satu baris `dt`/`dd` ringkasan | - |
| `OrderTicket` | Organisme | Baru | idem | kartu tiket; SATU `useState` untuk sisi (tampilan) | tiga molekul + atom bersama |
| `OrderTicketPreview` + `ticketFixture.js` | Pratinjau dev | Baru | idem | angka ilustratif dari s17; hanya dev + mock | `OrderTicket` |
| `StockDetailPage` | Page | Ada (diubah kecil) | `features/market` | memakai `OrderTicket` (atau `renderTicket`), menyediakan `lotSize` | `OrderTicket` |
| `StockDetailRoute` | Route adapter | Ada (diubah) | `src/app/pages` | memuat pratinjau (lazy, gerbang statis) hanya di dev+mock | - |
| `OrderPanelDeferred` | Organisme | DIHAPUS | `features/market` | digantikan `OrderTicket` | - |
Tidak ada atom bersama baru, tidak ada pembungkus kartu baru (kartu = `<section>` langsung), tidak ada folder paralel.

### Aturan dan arah dependensi (dijaga `ticket.architecture.test.js`, 13 test)
Page → organisme → molekul → atom bersama. Molekul tidak mengimpor apa pun dari fitur; organisme hanya mengimpor molekul dan komponen bersama; hanya pratinjau yang mengimpor fixture; hanya route yang mengimpor pratinjau, lazy; hanya `StockDetailPage` dan `StockDetailRoute` mengenal tiket; tanpa siklus; tanpa router/API/auth/store/mock/storage/timer/useEffect; tanpa aritmetika (tanpa `*`, `parseFloat`, `Number(`, `BigInt`, `reduce`, `Math`); satu `useState` (sisi); tanpa form/submit/handler tulis/verb HTTP/dialog; kata hasil ("diterima", "berhasil", …) tidak ada; tombol peninjauan, tombol −/+ dan kolom `disabled` di sumber.

## 5. Rute dan otorisasi
Tidak ada rute baru. Tiket berada di `/app/market/:instrumentId` di balik guard yang ada: customer masuk; anonymous dialihkan ke `/login`; Staff dan SYSTEM ditolak; logout mengangkat tiket bersama layout; id tidak sah = 404 tanpa request (10 test rute).

## 6. Tampilan
- **Beli:** radio "Beli" terpilih (kata tebal pada segmen terangkat, bukan warna saja), "Jenis order" read-only "Limit, berlaku hari ini" (didukung kontrak: `LIMIT`/`DAY`), "Harga limit per lembar (wajib)" dan "Jumlah (lot) (wajib)" dengan stepper, baris "Perkiraan nilai order", "Biaya", "Daya beli", tombol "Tinjau order beli" nonaktif.
- **Jual:** radio "Jual" terpilih, baris ketiga "Bisa dijual", tombol "Tinjau order jual", catatan jual; kolom tidak berubah. Beralih sisi hanya mengubah label dan baris ketiga (lokal).
- **Tanpa angka:** semua jumlah "Belum tersedia"; "1 lot = N lembar" dari `lotSize` instrumen (nilai yang diberikan, bukan hasil hitung), atau "Ukuran lot belum tersedia."; hint harga "Kelipatan dan rentang harga belum tersedia."
- Satu kalimat tetap menjelaskan: "Tiket order belum dapat diisi dan belum mengirim order; …"; kalimat itu dibacakan bersama setiap kolom/tombol nonaktif (`aria-describedby`).

## 7. Isolasi fixture dan produksi
Angka ilustratif (5.500, 5, Rp2.750.000,00, Rp4.992.500,00, "Kelipatan 25…", catatan dana) hanya ada di `ticketFixture.js`, yang hanya diimpor `OrderTicketPreview`, yang hanya dimuat lazy oleh `StockDetailRoute` bila `import.meta.env.DEV && (VITE_API_MODE === 'mock' || kosong)` (konstan saat build; dibaca ulang saat render agar test dapat menguji produksi; pelajaran PORT-09). Test: mode real tanpa satu pun angka atau catatan itu; `productionIsolation.test` diperluas dengan token fixture; build `VITE_API_MODE=real` bersih (tanpa chunk `OrderTicketPreview`, `2.750.000`, `Kelipatan 25`, `DEMO-A`, `mockServiceWorker`). Fixture test terpisah: `src/test/ticketFixtures.js`.

## 8. Batas interaksi
Diizinkan: beralih Beli/Jual (lokal). Ditunda: pengisian, +/−, validasi, perkiraan, peninjauan (13c), pengiriman (Batch 14). Tombol utama nonaktif, `type="button"`, berdeskripsi, tidak mengirim, tidak membuka dialog, tidak menampilkan sukses (test jsdom: klik tidak menghasilkan request, dialog, atau kata hasil; test rute: tidak ada request tulis).

## 9. Validasi responsif (browser Chromium mock, `clientWidth`)
| Lebar | Overflow dokumen | Teks tiket keluar kartu | Kartu tumpang tindih | Jarak jumlah ke tepi kartu | Segmen radio | Kolom |
|---|---|---|---|---|---|---|
| 1440 | tidak | 0 | 0 | 32 | 201×48 | 408/296×46 |
| 1280 | tidak | 0 | 0 | 32 | 171×48 | 347/235×46 |
| 768 | tidak | 0 | 0 | 32 | 317×48 | 639/527×46 |
| 390 | tidak | 0 | 0 | 20 | 148×48 | 301/189×46 |
| 320 | tidak | 0 | 0 | 20 (setelah perbaikan) | 113×48 | 231/119×46 |
**Temuan browser (diperbaiki):** pada 320 px "Rp2.750.000,00" melewati tepi kartu 4 px; baris ringkasan kini `flex-wrap` dengan nilai `ml-auto` (jarak 20 px) dan ada test regresi kelas. Kontrol tiket tidak ada yang < 44 px; dua kontrol lain pada halaman (tautan "Pasar" 35×44 dan "Jual" Posisi Anda 38×44) lebih sempit dari 44 px sejak sebelum 13a (TKT-13).

## 10. Aksesibilitas
Satu h1 halaman (tiket memakai h2); kelompok "Sisi order" (`fieldset`/`legend`) dengan dua radio native (panah berpindah); setiap kolom berlabel, "(wajib)" dibacakan (`aria-required`), hint dan alasan dibacakan bersama kolom; setiap kontrol nonaktif berdeskripsi; cincin fokus 3 px pada segmen dan kolom; urutan Tab: grup sisi → "Jenis order" (read-only), kontrol nonaktif dilewati; halaman siap tanpa live region; sisi tidak bergantung warna. **Hanya jsdom:** urutan Tab dan panah radio (browser hanya memverifikasi cincin fokus dan pemilihan lewat klik). **REAL SCREEN READER — NOT TESTED;** tidak ada klaim WCAG penuh.

## 11. Perbandingan FigCraft s17/s35 (diukur/dilihat; bukan pixel-perfect)
| Komponen | Klasifikasi |
|---|---|
| Judul "Order DEMO-A" + "Uang virtual" | MATCH |
| Segmen Beli/Jual (lonjong, terangkat) | MATCH (cincin fokus ditambahkan) |
| Jenis order (kolom abu read-only + hint) | MATCH |
| Harga limit dan Jumlah (stepper −/+) | ACCEPTABLE ADAPTATION (kolom dan tombol nonaktif: isi abu, tanpa border hijau "aktif") |
| Hint aturan harga dan lot | MATCH pada pratinjau (angka ilustratif); produksi "belum tersedia" (DEFERRED, TKT-01) |
| Perkiraan nilai/Biaya/Daya beli · Bisa dijual | MATCH pada pratinjau; produksi "Belum tersedia" (DEFERRED, TKT-02) |
| Tombol utama | ACCEPTABLE ADAPTATION (pil teal terang nonaktif; "Tinjau order beli/jual") |
| Catatan bawah | MATCH pada pratinjau; tidak ada di produksi (TKT-04) |
| Kalimat penjelas 13a | ADDITION (tidak ada di prototipe; wajib agar tidak menyiratkan tiket berfungsi) |
| Dialog s18, s19, s36–s38 | DEFERRED (13c/14) |
Tidak ada REGRESSION teramati.

## 12. Hasil test
**VERIFIED (2026-12-16):** suite penuh 153 file, 4.411 test lulus pada tiga run berturut-turut; ESLint bersih; build produksi `VITE_API_MODE=real` bersih. Test baru: `OrderTicket.test.jsx` (21), `ticket.architecture.test.js` (13), `orderTicketRoute.test.jsx` (10). Disesuaikan (tanpa melemahkan niat): tiga test dan satu test arsitektur Detail Saham (TKT-09). Satu kegagalan sementara pada run penuh pertama: asersi saya sendiri ("tidak ada request sesudah interaksi") ikut menghitung bacaan data halaman yang masih berjalan; akar masalah terbukti, diperbaiki dengan menunggu request berhenti sebelum interaksi (bukan menaikkan timeout, bukan melemahkan asersi).

## 13. Ditunda dan ketergantungan
TKT-01..24 di `findings-audit.md`; `backend-dependencies.md` §5e (TKT-BE-01..07).

## 14. Keterbatasan
Tampilan saja; produksi tanpa angka tiket; angka dan catatan pratinjau hanya dev; pembaca layar nyata belum diuji; backend nyata NOT EXECUTED.

## 15. Batch 13b — validasi form, integrasi data instrumen, keamanan kontrak (READY FOR REVIEW)

**Prinsip:** hanya yang dinyatakan kontrak (OpenAPI, read-only) yang diaktifkan; tidak ada skema, aturan, atau angka yang diciptakan. Karena aturan harga (TKT-01) dan perkiraan (TKT-02) belum ada di kontrak, **tidak ada tiket yang pernah layak ditinjau (Review) di 13b**: tombol "Tinjau order" tetap nonaktif dan daftar "Yang belum terpenuhi" tampil. Tidak ada order, reservasi, pembatalan, dialog Review, atau endpoint baru.

### 15.1 Matriks kontrak
| Kebutuhan | Endpoint / field | Bukti sumber | Status | Tindakan 13b |
|---|---|---|---|---|
| Jenis order, berlaku | `PlaceOrderRequest.orderType` const `LIMIT`, `timeInForce` const `DAY` | OpenAPI | SUPPORTED | tetap read-only |
| Identitas instrumen | `GET /instruments/{id}`: `instrumentId`, `symbol`, `status` | OpenAPI | SUPPORTED | dipakai ulang dari Detail Saham (tanpa request kedua) |
| Satuan jumlah | `PlaceOrderRequest.quantity`: bilangan bulat ≥ 1 dalam **lembar**, kelipatan ukuran lot; `Instrument.lotSize`: "lembar per lot" | OpenAPI | SUPPORTED | UI memakai lot; lembar = lot × `lotSize` (BigInt, eksak); `lotSize` null = kolom jumlah ditutup |
| Bentuk harga limit | `PlaceOrderRequest.limitPrice` = Money (string kanonik 2 desimal) | OpenAPI | SUPPORTED (bentuk) | dibaca eksak dengan `parseMoneyInput` (tanpa float, tanpa pembulatan), harus > 0 |
| Kelipatan harga | `Instrument.priceStepRules`: `object` tanpa skema, hanya pada rute satu instrumen | OpenAPI | **CONTRACT PENDING** | tidak divalidasi; tanpa tick bawaan; stepper tetap nonaktif |
| Batas harga harian | `Instrument.priceLimit`: `object \| null` tanpa skema | OpenAPI | **CONTRACT PENDING** | tidak divalidasi |
| Daya beli (BUY) | `GET /accounts/{id}/cash?paperRunId`: `buyingPower` | OpenAPI + layanan Portofolio | SUPPORTED (tampil); PARTIALLY (kecukupan butuh biaya) | ditampilkan; tidak ada pemeriksaan kecukupan lokal |
| Bisa dijual (SELL) | `GET /accounts/{id}/positions`: `sellableQuantity` | OpenAPI + layanan Portofolio | SUPPORTED | ditampilkan; jumlah lembar > bisa dijual = galat lokal (perbandingan langsung dua angka terverifikasi) |
| Perkiraan nilai, biaya, dana ditahan | tidak ada endpoint praperiksa; `reservedCash` dan `estimatedFees` hanya pada respons `POST /orders` | OpenAPI (pencarian `preview`/`estimate`: tidak ada) | **UNSUPPORTED sebelum kirim** | tidak dihitung; "Belum tersedia" |
| Tradabilitas | `Instrument.status` (ACTIVE/SUSPENDED/DELISTED), `Quote.tradingStatus` (TRADING/HALTED/SUSPENDED/CLOSED) | OpenAPI | PARTIALLY SUPPORTED (arti CLOSED bagi penerimaan order tidak ditentukan) | tiga keadaan: tradable / blocked / unverified |
| Kode galat server | 400 `INVALID_LOT_MULTIPLE`, `INVALID_PRICE_STEP`, `PRICE_OUTSIDE_LIMIT`; 409 `INSUFFICIENT_*` | deskripsi `POST /orders` | SUPPORTED (dokumentasi) | dipakai Batch 14, bukan 13b |

### 15.2 Aturan harga (TKT-01) — tetap CONTRACT PENDING
Bukti implementasi backend (**bukan kontrak**, hanya dibaca): `trading.rules.js` menyebut contoh `priceStepRules = {"bands": [{"below": 200, "tick": 1}, …, {"tick": 25}]}` dan `priceLimit = {"method": "TABLE_BY_PRICE_BAND" | "PERCENT_OF_REFERENCE", "parameters": {"bands": [{"below", "pct"}…]} | {"pct"}}`, angka dalam rupiah, dengan batas dihitung dari harga acuan (penutupan sebelumnya atau harga terakhir). Karena OpenAPI hanya menyebut `object`, FE tidak memakainya. **Usulan skema untuk kontrak** (menunggu keputusan backend): `priceStepRules: { bands: [{ below?: Money, tick: Money }] }`; `priceLimit: { method, parameters, referencePrice: Money, lowerPrice: Money, upperPrice: Money }` (lebih baik batas atas/bawah hari ini disajikan jadi, agar FE tidak menghitung dari persentase). **Klarifikasi yang dibutuhkan:** (1) skema formal di OpenAPI; (2) satuan (rupiah vs sen; tipe `below`, `tick`, `pct`); (3) harga acuan dan hari berlaku, dan apakah batas hasil hitung disajikan; (4) perilaku saat `priceLimit` null; (5) apakah rute daftar akan memuatnya. Sampai itu: tanpa validasi kelipatan/batas, tanpa tick bawaan, dan Review tidak pernah layak.

### 15.3 Satuan jumlah (TKT-03) — diputuskan
Kontrak: kuantitas order = lembar, kelipatan ukuran lot; `Instrument.lotSize` = lembar per lot (diambil dari aturan berlaku). Maka kolom "Jumlah (lot)" menerima bilangan bulat lot (hanya digit, ≥ 1, tanpa nol di depan, ≤ 9 digit); "1,5", "1.5", "0", "-1", "05", "1e3", spasi, huruf ditolak dengan alasan dan **tidak pernah dibulatkan atau dipotong**. Lembar = lot × `lotSize` dihitung eksak dengan BigInt di `ticketModel.js` (diuji sampai 9.007.199.254.740.991 lembar per lot). 100 tidak pernah dipakai sebagai nilai bawaan; `lotSize` null menutup kolom jumlah dan menyatakan alasannya. Konversi hanya tampil sebagai bacaan ("5 lot = 500 lembar."); belum ada yang dikirim.

### 15.4 Arsitektur dan state form
`StockDetailRoute → useOrderTicket (adapter data + state form lokal) → ticketModel.js (aturan murni) → OrderTicket → SideSelector / StepperField / TicketRow → atom bersama`.
- `ticketModel.js` (tanpa React, tanpa request): `parseLots`, `parseLimitPrice`, `sharesOf`, `tradabilityOf`, `evaluateTicket` → objek hasil eksplisit (galat per kolom, `syntaxValid`, `businessValid: false`, daftar `requirements`, `reviewEligible`). Konstanta `VERIFIED = {priceRules:false, estimates:false, reviewStage:false}` membuat `reviewEligible` salah secara konstruksi (diuji untuk semua kombinasi masukan). Sintaks valid ≠ izin kirim.
- `useOrderTicket.js`: memakai ulang instrumen, kutipan, dan posisi dari `useStockDetail` (tanpa request ulang; diuji: satu kali per rute) dan hanya menambah **satu** bacaan, `GET /accounts/{id}/cash?paperRunId` (kunci akun+run, retry sendiri). Form = `useState` lokal dengan kunci `sesi:akun:run:instrumen`; bila kunci berubah form lama **dibuang** (setState saat render), sehingga A→B→A tidak memulihkan isi A (temuan nyata dari test pertama, diperbaiki). Ganti Beli/Jual mengosongkan kolom dan galat. Tanpa localStorage/sessionStorage/cookie, tanpa autosave, tanpa store global baru, tanpa efek.
- Preview ilustratif 13a (`OrderTicketPreview.jsx`, `ticketFixture.js`) **dihapus**: tiket kini menampilkan data mock lewat lapisan data yang sama. Prop `figures` tinggal untuk test visual; `StockDetailPage` tanpa `ticket` menggambar tiket statis 13a.
- Tiga molekul tetap tanpa logika; `StepperField` kini menerima `value/onChange/error/disabled`, tombol −/+ tetap nonaktif (TKT-01).

### 15.5 Perilaku (aktivasi parsial bertingkat)
Level 1 tampilan; Level 2 kolom harga dan jumlah dapat diisi bila instrumen dikenal, tidak diblokir, dan `lotSize` ada; Level 3 validasi hanya yang terdokumentasi (bentuk harga, bilangan bulat lot, SELL ≤ bisa dijual); Level 4 Review **tidak aktif** (aturan harga dan perkiraan belum terverifikasi); Level 5 pengiriman di luar 13b. Instrumen SUSPENDED/DELISTED atau kutipan HALTED/SUSPENDED: kolom ditutup dengan alasan; sesi CLOSED, kutipan tidak ada/gagal, atau status tak dikenal: bisa diketik tetapi dicatat sebagai "belum terverifikasi" (tidak pernah ditampilkan sebagai dapat diperdagangkan). Harga terakhir tidak pernah mengisi harga limit. Beli menampilkan `buyingPower` (bukan saldo kas), Jual menampilkan `sellableQuantity` (bukan total saham); null tidak pernah ditampilkan sebagai nol (tanpa posisi = "0 lembar (tidak ada posisi)" hanya karena pembacaan posisi berhasil). Kegagalan kas hanya menyentuh Beli; kegagalan posisi hanya menyentuh Jual; retry meminta bacaan itu saja (diuji: satu request).

### 15.6 Target sentuh (TKT-13)
Terukur 13a: "Pasar" 35×44 dan "Jual" (Posisi Anda) 38×44. Perbaikan kecil dan aman, terbatas pada Detail Saham: `min-w-11` (dan `justify-center` pada tautan). Rincian pengukuran ulang di bagian 15.8.

### 15.7 Test
Baru: `ticketModel.test.js` (66, kontrak: jenis order, satuan, ukuran lot, bentuk harga, tradabilitas, aturan Beli vs Jual, tanpa nilai/biaya), `orderTicketForm.integration.test.jsx` (31: data, pengisian, penolakan tanpa pembulatan, tradabilitas, no account/run, kegagalan parsial, kepemilikan salah, A→B, A→B→A, logout, tanpa storage), `ticket.architecture.test.js` diperbarui (aturan 13a diganti sengaja, tidak dilemahkan: berkas, arah dependensi, model murni, tanpa float di model, hook hanya satu bacaan, kunci form, tanpa tulis). Disesuaikan karena perilaku memang berubah: `stockDetail.integration` (satu bacaan kas baru; input kini dapat diisi), `marketRoute` (idem), `orderTicketRoute` (preview dihapus), `market.architecture` (tanpa lazy/preview).

### 15.8 Validasi browser, hasil test, dan keterbatasan
**Browser (Chromium mock, dev server, lalu dimatikan):** login, Detail Saham, ketik harga "5.500" dan lot "5" (terbaca "Rp5.500,00 per lembar" dan "5 lot = 500 lembar"), "1.5" ditolak dan tetap "1.5", ganti ke Jual (kolom kosong, "Bisa dijual 700 lembar"), 8 lot ditolak (melebihi), Review nonaktif; skenario kas 503: "Daya beli belum dapat dimuat." lalu Coba lagi menampilkan Rp3.427.155,50. Pengukuran pada 1440/1280/768/390/320 px: `scrollWidth <= clientWidth` (1425/1425 dan 305/305 pada 1440 dan 320), 0 elemen tiket keluar kartu, tidak ada target aktif < 44 px; "Pasar" 44×44 dan "Jual" Posisi Anda 44×44 (sebelumnya 35×44 dan 38×44). **Hanya jsdom:** logout saat request tertunda, A→B→A, tradabilitas SUSPENDED/DELISTED/HALTED, tanpa akun/run, instrumen tanpa `lotSize`. Pembaca layar nyata NOT TESTED.

**Test (2026-12-16):** suite penuh 155 file, 4.511 test lulus pada tiga run berturut-turut; ESLint bersih; build `VITE_API_MODE=real` bersih, tanpa token mock/preview pada `dist`.

Keterbatasan: kelipatan dan batas harga, perkiraan, dan Review tidak tersedia (kontrak); pembaca layar nyata NOT TESTED; backend nyata NOT EXECUTED; stepper kuantitas sengaja tidak diaktifkan (langkah satu lot secara logika terverifikasi, tetapi ditunda ke keputusan 13c/13d agar tombol −/+ konsisten dengan harga).

## 16. Batch 13c — tinjau order (Review), tanpa pengiriman (READY FOR REVIEW)

**Batas utama:** dialog Review ada sebagai komponen presentasi yang dapat diuji sendiri, tetapi **tidak dapat dicapai dari tiket pelanggan**. Tombol "Tinjau order" tetap nonaktif karena aturan harga (TKT-01) dan perkiraan (TKT-02) belum ada di kontrak. Tidak ada POST `/orders`, reservasi, pembatalan, endpoint baru, atau tampilan sukses. Tombol "Kirim order …" di dialog **selalu nonaktif** (pengiriman = Batch 14).

### 16.1 Verifikasi sumber dan kontrak
OpenAPI dan kode backend dibaca ulang (read-only). **Tidak ada bukti baru** untuk TKT-01 (skema `priceStepRules`/`priceLimit` masih `object`), TKT-02 (tidak ada preview/estimasi order; `estimatedFees` dan `reservedCash` hanya pada respons order yang sudah dikirim), TKT-17 (penerimaan order saat sesi CLOSED tidak dinyatakan), dan TKT-18. Bukti baru yang berbeda: `PlaceOrderRequest.quantity` adalah `integer, minimum: 1` **tanpa maksimum atau format**, sedangkan angka JSON hanya eksak sampai 2^53 − 1; BigInt membuat hitungan FE eksak tetapi bukan bukti server menerima angka sebesar itu (TKT-19). Jumlah di atas 9.007.199.254.740.991 lembar ditolak di FE; batas server tidak diketahui dan mungkin lebih kecil.

### 16.2 Pemetaan FigCraft (dibaca dari berkas; ID dicocokkan dengan nama layar)
| Layar | Isi | Lingkup | Pemetaan |
|---|---|---|---|
| s18 "Tinjau order beli (dialog)" | dialog ±480 px lebar (pada 1440), judul "Tinjau order beli", sub "Periksa sekali lagi sebelum dikirim.", kotak abu: Saham, Sisi, Jenis order, Harga limit, Jumlah "5 lot (500 lembar)", garis, Perkiraan nilai order, Biaya; kotak hijau informasi dana ditahan; tombol "Ubah order" dan "Kirim order" | 13c | `OrderReviewDialog` + `ReviewSummary`; Saham/Sisi/Jenis order/Harga limit/Jumlah dari model Review (kontrak: `Instrument`, `PlaceOrderRequest`); Perkiraan/Biaya/Total = "Belum tersedia" (TKT-02); kotak hijau **tidak ditampilkan** (klaim reservasi belum dibuktikan, TKT-04); "Kirim order beli" nonaktif |
| s36 "Tinjau order jual (dialog)" | sama; Sisi "Jual"; kotak hijau menyebut saham ditahan; tombol "Kirim order jual" | 13c | sama; baris "Bisa dijual" = `sellableQuantity` |
| s19, s37, s38 | order diterima, jual diterima, hasil belum pasti | Batch 14 | tidak dibuat |
Tambahan di luar FigCraft (diperlukan agar jujur): tombol tutup "×", daftar "Yang belum terpenuhi", kalimat alasan pengiriman nonaktif, baris "Harga terakhir (acuan, bukan harga limit)", baris Total, baris Daya beli / Bisa dijual. "Biaya: Dihitung setelah order dikirim" pada FigCraft diganti "Belum tersedia".

### 16.3 Inventaris komponen (Atomic Design, konvensi repositori)
| Komponen | Level | Berkas | Tanggung jawab |
|---|---|---|---|
| `ReviewSummary` | Molekul (baru) | `features/ticket` | daftar `dl` ringkasan Review memakai `TicketRow` dan `MoneyText`; tanpa logika |
| `OrderReviewDialog` | Organisme (baru) | idem | bingkai dialog, fokus, Escape, inert latar; hanya memanggil `onClose` |
| `reviewModel.js` | Model murni (baru) | idem | `buildReview`, `reviewSnapshot`, `isReviewCurrent`; tanpa React/request |
| `ticketModel.js` | Model murni (diperluas) | idem | `checks` (10 pemeriksaan), batas kuantitas, `MAX_ORDER_SHARES` |
| `useOrderTicket.js` | Hook (diperluas) | idem | menurunkan `review` setiap render; tidak menyimpannya |
| `OrderReviewPreview.jsx`, `reviewFixture.js` | Pratinjau dev (baru) | idem | data ilustratif; hanya dev + mock |
| `StockDetailRoute` | Route adapter (diubah) | `app/pages` | memuat pratinjau lazy dengan gerbang statis (`?reviewPreview=`) |
Tidak ada atom bersama baru, tidak ada dependensi baru. `OrderTicket` dan `StockDetailPage` tidak mengimpor dialog.

### 16.4 Model Review
`buildReview({instrument, side, evaluation, funds, lastPrice, estimates})` hanya memilih dan memberi label: instrumen (id harus bilangan bulat aman > 0), sisi (BUY/SELL), `LIMIT`/`DAY`, harga limit, lot, lembar (teks eksak), ukuran lot, angka sisi (Daya beli / Bisa dijual), harga terakhir (terpisah), `estimates` {nilai, biaya, total}, `blockers`, `confirmable`. `estimates` adalah **masukan** dari sumber terverifikasi; di aplikasi selalu `null` (tidak ada sumber), sehingga ketiganya "Belum tersedia". Tidak ada perkalian harga × jumlah, biaya, pajak, tick, atau reservasi. null tetap null; "0.00" dari server tetap angka. Status: unavailable > invalid > incomplete > contract-pending > ready; `ready` butuh tiket layak **dan** tiga perkiraan; `confirmable` adalah literal `false`.

### 16.5 Kelayakan Review (10 pemeriksaan)
`inputSyntax`, `quantityUnit`, `instrumentIdentity`, `tradability`, `accountRun`, `priceRule`, `priceLimit`, `funding`, `estimates`, lalu `reviewEligible`. Nilai: verified / invalid / incomplete / unverified (data kurang) / pending (kontrak belum menyatakan). Hari ini: `priceRule`, `priceLimit`, `estimates` = pending; `funding` BUY = pending (kecukupan butuh biaya), SELL = verified bila lembar ≤ `sellableQuantity`. Tidak ada syarat yang dihapus agar Review aktif; aturan yang hilang tidak dibaca sebagai lulus. **Penghalang aktivasi tepat:** TKT-01 (skema aturan harga) dan TKT-02 (perkiraan praorder); setelah keduanya terverifikasi masih perlu keputusan menyambungkan tombol (13d) dan Batch 14 untuk pengiriman.

### 16.6 Aksesibilitas dialog
`role="dialog"`, `aria-modal`, dinamai judulnya, dideskripsikan kalimat pertamanya; fokus awal pada "Ubah order" (aksi aman); Tab/Shift+Tab tetap di dalam (tombol kirim nonaktif dilewati); Escape, "×" (nama "Tutup peninjauan order") dan "Ubah order" memanggil `onClose`; klik latar tidak menutup; latar diberi `inert` dan gulir `body` dihentikan selama terbuka, dipulihkan saat tutup; fokus kembali ke kontrol pembuka. jsdom tidak mengimplementasikan efek `inert`: hanya atributnya yang jadi bukti di jsdom, perilakunya diukur di browser. **REAL SCREEN READER — NOT TESTED.**

### 16.7 Siklus status Review
Review **diturunkan** di setiap render dari form dan data saat ini, tidak disimpan; maka tidak bisa hidup lebih lama dari konteksnya. `reviewSnapshot`/`isReviewCurrent` (nilai pembanding, bukan penyimpanan) membuktikan kedaluwarsa pada: akun, run, instrumen, sesi login, sisi, harga, jumlah, angka sisi, angka hilang, status perdagangan HALTED/tidak dikenal/SUSPENDED. Jawaban kas yang terlambat dari akun A tidak muncul; A→B→A tidak memulihkan A; logout dan login ulang mulai kosong. Jawaban kas yang basi (refresh gagal) tidak dipakai Review (`stale` → null). Tanpa storage, tanpa state global baru.

### 16.8 Transparansi finansial
Harga limit yang diketik, harga terakhir (acuan, berlabel), perkiraan, dan nilai resmi backend adalah hal berbeda; Review tidak pernah menukar harga terakhir dengan harga limit, tidak memakai `estimatedFees` dari respons order sebagai perkiraan, tidak ada rumus komisi, dan tidak ada "Total yang dibayar" selama total tidak diketahui. Sintaks valid tidak ditampilkan sebagai persetujuan bisnis (status `contract-pending`).

### 16.9 Isolasi pratinjau dan produksi
Pratinjau `?reviewPreview=buy|sell|buy-pending|sell-pending|missing` hanya pada server dev mode mock: nama parameter, daftar varian, dan impor lazy berada di dalam satu ekspresi statis (`import.meta.env.DEV && mode mock ? {…} : null`) sehingga hilang dari build; token `REVIEW_PREVIEW`, `reviewPreview`, `OrderReviewPreview`, `2754125` ditambahkan ke `productionIsolation.test`. Temuan nyata saat membangun: parameter yang dibaca di luar gerbang bocor ke bundel produksi dan tertangkap `productionIsolation.test`; diperbaiki dengan memindahkannya ke dalam ekspresi bergerbang. Karena tidak ada impor dialog dari aplikasi pelanggan, kode dialog tidak ada dalam bundel produksi sama sekali (bukti di laporan).

### 16.10 Test, validasi browser, keterbatasan
**Browser (Chromium, dev server mode mock, lalu dimatikan; pratinjau `?reviewPreview=`):** dialog 480 px pada ≥ 768 px (sama dengan FigCraft), 358 px pada 390, 273 px pada 320; `scrollWidth <= clientWidth` pada 1440/1280/768/390/320 (1440/1440, 1280/1280, 768/768, 390/390, 320/320); 0 teks keluar dialog; tombol "×" 44×44, "Ubah order" 130×44, "Kirim order" 163×44 (nonaktif), tidak tumpang tindih; pada 320×640 isi lebih tinggi dari layar (885 px; varian dengan penghalang 1.149 px) sehingga dialog bergulir di dalam dan latar tidak bergulir (`body overflow: hidden`). Fokus awal "Ubah order"; Tab pindah ke "×"; Escape menutup, menghapus parameter, memulihkan gulir dan menghapus `inert` (0 simpul tersisa). **Keterbatasan terukur:** pada 320×640 dengan varian terpanjang, fokus awal pada "Ubah order" menggulir "×" keluar layar (tetap terjangkau lewat gulir, Tab, Escape, atau "Ubah order"). Pemulihan fokus ke pembuka diuji di jsdom, bukan browser. Pembaca layar nyata NOT TESTED.

**Test (2026-12-16):** suite penuh 158 file, 4.584 test lulus pada tiga run berturut-turut (baseline terverifikasi sebelumnya 155 file, 4.511; ditambah 71+ test baru: `reviewModel.test.js` 33, `OrderReviewDialog.test.jsx` 18, `reviewLifecycle.integration.test.jsx` 10, `ticketModel.test.js` +5, `orderTicketRoute.test.jsx` +4, arsitektur +3). Satu seri tiga run sebelumnya gagal pada run kedua pada dua test di luar tiket (`dashboardRoute.test`, `ordersPolling.integration.test`; keduanya lulus terisolasi, 51 test): kelas yang sama dengan F-17/F-25 (waktu di bawah beban); tidak dihubungkan dengan perubahan 13c dan tidak ada timeout yang dinaikkan; seri berikutnya tiga run bersih. ESLint bersih; build `VITE_API_MODE=real` bersih tanpa token mock/pratinjau/angka ilustratif; kode dialog **tidak ada** pada bundel produksi (tidak ada impor dari aplikasi pelanggan); `reviewModel.js` ada karena dipakai hook.

Keterbatasan: Review tidak dapat dicapai dari tiket sampai TKT-01/02 terverifikasi dan tombol disambungkan; stepper (TKT-16) tetap nonaktif; kotak informasi reservasi FigCraft tidak ditampilkan (TKT-04/21); pembaca layar nyata NOT TESTED; backend nyata NOT EXECUTED.


## 17. Batch 13d — hardening akhir (APPROVED)

Tidak ada fungsi trading baru: Review tetap tidak dapat dicapai dari tiket pelanggan (TKT-01/02/20), tidak ada POST `/orders`, reservasi, pembatalan, atau hasil palsu. Batch 14 tidak dimulai.

### 17.1 Verifikasi sumber
Baseline sebenarnya diukur sebelum perubahan: 158 file, 4.584 test lulus (56,7 dtk). OpenAPI dan kode backend (read-only) **tidak memberi bukti baru** untuk TKT-01/02/17/18/19: `priceStepRules`/`priceLimit` masih `object` tanpa skema; tidak ada endpoint estimasi; `quantity` masih `integer, minimum 1` tanpa maksimum; arti `CLOSED` bagi penerimaan order tetap tidak ditetapkan. Tidak ada kontradiksi baru. `backend-dependencies.md` tidak diubah.

### 17.2 Perubahan
| Berkas | Perubahan | Alasan / bukti |
|---|---|---|
| `OrderReviewDialog.jsx` | Fokus awal ke **judul** (`h2`, `tabindex=-1`, bukan tab stop); Shift+Tab dari judul ke kontrol terakhir | Di 320×640 fokus pada "Ubah order" menggulirkan "×" keluar layar (`closeVisible=false`). Setelah perubahan, `closeVisible=true` pada kelima varian di semua lebar; pembaca layar memulai dari judul |
| `ticketModel.js` `parseLimitPrice` | Spasi/tab/baris baru pada harga **ditolak dengan alasan**, tidak lagi dipangkas | Pembaca uang bersama (`parseMoneyInput`) memangkas ujung teks, sehingga " 5.500" diterima diam-diam; kolom lot sudah menolak spasi. Util bersama tidak diubah |
| `StepperField.jsx` | Tombol −/+ 44 px dan jarak 4 px di bawah `sm` (48 px/8 px di atasnya) | Harga 12 karakter terpotong di dalam kolom pada 320 px (lebar kolom 119 px); kini 135 px dan "1.234.567,50" muat |
| Test | +10 test (harga: spasi, notasi ilmiah, batas 13 digit, pembacaan "5.500" vs "5.5"; dialog: fokus judul, tidak ada tab stop tambahan, Shift+Tab dari judul) | tidak ada asersi dilemahkan; 3 asersi fokus diganti dengan padanan yang lebih ketat |

### 17.3 Audit yang tidak memerlukan perubahan (terbukti oleh test yang ada)
Tradabilitas (SUSPENDED/DELISTED/HALTED/tidak dikenal/tanpa quote tidak pernah layak; CLOSED = unverified), BigInt eksak dan batas 2^53−1 (`MAX_ORDER_SHARES`, TKT-19 tetap CONTRACT PENDING; batas server tidak diketahui), tidak ada null→0 atau biaya/pajak/tick karangan, `ready` tidak pernah tercapai dari tiket, siklus Review diturunkan setiap render (tidak disimpan; tidak ada storage), arsitektur Atomic Design (test arsitektur lulus tanpa perubahan). TKT-18: pembacaan "Dibaca sebagai Rp5.500,00 per lembar." sudah tampil di bawah kolom harga pada tiket; "5.5" ditolak, bukan ditafsirkan ulang.
Live region: hanya `notice` dan daftar penghalang dialog memakai `role=status`; ketikan tidak membacakan ulang daftar syarat tiket.

### 17.4 Stabilitas test (F-17, F-25, kegagalan baru)
- **Direproduksi** di bawah beban CPU buatan (48 proses pembakar CPU di mesin 24 inti; tanpa mengubah kode/timeout): 1 dari 3 run empat berkas gagal di `dashboardRoute.test` pertama dengan `Unable to find an element with the text: Rp10.494.128,00` (1828 ms).
- Run penuh ke-3 pada seri akhir 13d gagal pada **test F-17 sendiri** (`dashboardData.integration`: "every card shows what the mock API answered") dengan pesan identik. Jadi F-17, `dashboardRoute.test`, dan `ordersPolling.integration.test` menunjukkan gejala yang sama.
- **Mekanisme (didukung bukti, belum bukti penuh):** semua kegagalan adalah `findBy*` pertama setelah render penuh aplikasi di dalam file; batas bawaan Testing Library adalah 1000 ms (bukan batas 5 dtk Vitest), dan render pertama (modul, MSW, beberapa pembacaan) melewati 1 dtk di bawah beban. F-25 adalah varian batas 5 dtk dari kelas yang sama.
- **Tidak ada perbaikan diterapkan**: satu-satunya perbaikan yang diketahui adalah batas eksplisit atau pemanasan, dan itu keputusan pemilik; tidak ada timeout dinaikkan, tidak ada test dilewati atau asersinya dikurangi. Dicatat sebagai F-26 (OPEN).

### 17.5 Validasi browser (Chromium, mock, dev)
Lebar 1440/1280/768/390/320 × lima varian Review + tiket Beli/Jual dengan harga/jumlah panjang, tidak valid, dan kosong: `scrollWidth ≤ clientWidth` di semua kombinasi; dialog 480 px (≥768), 358/343 px (390), 273 px (320) dan menggulir di dalam; tombol 44×44 (×), 130×44, 163×44 (nonaktif); `closeVisible=true` di 320×640; satu `h1`. Keyboard nyata (tombol Tab/Shift+Tab/Escape): judul → "×" → "Ubah order" → "×" (membungkus) → Shift+Tab → "Ubah order"; Escape menutup, menghapus parameter, `inert=0`, gulir dipulihkan. Satu-satunya elemen daun yang lebih lebar dari kotaknya adalah `legend` sr-only (1 px, disengaja). Harga ≥14 karakter di 320 px menggulir di dalam kolom (TKT-24). Fokus kembali ke pembuka hanya diuji di jsdom (pratinjau dibuka lewat alamat, tanpa pembuka). **REAL SCREEN READER — NOT TESTED.**

### 17.6 Hasil
ESLint bersih; build `VITE_API_MODE=real` bersih (tanpa token mock/pratinjau/dialog/angka ilustratif); suite penuh 3 run: 158 file, 4.594 test (lulus, lulus, **1 gagal** pada test F-17 di run ke-3; lihat 17.4).

### 17.7 Prasyarat Batch 14 (tidak berubah)
TKT-01 dan TKT-02 terverifikasi (atau keputusan tertulis), TKT-17 (CLOSED), TKT-19 (batas jumlah), keputusan menyambungkan tombol Review; lalu kontrak pengiriman (kunci idempoten, galat, pemulihan) sebelum POST `/orders`.

## 18. Batch 13d follow-up — investigasi F-17 / F-25 / F-26

Hanya test dan dokumen; tidak ada kode produksi, fitur, atau batas global yang berubah.

### 18.1 Konfigurasi aktual
`vitest.config`: jsdom, satu `setupFiles` (`cleanup()` dan `vi.restoreAllMocks()` setelah tiap test), tanpa `testTimeout`/`asyncUtilTimeout` global (bawaan: 5000 ms per test, 1000 ms per `findBy*`/`waitFor`). `setupMockServer()`: `listen` sebelum file, `resetHandlers` + reset skenario/simulasi/auth/ID setelah tiap test, `close` setelah file. `renderApp` merender rute asli di `MemoryRouter`. `ordersPolling` memakai timer nyata dan jam mock sendiri (tanpa fake timers) dengan reset di `beforeEach`/`afterEach`. Tidak ditemukan kebocoran handler, timer, sesi, atau poller antar test; isolasi benar.

### 18.2 Klasifikasi
| Test | Gejala | Bukti | Dugaan sebab | Keyakinan |
|---|---|---|---|---|
| `dashboardRoute` test pertama | `findByText('Rp10.494.128,00')` habis 1000 ms | direproduksi 1/3 di bawah 48 pembakar (1828 ms); render dingin 766/806/1027 ms di run penuh biasa | render pertama (cold) Beranda ≈ batas 1000 ms; tes disinkronkan dengan benar (menunggu teks yang menjadi bukti) | Tinggi |
| `dashboardData.integration` (F-17) | idem | gagal sekali pada run penuh 13d; test pertama berdurasi 1.680–1.822 ms | sama | Tinggi |
| `ordersPolling.integration` test pertama | heading "Order / 0010" habis 1000 ms (sekali, 13c) | tidak direproduksi; render dingin rute terukur 263–297 ms (run penuh), 110–204 ms (terisolasi/24 pembakar) | belum diketahui; ruang 3–4× di semua pengukuran | Rendah |
| `mainSessionGate` (F-25) | `TestTimeoutError` 5059 ms sekali (12d) | tidak direproduksi; 1.217–1.282 ms di dua run penuh; tanpa `findBy` | batas test 5 dtk, mekanisme berbeda; dugaan beban belum terbukti | Rendah |
Bukan bug aplikasi (nilai benar saat menunggu cukup; probe dengan batas 20 dtk lulus 100%).

### 18.3 Pengukuran
Probe sementara (dihapus) mengukur waktu sampai asersi pertama: sendirian 327–389 ms (dingin), 12 pembakar 364–401, 24 pembakar 183–573; **di run penuh 24 worker: 1027, 806, 766 ms** (satu run melewati 1000 ms). Run empat berkas dengan 24 pembakar: 5/5 lulus sebelum perbaikan (tidak reproduksi; 48 pembakar sebelumnya 1/3 gagal). Tidak ada klaim stabilitas dari run yang lulus.

### 18.4 Keputusan batas tunggu (Task D)
Syarat dipenuhi hanya untuk dua asersi: tersinkronisasi benar; asinkron sah (beberapa pembacaan); bukti margin tidak cukup pada beban kerja wajar (run penuh biasa 1027 ms > 1000 ms, ditambah dua kegagalan run penuh nyata); terbatas pada asersi itu; hasil yang diverifikasi sama; tidak menyembunyikan galat.
| Berkas | Asersi | Batas semula | Batas baru | Alasan |
|---|---|---|---|---|
| `dashboardRoute.test.jsx` | `findByText('Rp10.494.128,00')` pertama di `dashboard()` | 1000 ms | 3000 ms (`FIRST_RENDER_WAIT`) | ±3× waktu terburuk terukur, di bawah batas test 5 dtk |
| `dashboardData.integration.test.jsx` | `loaded()` | 1000 ms | 3000 ms | sama |
Tidak diubah: `ordersPolling` (bukti kurang), `mainSessionGate` (tanpa `findBy`, ruang 4×), batas global, pemanasan render (dilarang).

### 18.5 Hasil
Terisolasi: 12, 13, 39, 1 test lulus; bersama 65 lulus (28 dtk); 24 pembakar setelah perbaikan 5/5 lulus (sebelumnya juga 5/5: tidak membedakan); suite penuh 3 run: 158 file / 4.594 test, **3 lulus** (52,6/51,7/52,4 dtk). Run penuh sebelum perbaikan (13d) tetap tercatat 2 lulus, 1 gagal. ESLint bersih, build `VITE_API_MODE=real` bersih. Beban: pembakar CPU `node` sebanyak 12–24 (bukan 48), maksimum 200 dtk; belum ada jaminan stabilitas. F-17/F-26 tetap OPEN-MITIGATED, F-25 OPEN.
