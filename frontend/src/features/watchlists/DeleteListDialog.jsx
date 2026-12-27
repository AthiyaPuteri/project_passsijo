import { useId } from 'react';
import { Button, ModalFrame } from '../../components/index.js';
import { useT } from '../../i18n/index.js';
import { WATCHLIST_MESSAGES } from './messages.js';

/**
 * Asks before a whole list is deleted: it names the list and sends nothing itself.
 * @param {{ list: string, onConfirm: () => void, onClose: () => void, returnFocusId?: string }} props
 */
export function DeleteListDialog({ list, onConfirm, onClose, returnFocusId }) {
  const titleId = useId();
  const textId = useId();
  const t = useT(WATCHLIST_MESSAGES);
  return (
    <ModalFrame labelledBy={titleId} describedBy={textId} returnFocusId={returnFocusId} onClose={onClose}>
      <h2 id={titleId} tabIndex={-1} className="break-words outline-none text-section text-ink">{t('delete.title', { list })}</h2>
      <p id={textId} className="text-body text-ink-2">{t('delete.text')}</p>
      <div className="flex flex-wrap justify-end gap-3">
        <Button variant="secondary" onClick={onClose}>{t('cancel')}</Button>
        <Button onClick={onConfirm}>{t('deleteList')}</Button>
      </div>
    </ModalFrame>
  );
}
