import { useMemo, useState } from 'react';
import { readRequestContext, useRequestContext } from '../../hooks/requestContext.js';
import { useReadResource } from '../../hooks/useReadResource.js';
import { useLanguage } from '../../i18n/index.js';
import { getDocumentApi, getPortfolioApi } from '../../services/readTransport.js';
import { useWorkspaceStore } from '../../stores/useWorkspaceStore.js';
import { buildHero, describeSectionError } from '../dashboard/dashboardModel.js';
import { useWorkspaceAccount } from '../market/useWorkspaceAccount.js';
import { describeDocument, statementMonths } from './documentModel.js';

/** Rows of one page of the list (the contract allows 1..100). */
export const DOCUMENTS_PAGE_SIZE = 10;

/**
 * The data of "Dokumen" (Batch 17b), one read per endpoint of the contract, all GET through the read transport:
 *
 *   GET /accounts                                                 the account (handed to the workspace store; the box at the top)
 *   GET /accounts/{id}/documents?[documentType]&page&pageSize     ONE page of the documents of THIS account, every run (the contract's default), newest first
 *
 * The documents read is keyed by the type and the page AND by the request context (session, workspace, account, run): changing any of them aborts the read and clears its data, so a document list
 * of another account, run, type or page is never shown, and the service refuses an answer that lists another account's document. No account means NO documents request. Nothing is
 * kept, fetched on a timer or written. `reload` is how the screen asks again (the retry, and after a download that found the document in another state).
 *
 * RUN LABELS (Batch 17b-PM): a document names its run by `paperRunId` only, and the id is shared by all accounts, so the label "Run N" is taken from the `runNumber` of the runs of THIS account (the workspace store's runs, completed by
 * GET /accounts/{id}, which lists them all). A run that is not known is just "Run": never the id, never a guessed number. A failed read of the runs leaves the list as it is (the labels fall back to "Run").
 *
 * @param {{ type: string | null, page: number }} filters the filters of the address (utils/documentFilters.js)
 */
export function useDocumentsPage({ type, page }) {
  const api = getDocumentApi();
  const language = useLanguage();
  const requestContext = useRequestContext();
  const workspace = useWorkspaceAccount();
  const { accountId } = workspace;
  const enabled = accountId !== null;
  const [now] = useState(() => new Date());
  const storeRuns = useWorkspaceStore((state) => state.runs);
  const accountRuns = useReadResource(({ signal }) => getPortfolioApi().getAccountRuns({ accountId, signal }), { key: 'documents:runs', enabled, context: requestContext, getContext: readRequestContext });

  const read = useReadResource(
    ({ signal }) => api.listDocuments({ accountId, documentType: type, page, pageSize: DOCUMENTS_PAGE_SIZE, signal }),
    { key: `documents:list:${type ?? '-'}:${page}`, enabled, context: requestContext, getContext: readRequestContext },
  );

  return useMemo(() => {
    const hero = workspace.account ? buildHero(workspace.account, workspace.run, language) : null;
    const base = { stale: false, error: null, retry: read.refresh, reload: read.refresh };
    let list;
    if (!enabled) {
      if (workspace.accountsStatus === 'error') list = { ...base, status: 'error', data: null, error: new Error('accounts'), retry: workspace.retryAccounts, reload: workspace.retryAccounts };
      else if (workspace.accountsStatus === 'loading') list = { ...base, status: 'loading', data: null };
      else list = { ...base, status: 'empty', reason: 'noAccount', data: null };
    } else if (read.error && !read.hasLoaded) {
      list = { ...base, status: 'error', data: null, error: read.error, retrying: read.isLoading };
    } else if (!read.hasLoaded) {
      list = { ...base, status: 'loading', data: null };
    } else {
      const { documents, pageSize, total } = read.data;
      const runNumbers = new Map();
      for (const run of storeRuns ?? []) if (run.runNumber) runNumbers.set(run.paperRunId, run.runNumber);
      for (const run of accountRuns.hasLoaded ? accountRuns.data.runs : []) if (run.runNumber) runNumbers.set(run.paperRunId, run.runNumber);
      const rows = documents.map((document) => describeDocument(document, runNumbers, language));
      const pageCount = Math.max(1, Math.ceil(total / pageSize));
      const data = { rows, page, pageCount, total, from: rows.length > 0 ? (page - 1) * pageSize + 1 : 0, to: rows.length > 0 ? (page - 1) * pageSize + rows.length : 0 };
      list = { ...base, status: 'ready', stale: read.isStale, error: read.error, data };
      if (total === 0) list = { ...list, status: 'empty', reason: type === null ? 'none' : 'filtered' };
      else if (rows.length === 0) list = { ...list, status: 'empty', reason: 'range' };
    }
    if (list.error) list.errorMessage = describeSectionError(list.error, language);
    const months = accountRuns.hasLoaded ? statementMonths(accountRuns.data.runs, now, language) : [];
    return { hero, list, accountId, months };
  }, [read, enabled, workspace, accountId, page, type, storeRuns, accountRuns, now, language]);
}
