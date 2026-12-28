import { SERVICE_ALWAYS_GRANTS, SERVICE_CODES, SERVICE_OWNER_GRANTS, isServiceCode } from './staffOpsContract.js';
import { readStaffGrants } from './staffPermissions.js';

/**
 * What a staff member may DO in Staff Operations (Batch 21c), from the grants of the session. Pure. It mirrors the routes of the backend (backend/src/modules/ops/*.routes.js and serviceControls.service.js, read only) and shapes the
 * interface only: which button is a button, which is a plain text. The server decides, on every request, and a 403 is still handled by every screen.
 *
 *   read the status, read the dead outbox        TRADING_OPS, SECURITY_OPS, ADMIN
 *   read the service controls                    TRADING_OPS, AI_OPS, SECURITY_OPS, ADMIN
 *   switch a service                             SECURITY_OPS or ADMIN: all six; TRADING_OPS: ORDER_SUBMISSION, SIMULATED_TRANSFERS, MARKET_DATA; AI_OPS: AI
 *   replay a dead outbox event                   TRADING_OPS, ADMIN   (SECURITY_OPS may LOOK at the queue but not replay it)
 *   see who holds which role                     SECURITY_OPS, ADMIN
 *   revoke the role of another staff member      ADMIN   (SECURITY_OPS passes the route, but the service refuses it for staff; nobody revokes their own)
 *   open an account, suspend or reinstate it,
 *   sign it out everywhere                       SECURITY_OPS, ADMIN   (a staff account: ADMIN only; never the own account or a SYSTEM one)
 *   the learning assistant (switch, approve)     AI_OPS, ADMIN
 *   approve the terms                            ADMIN
 *
 * Being allowed to read is never being allowed to write, and ADMIN is not an all-domain superuser (it has no moderation or research). A user with several grants has the union of what each one allows.
 */
export const OPS_READ_STATUS_GRANTS = Object.freeze(['TRADING_OPS', 'SECURITY_OPS', 'ADMIN']);
export const OPS_READ_OUTBOX_GRANTS = Object.freeze(['TRADING_OPS', 'SECURITY_OPS', 'ADMIN']);
export const OPS_READ_CONTROLS_GRANTS = Object.freeze(['TRADING_OPS', 'AI_OPS', 'SECURITY_OPS', 'ADMIN']);
export const OPS_REPLAY_GRANTS = Object.freeze(['TRADING_OPS', 'ADMIN']);

const holds = (user, grants, now) => {
  if (user?.status !== undefined && user?.status !== null && user.status !== 'ACTIVE') return false; // a suspended or closed account holds nothing (the same rule as canUseStaffPage)
  const { known } = readStaffGrants(user, now);
  return known.some((code) => grants.includes(code));
};

export const canReadOpsStatus = (user, now = Date.now()) => holds(user, OPS_READ_STATUS_GRANTS, now);
export const canReadDeadOutbox = (user, now = Date.now()) => holds(user, OPS_READ_OUTBOX_GRANTS, now);
export const canReadServiceControls = (user, now = Date.now()) => holds(user, OPS_READ_CONTROLS_GRANTS, now);
export const canReadRoleGrants = (user, now = Date.now()) => holds(user, ['SECURITY_OPS', 'ADMIN'], now);
export const canRevokeRole = (user, holderId, now = Date.now()) => holds(user, ['ADMIN'], now) && user.userId !== holderId;
export const canChangeAccount = (user, target, now = Date.now()) => target.role !== 'SYSTEM' && user?.userId !== target.userId && holds(user, target.role === 'STAFF' ? ['ADMIN'] : ['SECURITY_OPS', 'ADMIN'], now);
export const canRunAssistant = (user, now = Date.now()) => holds(user, ['AI_OPS', 'ADMIN'], now);
export const canApproveLegalText = (user, now = Date.now()) => holds(user, ['ADMIN'], now);
export const canReplayOutbox = (user, now = Date.now()) => holds(user, OPS_REPLAY_GRANTS, now);

/** True when this user may switch THIS service. An unknown service is never allowed. */
export function canSwitchService(user, serviceCode, now = Date.now()) {
  if (!isServiceCode(serviceCode)) return false;
  return holds(user, [...SERVICE_OWNER_GRANTS[serviceCode], ...SERVICE_ALWAYS_GRANTS], now);
}

/** The services this user may switch, in the order of the contract. */
export const switchableServices = (user, now = Date.now()) => SERVICE_CODES.filter((code) => canSwitchService(user, code, now));
