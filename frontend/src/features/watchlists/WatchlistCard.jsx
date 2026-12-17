import { useId } from 'react';
import { Button, EmptyState, MoneyText, Timestamp } from '../../components/index.js';
import { Card } from './Card.jsx';
import { InstrumentPicker } from './InstrumentPicker.jsx';
import { Missing } from './Missing.jsx';
import { WatchlistLink } from './WatchlistLink.jsx';

/**
 * ONE watchlist as a card (FigCraft "Kelola pantauan": a heading, the count, "Tambah saham", and a table of Saham / Harga terakhir / Perubahan / Aksi with "Hapus"). The name is the list's
 * own name from the server (FigCraft draws a generic "Daftar pantauan"; a user can have several lists, so each says which one it is). The price is the item's own quote ("Data lama" when stale);
 * an item has no previous close, so "Perubahan" is "belum tersedia" and no figure is made up. It draws what it is given and fetches nothing: "Hapus" and "Tambah saham" only call the callbacks.
 *
 * @param {object} props
 * @param {{ watchlistId: number, name: string, items: { id: number, symbol: string, name: string, last: string | null, observedAt: string | null, stale: boolean, suspended: string | null }[] }} props.card
 * @param {boolean} props.busy a write is running: every write button waits
 * @param {object | null} props.picker the picker of THIS list when it is open (see InstrumentPicker), else null
 * @param {() => void} props.onOpenPicker
 * @param {(item: { id: number, symbol: string }) => void} props.onRemove
 * @param {(instrument: { id: number, symbol: string }) => void} props.onAdd
 * @param {(page: number) => void} props.onPickerPage
 * @param {() => void} props.onClosePicker
 */
export function WatchlistCard({ card, busy, picker, onOpenPicker, onRemove, onAdd, onPickerPage, onClosePicker }) {
  const titleId = useId();
  const pickerId = useId();
  const count = card.items.length;
  return (
    <Card labelledBy={titleId}>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h2 id={titleId} className="text-section text-ink">{card.name}</h2>
          <p className="text-label text-ink-2">{count} saham</p>
        </div>
        <Button variant="secondary" aria-expanded={picker !== null} aria-controls={picker !== null ? pickerId : undefined} aria-label={`Tambah saham ke ${card.name}`} onClick={picker !== null ? onClosePicker : onOpenPicker}>
          Tambah saham
        </Button>
      </div>

      {count === 0 ? (
        <EmptyState embedded className="mt-6" title="Daftar ini belum berisi saham." description="Pilih Tambah saham untuk mengisinya." />
      ) : (
        <div role="region" aria-label={`Tabel ${card.name}, dapat digeser ke samping`} tabIndex={0} className="focus-ring relative mt-6 overflow-x-auto rounded-sm">
          <table className="w-full min-w-[560px] border-collapse text-body">
            <caption className="sr-only">Saham di {card.name} dengan harga terakhir, perubahan, dan aksi hapus</caption>
            <thead>
              <tr className="bg-bg text-label text-ink-2">
                <th scope="col" className="rounded-l-md px-4 py-3 text-left font-normal">Saham</th>
                <th scope="col" className="px-4 py-3 text-right font-normal">Harga terakhir</th>
                <th scope="col" className="px-4 py-3 text-right font-normal">Perubahan</th>
                <th scope="col" className="rounded-r-md px-4 py-3 text-right font-normal">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {card.items.map((item) => (
                <tr key={item.id} className="border-b border-line align-middle last:border-b-0">
                  <th scope="row" className="px-4 py-4 text-left font-normal">
                    <WatchlistLink to={`/app/market/${item.id}`} className="focus-ring block min-h-11 rounded-sm text-ink no-underline hover:underline">
                      <span className="block font-bold">{item.symbol}</span>
                      <span className="block text-label text-ink-2">{item.name}</span>
                    </WatchlistLink>
                    {item.suspended ? <span className="text-caption text-ink-2">{item.suspended}</span> : null}
                  </th>
                  <td className="whitespace-nowrap px-4 py-4 text-right text-ink">
                    {item.last === null ? <Missing /> : <MoneyText value={item.last} symbol={false} />}
                    {item.observedAt && item.last !== null ? <span className="sr-only"> per <Timestamp value={item.observedAt} /></span> : null}
                    {item.stale ? <span className="ml-2 text-caption text-warning">Data lama</span> : null}
                  </td>
                  <td className="px-4 py-4 text-right text-ink-3"><span aria-hidden="true">—</span><span className="sr-only">Perubahan belum tersedia</span></td>
                  <td className="rounded-r-md px-4 py-3 text-right">
                    <Button variant="link" disabled={busy} onClick={() => onRemove({ id: item.id, symbol: item.symbol })} aria-label={`Hapus ${item.symbol} dari ${card.name}`} className="min-h-11">Hapus</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {picker !== null ? <InstrumentPicker id={pickerId} picker={picker} busy={busy} onAdd={onAdd} onPage={onPickerPage} onClose={onClosePicker} /> : null}
    </Card>
  );
}
