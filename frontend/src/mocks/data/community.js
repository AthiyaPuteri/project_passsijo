import { deepFreeze } from './freeze.js';

/**
 * The community dataset: public profiles (schema PublicProfile) and published top-level posts, newest first (schema CommunityPost). Fictional people and invented posts; the two newest posts have the words
 * of the FigCraft "Beranda" frame. Plain text only (textFormat PLAIN). Who follows, blocks and reacts is kept in src/mocks/communityState.js, because the customer can change it.
 *
 * ASUMSI: handles, badges, times and the follower numbers of people outside the dataset are invented; every post is PUBLISHED. Raka (userId 1) is the customer of the dataset.
 */
export const profiles = deepFreeze([
  { userId: 1, handle: 'raka_demo', displayName: 'Raka D.', bio: 'Belajar investasi sedikit demi sedikit. Suka mencatat alasan di balik setiap order latihan.', badge: 'NONE', createdAt: '2026-09-14T02:00:00Z', outsideFollowers: 12, outsideFollowing: 7 },
  { userId: 101, handle: 'nadia_p', displayName: 'Nadia P.', bio: 'Pemula yang rajin bertanya. Fokus ke saham bank dan cara memasang limit.', badge: 'NONE', createdAt: '2026-08-03T04:30:00Z', outsideFollowers: 48, outsideFollowing: 31 },
  { userId: 102, handle: 'arif_s', displayName: 'Arif S.', bio: null, badge: 'NONE', createdAt: '2026-10-21T08:15:00Z', outsideFollowers: 9, outsideFollowing: 14 },
  { userId: 103, handle: 'dimas_analis', displayName: 'Dimas W.', bio: 'Analis yang disetujui BIONS. Menulis cara membaca laporan keuangan, bukan rekomendasi pribadi.', badge: 'APPROVED_ANALYST', createdAt: '2026-06-01T03:00:00Z', outsideFollowers: 1284, outsideFollowing: 22 },
]);

const handleOf = new Map(profiles.map((profile) => [profile.handle, profile]));

function post({ postId, handle, publishedAt, replyCount = 0, body, reactions = { LIKE: 0, USEFUL: 0 }, revisionNo = 1, updatedAt = publishedAt, content = {}, sponsorName = null, ...extras }) {
  const author = handleOf.get(handle);
  return {
    postId,
    parentPostId: null,
    status: 'PUBLISHED',
    author: { handle, displayName: author.displayName, badge: author.badge },
    isMine: false, // decided per viewer (communityState.js)
    revisionNo,
    edited: revisionNo > 1,
    publishedAt,
    updatedAt,
    textFormat: 'PLAIN',
    content: { title: null, body, thesis: null, riskStatement: null, evidenceText: null, investmentHorizon: null, conflictDisclosure: '', ...content },
    sponsorship: { sponsored: sponsorName !== null, sponsorName },
    topics: [],
    symbols: [],
    attachments: [],
    researchLinks: [],
    ...extras,
    replyCount,
    reactions,
    myReaction: null,
  };
}

const ORDER_TOPIC = { slug: 'jenis-order', name: 'Jenis order' };
const PLAN_TOPIC = { slug: 'rencana-latihan', name: 'Rencana latihan' };
const REPORTS_TOPIC = { slug: 'laporan-keuangan', name: 'Laporan keuangan' };

export const feed = deepFreeze([
  post({ postId: 201, handle: 'nadia_p', publishedAt: '2026-12-10T05:06:00Z', replyCount: 8, reactions: { LIKE: 14, USEFUL: 5 }, topics: [ORDER_TOPIC], symbols: ['DEMO-B'], body: 'Order beli DEMO-B saya kedaluwarsa karena limitnya di bawah harga. Kalian pasang limit berapa?' }),
  post({ postId: 202, handle: 'arif_s', publishedAt: '2026-12-09T03:00:00Z', replyCount: 3, reactions: { LIKE: 6, USEFUL: 11 }, topics: [PLAN_TOPIC], body: 'Catatan latihan minggu ini: coba bagi dana jadi tiga order kecil, bukan satu order besar.' }),
  post({
    postId: 203, handle: 'dimas_analis', publishedAt: '2026-12-08T04:20:00Z', updatedAt: '2026-12-08T09:10:00Z', revisionNo: 2, replyCount: 21, reactions: { LIKE: 96, USEFUL: 143 },
    topics: [REPORTS_TOPIC], symbols: ['DEMO-A'],
    body: 'Saya memulai dari arus kas, baru ke laba. Laba yang naik tanpa kas yang ikut naik perlu ditanya sebabnya.',
    content: {
      title: 'Tiga angka yang saya baca lebih dulu', thesis: 'Kualitas laba DEMO-A membaik karena arus kas operasinya ikut naik.', evidenceText: 'Laporan kuartal terakhir: arus kas operasi naik lebih cepat daripada laba bersih.',
      riskStatement: 'Satu kuartal belum menjadi pola. Penilaian ini bisa salah bila piutang naik di kuartal berikutnya.', investmentHorizon: '6 sampai 12 bulan', conflictDisclosure: 'Penulis tidak memegang saham yang disebut.',
    },
    attachments: [{ attachmentId: 31, type: 'IMAGE', status: 'CLEAN', sizeBytes: 182000, url: null }],
    researchLinks: [{ relationship: 'SUPPORTS', available: true, documentId: 101, versionNo: 2, title: 'Cara membaca laporan keuangan emiten' }, { relationship: 'DISCUSSES', available: false }],
  }),
  post({ postId: 204, handle: 'raka_demo', publishedAt: '2026-12-07T06:40:00Z', replyCount: 2, reactions: { LIKE: 4, USEFUL: 2 }, topics: [PLAN_TOPIC], body: 'Minggu ini saya menulis alasan sebelum mengirim order. Ternyata dua dari lima order tidak punya alasan yang jelas, jadi tidak saya kirim.' }),
  post({ postId: 205, handle: 'nadia_p', publishedAt: '2026-12-05T02:15:00Z', replyCount: 4, reactions: { LIKE: 9, USEFUL: 3 }, body: 'Baru paham bedanya kas tersedia dan kas yang ditahan order. Kalau order belum terisi, uangnya belum bisa dipakai lagi.' }),
  post({ postId: 206, handle: 'dimas_analis', publishedAt: '2026-12-03T07:00:00Z', replyCount: 5, reactions: { LIKE: 31, USEFUL: 40 }, sponsorName: 'Sekolah Pasar Demo', topics: [REPORTS_TOPIC], body: 'Sesi belajar membaca neraca, Sabtu depan. Gratis, dan materinya bisa dibaca ulang.', content: { conflictDisclosure: 'Penulis menerima honor sebagai pengajar sesi ini.' } }),
  post({ postId: 207, handle: 'nadia_p', publishedAt: '2026-12-01T09:30:00Z', replyCount: 0, reactions: { LIKE: 3, USEFUL: 0 }, symbols: ['DEMO-A', 'DEMO-C'], body: 'Membandingkan DEMO-A dan DEMO-C selama sebulan. Yang lebih ramai belum tentu naik lebih banyak.' }),
  post({ postId: 208, handle: 'raka_demo', publishedAt: '2026-11-28T03:00:00Z', replyCount: 1, reactions: { LIKE: 2, USEFUL: 1 }, topics: [ORDER_TOPIC], body: 'Percobaan pertama memasang order limit di bawah harga pasar. Tidak terisi, tetapi saya jadi tahu alasannya.' }),
  post({ postId: 209, handle: 'nadia_p', publishedAt: '2026-11-24T01:45:00Z', replyCount: 6, reactions: { LIKE: 11, USEFUL: 7 }, topics: [PLAN_TOPIC], body: 'Target latihan saya bulan ini sederhana: tidak mengubah rencana di tengah hari.' }),
  post({ postId: 210, handle: 'nadia_p', publishedAt: '2026-11-18T10:05:00Z', replyCount: 2, reactions: { LIKE: 5, USEFUL: 4 }, body: 'Ada yang mencatat biaya beli dan jual? Nilainya kecil, tetapi terasa kalau sering keluar masuk.' }),
  post({ postId: 211, handle: 'nadia_p', publishedAt: '2026-11-11T04:00:00Z', replyCount: 1, reactions: { LIKE: 7, USEFUL: 2 }, body: 'Halo semua, saya baru mulai. Minggu pertama hanya membaca dan melihat grafik.' }),
]);
