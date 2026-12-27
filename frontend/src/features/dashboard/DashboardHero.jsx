import { useT } from '../../i18n/index.js';
import { DASHBOARD_MESSAGES } from './messages.js';

const BASE = import.meta.env.BASE_URL;

/**
 * Hero of the Beranda (FigCraft "Beranda"): lime panel with the title, the account box and the illustration.
 * The account box is information only: this person has one account, so there is nothing to choose and no chevron is drawn.
 *
 * @param {object} props
 * @param {{ name: string, detail: string } | null} [props.account] the account and run being shown, from the accounts read; null while there is none
 */
export function DashboardHero({ account = null }) {
  const t = useT(DASHBOARD_MESSAGES);
  return (
    <section aria-labelledby="beranda-title" className="relative isolate mt-2 overflow-hidden rounded-[36px] bg-surface-lime">
      <div className="relative z-10 flex min-h-[200px] flex-col justify-center gap-4 px-6 py-8 sm:px-12 lg:min-h-[300px] lg:py-0">
        <h1 id="beranda-title" className="text-page font-bold text-ink">{t('hero.title')}</h1>
        {account ? (
          <div aria-label={t('hero.account')} role="group" className="w-fit max-w-full rounded-md border border-ink-3 bg-panel px-4 py-2">
            <p className="text-body font-bold text-ink">{account.name}</p>
            <p className="text-label text-ink-2">{account.detail}</p>
          </div>
        ) : null}
      </div>
      <img
        src={`${BASE}assets/illustrations/beranda-hero.webp`}
        alt=""
        width={1360}
        height={600}
        className="pointer-events-none absolute bottom-0 right-0 hidden h-full w-auto max-w-[56%] object-contain object-right-bottom md:block"
      />
    </section>
  );
}
