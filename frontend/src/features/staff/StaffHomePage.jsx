import { ErrorState, InlineNotice, LoadingState } from '../../components/index.js';
import { describeAttention, cardOf, describeStaffReadError } from './staffModel.js';
import { StaffLink } from './StaffLink.jsx';
import { WorkspaceCard } from './WorkspaceCard.jsx';
import { STAFF_PAGES } from '../../utils/staffPermissions.js';

/** The grid follows how many workspaces there are: one card is wide, two sit side by side, three or more fill three columns on a wide screen. All of it sits in one comfortable column width. */
const GRID = { 1: 'grid-cols-1', 2: 'sm:grid-cols-2' };

/** The line that says what needs attention now, from the status read; only drawn for a user who may read it. */
function Attention({ attention }) {
  if (attention.status === 'off') return null;
  if (attention.status === 'loading') return <LoadingState embedded label="Memeriksa apa yang perlu perhatian…" shape="text" rows={1} />;
  if (attention.status === 'error') {
    return (
      <ErrorState
        embedded
        title="Ringkasan perhatian tidak dapat dimuat"
        message={describeStaffReadError(attention.error)}
        requestId={attention.error?.requestId ?? null}
        onRetry={attention.retry}
        retrying={attention.retrying}
      />
    );
  }
  const line = describeAttention(attention.data);
  return (
    <div role="status" className={`flex flex-wrap items-center gap-x-3 rounded-md px-4 py-3 text-label ${line.tone === 'attention' ? 'bg-warning-soft text-warning' : 'bg-bg text-ink-2'}`}>
      <p className="min-w-0 flex-1">{line.text}</p>
      {line.tone === 'attention' ? <StaffLink to={STAFF_PAGES.serviceStatus.path}>Lihat Status layanan</StaffLink> : null}
    </div>
  );
}

/**
 * The staff landing page (FigCraft s59 "Staf · Ringkasan"), drawn from what it is given. It shows ONLY the cards of the pages the user may open, each with what the page is for and a link: NO count, queue length or other figure
 * is drawn here, because no staff endpoint gives a summary and the domain reads belong to the pages that are built later. The one read of this batch (what needs attention, from the ops status) is shown only to a user whose grants
 * the server accepts for it. Nothing is fetched here.
 *
 * @param {object} props
 * @param {Array<'support' | 'moderation' | 'research' | 'serviceStatus' | 'serviceControls'>} props.pages the domain pages this user may open
 * @param {boolean} props.hasKnownGrant false: the account holds only grants this app does not know
 * @param {{ status: string, data: object | null, error: any, retry: () => void, retrying: boolean }} props.attention see useStaffAttention
 */
export function StaffHomePage({ pages, hasKnownGrant, attention }) {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <div>
        <h1 className="text-page font-bold text-ink">Ringkasan</h1>
        <p className="mt-1 text-body text-ink-2">Akses fitur operasional sesuai peran dan kewenangan Anda.</p>
      </div>
      <Attention attention={attention} />
      {pages.length === 0 ? (
        <InlineNotice tone="info">
          {hasKnownGrant ? 'Peran Anda belum membuka halaman operasional.' : 'Akun staf Anda belum memiliki peran yang membuka halaman operasional.'}{' '}
          Lihat <StaffLink to={STAFF_PAGES.access.path}>Peran dan akses</StaffLink> untuk melihat peran Anda.
        </InlineNotice>
      ) : (
        <ul className={`grid gap-6 ${GRID[pages.length] ?? 'sm:grid-cols-2 xl:grid-cols-3'}`} aria-label="Halaman yang dapat Anda buka">
          {pages.map((page) => <WorkspaceCard key={page} card={cardOf(page)} wide={pages.length === 1} />)}
        </ul>
      )}
    </div>
  );
}
