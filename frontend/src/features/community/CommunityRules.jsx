import { CARD } from './writingParts.jsx';

const RULES = [
  ['Bahas ide, bukan orangnya', 'Kritik boleh, menyerang pribadi tidak.'],
  ['Jangan menjanjikan untung', 'Tulisan yang menjanjikan hasil pasti ditahan sampai diperiksa moderator.'],
  ['Jaga data pribadi', 'Jangan bagikan nomor rekening, kode OTP, atau alamat.'],
];

/** "Aturan komunitas" (FigCraft "Komunitas"). */
export function CommunityRules() {
  return (
    <section aria-labelledby="aturan-title" className={CARD}>
      <h2 id="aturan-title" className="text-section text-ink">Aturan komunitas</h2>
      <dl className="mt-4 flex flex-col gap-4">
        {RULES.map(([rule, why]) => (
          <div key={rule}>
            <dt className="text-body font-bold text-ink">{rule}</dt>
            <dd className="mt-1 text-body text-ink-2">{why}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
