import { http } from 'msw';
import { accounts, findAccount, runs } from '../data/index.js';
import { apiPath, clone, fieldIssue, jsonResponse, notFound, parseId, validationError } from '../http.js';
import { withScenario } from '../scenarios.js';

/**
 * GET /api/v1/accounts        -> { data: [Account] }  (the contract has no page fields here)
 * GET /api/v1/accounts/{id}   -> Account + runs
 */
export const accountHandlers = [
  http.get(
    apiPath('/accounts'),
    withScenario('accounts', ({ empty }) => jsonResponse({ data: empty ? [] : clone(accounts) })),
  ),

  http.get(
    apiPath('/accounts/:accountId'),
    withScenario('accounts', ({ params, empty }) => {
      const accountId = parseId(params.accountId);
      if (accountId === null) {
        return validationError([fieldIssue('params', 'accountId', 'INVALID_ID', 'accountId must be a positive whole number.')]);
      }
      const account = empty ? null : findAccount(accountId);
      if (!account) return notFound('ACCOUNT_NOT_FOUND', 'The account was not found.');
      return jsonResponse({ ...clone(account), runs: clone(runs) });
    }),
  ),
];
