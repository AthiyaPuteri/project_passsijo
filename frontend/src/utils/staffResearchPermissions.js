import { readStaffGrants } from './staffPermissions.js';
import { EDITABLE_STATES, OPEN_STATES } from './staffResearchContract.js';

/**
 * What a staff member may DO in Staff Research (Batch 21f), from the grants of the session and the version. Pure. It mirrors backend/src/modules/research (`requireStaffRole('RESEARCH_PUBLISHER')` and research.rules.js `planTransition`, read only)
 * and shapes the interface only: which button is a button. The server decides on every request (FOUR EYES included: the interface only hides the step a person will be refused). ONLY the RESEARCH_PUBLISHER grant opens the research routes:
 * ADMIN is NOT a superuser here, and a member with several grants may use research only if RESEARCH_PUBLISHER is one of the ACTIVE ones.
 */
export const RESEARCH_GRANTS = Object.freeze(['RESEARCH_PUBLISHER']);

export function canUseStaffResearch(user, now = Date.now()) {
  if (user?.status !== undefined && user?.status !== null && user.status !== 'ACTIVE') return false;
  return readStaffGrants(user, now).known.some((code) => RESEARCH_GRANTS.includes(code));
}

/** The version of a document that is still being prepared (at most one), or null. */
export const openVersionOf = (document) => document.versions.find((version) => OPEN_STATES.includes(version.status)) ?? null;
export const canEditVersion = (version) => EDITABLE_STATES.includes(version.status);

/**
 * The workflow steps of a version: which exist for its state, and which of them this person can take NOW. `why` explains a step that exists but is not available:
 *   SECOND_PERSON  four eyes: this person submitted the version, so another publisher must approve it or ask for changes
 *   FILE_NOT_CLEAN the PDF has not passed the scan (PENDING, BLOCKED, FAILED or anything else): it may not be submitted, approved or published
 *   NOT_YET_DUE    the version is scheduled and its time has not come (the server decides with its own clock; `at` is the time)
 * @param {{ status: string, fileIsClean: boolean, submittedByUserId: number | null, scheduledPublishAt: string | null }} version
 * @param {{ userId?: number } | null} user
 * @returns {{ action: string, available: boolean, why: null | 'SECOND_PERSON' | 'FILE_NOT_CLEAN' | 'NOT_YET_DUE', at?: string }[]}
 */
export function workflowStepsFor(version, user, now = Date.now()) {
  const me = typeof user?.userId === 'number' ? user.userId : null;
  const steps = [];
  const step = (action, why = null, extra = {}) => steps.push({ action, available: why === null, why, ...extra });
  if (EDITABLE_STATES.includes(version.status)) step('submit', version.fileIsClean ? null : 'FILE_NOT_CLEAN');
  if (version.status === 'IN_REVIEW') {
    const second = version.submittedByUserId !== null && version.submittedByUserId === me ? 'SECOND_PERSON' : null;
    step('requestChanges', second);
    step('approve', second ?? (version.fileIsClean ? null : 'FILE_NOT_CLEAN'));
  }
  if (version.status === 'APPROVED') {
    const due = version.scheduledPublishAt !== null && Date.parse(version.scheduledPublishAt) > now;
    step('publish', version.fileIsClean ? (due ? 'NOT_YET_DUE' : null) : 'FILE_NOT_CLEAN', due ? { at: version.scheduledPublishAt } : {});
  }
  if (version.status === 'PUBLISHED') step('withdraw');
  return steps;
}
