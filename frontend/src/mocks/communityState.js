import { isTopicSlug, MAX_SYMBOLS, MAX_TOPICS, POST_LIMITS } from '../utils/postContract.js';
import { checkProfileInput, REACTIONS, REPORT_DETAIL_MAX, REPORT_REASONS } from '../utils/profileContract.js';
import { utf8ByteLength } from '../utils/textLimits.js';
import { clone, errorResponse, fieldIssue, jsonResponse, notFound, validationError } from './http.js';
import { MOCK_NOW } from './data/anchor.js';
import { feed, profiles as seedProfiles, replies as seedReplies, topics as knownTopics } from './data/community.js';
import { instruments } from './data/instruments.js';

/**
 * What a customer can change in the community, in memory of THIS page: profiles, posts and replies, follows, blocks, reactions and reports. Loading the page again starts from the dataset, like every other part
 * of the mock.
 *
 * The checks, their order and their codes follow backend/src/modules/community (read only): a profile is needed to follow, block and react (409 PROFILE_REQUIRED), not to report; a block ends follows both ways and
 * hides both people's posts from each other; repeating a call changes nothing; one report per customer and revision. ASUMSI: every caller is a customer, and the numbers of people outside the dataset never change.
 *
 * Writing: at most 10 posts and replies in an hour, an edit names the revision it started from, and a text that promises a sure profit is HELD_FOR_REVIEW. ASUMSI: only that screening rule of the backend is here, the
 * clock stands still (so "an hour" is "since the page was loaded"), and nobody ever decides about a held post.
 */
const MAX_POSTS_PER_HOUR = 10;
const SURE_PROFIT = /\b(pasti (naik|untung|cuan)|dijamin (untung|naik|cuan)|tanpa risiko)\b/i;
const TEXT_FIELDS = Object.keys(POST_LIMITS).filter((field) => field !== 'sponsorName');
const POST_ONLY_FIELDS = [...TEXT_FIELDS.filter((field) => field !== 'body' && field !== 'conflictDisclosure'), 'sponsorName', 'topics', 'symbols', 'attachments', 'researchLinks'];

const RESERVED_HANDLE_PARTS = ['bions', 'bni', 'admin', 'official', 'resmi', 'moderator', 'support', 'staff', 'system', 'sistem'];

let posts = []; // posts and replies: CommunityPost with the user id of the writer
let written = 0; // how many of them were written on this page
let profiles = [];
let follows = new Set(); // "actorUserId>targetUserId"
let blocks = new Set();
let reactions = new Map(); // "userId:postId" -> type
let reports = new Map(); // "userId:postId:revisionNo" -> report

/**
 * Back to the dataset (tests and the developer controls).
 * @param {{ ownProfile?: boolean }} [options] ownProfile false: Raka, the customer of the dataset, has not made a profile yet
 */
export function resetCommunity({ ownProfile = true } = {}) {
  posts = clone([...feed, ...seedReplies]).map((post) => ({ ...post, authorUserId: seedProfiles.find((profile) => profile.handle === post.author.handle).userId })); // the writer stays the same person after a change of handle
  written = 0;
  profiles = clone(seedProfiles).filter((profile) => ownProfile || profile.userId !== 1);
  follows = new Set(ownProfile ? ['1>103', '101>1'] : []);
  blocks = new Set();
  reactions = new Map(ownProfile ? [['1:202', 'USEFUL']] : []);
  reports = new Map();
}
resetCommunity();

const edge = (from, to) => `${from}>${to}`;
const profileOfUser = (userId) => profiles.find((profile) => profile.userId === userId) ?? null;
const profileByHandle = (handle) => profiles.find((profile) => profile.handle === handle) ?? null;

const blockedEitherWay = (a, b) => blocks.has(edge(a, b)) || blocks.has(edge(b, a));

const profileNotFound = () => notFound('PROFILE_NOT_FOUND', 'Profile not found.');
const postNotFound = () => notFound('POST_NOT_FOUND', 'Post not found.');
const conflict = (code, message) => errorResponse({ status: 409, code, message });
const profileRequired = () => conflict('PROFILE_REQUIRED', 'Make a community profile first.');

const asMine = (profile) => ({ handle: profile.handle, displayName: profile.displayName, bio: profile.bio, badge: profile.badge, createdAt: profile.createdAt });
const relationOf = (userId, target) => ({ handle: target.handle, following: follows.has(edge(userId, target.userId)), followedBy: follows.has(edge(target.userId, userId)), blocking: blocks.has(edge(userId, target.userId)) });

function countsOf(post, viewerId) {
  const counts = { ...post.reactions };
  let mine = null;
  for (const [key, type] of reactions) {
    const [userId, postId] = key.split(':').map(Number);
    if (postId !== post.postId) continue;
    counts[type] += 1;
    if (userId === viewerId) mine = type;
  }
  return { reactions: counts, myReaction: mine };
}

const hasAuthor = (post) => profileOfUser(post.authorUserId) !== null; // Raka's own posts are not there while he has no profile
const isPublic = (post) => post.status === 'PUBLISHED' && hasAuthor(post);
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const newestFirst = (a, b) => compare(b.publishedAt, a.publishedAt) || b.postId - a.postId;

function asSeenBy({ authorUserId, moderation = null, ...post }, viewerId) {
  const author = profileOfUser(authorUserId);
  const isMine = authorUserId === viewerId;
  return {
    ...clone(post),
    author: { handle: author.handle, displayName: author.displayName, badge: author.badge },
    isMine,
    ...(isMine ? { moderation: clone(moderation) } : {}),
    replyCount: posts.filter((reply) => reply.parentPostId === post.postId && isPublic(reply)).length,
    ...countsOf(post, viewerId),
  };
}

/**
 * The published posts this person may see, newest first (nobody sees the posts of someone they blocked, or who blocked them).
 * @param {number} viewerId
 * @param {{ handle?: string | null, topic?: string | null, following?: boolean }} [filter] following: only the people this viewer follows
 */
export function visiblePosts(viewerId, { handle = null, topic = null, following = false } = {}) {
  return posts
    .filter((post) => post.parentPostId === null && isPublic(post) && !blockedEitherWay(viewerId, post.authorUserId))
    .filter((post) => (handle === null || profileOfUser(post.authorUserId).handle === handle) && (topic === null || post.topics.some(({ slug }) => slug === topic)) && (!following || follows.has(edge(viewerId, post.authorUserId))))
    .sort(newestFirst)
    .map((post) => asSeenBy(post, viewerId));
}

/** Any post or reply this person may open: a published one, or their own. Blocks do not matter here (as in the backend). */
const findPost = (postId, viewerId) => posts.find((post) => post.postId === postId && hasAuthor(post) && (post.status === 'PUBLISHED' || post.authorUserId === viewerId)) ?? null;

export function readPost(userId, postId) {
  const post = findPost(postId, userId);
  return post ? jsonResponse(asSeenBy(post, userId)) : postNotFound();
}

/** The replies to a post, oldest first, or null when the post is not there for this person. */
export function visibleReplies(userId, postId) {
  if (!findPost(postId, userId)) return null;
  return posts
    .filter((reply) => reply.parentPostId === postId && hasAuthor(reply) && (reply.status === 'PUBLISHED' || reply.authorUserId === userId) && !blockedEitherWay(userId, reply.authorUserId))
    .sort((a, b) => a.postId - b.postId) // the order of writing; an edit keeps its place
    .map((reply) => asSeenBy(reply, userId));
}

export const listTopics = () => jsonResponse({ data: clone(knownTopics) });

export const profileExists = (handle) => profileByHandle(handle) !== null;

export function readMyProfile(userId) {
  const profile = profileOfUser(userId);
  return profile ? jsonResponse(asMine(profile)) : profileNotFound();
}

export function readProfile(userId, handle) {
  const target = profileByHandle(handle);
  if (!target) return profileNotFound();
  const viewer = profileOfUser(userId);
  const isMe = target.userId === userId;
  const ending = `>${target.userId}`;
  const starting = `${target.userId}>`;
  return jsonResponse({
    handle: target.handle,
    displayName: target.displayName,
    bio: target.bio,
    badge: target.badge,
    joinedAt: target.createdAt,
    stats: {
      followers: target.outsideFollowers + [...follows].filter((key) => key.endsWith(ending)).length,
      following: target.outsideFollowing + [...follows].filter((key) => key.startsWith(starting)).length,
      posts: posts.filter((post) => post.parentPostId === null && isPublic(post) && post.authorUserId === target.userId).length,
    },
    isMe,
    relation: isMe || !viewer ? null : relationOf(userId, target),
  });
}

export function saveMyProfile(userId, input) {
  const known = ['handle', 'displayName', 'bio'];
  const isObject = input !== null && typeof input === 'object' && !Array.isArray(input);
  if (!isObject || typeof input.handle !== 'string' || typeof input.displayName !== 'string' || Object.keys(input).some((key) => !known.includes(key)) || !['string', 'undefined'].includes(typeof (input.bio ?? undefined))) {
    return validationError([fieldIssue('body', null, 'INVALID_TYPE', 'Send handle, displayName and optionally bio.')]);
  }
  const { body, errors } = checkProfileInput({ handle: input.handle, displayName: input.displayName, bio: input.bio ?? '' });
  const details = ['displayName', 'bio'].filter((field) => errors[field]).map((field) => fieldIssue('body', field, 'TOO_BIG', 'Too long or empty.'));
  if (details.length > 0) return validationError(details);
  const reserved = RESERVED_HANDLE_PARTS.some((part) => body.handle.includes(part));
  if (errors.handle || reserved) {
    return errorResponse({ status: 400, code: 'HANDLE_NOT_ALLOWED', message: 'This handle can not be used.', details: [fieldIssue('body', 'handle', errors.handle ? 'HANDLE_FORMAT' : 'HANDLE_RESERVED', 'This handle can not be used.')] });
  }
  const holder = profileByHandle(body.handle);
  if (holder && holder.userId !== userId) return conflict('HANDLE_TAKEN', 'This handle is taken.');
  const existing = profileOfUser(userId);
  if (existing) {
    Object.assign(existing, body);
    return jsonResponse(asMine(existing));
  }
  const created = { userId, ...body, badge: 'NONE', createdAt: MOCK_NOW, outsideFollowers: 0, outsideFollowing: 0 };
  profiles.push(created);
  return jsonResponse(asMine(created), { status: 201 });
}

/** @param {'follow' | 'block'} kind */
export function setRelation(userId, handle, kind, on) {
  const mine = profileOfUser(userId);
  if (!mine) return profileRequired();
  const target = profileByHandle(handle);
  if (!target) return profileNotFound();
  if (target.userId === userId) return conflict('CANNOT_TARGET_SELF', 'You cannot follow or block yourself.');
  const key = edge(userId, target.userId);
  if (kind === 'follow' && on && blockedEitherWay(userId, target.userId)) return errorResponse({ status: 403, code: 'BLOCKED', message: 'You cannot follow this profile.' });
  const set = kind === 'follow' ? follows : blocks;
  if (on) set.add(key);
  else set.delete(key);
  if (kind === 'block' && on) {
    follows.delete(key);
    follows.delete(edge(target.userId, userId));
  }
  return jsonResponse(relationOf(userId, target));
}

/** The text of a post or reply as sent, or what is wrong with it (the limits of the contract, in characters and in bytes). */
function readTexts(input, isReply) {
  const known = ['body', 'conflictDisclosure', ...POST_ONLY_FIELDS, 'expectedRevisionNo'];
  if (input === null || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some((key) => !known.includes(key))) return { details: [fieldIssue('body', null, 'INVALID_TYPE', 'Send the fields of the contract.')] };
  const details = [];
  const texts = {};
  for (const [field, { max, maxBytes }] of Object.entries(POST_LIMITS)) {
    const value = typeof input[field] === 'string' ? input[field].trim() : (input[field] ?? null);
    const required = field === 'body' || field === 'conflictDisclosure';
    if (value !== null && typeof value !== 'string') details.push(fieldIssue('body', field, 'INVALID_TYPE', 'Text expected.'));
    else if (required && !value) details.push(fieldIssue('body', field, 'TOO_SMALL', 'This field is required.'));
    else if (value !== null && (value.length > max || utf8ByteLength(value) > maxBytes)) details.push(fieldIssue('body', field, 'TOO_BIG', 'Too long.'));
    texts[field] = value || null;
  }
  const list = (field, max, isValid) => {
    if (input[field] !== undefined && !(Array.isArray(input[field]) && input[field].length <= max && input[field].every(isValid))) details.push(fieldIssue('body', field, 'INVALID_VALUE', `At most ${max}.`));
  };
  list('topics', MAX_TOPICS, isTopicSlug);
  list('symbols', MAX_SYMBOLS, (value) => typeof value === 'string');
  if (details.length > 0) return { details };
  const { sponsorName, ...content } = texts;
  const extra = isReply ? POST_ONLY_FIELDS.filter((field) => texts[field] || input[field]?.length > 0) : [];
  return { content, sponsorName, extra };
}

/** Topics and stocks that do not exist are named in the answer. */
function readTags(input) {
  const unknown = [
    ...(input.topics ?? []).filter((slug) => !knownTopics.some((topic) => topic.slug === slug)).map((slug) => fieldIssue('body', 'topics', 'UNKNOWN_TOPIC', `No topic "${slug}".`)),
    ...(input.symbols ?? []).filter((symbol) => !instruments.some((instrument) => instrument.symbol === symbol)).map((symbol) => fieldIssue('body', 'symbols', 'UNKNOWN_SYMBOL', `No stock "${symbol}".`)),
  ];
  if (unknown.length > 0) return { refusal: errorResponse({ status: 400, code: 'UNKNOWN_TAG', message: 'Some topics or stocks do not exist.', details: unknown }) };
  return {
    ...(input.topics ? { topics: knownTopics.filter((topic) => input.topics.includes(topic.slug)).map(({ slug, name }) => ({ slug, name })) } : {}),
    ...(input.symbols ? { symbols: [...input.symbols].sort() } : {}),
  };
}

/** What the screening makes of the text: published at once, or held until a moderator decides. */
function screen(content, revisionNo) {
  if (!TEXT_FIELDS.some((field) => SURE_PROFIT.test(content[field] ?? ''))) return null;
  return { action: 'HIDE', reason: 'Held automatically: GUARANTEED_PROFIT', decidedBy: 'SYSTEM', revisionNo, decidedAt: MOCK_NOW };
}

const refuseExtra = (extra) => errorResponse({ status: 400, code: 'FIELD_NOT_ALLOWED_ON_REPLY', message: 'A reply has only a body and a conflict disclosure.', details: extra.map((field) => fieldIssue('body', field, 'NOT_ALLOWED_ON_REPLY', 'Remove this field.')) });

/** POST /posts (parentPostId null) and POST /posts/{id}/replies. */
export function writePost(userId, input, parentPostId = null) {
  const { details, content, sponsorName, extra } = readTexts(input, parentPostId !== null);
  if (details) return validationError(details);
  if (extra.length > 0) return refuseExtra(extra);
  if (!profileOfUser(userId)) return profileRequired();
  if (parentPostId !== null) {
    const parent = findPost(parentPostId, userId);
    if (!parent) return postNotFound();
    if (parent.status !== 'PUBLISHED') return conflict('POST_NOT_PUBLISHED', 'This post is not published.');
    if (blockedEitherWay(userId, parent.authorUserId)) return errorResponse({ status: 403, code: 'BLOCKED', message: 'You cannot reply to this post.' });
    if (parent.parentPostId !== null) return conflict('CANNOT_REPLY_TO_REPLY', 'Reply to the post itself.');
  }
  if (written >= MAX_POSTS_PER_HOUR) return errorResponse({ status: 429, code: 'TOO_MANY_POSTS', message: `You can write at most ${MAX_POSTS_PER_HOUR} posts and replies per hour.`, retryAfterSeconds: 3600 });
  const { refusal, topics = [], symbols = [] } = readTags(input);
  if (refusal) return refusal;
  const moderation = screen(content, 1);
  const created = {
    postId: Math.max(...posts.map((post) => post.postId)) + 1,
    parentPostId,
    status: moderation ? 'HELD_FOR_REVIEW' : 'PUBLISHED',
    authorUserId: userId,
    revisionNo: 1,
    edited: false,
    publishedAt: moderation ? null : MOCK_NOW,
    updatedAt: MOCK_NOW,
    textFormat: 'PLAIN',
    content,
    sponsorship: { sponsored: sponsorName !== null, sponsorName },
    topics,
    symbols,
    attachments: [],
    researchLinks: [],
    reactions: { LIKE: 0, USEFUL: 0 },
    moderation,
  };
  posts.push(created);
  written += 1;
  return jsonResponse(asSeenBy(created, userId), { status: 201 });
}

/** PUT /posts/{id}: the whole text again, as a new revision. Topics and stocks stay when they are not named. */
export function editPost(userId, postId, input) {
  const { details, content, sponsorName, extra } = readTexts(input, false);
  if (details) return validationError(details);
  if (!Number.isSafeInteger(input.expectedRevisionNo) || input.expectedRevisionNo < 1) return validationError([fieldIssue('body', 'expectedRevisionNo', 'INVALID_VALUE', 'Name the revision.')]);
  if (!profileOfUser(userId)) return profileRequired();
  const post = findPost(postId, userId);
  if (!post) return postNotFound();
  if (post.authorUserId !== userId) return errorResponse({ status: 403, code: 'NOT_YOUR_POST', message: 'This is not your post.' });
  const tooMuch = post.parentPostId === null ? extra : readTexts(input, true).extra;
  if (tooMuch.length > 0) return refuseExtra(tooMuch);
  if (post.status !== 'PUBLISHED' && post.status !== 'HELD_FOR_REVIEW') return conflict('POST_NOT_EDITABLE', 'A hidden or removed post cannot be edited.');
  if (post.revisionNo !== input.expectedRevisionNo) return conflict('REVISION_CONFLICT', 'The post changed since you opened it. Reload it and edit again.');
  const { refusal, ...tags } = readTags(input);
  if (refusal) return refusal;
  const revisionNo = post.revisionNo + 1;
  const moderation = screen(content, revisionNo);
  Object.assign(post, { content, sponsorship: { sponsored: sponsorName !== null, sponsorName }, ...tags, revisionNo, edited: true, updatedAt: MOCK_NOW });
  if (moderation) Object.assign(post, { status: 'HELD_FOR_REVIEW', moderation }); // a held post stays held, also when the new text is fine
  return jsonResponse(asSeenBy(post, userId));
}

/** What a moderator would do (tests and the developer controls): the contract has this route only for staff. */
export function moderatePost(postId, { status, reason = null }) {
  const post = posts.find((item) => item.postId === postId);
  const action = { PUBLISHED: 'KEEP', HIDDEN: 'HIDE', REMOVED: 'REMOVE' }[status];
  Object.assign(post, { status, publishedAt: post.publishedAt ?? MOCK_NOW, moderation: { action, reason, decidedBy: 'HUMAN', revisionNo: post.revisionNo, decidedAt: MOCK_NOW } });
}

/** @param {string | null} type null takes my reaction away */
export function setReaction(userId, postId, type) {
  if (type !== null && !REACTIONS.includes(type)) return validationError([fieldIssue('body', 'type', 'INVALID_VALUE', 'type must be LIKE or USEFUL.')]);
  if (!profileOfUser(userId)) return profileRequired();
  const post = findPost(postId, userId);
  if (!post) return postNotFound();
  if (type !== null && post.status !== 'PUBLISHED') return conflict('POST_NOT_PUBLISHED', 'This post is not published.');
  if (type !== null && blockedEitherWay(userId, post.authorUserId)) return errorResponse({ status: 403, code: 'BLOCKED', message: 'You cannot react to this post.' });
  if (type === null) reactions.delete(`${userId}:${postId}`);
  else reactions.set(`${userId}:${postId}`, type);
  return jsonResponse({ postId, ...countsOf(post, userId) });
}

export function reportPost(userId, postId, input) {
  const valid = input !== null && typeof input === 'object' && Number.isSafeInteger(input.revisionNo) && input.revisionNo > 0 && REPORT_REASONS.includes(input.reasonCode)
    && (input.detail === null || input.detail === undefined || (typeof input.detail === 'string' && input.detail.length <= REPORT_DETAIL_MAX));
  if (!valid) return validationError([fieldIssue('body', 'reasonCode', 'INVALID_VALUE', 'Send revisionNo, reasonCode and optionally detail.')]);
  const post = findPost(postId, userId);
  if (!post) return postNotFound();
  if (post.authorUserId === userId) return conflict('CANNOT_REPORT_OWN_POST', 'You cannot report your own post.');
  if (input.revisionNo > post.revisionNo) return notFound('REVISION_NOT_FOUND', 'This post has no such revision.');
  const key = `${userId}:${postId}:${input.revisionNo}`;
  if (reports.has(key)) return conflict('ALREADY_REPORTED', 'You already reported this version.');
  const report = { reportId: reports.size + 1, postId, revisionNo: input.revisionNo, reasonCode: input.reasonCode, status: 'OPEN', createdAt: MOCK_NOW };
  reports.set(key, report);
  return jsonResponse(report, { status: 201 });
}
