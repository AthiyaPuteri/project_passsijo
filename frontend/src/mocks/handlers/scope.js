import { ACTIVE_RUN_ID, activeRun, findAccount, findRun } from '../data/index.js';
import { fieldIssue, notFound, parseId, validationError } from '../http.js';

/**
 * The account and run that an account-scoped route is about.
 *
 * @param {string | null} rawAccountId the raw value
 * @param {'params' | 'query'} accountLocation where the account id was sent
 * @param {URLSearchParams} search the query string (for paperRunId)
 * @returns {{ response: Response } | { accountId: number, run: object }}
 *   `response` is the 400 or 404 to send back
 *
 * Contract: paperRunId is optional and defaults to the account's ACTIVE run (parameter PaperRunQuery);
 * an unknown account or run is 404 ACCOUNT_NOT_FOUND / PAPER_RUN_NOT_FOUND.
 * ASUMSI: the "issue" names of the 400 details (REQUIRED, INVALID_ID) are invented.
 */
export function resolveScope(rawAccountId, accountLocation, search) {
  if (rawAccountId === null) {
    return { response: validationError([fieldIssue(accountLocation, 'accountId', 'REQUIRED', 'accountId is required.')]) };
  }
  const accountId = parseId(rawAccountId);
  if (accountId === null) {
    return { response: validationError([fieldIssue(accountLocation, 'accountId', 'INVALID_ID', 'accountId must be a positive whole number.')]) };
  }

  const rawRun = search.get('paperRunId');
  let paperRunId = ACTIVE_RUN_ID;
  if (rawRun !== null) {
    const parsed = parseId(rawRun);
    if (parsed === null) {
      return { response: validationError([fieldIssue('query', 'paperRunId', 'INVALID_ID', 'paperRunId must be a positive whole number.')]) };
    }
    paperRunId = parsed;
  }

  if (!findAccount(accountId)) return { response: notFound('ACCOUNT_NOT_FOUND', 'The account was not found.') };
  const run = rawRun === null ? activeRun : findRun(paperRunId);
  if (!run) return { response: notFound('PAPER_RUN_NOT_FOUND', 'The simulation run was not found.') };
  return { accountId, run };
}
