import { DashboardLink } from './DashboardLink.jsx';

const BASE = import.meta.env.BASE_URL;

const STEPS = [
  { id: 'pelajari', surface: 'bg-surface-lavender', image: 'beranda-pelajari.webp', title: 'Pelajari dulu', text: 'Baca riset tim BIONS sebelum memutuskan.', to: '/app/research', action: 'Buka Riset' },
  { id: 'latih', surface: 'bg-surface-peach', image: 'beranda-latih-order.webp', title: 'Latih order', text: 'Coba order limit dengan uang virtual di Pasar.', to: '/app/market', action: 'Buka Pasar' },
  { id: 'evaluasi', surface: 'bg-surface-butter', image: 'beranda-evaluasi.webp', title: 'Evaluasi hasilnya', text: 'Lihat laba/rugi dan komposisi aset di Portofolio.', to: '/app/portfolio', action: 'Buka Portofolio' },
];

/**
 * Three "next step" cards (FigCraft Beranda): an illustration on a tinted surface, a title, one sentence and a link. The pictures are
 * decorative (alt ""): the title and the sentence carry the meaning.
 */
export function NextStepCards() {
  return (
    <section aria-labelledby="langkah-title">
      <h2 id="langkah-title" className="sr-only">Langkah berikutnya</h2>
      <ul className="grid gap-6 md:grid-cols-3">
        {STEPS.map((step) => (
          <li key={step.id} className="min-w-0">
            <div className={`aspect-[410/200] overflow-hidden rounded-card ${step.surface}`}>
              <img src={`${BASE}assets/illustrations/${step.image}`} alt="" width={820} height={399} className="size-full object-cover" />
            </div>
            <h3 className="mt-4 text-section text-ink">{step.title}</h3>
            <p className="mt-3 text-sub text-ink-2">{step.text}</p>
            <p className="mt-3"><DashboardLink to={step.to}>{step.action}</DashboardLink></p>
          </li>
        ))}
      </ul>
    </section>
  );
}
