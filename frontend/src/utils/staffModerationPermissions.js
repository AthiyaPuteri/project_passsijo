import { readStaffGrants } from './staffPermissions.js';
import { MODERATION_ACTIONS } from './staffModerationContract.js';

/**
 * What a staff member may DO in Staff Moderation (Batch 21e), from the grants of the session and the revision. Pure. It mirrors backend/src/modules/moderation (`requireStaffRole('MODERATOR')` and moderation.rules.js `planDecision`, read only)
 * and shapes the interface only: which button is a button. The server decides on every request. ONLY the MODERATOR grant opens the moderation routes: ADMIN is NOT a superuser here (an ADMIN without MODERATOR gets 403 ROLE_REQUIRED), and a
 * member with several grants may use moderation only if MODERATOR is one of the ACTIVE ones.
 */
export const MODERATION_GRANTS = Object.freeze(['MODERATOR']);

export function canUseStaffModeration(user, now = Date.now()) {
  if (user?.status !== undefined && user?.status !== null && user.status !== 'ACTIVE') return false;
  return readStaffGrants(user, now).known.some((code) => MODERATION_GRANTS.includes(code));
}

/**
 * Which decisions the revision takes now (a hint: the server decides, and a REVISION_NOT_CURRENT or POST_REMOVED answer is handled by the screen).
 * @param {{ isCurrentRevision: boolean, post: { status: string } }} revision
 * @returns {{ action: string, available: boolean, why: null | 'POST_REMOVED' | 'REVISION_NOT_CURRENT' | 'UNKNOWN_STATUS' }[]}
 */
export function decisionsFor(revision) {
  const status = revision.post.status;
  const known = ['PUBLISHED', 'HELD_FOR_REVIEW', 'HIDDEN', 'REMOVED'].includes(status);
  return MODERATION_ACTIONS.map((action) => {
    if (!known) return { action, available: false, why: 'UNKNOWN_STATUS' };
    if (status === 'REMOVED') return { action, available: false, why: 'POST_REMOVED' };
    if (action === 'KEEP' && (status === 'HELD_FOR_REVIEW' || status === 'HIDDEN') && !revision.isCurrentRevision) return { action, available: false, why: 'REVISION_NOT_CURRENT' };
    return { action, available: true, why: null };
  });
}

/**
 * What a decision does to the post and to the reports on it (the plan of moderation.rules.js, for the words that the confirmation shows). `postAfter` null: the post stays as it is.
 * @returns {{ postAfter: 'PUBLISHED' | 'HIDDEN' | 'REMOVED' | null, reports: 'DISMISSED' | 'RESOLVED', closes: 'revision' | 'post', authorTold: boolean, restricts: boolean }}
 */
export function consequenceOf(action, revision) {
  const status = revision.post.status;
  if (action === 'KEEP') {
    const restores = status === 'HELD_FOR_REVIEW' || status === 'HIDDEN';
    return { postAfter: restores ? 'PUBLISHED' : null, reports: 'DISMISSED', closes: 'revision', authorTold: restores, restricts: false };
  }
  if (action === 'HIDE') return { postAfter: status === 'HIDDEN' ? null : 'HIDDEN', reports: 'RESOLVED', closes: 'post', authorTold: true, restricts: false };
  if (action === 'REMOVE') return { postAfter: 'REMOVED', reports: 'RESOLVED', closes: 'post', authorTold: true, restricts: false };
  if (action === 'WARN') return { postAfter: null, reports: 'RESOLVED', closes: 'revision', authorTold: true, restricts: false };
  return { postAfter: null, reports: 'RESOLVED', closes: 'revision', authorTold: true, restricts: true };
}
