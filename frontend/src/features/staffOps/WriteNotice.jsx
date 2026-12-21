import { InlineNotice } from '../../components/index.js';
import { ACTION_WORDS, SERVICE_INFO, UNCERTAIN_REPLAY_TEXT, UNCERTAIN_SERVICE_TEXT } from './staffOpsModel.js';

/**
 * What came of a write, next to the thing it was about. A success is said only after the server confirmed it ("Berhasil"); an outcome that could not be established is "Belum pasti" and is never worded as done or failed, with the one
 * action that is safe: read again (nothing is sent). Nothing here sends a write.
 * @param {{ notice: { kind: 'success' | 'uncertain', serviceCode?: string, action?: string, enabled?: boolean, outboxEventId?: number } | null, onRefresh: () => void, refreshing: boolean, onDismiss: () => void }} props
 */
export function ServiceChangeNotice({ notice, onRefresh, refreshing, onDismiss }) {
  if (!notice) return null;
  const info = SERVICE_INFO[notice.serviceCode];
  if (notice.kind === 'success') {
    return <InlineNotice tone="success" onDismiss={onDismiss}>{`${info.label} ${ACTION_WORDS[notice.action].done}. Server mengonfirmasi dan daftar saklar dimuat ulang.`}</InlineNotice>;
  }
  return <InlineNotice tone="uncertain" action={{ label: refreshing ? 'Memuat ulang…' : 'Muat ulang status (hanya baca)', onClick: onRefresh, disabled: refreshing }} onDismiss={onDismiss}>{UNCERTAIN_SERVICE_TEXT(info.label, notice.action)}</InlineNotice>;
}

export function ReplayNotice({ notice, onRefresh, refreshing, onDismiss }) {
  if (!notice) return null;
  if (notice.kind === 'success') {
    return <InlineNotice tone="success" onDismiss={onDismiss}>{`Pekerjaan #${notice.outboxEventId} dikembalikan ke antrean. Server mengonfirmasi dan daftar dimuat ulang. Pekerjaan itu belum tentu berhasil diproses: pantau statusnya.`}</InlineNotice>;
  }
  return <InlineNotice tone="uncertain" action={{ label: refreshing ? 'Memuat ulang…' : 'Muat ulang daftar (hanya baca)', onClick: onRefresh, disabled: refreshing }} onDismiss={onDismiss}>{UNCERTAIN_REPLAY_TEXT(notice.outboxEventId)}</InlineNotice>;
}
