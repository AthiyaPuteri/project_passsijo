import { useSearchParams } from 'react-router';
import { DocumentsPage } from '../../features/documents/DocumentsPage.jsx';
import { useDocumentDownload } from '../../features/documents/useDocumentDownload.js';
import { useDocumentsPage } from '../../features/documents/useDocumentsPage.js';
import { useStatementRequest } from '../../features/documents/useStatementRequest.js';
import { documentFilterSearch, parseDocumentFilters } from '../../utils/documentFilters.js';

/**
 * Route element of /app/documents (Batch 17b): "Dokumen" with its data. The filters are part of the address (`?type=MONTHLY_STATEMENT&page=2`), so a reload, the back button and a shared link all give
 * the same list; changing one asks the server and nothing of the old page or type is kept. A new type starts at page 1. The route guard has already decided that a signed-in customer is here; when the
 * session ends the layout, and with it every read and download, goes away. There is no sample data on this route in any mode: in mock mode the documents come from the mock API (MSW) through the same service.
 */
export function DocumentsRoute() {
  const [params, setParams] = useSearchParams();
  const filters = parseDocumentFilters(params);
  const data = useDocumentsPage(filters);
  const downloads = useDocumentDownload({ reload: data.list.reload });
  const statements = useStatementRequest({ accountId: data.accountId, reload: data.list.reload });
  return (
    <DocumentsPage
      hero={data.hero}
      list={data.list}
      page={filters.page}
      type={filters.type}
      invalidType={filters.invalidType}
      downloads={downloads}
      statements={{ ...statements, months: data.months }}
      onPageChange={(page) => setParams(documentFilterSearch({ type: filters.type, page }))}
      onTypeChange={(type) => setParams(documentFilterSearch({ type, page: 1 }))}
    />
  );
}
