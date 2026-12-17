import { deepFreeze } from './freeze.js';

/**
 * Published top-level posts, newest first (GET /api/v1/feed, schema CommunityPost). Two fictional people and invented posts, with the
 * words of the FigCraft "Beranda" frame. Plain text only (textFormat PLAIN).
 *
 * ASUMSI: handles, badges and times are invented; every post is PUBLISHED and none is the reader's own.
 */
function post(fields) {
  return {
    postId: fields.postId,
    parentPostId: null,
    status: 'PUBLISHED',
    author: { handle: fields.handle, displayName: fields.displayName, badge: 'MEMBER' },
    isMine: false,
    revisionNo: 1,
    edited: false,
    publishedAt: fields.publishedAt,
    updatedAt: fields.publishedAt,
    textFormat: 'PLAIN',
    content: { title: null, body: fields.body, thesis: null, riskStatement: null, evidenceText: null, investmentHorizon: null, conflictDisclosure: '' },
    sponsorship: { sponsored: false, sponsorName: null },
    topics: [],
    symbols: [],
    attachments: [],
    researchLinks: [],
    replyCount: fields.replyCount,
    reactions: { LIKE: 0, USEFUL: 0 },
    myReaction: null,
  };
}

export const feed = deepFreeze([
  post({ postId: 201, handle: 'nadia_p', displayName: 'Nadia P.', publishedAt: '2026-12-10T05:06:00Z', replyCount: 8, body: 'Order beli DEMO-B saya kedaluwarsa karena limitnya di bawah harga. Kalian pasang limit berapa?' }),
  post({ postId: 202, handle: 'arif_s', displayName: 'Arif S.', publishedAt: '2026-12-09T03:00:00Z', replyCount: 3, body: 'Catatan latihan minggu ini: coba bagi dana jadi tiga order kecil, bukan satu order besar.' }),
]);
