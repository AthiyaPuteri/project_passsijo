import { useT } from '../../i18n/index.js';
import { COMMUNITY_MESSAGES } from './messages.js';
import { CARD } from './writingParts.jsx';

const RULES = ['rules.1', 'rules.2', 'rules.3'];

/** "Aturan komunitas" (FigCraft "Komunitas"). */
export function CommunityRules() {
  const t = useT(COMMUNITY_MESSAGES);
  return (
    <section aria-labelledby="aturan-title" className={CARD}>
      <h2 id="aturan-title" className="text-section text-ink">{t('rules.title')}</h2>
      <dl className="mt-4 flex flex-col gap-4">
        {RULES.map((rule) => (
          <div key={rule}>
            <dt className="text-body font-bold text-ink">{t(rule)}</dt>
            <dd className="mt-1 text-body text-ink-2">{t(`${rule}.why`)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
