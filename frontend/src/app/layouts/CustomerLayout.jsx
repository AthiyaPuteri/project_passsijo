import { useId, useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router';
import { Icon, MockDataBadge, ModeSwitch, SimulationBanner } from '../../components/index.js';
import { getConfig } from '../../config.js';
import { PantauanContext } from '../../features/market/pantauanContext.js';
import { PantauanStrip } from '../../features/market/PantauanStrip.jsx';
import { MarketLinkContext } from '../../features/market/marketLinks.js';
import { usePantauan } from '../../features/market/usePantauan.js';
import { NotificationFeedContext } from '../../features/notifications/notificationContext.js';
import { useNotificationFeed } from '../../features/notifications/useNotificationFeed.js';
import { CUSTOMER_NAV, DISCLAIMER_APP } from '../navigation.js';
import { useRouteFocus } from '../useRouteFocus.js';
import { AccountMenu } from './AccountMenu.jsx';
import { BrandLogo } from './BrandLogo.jsx';
import { NotificationMenu } from './NotificationMenu.jsx';

const renderLink = (props) => <Link {...props} />;
const FRAME = 'mx-auto w-full max-w-[1440px] px-4 md:px-6 xl:px-20';

/**
 * Layout of the signed-in customer area (prototype "Beranda · Nav atas").
 *
 * Header: logo, main navigation, ModeSwitch, the notification bell (NotificationMenu: Batch 17c), account menu. From 1280px (xl) the navigation and the
 * ModeSwitch sit in the header row; below that they are in one panel opened by the "Menu" button, so nothing
 * overflows or stacks on a narrow screen. Under the header: the simulation strip (always visible), the "Pantauan"
 * strip (Batch 10d: ONE read of the customer's watchlists, drawn by PantauanStrip, and shared with Pasar and Detail saham through PantauanContext), the page, and the disclaimer.
 * The layout is only ever rendered for a signed-in customer (the route guard), so the read starts and stops with that session.
 *
 * SimulationBanner (a product notice) and MockDataBadge (where the data comes from) are different things and are
 * both kept: the badge appears only while the mock API is in use.
 */
export function CustomerLayout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const panelId = useId();
  const navigate = useNavigate();
  const mainRef = useRouteFocus();
  const isMock = useMemo(() => getConfig().isMock, []);
  const pantauan = usePantauan();
  const notifications = useNotificationFeed(); // Batch 17c: ONE read of the notifications (page 1 and the server's unread count): at mount, when the bell opens, after a write; no timer

  return (
    <NotificationFeedContext.Provider value={notifications}>
    <div className="flex min-h-screen flex-col bg-bg">
      <a href="#konten-utama" className="focus-ring sr-only rounded-sm bg-panel px-4 py-2 font-bold focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50">
        Lewati ke konten
      </a>
      <header className="relative bg-panel">
        <div className={`${FRAME} flex flex-wrap items-center gap-x-4 gap-y-2 py-3 xl:flex-nowrap`}>
          <Link to="/app" aria-label="BIONS, ke Beranda" className="focus-ring inline-flex min-h-11 shrink-0 items-center rounded-sm">
            <BrandLogo />
          </Link>

          <div className="ml-auto flex items-center gap-3 xl:order-3 xl:ml-0">
            <NotificationMenu />
            <AccountMenu />
            <button
              type="button"
              aria-expanded={menuOpen}
              aria-controls={panelId}
              onClick={() => setMenuOpen((value) => !value)}
              className="mo-tint focus-ring inline-flex min-h-11 items-center gap-2 rounded-pill border border-ink px-4 font-bold text-ink hover:bg-bg xl:hidden"
            >
              Menu
              <span className="mo-chevron"><Icon name="chevron-down" size={16} /></span>
            </button>
          </div>

          <div id={panelId} className={`${menuOpen ? 'mo-sheet flex' : 'hidden'} order-last w-full min-w-0 flex-col gap-4 border-t border-line pt-3 xl:order-2 xl:flex xl:w-auto xl:flex-1 xl:pl-6 xl:flex-row xl:items-center xl:justify-between xl:border-0 xl:pt-0`}>
            <nav aria-label="Navigasi utama">
              <ul className="flex flex-col gap-1 xl:flex-row xl:gap-6">
                {CUSTOMER_NAV.map((item) => (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      end={item.end}
                      onClick={() => setMenuOpen(false)}
                      className={({ isActive }) =>
                        `mo-nav-link mo-tint focus-ring flex min-h-11 items-center text-body xl:min-w-11 xl:justify-center xl:px-0 ${isActive ? 'font-bold text-ink' : 'text-ink-2 hover:text-ink'}`
                      }
                    >
                      {item.label}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </nav>
            <ModeSwitch className="self-start" />
          </div>
        </div>
      </header>

      <SimulationBanner variant="app" actionLabel="Apa bedanya dengan akun asli?" onAction={() => navigate('/app/simulasi-dan-akun-asli')} />

      <MarketLinkContext.Provider value={renderLink}>
        <PantauanStrip section={pantauan} frameClass={FRAME} />
      </MarketLinkContext.Provider>

      <main id="konten-utama" ref={mainRef} tabIndex={-1} className={`${FRAME} flex-1 py-6 focus:outline-none`}>
        {isMock ? (
          <div className="mb-4 flex justify-end">
            <MockDataBadge visible />
          </div>
        ) : null}
        <PantauanContext.Provider value={pantauan}>
          <Outlet />
        </PantauanContext.Provider>
      </main>

      <footer className="border-t border-line">
        <p className={`${FRAME} py-6 text-label text-ink-2`}>{DISCLAIMER_APP}</p>
      </footer>
    </div>
    </NotificationFeedContext.Provider>
  );
}
