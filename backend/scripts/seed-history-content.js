/**
 * Who the made-up customers of `npm run seed:history` are, and what they write. Data only, plus the
 * two small pure functions that decide a price during the day (tested in test/unit/seedHistory.test.js).
 */
import { draw } from '../src/modules/simulator/simulator.rules.js';
import { tickFor } from '../src/modules/trading/trading.rules.js';

/**
 * How a kind of customer trades.
 *   activity   chance to trade on a trading day        buys      most new buys on such a day
 *   part       share of the free cash per buy          holdings  most stocks at once
 *   gain/loss  sells above / below this result (a fraction of the average price)
 *   trim       chance to sell anyway                   patient   chance of a limit away from the market
 *   cancel     chance to cancel a patient order        evening   chance to order after the close
 *   answers    risk questionnaire, q1 to q5
 */
export const STYLES = {
  TRADER: { activity: 0.5, buys: 2, part: [0.08, 0.25], holdings: 6, gain: 0.045, loss: 0.03, trim: 0.08, patient: 0.3, cancel: 0.45, evening: 0.06, answers: 'CACCC' },
  SWING: { activity: 0.2, buys: 2, part: [0.1, 0.3], holdings: 7, gain: 0.11, loss: 0.07, trim: 0.05, patient: 0.4, cancel: 0.3, evening: 0.12, answers: 'BBBCB' },
  INVESTOR: { activity: 0.07, buys: 3, part: [0.12, 0.3], holdings: 10, gain: 0.45, loss: 0.35, trim: 0.03, patient: 0.5, cancel: 0.1, evening: 0.2, answers: 'BCCBB' },
  BEGINNER: { activity: 0.1, buys: 1, part: [0.02, 0.08], holdings: 4, gain: 0.07, loss: 0.12, trim: 0.12, patient: 0.35, cancel: 0.5, evening: 0.25, answers: 'ABBAA' },
  BIG: { activity: 0.1, buys: 1, part: [0.5, 0.9], holdings: 4, gain: 0.09, loss: 0.08, trim: 0.05, patient: 0.3, cancel: 0.2, evening: 0.05, answers: 'CBCCC' },
};

const person = (name, style, start, topUp, likes, extra = {}) => ({ username: `sim.${name.toLowerCase()}`, name, style, start, topUp, likes: likes.split(' '), ...extra });

/**
 * `topUp`: rupiah (in millions) added every month, 0 = never. `reset`: starts again with a fresh run.
 * `stop`: has not traded since. `bio`: has a public profile. `seeded`: the template made this customer.
 */
export const CUSTOMERS = [
  person('Budi', 'SWING', '2026-03-09', 10, 'BNSA BMDK TLNK PNGN SURY LGMR SEHT KPSB', { seeded: true, activity: 0.38, bio: 'x' }),
  person('Sari', 'INVESTOR', '2026-03-09', 5, 'BMDK BNSA BSYN TLNK JLTN', { seeded: true, activity: 0.14, bio: 'x' }),
  person('Bagas', 'TRADER', '2025-01-06', 0, 'BDGC HTWN SURY LGMR KRGO DGTL', { bio: 'Trader harian. Catatan pribadi, bukan ajakan.' }),
  person('Citra', 'INVESTOR', '2025-01-08', 5, 'BNSA BMDK TLNK OTKB SEHT', { bio: 'Menabung saham tiap gajian sejak 2025.' }),
  person('Hendra', 'BIG', '2025-01-13', 25, 'BNSA TMBG LGMR OTKB TLNK', { bio: 'Fokus saham besar yang mudah diperjualbelikan.' }),
  person('Dewi', 'SWING', '2025-01-20', 3, 'SEHT FRMA PNGN RTLM KPSB', { bio: 'Suka saham konsumer dan kesehatan.' }),
  person('Rangga', 'TRADER', '2025-02-03', 0, 'TMBG LGMR KRGO SURY GRYA', { reset: '2025-09-15', bio: 'Pernah mulai dari awal. Belajar lagi dari disiplin.' }),
  person('Maya', 'INVESTOR', '2025-02-10', 4, 'TLNK JLTN BNSA LMNS PNGN'),
  person('Fajar', 'SWING', '2025-02-24', 2, 'SURY TMBG LMNS LGMR', { bio: 'Mengikuti sektor energi.' }),
  person('Intan', 'BEGINNER', '2025-03-05', 1, 'BNSA PNGN TLNK', { stop: '2025-08-29' }),
  person('Yoga', 'TRADER', '2025-03-17', 5, 'BDGC GRYA HTWN KRGO MPLS', { bio: 'Saham kecil, posisi kecil.' }),
  person('Kartika', 'INVESTOR', '2025-04-14', 8, 'BMDK BSYN SEHT JLTN OTKB', { bio: 'Portofolio pensiun, jarang transaksi.' }),
  person('Reza', 'SWING', '2025-04-21', 0, 'OTKB SMNC RTLM KRGO DGTL'),
  person('Nadia', 'BEGINNER', '2025-05-05', 1, 'BSYN SEHT FRMA', { bio: 'Baru mulai belajar saham. Banyak bertanya!' }),
  person('Galih', 'BIG', '2025-05-19', 0, 'LGMR TMBG BMDK KPSB'),
  person('Laras', 'SWING', '2025-06-02', 3, 'RTLM PNGN KPSB OTKB HTWN', { bio: 'Analisis sederhana, jurnal rapi.' }),
  person('Dimas', 'TRADER', '2025-06-16', 2, 'BDGC SURY LGMR BNSA MPLS', { reset: '2026-04-20', bio: 'Suka saham yang ramai.' }),
  person('Fitri', 'INVESTOR', '2025-07-01', 2, 'BSYN BNSA TLNK SEHT', { bio: 'Investor syariah.' }),
  person('Wahyu', 'SWING', '2025-07-14', 0, 'JLTN LMNS SMNC GRYA'),
  person('Oki', 'BEGINNER', '2025-07-28', 0, 'DGTL HTWN BDGC', { stop: '2026-02-27' }),
  person('Tiara', 'SWING', '2025-08-11', 4, 'SEHT LGMR BMDK RTLM', { bio: 'Swing dua sampai empat minggu.' }),
  person('Lukman', 'INVESTOR', '2025-08-25', 10, 'TLNK BNSA BMDK OTKB JLTN'),
  person('Satria', 'TRADER', '2025-09-08', 0, 'LGMR KRGO TMBG BDGC HTWN', { bio: 'Cut loss dulu, analisis belakangan.' }),
  person('Rahma', 'BEGINNER', '2025-09-22', 1, 'BNSA BSYN FRMA PNGN', { bio: 'Ibu rumah tangga yang belajar investasi.' }),
  person('Bayu', 'SWING', '2025-10-06', 2, 'SURY LMNS TMBG KPSB', { bio: 'Energi bersih dan komoditas.' }),
  person('Vina', 'INVESTOR', '2025-10-20', 6, 'SEHT FRMA PNGN RTLM BMDK'),
  person('Joko', 'BIG', '2025-11-10', 15, 'BNSA BMDK TLNK LGMR', { bio: 'Mantan karyawan pabrik, sekarang fokus investasi.' }),
  person('Putri', 'BEGINNER', '2025-11-24', 1, 'BDGC MPLS HTWN'),
  person('Eka', 'SWING', '2025-12-08', 3, 'KRGO OTKB GRYA SMNC', { bio: 'Properti dan logistik.' }),
  person('Damar', 'TRADER', '2026-01-12', 3, 'LGMR SURY MPLS BDGC BNSA', { bio: 'Belajar trading lewat uang virtual.' }),
  person('Gita', 'INVESTOR', '2026-01-19', 4, 'BNSA TLNK SEHT JLTN BSYN'),
  person('Taufik', 'SWING', '2026-02-02', 0, 'TMBG SMNC LMNS KPSB'),
  person('Salsa', 'BEGINNER', '2026-02-16', 1, 'BNSA PNGN SEHT', { bio: 'Mahasiswi, menabung saham kecil-kecilan.' }),
  person('Adi', 'SWING', '2026-03-16', 5, 'BMDK OTKB RTLM LGMR', { bio: 'Disiplin dengan rencana.' }),
  person('Hana', 'INVESTOR', '2026-04-06', 3, 'BSYN SEHT TLNK'),
  person('Yuni', 'BEGINNER', '2026-05-11', 1, 'PNGN RTLM FRMA'),
  person('Zaki', 'TRADER', '2026-06-08', 0, 'MPLS BDGC LGMR KRGO HTWN', { bio: 'Baru ikut simulasi, langsung ketagihan jurnal.' }),
  person('Indah', 'SWING', '2026-07-20', 2, 'SEHT KPSB BNSA OTKB'),
  person('Nanda', 'BEGINNER', '2026-09-07', 1, 'BNSA TLNK BSYN', { bio: 'Pemula, mulai September 2026.' }),
  person('Ayu', 'SWING', '2026-10-12', 4, 'LGMR BMDK SURY KRGO'),
];

export const TOPICS = [
  ['strategi', 'Strategi', 'Rencana masuk, keluar dan ukuran posisi.'],
  ['jurnal-trading', 'Jurnal trading', 'Catatan transaksi dan pelajaran darinya.'],
  ['konsumer', 'Konsumer & kesehatan', 'Diskusi saham barang konsumen dan kesehatan.'],
];

/**
 * Posts. `about: 'STOCK'` posts are about one stock the author follows and get true numbers:
 * f.sym, f.name, f.price, f.month (change in 20 trading days, e.g. "naik 6,2%"), f.up, f.high (20-day high), f.low.
 * `kind` chooses the replies that fit.
 */
export const POSTS = [
  { kind: 'STOCK', about: 'STOCK', topics: ['strategi'], make: (f) => ({ title: `${f.sym} ${f.month} dalam 20 hari bursa`, body: `Harga penutupan terakhir ${f.price}. Dalam 20 hari bursa ${f.sym} ${f.month}. Rentangnya ${f.low} sampai ${f.high}. Saya belum menambah posisi, menunggu harga keluar dari rentang ini.`, investmentHorizon: '1 sampai 3 bulan', riskStatement: 'Harga bisa menembus batas bawah rentang. Kalau itu terjadi, rencana ini batal.' }) },
  { kind: 'STOCK', about: 'STOCK', topics: ['jurnal-trading'], make: (f) => ({ title: `Catatan minggu ini: ${f.sym}`, body: `Saya memantau ${f.name}. Penutupan terakhir ${f.price}, ${f.month} dibanding sebulan lalu. Rencana saya sederhana: beli sedikit di dekat ${f.low}, jual sebagian di dekat ${f.high}.`, riskStatement: 'Rentang harga masa lalu belum tentu terulang.' }) },
  { kind: 'STOCK', about: 'STOCK', topics: ['strategi'], make: (f) => ({ title: f.up ? `Terlambat masuk ${f.sym}?` : `${f.sym} turun, menarik atau jebakan?`, body: f.up ? `${f.sym} sudah ${f.month}. Saya tidak mau mengejar harga. Kalau kembali ke sekitar ${f.low} saya pertimbangkan lagi, kalau tidak ya sudah, masih ada saham lain.` : `${f.sym} ${f.month} dan sekarang di ${f.price}. Murah belum tentu bagus. Saya mau baca laporan keuangannya dulu sebelum memutuskan.` }) },
  { kind: 'STOCK', about: 'STOCK', topics: [], make: (f) => ({ title: `Kenapa saya menyimpan ${f.sym}`, body: `Alasan saya menyimpan ${f.name}: usahanya mudah saya pahami dan sahamnya ramai diperdagangkan, jadi gampang keluar kalau rencana berubah. Harga sekarang ${f.price}.`, thesis: 'Usaha yang mudah dipahami dan saham yang mudah diperjualbelikan.', riskStatement: 'Kinerja perusahaan bisa memburuk dan harga ikut turun.', investmentHorizon: 'Lebih dari 1 tahun' }) },
  { kind: 'STOCK', about: 'STOCK', topics: ['jurnal-trading'], make: (f) => ({ title: `Evaluasi posisi ${f.sym}`, body: `Sebulan ini ${f.sym} ${f.month}. Batas rugi saya tetap 7% di bawah harga beli dan tidak saya geser. Kalau kena, saya keluar dan mencatat alasannya.` }) },
  { kind: 'STOCK', about: 'STOCK', topics: [], make: (f) => ({ title: `Level yang saya perhatikan di ${f.sym}`, body: `Dua angka saja: ${f.low} dan ${f.high}. Itu titik terendah dan tertinggi 20 hari bursa terakhir. Di antara keduanya saya diam. Sekarang harganya ${f.price}.` }) },
  { kind: 'STOCK', about: 'STOCK', topics: ['strategi'], make: (f) => ({ title: `Rencana saya untuk ${f.sym}`, body: `Masuk bertahap dalam tiga order, bukan sekaligus. Order pertama di sekitar ${f.price}, sisanya hanya kalau harga turun ke dekat ${f.low}. Kalau malah naik, saya cukup dengan posisi kecil.`, thesis: 'Masuk bertahap mengurangi risiko salah waktu.', riskStatement: 'Kalau harga terus turun, posisi rata-rata tetap rugi.' }) },
  { kind: 'STOCK', about: 'STOCK', topics: [], make: (f) => ({ title: f.up ? `${f.sym} mulai ramai lagi` : `${f.sym} masih lesu`, body: `${f.name} ${f.month} dalam sebulan. ${f.up ? 'Menarik, tapi saya mau lihat apakah pembelinya bertahan minggu depan.' : 'Belum ada tanda berbalik, jadi saya hanya memantau.'} Ada yang mengikuti saham ini juga?` }) },
  { kind: 'STOCK', about: 'STOCK', topics: ['jurnal-trading'], make: (f) => ({ title: `Pelajaran dari ${f.sym}`, body: `Bulan ini ${f.sym} ${f.month}. Kesalahan saya: menaruh limit terlalu jauh sehingga order tidak terisi, lalu mengejar harga. Lain kali saya tentukan harga sebelum pasar buka dan membiarkannya.` }) },
  { kind: 'ASK', about: null, topics: ['pemula'], make: () => ({ title: 'Kenapa saham yang baru saya beli belum bisa dijual?', body: 'Kemarin order beli saya sudah terisi, tapi hari ini jumlah yang bisa dijual masih nol. Apakah ini kesalahan aplikasi atau memang begitu?' }), answer: 'T2' },
  { kind: 'ASK', about: null, topics: ['pemula'], make: () => ({ title: 'Order saya hanya terisi sebagian', body: 'Saya pesan 300 lot, tapi yang terisi baru separuh. Sisanya bagaimana? Apakah otomatis lanjut besok?' }), answer: 'PARTIAL' },
  { kind: 'ASK', about: null, topics: ['pemula'], make: () => ({ title: 'Lebih baik beli sekaligus atau dicicil?', body: 'Saya punya dana yang tidak dipakai beberapa tahun ke depan. Teman-teman biasanya beli sekaligus atau dicicil tiap bulan? Mohon pengalamannya.' }), answer: 'DCA' },
  { kind: 'ASK', about: null, topics: ['pemula'], make: () => ({ title: 'Berapa saham yang ideal di portofolio?', body: 'Portofolio saya sekarang isinya dua saham bank semua. Apakah terlalu sedikit? Kalau ditambah, sebaiknya dari sektor yang berbeda?' }), answer: 'DIVERSIFY' },
  { kind: 'ASK', about: null, topics: ['pemula'], make: () => ({ title: 'Biaya jual kok lebih besar dari biaya beli?', body: 'Saya bandingkan dua konfirmasi transaksi dengan nilai hampir sama. Potongan waktu jual lebih besar. Ada komponen apa saja di sana?' }), answer: 'FEES' },
  { kind: 'ASK', about: null, topics: ['strategi'], make: () => ({ title: 'Bagaimana menentukan batas rugi?', body: 'Saya sering menjual terlalu cepat, lalu harganya naik lagi. Apakah teman-teman memakai persentase tetap atau melihat grafik?' }), answer: 'STOP' },
  { kind: 'LEARN', about: null, topics: ['pemula'], make: () => ({ title: 'Istilah lot, untuk yang baru mulai', body: 'Satu lot berisi 100 lembar. Jadi kalau harga saham 2.000 rupiah, satu lot nilainya 200.000 rupiah, belum termasuk biaya. Order selalu dalam kelipatan lot.' }) },
  { kind: 'LEARN', about: null, topics: ['strategi'], make: () => ({ title: 'Ukuran posisi lebih penting dari tebakan arah', body: 'Kalau satu transaksi memakai seperempat dana dan rugi 8%, portofolio turun 2%. Kalau memakai semua dana, turunnya 8%. Saya menghitung ini dulu sebelum memilih saham.' }) },
  { kind: 'LEARN', about: null, topics: ['jurnal-trading'], make: () => ({ title: 'Isi jurnal trading saya', body: 'Lima kolom saja: tanggal, saham, alasan masuk, alasan keluar, dan pelajaran. Setelah tiga bulan baru kelihatan pola kesalahan saya: terlalu sering masuk di jam pertama.' }) },
  { kind: 'LEARN', about: null, topics: ['strategi'], make: () => ({ title: 'Saya berhenti melihat harga tiap jam', body: 'Dulu saya membuka aplikasi puluhan kali sehari dan banyak transaksi yang tidak perlu. Sekarang cukup dua kali: sebelum makan siang dan sebelum penutupan. Hasilnya lebih tenang.' }) },
  { kind: 'LEARN', about: null, topics: ['pemula'], make: () => ({ title: 'Order limit di luar jam bursa', body: 'Order yang dikirim malam hari masuk antrean dan baru aktif besok pagi. Cek lagi harganya sebelum pasar buka, karena kabar semalam bisa mengubah harga pembukaan.' }) },
  { kind: 'LEARN', about: null, topics: ['konsumer'], make: () => ({ title: 'Saham konsumer tidak selalu aman', body: 'Banyak yang bilang saham konsumer tahan banting. Kenyataannya tetap bisa turun belasan persen dalam setahun. Lihat pertumbuhan penjualan, jangan hanya nama besarnya.' }) },
  { kind: 'LEARN', about: null, topics: ['perbankan'], make: () => ({ title: 'Tiga angka yang saya lihat di bank', body: 'Pertumbuhan kredit, kredit bermasalah, dan margin bunga bersih. Kalau kredit tumbuh cepat tapi kredit bermasalah ikut naik, saya lebih hati-hati.' }) },
  { kind: 'LEARN', about: null, topics: ['energi-terbarukan'], make: () => ({ title: 'Energi terbarukan butuh kesabaran', body: 'Proyeknya mahal di depan dan baru menghasilkan beberapa tahun kemudian. Karena itu harga sahamnya banyak bergerak karena harapan, bukan laba tahun ini.' }) },
  { kind: 'DIARY', about: null, topics: ['jurnal-trading'], make: () => ({ title: 'Rugi pertama yang saya terima dengan tenang', body: 'Hari ini saya jual rugi 6% sesuai rencana. Rasanya tetap tidak enak, tapi jauh lebih baik daripada bulan lalu waktu saya menunggu sampai minus 20%.' }) },
  { kind: 'DIARY', about: null, topics: ['jurnal-trading'], make: () => ({ title: 'Setahun simulasi: apa yang berubah', body: 'Dulu saya menilai diri dari untung tiap transaksi. Sekarang dari seberapa sering saya mengikuti rencana. Untungnya tidak besar, tapi keputusannya lebih rapi.' }) },
  { kind: 'DIARY', about: null, topics: [], make: () => ({ title: 'Akhir bulan, waktunya merapikan portofolio', body: 'Saya jual satu saham yang alasannya sudah tidak berlaku dan menambah kas. Tidak ada saham baru bulan ini. Tidak transaksi juga sebuah keputusan.' }) },
];

/** Posts that break the rules, for the moderators' queue: the first two are held by the automatic screening. */
export const BAD_POSTS = [
  { title: 'HTWN pasti naik minggu depan', body: 'Percaya saja, HTWN pasti naik minggu depan. Dijamin untung, beli sebanyak-banyaknya sebelum terlambat!', symbols: ['HTWN'], decision: 'REMOVE', reason: 'Menjanjikan keuntungan pasti. Melanggar aturan komunitas.' },
  { title: 'Gabung grup VIP kami', body: 'Gabung grup VIP, sinyal tiap pagi. Daftar lewat t.me/contoh-grup-vip sekarang juga.', symbols: [], decision: 'REMOVE', reason: 'Promosi grup sinyal berbayar.' },
  { title: 'BDGC sudah di dasar', body: 'BDGC tidak mungkin turun lagi dari sini. Jual semua yang lain dan pindah ke BDGC.', symbols: ['BDGC'], report: 'MISLEADING', decision: 'HIDE', reason: 'Klaim menyesatkan tanpa dasar.' },
  { title: 'Kata orang dalam', body: 'Ada info orang dalam soal MPLS, belum diumumkan. Tunggu saja kabarnya.', symbols: ['MPLS'], report: 'SUSPECTED_INSIDER_INFORMATION', decision: null },
  { title: 'KRGO besok pasti cuan', body: 'KRGO besok pasti cuan, jangan tanya alasannya.', symbols: ['KRGO'], decision: null },
];

export const REPLIES = {
  T2: ['Itu normal. Saham baru bisa dijual setelah penyelesaian, dua hari bursa setelah transaksi (T+2).', 'Bukan kesalahan aplikasi. Kalau beli Senin, penyelesaiannya Rabu, asal tidak ada libur bursa.', 'Lihat status penyelesaian di detail order, tanggalnya tertulis di sana.', 'Dulu saya juga bingung. Terima kasih sudah bertanya, jadi ikut belajar.'],
  PARTIAL: ['Sisanya tetap menunggu sampai bursa tutup. Kalau tidak terisi, order berakhir hari itu dan dananya dilepas lagi.', 'Tidak lanjut otomatis besok. Kalau masih mau, kirim order baru.', 'Order besar memang sering terisi bertahap. Coba dibagi beberapa order.'],
  DCA: ['Saya cicil tiap gajian. Tidak perlu menebak waktu yang tepat.', 'Tergantung orangnya. Kalau mudah panik saat harga turun, dicicil lebih nyaman.', 'Saya bagi tiga: sepertiga sekarang, sisanya dua bulan berikutnya.', 'Yang penting dananya memang tidak dipakai dalam waktu dekat.'],
  DIVERSIFY: ['Dua saham dari sektor yang sama biasanya naik turun bersama. Tambah sektor lain lebih terasa manfaatnya.', 'Saya pegang enam sampai delapan. Lebih dari itu susah dipantau.', 'Jangan menambah saham hanya demi jumlah. Pahami dulu usahanya.'],
  FEES: ['Waktu jual ada pajak penjualan, waktu beli tidak ada. Itu bedanya.', 'Rinciannya ada di konfirmasi transaksi: biaya broker, biaya bursa, dan pajak untuk penjualan.', 'Makanya terlalu sering jual beli itu mahal, walaupun tiap potongannya kecil.'],
  STOP: ['Saya pakai persentase tetap supaya tidak berubah karena emosi.', 'Batasnya saya tentukan sebelum membeli, bukan sesudah harga turun.', 'Kecilkan ukuran posisi, jadi batas ruginya bisa sedikit lebih longgar.', 'Harga naik lagi setelah dijual itu biasa. Yang penting rencananya diikuti.'],
  STOCK: ['Terima kasih angkanya. Saya juga menunggu, belum terburu-buru.', 'Volumenya bagaimana? Kalau sepi saya kurang yakin.', 'Saya sudah punya dari beberapa bulan lalu, belum ada alasan untuk jual.', 'Pendapat saya berbeda, menurut saya kabar baiknya sudah masuk ke harga.', 'Saya setuju menunggu. Lebih baik ketinggalan daripada mengejar.', 'Sudah baca laporan terakhirnya? Bagian utangnya perlu dilihat.', 'Saya keluar minggu lalu, untung tipis. Semoga lancar!'],
  LEARN: ['Penjelasan yang mudah dipahami, terima kasih.', 'Ini yang saya butuhkan waktu baru mulai.', 'Setuju. Sederhana tapi sering dilupakan.', 'Boleh dilanjutkan dengan contoh angka?', 'Saya simpan, untuk dibaca lagi nanti.'],
  DIARY: ['Terima kasih sudah jujur bercerita, jarang ada yang mau menulis ruginya.', 'Sama, saya juga belajar dari rugi.', 'Semangat! Konsisten itu yang paling susah.', 'Saya mau mulai mencatat juga.'],
};

/** Support cases. `about` ties a case to a real order (ended half filled, bought, filled at a better price) or top-up. */
export const CASES = [
  { category: 'TRADING', about: 'PARTIAL', subject: 'Order saya hanya terisi sebagian', message: 'Order saya tidak terisi seluruhnya dan sekarang statusnya berakhir. Apakah dana sisanya sudah kembali?', reply: 'Terima kasih sudah menghubungi kami. Sisa order yang tidak terisi berakhir saat bursa tutup, dan dana yang ditahan untuk sisa itu langsung dilepas.', thanks: 'Sudah saya cek, dananya memang sudah kembali. Terima kasih.', note: 'Dana untuk sisa order sudah dilepas otomatis saat penutupan bursa. Kasus kami tutup.' },
  { category: 'TRADING', about: 'BOUGHT', subject: 'Kapan saham saya bisa dijual?', message: 'Order beli saya sudah terisi, tetapi jumlah yang bisa dijual masih nol.', reply: 'Saham yang baru dibeli bisa dijual setelah penyelesaian, yaitu dua hari bursa setelah transaksi. Tanggalnya ada di detail order.', note: 'Penyelesaian berjalan sesuai jadwal T+2. Tidak ada tindakan lain yang diperlukan.' },
  { category: 'FUNDING', about: 'TRANSFER', subject: 'Isi saldo virtual belum terlihat', message: 'Saya baru mengisi saldo virtual, tetapi daya beli saya tidak bertambah sebesar itu.', reply: 'Saldonya sudah masuk. Daya beli dikurangi dana yang ditahan untuk order beli yang masih aktif dan pembelian yang belum selesai.', thanks: 'Oh begitu, ternyata ada order lama yang masih aktif. Sudah jelas.', note: 'Saldo sudah masuk. Selisihnya adalah dana yang ditahan untuk order aktif.' },
  { category: 'ACCOUNT', subject: 'Cara mulai lagi dari awal', message: 'Portofolio simulasi saya berantakan. Bisakah saya mulai lagi dengan saldo awal?', reply: 'Bisa. Buka Akun, lalu pilih mulai ulang simulasi. Pastikan tidak ada order aktif dan semua transaksi sudah selesai. Riwayat lama tetap tersimpan.', note: 'Kami sudah menjelaskan cara memulai ulang simulasi.' },
  { category: 'TECHNICAL', subject: 'Grafik tidak muncul di ponsel', message: 'Di ponsel saya grafik satu tahun kosong, padahal di laptop muncul.', reply: 'Terima kasih laporannya. Mohon tutup aplikasi, buka lagi, lalu coba rentang satu bulan dahulu. Apakah grafiknya muncul?', thanks: 'Setelah dibuka ulang sudah muncul semua.', note: 'Grafik muncul kembali setelah aplikasi dibuka ulang.' },
  { category: 'TECHNICAL', subject: 'Kode masuk terlambat datang', message: 'Kode masuk lewat e-mail baru sampai setelah beberapa menit dan sudah tidak berlaku.', reply: 'Mohon minta kode baru dan pakai kode yang paling akhir. Periksa juga folder spam.', note: 'Pelanggan sudah bisa masuk dengan kode baru.' },
  { category: 'COMMUNITY', subject: 'Balasan yang kurang sopan', message: 'Ada balasan yang kurang sopan di postingan saya. Bagaimana cara melaporkannya?', reply: 'Buka balasan itu, pilih laporkan, lalu pilih alasannya. Tim moderasi kami akan memeriksanya.', note: 'Cara melaporkan balasan sudah dijelaskan.' },
  { category: 'TRADING', about: 'BETTER', subject: 'Harga terisi berbeda dengan harga limit', message: 'Harga di konfirmasi sedikit berbeda dari harga limit yang saya masukkan. Apakah ini benar?', reply: 'Benar. Harga limit adalah batas terburuk yang Anda terima. Kalau ada harga yang lebih baik, order terisi di harga itu.', thanks: 'Berarti saya malah untung sedikit. Terima kasih penjelasannya.', note: 'Order terisi di harga yang lebih baik dari limit. Tidak ada kesalahan.' },
  { category: 'AI', subject: 'Jawaban asisten kurang lengkap', message: 'Asisten tidak mau menjawab waktu saya tanya saham apa yang harus dibeli.', reply: 'Asisten hanya menjelaskan konsep dan data, dan memang tidak memberi rekomendasi beli atau jual.', note: 'Batasan asisten sudah dijelaskan.' },
  { category: 'OTHER', subject: 'Saran: tema gelap', message: 'Mohon ditambahkan tema gelap supaya nyaman dipakai malam hari.', reply: 'Terima kasih sarannya. Kami teruskan ke tim produk.', note: 'Saran sudah dicatat untuk tim produk.' },
];

const linear = (from, to, part) => from + (to - from) * part;

/**
 * The last price at a moment of a day, in sen: from the open, over the day's high and low, to the
 * close. Always on a valid price step and never outside the day's bar, so the chart and the fills agree.
 * @param {{ symbol: string, date: string, bar: { open: bigint, high: bigint, low: bigint, close: bigint }, stepRules: object, part: number }} input
 *   part: 0 at the opening, 1 at the close
 */
export function priceAt({ symbol, date, bar, stepRules, part }) {
  const { highAt, lowAt } = turningPoints(symbol, date);
  const points = [[0, bar.open], [highAt, bar.high], [lowAt, bar.low], [1, bar.close]].sort((a, b) => a[0] - b[0]);
  const next = Math.max(1, points.findIndex(([at]) => at >= part));
  const [fromAt, from] = points[next - 1];
  const [toAt, to] = points[next];
  const raw = BigInt(Math.round(linear(Number(from), Number(to), (part - fromAt) / (toAt - fromAt))));
  // Rounding down stays at or above the low, because the low itself is on a price step.
  return raw - (raw % tickFor(raw, stepRules));
}

/** When the day's high and low happen (0 = opening, 1 = close). Never at the same moment. */
export function turningPoints(symbol, date) {
  const highAt = 0.08 + 0.8 * draw('high-at', symbol, date);
  const lowAt = 0.08 + 0.8 * draw('low-at', symbol, date);
  return { highAt, lowAt: Math.abs(highAt - lowAt) < 0.02 ? highAt + 0.05 : lowAt };
}
