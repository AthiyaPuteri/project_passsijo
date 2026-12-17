import { checkProfileInput, REACTIONS, REPORT_DETAIL_MAX, REPORT_REASONS } from '../utils/profileContract.js';
import { clone, errorResponse, fieldIssue, jsonResponse, notFound, validationError } from './http.js';
import { MOCK_NOW } from './data/anchor.js';
import { feed, profiles as seedProfiles } from './data/community.js';

/**
 * What a customer can change in the community, in memory of THIS page: profiles, follows, blocks, reactions and reports. Loading the page again starts from the dataset, like every other part of the mock.
 *
 * The checks, their order and their codes follow backend/src/modules/community (read only): a profile is needed to follow, block and react (409 PROFILE_REQUIRED), not to report; a block ends follows both ways and
 * hides both people's posts from each other; repeating a call changes nothing; one report per customer and revision. ASUMSI: every caller is a customer, and the numbers of people outside the dataset never change.
 */
const RESERVED_HANDLE_PARTS = ['bions', 'bni', 'admin', 'official', 'resmi', 'moderator', 'support', 'staff', 'system', 'sistem'];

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
const authorId = (post) => seedProfiles.find((profile) => profile.handle === post.author.handle)?.userId ?? null; // the author stays the same person after a change of handle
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

function asSeenBy(post, viewerId) {
  const author = profileOfUser(authorId(post));
  return { ...clone(post), author: { handle: author.handle, displayName: author.displayName, badge: author.badge }, isMine: author.userId === viewerId, ...countsOf(post, viewerId) };
}

/** The published posts this person may see (nobody sees the posts of someone they blocked, or who blocked them). */
export function visiblePosts(viewerId, handle = null) {
  return feed
    .filter((post) => {
      const author = profileOfUser(authorId(post));
      return author !== null && (handle === null || author.handle === handle) && !blockedEitherWay(viewerId, author.userId);
    })
    .map((post) => asSeenBy(post, viewerId));
}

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
      posts: feed.filter((post) => authorId(post) === target.userId).length,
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

const findPost = (postId) => feed.find((post) => post.postId === postId && profileOfUser(authorId(post)) !== null) ?? null;

/** @param {string | null} type null takes my reaction away */
export function setReaction(userId, postId, type) {
  if (type !== null && !REACTIONS.includes(type)) return validationError([fieldIssue('body', 'type', 'INVALID_VALUE', 'type must be LIKE or USEFUL.')]);
  if (!profileOfUser(userId)) return profileRequired();
  const post = findPost(postId);
  if (!post) return postNotFound();
  if (type !== null && blockedEitherWay(userId, authorId(post))) return errorResponse({ status: 403, code: 'BLOCKED', message: 'You cannot react to this post.' });
  if (type === null) reactions.delete(`${userId}:${postId}`);
  else reactions.set(`${userId}:${postId}`, type);
  return jsonResponse({ postId, ...countsOf(post, userId) });
}

export function reportPost(userId, postId, input) {
  const valid = input !== null && typeof input === 'object' && Number.isSafeInteger(input.revisionNo) && input.revisionNo > 0 && REPORT_REASONS.includes(input.reasonCode)
    && (input.detail === null || input.detail === undefined || (typeof input.detail === 'string' && input.detail.length <= REPORT_DETAIL_MAX));
  if (!valid) return validationError([fieldIssue('body', 'reasonCode', 'INVALID_VALUE', 'Send revisionNo, reasonCode and optionally detail.')]);
  const post = findPost(postId);
  if (!post) return postNotFound();
  if (authorId(post) === userId) return conflict('CANNOT_REPORT_OWN_POST', 'You cannot report your own post.');
  if (input.revisionNo > post.revisionNo) return notFound('REVISION_NOT_FOUND', 'This post has no such revision.');
  const key = `${userId}:${postId}:${input.revisionNo}`;
  if (reports.has(key)) return conflict('ALREADY_REPORTED', 'You already reported this version.');
  const report = { reportId: reports.size + 1, postId, revisionNo: input.revisionNo, reasonCode: input.reasonCode, status: 'OPEN', createdAt: MOCK_NOW };
  reports.set(key, report);
  return jsonResponse(report, { status: 201 });
}
