import { parseUtcInstant } from './dates.js';
import { isValidId } from './identifiers.js';
import { utf8ByteLength } from './textLimits.js';

/**
 * Pure helpers for the community profile: the checked shapes of what the server answers, and the checks of what the customer types.
 * Source of the contract: backend/docs/openapi.yaml (read only): MyProfile, PublicProfile, Relation, CommunityPost, Reactions, and the reports route.
 * Anything the contract does not give is dropped. A field that must be there but is missing or of the wrong kind makes the whole answer unreadable (TypeError), never a guess.
 * Every text of a person (name, bio, post) is PLAIN text: it is only ever drawn as text, never as HTML.
 *
 * No React, no store, no network.
 */

export const BADGES = Object.freeze(['NONE', 'OFFICIAL', 'APPROVED_ANALYST']);
export const REACTIONS = Object.freeze(['LIKE', 'USEFUL']);
/** Other people only ever get PUBLISHED; the writer also sees the other states of their own posts. */
export const POST_STATUSES = Object.freeze(['PUBLISHED', 'HELD_FOR_REVIEW', 'HIDDEN', 'REMOVED']);
export const REPORT_REASONS = Object.freeze(['MISLEADING', 'SPAM', 'GUARANTEED_PROFIT', 'MANIPULATION', 'SUSPECTED_INSIDER_INFORMATION', 'ABUSE', 'IMPERSONATION', 'OTHER']);

export const HANDLE_MIN = 3;
export const HANDLE_MAX = 30;
export const DISPLAY_NAME_MAX = 80;
export const DISPLAY_NAME_MAX_BYTES = 80;
export const BIO_MAX = 500;
export const REPORT_DETAIL_MAX = 1000;

const HANDLE_IN_ADDRESS = /^[a-z0-9_]{1,40}$/; // what GET /profiles/{handle} accepts; a NEW handle is stricter (HANDLE_NEW)
const HANDLE_NEW = /^[a-z0-9_]{3,30}$/;
const RELATIONSHIPS = ['SUPPORTS', 'DISCUSSES', 'DISPUTES'];

/** True for a handle that may stand in an address (and so may be asked for). */
export const isProfileHandle = (value) => typeof value === 'string' && HANDLE_IN_ADDRESS.test(value);

function fail(message) {
  throw new TypeError(`Invalid profile data: ${message}`);
}

function object(value, name) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) fail(`${name} must be an object`);
  return value;
}

function array(value, name) {
  if (!Array.isArray(value)) fail(`${name} must be a list`);
  return value;
}

function id(value, name) {
  return isValidId(value) ? value : fail(`${name} must be a positive whole number`);
}

function text(value, name, { max = 20_000, nullable = false } = {}) {
  if (nullable && (value === null || value === undefined)) return null;
  if (typeof value !== 'string' || value.length > max) fail(`${name} must be text`);
  return value;
}

function instant(value, name, { nullable = false } = {}) {
  if (nullable && (value === null || value === undefined)) return null;
  if (typeof value !== 'string' || parseUtcInstant(value) === null) fail(`${name} must be a UTC instant`);
  return value;
}

function whole(value, name) {
  return Number.isSafeInteger(value) && value >= 0 ? value : fail(`${name} must be a whole number`);
}

function flag(value, name) {
  return typeof value === 'boolean' ? value : fail(`${name} must be true or false`);
}

function handle(value) {
  return isProfileHandle(value) ? value : fail('handle is not a handle');
}

/** A badge this version does not know gives no special standing: it is treated as none. */
const badge = (value) => (BADGES.includes(value) ? value : 'NONE');

/** GET and PUT /me/profile. */
export function normalizeMyProfile(body) {
  const profile = object(body, 'profile');
  return {
    handle: handle(profile.handle),
    displayName: text(profile.displayName, 'displayName', { max: 200 }),
    bio: text(profile.bio, 'bio', { max: 2000, nullable: true }),
    badge: badge(profile.badge),
  };
}

/** PUT and DELETE /profiles/{handle}/follow and /block. */
export function normalizeRelation(body) {
  const relation = object(body, 'relation');
  return {
    handle: handle(relation.handle),
    following: flag(relation.following, 'following'),
    followedBy: flag(relation.followedBy, 'followedBy'),
    blocking: flag(relation.blocking, 'blocking'),
  };
}

/** GET /profiles/{handle}. `relation` is null for my own profile and for a viewer without a profile. */
export function normalizePublicProfile(body) {
  const profile = object(body, 'profile');
  const stats = object(profile.stats, 'stats');
  return {
    handle: handle(profile.handle),
    displayName: text(profile.displayName, 'displayName', { max: 200 }),
    bio: text(profile.bio, 'bio', { max: 2000, nullable: true }),
    badge: badge(profile.badge),
    joinedAt: instant(profile.joinedAt, 'joinedAt'),
    stats: { followers: whole(stats.followers, 'followers'), following: whole(stats.following, 'following'), posts: whole(stats.posts, 'posts') },
    isMe: flag(profile.isMe, 'isMe'),
    relation: profile.relation === null || profile.relation === undefined ? null : normalizeRelation(profile.relation),
  };
}

const reactionCounts = (value) => {
  const counts = object(value, 'reactions');
  return { LIKE: whole(counts.LIKE, 'LIKE'), USEFUL: whole(counts.USEFUL, 'USEFUL') };
};
const reaction = (value) => (REACTIONS.includes(value) ? value : null);

function researchLink(value) {
  const link = object(value, 'researchLink');
  const open = link.available === true;
  return {
    relationship: RELATIONSHIPS.includes(link.relationship) ? link.relationship : 'DISCUSSES',
    documentId: open ? id(link.documentId, 'documentId') : null,
    title: open ? text(link.title, 'title', { max: 1000 }) : null,
    versionNo: open && Number.isSafeInteger(link.versionNo) && link.versionNo > 0 ? link.versionNo : null, // the version the post cites (Batch 20d): the link opens THAT version, not the current one
  };
}

/** The newest decision of moderation on my own post. The reason is kept only when a person wrote it: that text is meant for the writer; the screening's own text is not. */
function moderationDecision(value) {
  if (value === null || value === undefined) return null;
  const decision = object(value, 'moderation');
  return { action: text(decision.action, 'action', { max: 40 }), reason: decision.decidedBy === 'HUMAN' ? text(decision.reason, 'reason', { max: 2000, nullable: true }) : null };
}

/** One post or reply (schema CommunityPost). */
export function normalizePost(value) {
  const post = object(value, 'post');
  const author = object(post.author, 'author');
  const content = object(post.content, 'content');
  const sponsorship = object(post.sponsorship, 'sponsorship');
  const section = (name) => text(content[name], name, { nullable: true });
  return {
    postId: id(post.postId, 'postId'),
    parentPostId: post.parentPostId === null ? null : id(post.parentPostId, 'parentPostId'), // set on a reply
    status: POST_STATUSES.includes(post.status) ? post.status : fail('status is not known'),
    moderation: moderationDecision(post.moderation),
    authorHandle: handle(author.handle),
    authorName: text(author.displayName, 'displayName', { max: 200 }),
    authorBadge: badge(author.badge),
    isMine: flag(post.isMine, 'isMine'),
    revisionNo: id(post.revisionNo, 'revisionNo'), // what a report has to name
    edited: flag(post.edited, 'edited'),
    publishedAt: instant(post.publishedAt, 'publishedAt', { nullable: true }),
    title: section('title'),
    body: text(content.body, 'body'),
    thesis: section('thesis'),
    evidenceText: section('evidenceText'),
    riskStatement: section('riskStatement'),
    investmentHorizon: section('investmentHorizon'),
    conflictDisclosure: section('conflictDisclosure'),
    sponsored: flag(sponsorship.sponsored, 'sponsored'),
    sponsorName: text(sponsorship.sponsorName, 'sponsorName', { max: 500, nullable: true }),
    topics: array(post.topics, 'topics').map((topic) => ({ slug: text(object(topic, 'topic').slug, 'slug', { max: 200 }), name: text(topic.name, 'name', { max: 400 }) })),
    symbols: array(post.symbols, 'symbols').map((symbol) => text(symbol, 'symbol', { max: 40 })),
    attachmentCount: array(post.attachments, 'attachments').length,
    researchLinks: array(post.researchLinks, 'researchLinks').map(researchLink),
    replyCount: whole(post.replyCount, 'replyCount'),
    reactions: reactionCounts(post.reactions),
    myReaction: reaction(post.myReaction),
  };
}

/** One page of posts or replies (schema PostPage). */
export function normalizePostPage(body) {
  const answer = object(body, 'page');
  return { posts: array(answer.data, 'data').map(normalizePost), page: id(answer.page, 'page'), pageSize: id(answer.pageSize, 'pageSize'), total: whole(answer.total, 'total') };
}

/** GET /profiles/{handle}/posts: one page. A post of another author does not belong here. */
export function normalizeProfilePosts(body, expectedHandle) {
  const answer = normalizePostPage(body);
  if (answer.posts.some((post) => post.authorHandle !== expectedHandle)) fail('a post of another profile');
  return answer;
}

/** PUT and DELETE /posts/{id}/reaction. */
export function normalizeReactions(body) {
  const answer = object(body, 'reactions');
  return { postId: id(answer.postId, 'postId'), reactions: reactionCounts(answer.reactions), myReaction: reaction(answer.myReaction) };
}

/**
 * The profile form: what would be sent, and what is wrong with it. The server decides (a taken or reserved handle is only known there); this catches what can be seen at once.
 * @param {{ handle: string, displayName: string, bio: string }} input the text as typed
 * @returns {{ body: { handle: string, displayName: string, bio: string | null }, errors: { handle?: string, displayName?: string, bio?: string } }}
 */
export function checkProfileInput({ handle: rawHandle, displayName: rawName, bio: rawBio }) {
  const body = { handle: rawHandle.trim().replace(/^@/, '').toLowerCase(), displayName: rawName.normalize('NFC').trim(), bio: rawBio.normalize('NFC').trim() || null };
  const errors = {};
  if (body.handle === '') errors.handle = 'Isi handle Anda.';
  else if (!HANDLE_NEW.test(body.handle)) errors.handle = `Gunakan ${HANDLE_MIN} sampai ${HANDLE_MAX} huruf kecil, angka, atau garis bawah (_).`;
  if (body.displayName === '') errors.displayName = 'Isi nama yang ditampilkan.';
  else if ([...body.displayName].length > DISPLAY_NAME_MAX || utf8ByteLength(body.displayName) > DISPLAY_NAME_MAX_BYTES) errors.displayName = `Nama terlalu panjang. Paling banyak ${DISPLAY_NAME_MAX} karakter (huruf khusus dan emoji dihitung lebih).`;
  if (body.bio !== null && body.bio.length > BIO_MAX) errors.bio = `Bio terlalu panjang. Paling banyak ${BIO_MAX} karakter.`;
  return { body, errors };
}
