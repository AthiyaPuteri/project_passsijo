import { ResearchLink } from './ResearchLink.jsx';
import { ResearchPanel } from './ResearchPanel.jsx';

/**
 * "Saham di riset ini" (FigCraft s26): the stock codes the document names. A code gets a link to the page of that stock ONLY when the list of stocks of the app knows it (it is resolved to a stock page id, never assumed). A code that is not known keeps
 * its text and says that there is no page for it, and a list that is still loading or failed leaves the codes as text. There is no order button: research is not an instruction to buy or sell.
 *
 * @param {{ stocks: Array<{ symbol: string, name: string | null, instrumentId: number | null, resolved: boolean }> }} props
 */
export function ResearchStocks({ stocks }) {
  return (
    <ResearchPanel labelledBy="saham-riset-title">
      <h2 id="saham-riset-title" className="text-section font-bold text-ink">Saham di riset ini</h2>
      {stocks.length === 0 ? (
        <p className="mt-3 text-body text-ink-2">Riset ini tidak menyebut saham tertentu.</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-3">
          {stocks.map((stock) => (
            <li key={stock.symbol} className="min-w-0">
              <p className="text-body text-ink [overflow-wrap:anywhere]">{stock.symbol}{stock.name ? <span className="text-label text-ink-2">, {stock.name}</span> : null}</p>
              {stock.instrumentId !== null ? (
                <ResearchLink to={`/app/market/${stock.instrumentId}`} aria-label={`Buka halaman ${stock.symbol}`}>Buka halaman {stock.symbol}</ResearchLink>
              ) : stock.resolved ? (
                <p className="text-caption text-ink-2">Halaman saham ini tidak tersedia di aplikasi.</p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 text-caption text-ink-2">Riset bukan perintah beli atau jual. Tautan saham membuka halaman sahamnya, bukan form order.</p>
    </ResearchPanel>
  );
}
