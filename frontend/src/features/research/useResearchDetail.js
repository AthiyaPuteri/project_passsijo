import { useMemo } from 'react';
import { useReadResource } from '../../hooks/useReadResource.js';
import { getMarketApi, getResearchApi } from '../../services/readTransport.js';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { describeResearchDocument, describeResearchError, isMissing } from './researchModel.js';

const authContextNow = () => `auth:${useAuthStore.getState().generation}`;

/** The stocks a document names, with the page of each (GET /instruments, the way the Komunitas resolves them). A code the list does not know keeps its text and gets NO link (it is not assumed to be a stock page). */
function useStocks(symbols, authContext) {
  const { data } = useReadResource(({ signal }) => getMarketApi().listInstruments({ page: 1, pageSize: 100, signal }), {
    key: 'research:stocks',
    enabled: symbols.length > 0,
    context: authContext,
    getContext: authContextNow,
  });
  return symbols.map((symbol) => {
    const found = data?.items.find((item) => item.symbol === symbol);
    return { symbol, name: found?.name ?? null, instrumentId: found?.instrumentId ?? null, resolved: data !== null };
  });
}

/**
 * The data of one research document (Batch 20b): GET /research/{documentId} (metadata, current version with its authors, every readable version) and, when the address asks for ANOTHER version (`?version=N`),
 * GET /research/{documentId}/versions/{N}. Both reads are keyed by the document (and version) AND the authentication generation: going to another document, version or user aborts the read and clears it, and an answer for another one
 * (the service refuses it) or another session is dropped. A 404 is "not found" and says nothing more: a document that does not exist and one this customer may not read are the same page. A version the document does not have shows the
 * current one with a notice (`versionMissing`). No timer, no polling, no cache, nothing in browser storage; "Muat ulang" is the only way to ask again.
 *
 * @param {{ documentId: number, versionNo: number | null }} input
 */
export function useResearchDetail({ documentId, versionNo }) {
  const api = getResearchApi();
  const authContext = useAuthStore((state) => `auth:${state.generation}`);
  const doc = useReadResource(({ signal }) => api.getDocument({ documentId, signal }), { key: `research:doc:${documentId}`, context: authContext, getContext: authContextNow });
  const current = doc.data?.currentVersion ?? null;
  const known = doc.data?.versions.some((version) => version.versionNo === versionNo) ?? false;
  const wantsOther = doc.hasLoaded && versionNo !== null && known && (current === null || current.versionNo !== versionNo);
  const other = useReadResource(({ signal }) => api.getVersion({ documentId, versionNo, signal }), {
    key: `research:version:${documentId}:${versionNo}`,
    enabled: wantsOther,
    context: authContext,
    getContext: authContextNow,
  });
  const stocks = useStocks(doc.data?.symbols ?? [], authContext);

  return useMemo(() => {
    const base = { stale: false, error: null, retry: doc.refresh, retrying: doc.isLoading, stocks };
    if (doc.error && !doc.hasLoaded) {
      if (isMissing(doc.error)) return { ...base, status: 'missing', error: doc.error, data: null };
      return { ...base, status: 'error', error: doc.error, errorMessage: describeResearchError(doc.error), data: null };
    }
    if (!doc.hasLoaded) return { ...base, status: 'loading', data: null };
    const document = doc.data;
    const versionMissing = versionNo !== null && !known;
    let version = current;
    let versionState = 'ready';
    if (wantsOther) {
      if (other.hasLoaded) version = other.data;
      else if (other.error) {
        version = null;
        versionState = isMissing(other.error) ? 'missing' : 'error';
      } else {
        version = null;
        versionState = 'loading';
      }
    }
    return { ...base, status: 'ready', stale: doc.isStale, versionMissing: versionMissing || versionState === 'missing', versionState, data: describeResearchDocument(document, { version }) };
  }, [doc, other, current, known, wantsOther, versionNo, stocks]);
}
