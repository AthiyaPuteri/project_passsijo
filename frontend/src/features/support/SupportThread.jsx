import { SupportCard } from './SupportCard.jsx';
import { SupportMessage } from './SupportMessage.jsx';

/**
 * The message history of one case (DERIVED, Batch 19b; "SupportThread" of the batch plan): the messages oldest first, as the server gives them, and in words what can not be done here. It draws the messages only: the reply form (Batch 19c) is its own card under it, and for a finished case the line under the list says what the server says (a finished case takes no more replies).
 *
 * @param {{ messages: ReturnType<typeof import('./supportModel.js').describeMessages>, ongoing: boolean }} props
 */
export function SupportThread({ messages, ongoing }) {
  return (
    <SupportCard labelledBy="percakapan-title" className="flex flex-col gap-4">
      <h2 id="percakapan-title" className="text-section font-bold text-ink">Percakapan</h2>
      {messages.length === 0 ? (
        <p className="text-body text-ink-2">Belum ada pesan pada pertanyaan ini.</p>
      ) : (
        <ol aria-label="Riwayat pesan, yang terlama lebih dulu" className="flex flex-col gap-3">
          {messages.map((message) => <SupportMessage key={message.id} message={message} />)}
        </ol>
      )}
      {ongoing ? null : <p className="rounded-md bg-disabled px-4 py-3 text-label text-ink">Pertanyaan yang sudah selesai tidak menerima balasan baru.</p>}
    </SupportCard>
  );
}
