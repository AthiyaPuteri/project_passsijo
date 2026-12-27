import { useParams, useSearchParams } from 'react-router';
import { ResearchDetailPage } from '../../features/research/ResearchDetailPage.jsx';
import { ResearchLinkContext } from '../../features/research/researchLinks.js';
import { useResearchDetail } from '../../features/research/useResearchDetail.js';
import { useResearchDownload } from '../../features/research/useResearchDownload.js';
import { parseRouteId } from '../../utils/identifiers.js';
import { parseVersionParam } from '../../utils/researchFilters.js';
import { ReturnLink } from '../ReturnLink.jsx';
import { NotFoundPage } from './NotFoundPage.jsx';

const renderLink = (props) => <ReturnLink {...props} />;

function Detail({ documentId, versionNo }) {
  const view = useResearchDetail({ documentId, versionNo });
  const download = useResearchDownload({ reload: view.retry });
  return (
    <ResearchLinkContext.Provider value={renderLink}>
      <ResearchDetailPage view={view} download={download} />
    </ResearchLinkContext.Provider>
  );
}

/**
 * Route element of /app/research/:researchId (Batch 20b): one document. The id is validated BEFORE anything is read (a malformed, zero, negative, fractional or unsafe id is the 404 page and no request is sent). The version asked for is in the address
 * (`?version=2`: a plain positive number, else the current version). The page is keyed by the document, so going from one to another starts clean. Who may read it is the server's decision: the page shows what the server answers.
 */
export function ResearchDetailRoute() {
  const { researchId } = useParams();
  const [params] = useSearchParams();
  const id = parseRouteId(researchId);
  if (id === null) return <NotFoundPage />;
  return <Detail key={id} documentId={id} versionNo={parseVersionParam(params.get('version'))} />;
}
