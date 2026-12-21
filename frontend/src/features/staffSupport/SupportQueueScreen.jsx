import { useState } from 'react';
import { SupportQueuePage } from './SupportQueuePage.jsx';
import { QUEUE_PAGE_SIZE, useSupportQueue } from './useStaffSupportReads.js';
import { canReadAnyCase, canUseStaffSupport } from '../../utils/staffSupportPermissions.js';

/**
 * Dukungan with its hook: the list of one scope and page (one read, manual refresh). Changing the scope goes back to page 1. `user` is the profile of the session; `onOpenCase` (from the route) opens the page of a case by its id for an ADMIN.
 * @param {{ user: object | null, onOpenCase: (caseId: number) => void }} props
 */
export function SupportQueueScreen({ user, onOpenCase }) {
  const [scope, setScope] = useState('all');
  const [page, setPage] = useState(1);
  const read = useSupportQueue({ enabled: canUseStaffSupport(user), scope, page });
  return (
    <SupportQueuePage
      read={read}
      scope={scope}
      page={page}
      pageSize={QUEUE_PAGE_SIZE}
      onScope={(next) => { setScope(next); setPage(1); }}
      onPage={setPage}
      onOpenById={canReadAnyCase(user) ? onOpenCase : undefined}
    />
  );
}
