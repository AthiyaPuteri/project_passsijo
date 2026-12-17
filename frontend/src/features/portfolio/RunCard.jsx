import { MoneyText, Reveal } from '../../components/index.js';
import { CardState } from './CardState.jsx';
import { DeferredAction } from './DeferredAction.jsx';
import { PortfolioCard } from './PortfolioCard.jsx';

function Row({ label, children }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <dt className="text-ink-2">{label}</dt>
      <dd className="ml-auto min-w-0 text-right text-ink">{children}</dd>
    </div>
  );
}

const Missing = () => <span className="text-ink-2">Belum tersedia</span>;

/**
 * "Run simulasi" (FigCraft "Portofolio"): the run on screen, its net contributions and the run before it, as GIVEN text and money (nothing is worked out), and "Mulai run baru". The contract gives no
 * "starting cash" for a run that is already running, so the amount is the performance's net contributions (starting cash + top-ups - withdrawals) and is labelled as that. `previous` is `undefined` while the
 * runs are not known ("Belum tersedia"), `null` when there is none ("Tidak ada"). Starting a new run resets the simulation, which belongs to a later batch: the button is drawn disabled with its reason,
 * opens no dialog and sends nothing.
 *
 * @param {{ section: { status: string, data: null | { active: string | null, capitalLabel?: string, netContributions: string | null, previous?: string | null } } }} props
 */
export function RunCard({ section }) {
  const run = section.data;
  return (
    <PortfolioCard labelledBy="run-title" className="flex flex-col">
      <h2 id="run-title" className="text-section text-ink">Run simulasi</h2>
      <Reveal status={section.status}>
        {section.status !== 'ready' ? (
          <CardState section={section} loadingLabel="Memuat run simulasi…" skeleton={{ shape: 'facts', rows: 3 }} unavailableText="Run simulasi belum tersedia." title="Run simulasi tidak dapat dimuat" />
        ) : (
          <dl className="mt-6 flex flex-col gap-3 text-body">
            <Row label="Run aktif">{run.active ?? <Missing />}</Row>
            <Row label={run.capitalLabel ?? 'Modal bersih run'}><MoneyText value={run.netContributions} className="font-bold" /></Row>
            <Row label="Run sebelumnya">{run.previous === undefined ? <Missing /> : run.previous === null ? <span className="text-ink-2">Tidak ada</span> : <span className="text-orange-ink">{run.previous}</span>}</Row>
          </dl>
        )}
      </Reveal>
      <div className="mt-auto pt-8">
        <DeferredAction reason="Memulai run baru belum tersedia." className="w-full">Mulai run baru</DeferredAction>
      </div>
    </PortfolioCard>
  );
}
