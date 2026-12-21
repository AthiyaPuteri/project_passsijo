import { readStaffGrants } from './staffPermissions.js';

/**
 * What a staff member may DO in Staff Support (Batch 21d), from the grants of the session and the case. Pure. It mirrors backend/src/modules/support/support.rules.js (`staffAccess`, read only) and shapes the interface only: which
 * button is a button. The server decides on every request. SUPPORT and ADMIN open the Support routes; nobody else does (MODERATOR and RESEARCH_PUBLISHER get nothing, and ADMIN is not an agent: it reads every case but works only on its own).
 */
export const SUPPORT_GRANTS = Object.freeze(['SUPPORT', 'ADMIN']);

export function canUseStaffSupport(user, now = Date.now()) {
  if (user?.status !== undefined && user?.status !== null && user.status !== 'ACTIVE') return false;
  const { known } = readStaffGrants(user, now);
  return known.some((code) => SUPPORT_GRANTS.includes(code));
}

/** ADMIN may open any case; the queue and "mine" are the same for everyone with a Support grant. */
export const canReadAnyCase = (user, now = Date.now()) => readStaffGrants(user, now).known.includes('ADMIN');

const isMine = (supportCase, user) => supportCase.assignedTo !== null && typeof user?.userId === 'number' && supportCase.assignedTo.userId === user.userId;

/** @returns {{ canAssign: boolean, canWork: boolean, why: 'open' | 'mine' | 'other' | 'resolved' | 'closed' }} what this person can do with this case now (a hint: the server decides) */
export function caseActionsFor(supportCase, user, now = Date.now()) {
  const allowed = canUseStaffSupport(user, now);
  const canAssign = allowed && supportCase.status === 'OPEN' && supportCase.assignedTo === null;
  const canWork = allowed && supportCase.status === 'ASSIGNED' && isMine(supportCase, user);
  let why = 'other';
  if (supportCase.status === 'OPEN') why = 'open';
  else if (supportCase.status === 'RESOLVED') why = 'resolved';
  else if (supportCase.status === 'CLOSED') why = 'closed';
  else if (isMine(supportCase, user)) why = 'mine';
  return { canAssign, canWork, why };
}
