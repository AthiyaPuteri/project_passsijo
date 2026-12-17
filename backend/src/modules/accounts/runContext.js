/**
 * Loading "the run a request acts on", with the same checks everywhere.
 *
 * Every money action names its account AND its run (paperRunId) explicitly. That way a browser tab
 * that is still showing an old, reset run cannot trade in the new one by accident: it gets
 * 409 PAPER_RUN_CLOSED and must refresh.
 */
import { conflict, notFound } from '../../shared/errors.js';

const accountNotFound = () => notFound('ACCOUNT_NOT_FOUND', 'Account not found.');
const runNotFound = () => notFound('PAPER_RUN_NOT_FOUND', 'This simulation run does not exist for this account.');

/**
 * Locks the run (and its cash account) and checks it may be used for a new action.
 * Errors: 404 ACCOUNT_NOT_FOUND / PAPER_RUN_NOT_FOUND, 409 PAPER_RUN_CLOSED / ACCOUNT_NOT_ACTIVE.
 * Must be the FIRST lock taken in the transaction (lock order step 1).
 */
export async function lockActiveRun(connection, accountsRepository, { userId, accountId, paperRunId }) {
  const context = await accountsRepository.lockRunContext(connection, { userId, accountId, paperRunId });
  if (!context) {
    const account = await accountsRepository.findAccountForUser(connection, { accountId, userId });
    throw account ? runNotFound() : accountNotFound();
  }
  assertRunIsActive(context);
  return context;
}

/** A run context may be used for a new action, or 409 PAPER_RUN_CLOSED / ACCOUNT_NOT_ACTIVE. */
export function assertRunIsActive(context) {
  if (context.runStatus !== 'ACTIVE') {
    throw conflict('PAPER_RUN_CLOSED', 'This simulation run has ended. Refresh to use the current run.');
  }
  if (context.accountStatus !== 'ACTIVE') {
    throw conflict('ACCOUNT_NOT_ACTIVE', 'This account cannot be used for new actions right now.');
  }
}

/**
 * Reads the run context without locking (for GET requests). Without `paperRunId`, uses the
 * ACTIVE run. Errors: 404 ACCOUNT_NOT_FOUND / PAPER_RUN_NOT_FOUND.
 */
export async function findOwnedRun(connection, accountsRepository, { userId, accountId, paperRunId }) {
  const context = await accountsRepository.findRunContext(connection, { userId, accountId, paperRunId });
  if (context) return context;
  const account = await accountsRepository.findAccountForUser(connection, { accountId, userId });
  throw account ? runNotFound() : accountNotFound();
}
