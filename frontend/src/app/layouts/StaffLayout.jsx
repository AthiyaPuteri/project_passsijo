import { useId, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { Icon } from '../../components/index.js';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { visibleStaffNav } from '../../utils/staffPermissions.js';
import { STAFF_FOOTER_NAV, STAFF_NAV_GROUPS } from '../navigation.js';
import { useRouteFocus } from '../useRouteFocus.js';
import { BrandLogo } from './BrandLogo.jsx';
import { staffPageTitle } from './staffPageTitle.js';
import { UserAvatar } from './UserAvatar.jsx';
import { useExit } from './useExit.js';

const BASE = import.meta.env.BASE_URL;
const ITEM = 'mo-tint focus-ring-light flex min-h-11 items-center gap-3 rounded-sm border-l-4 px-3 py-2 text-left text-body';
const GROUP_TITLE = 'px-3 pb-1 text-label uppercase tracking-wide text-nav-ink';

function StaffNavLink({ item, onNavigate }) {
  return (
    <NavLink
      to={item.to}
      end={item.end}
      onClick={onNavigate}
      className={({ isActive }) => `${ITEM} ${isActive ? 'border-orange bg-nav-active font-bold text-panel' : 'border-transparent text-nav-ink hover:bg-nav-active'}`}
    >
      <Icon name={item.icon} size={22} className="shrink-0" />
      <span className="min-w-0 break-words">
        {item.label}
        {item.note ? ' ' : null}
        {item.note ? <span className="block text-label font-normal text-nav-ink">{item.note}</span> : null}
      </span>
    </NavLink>
  );
}

/**
 * Layout of the staff workspace (prototype "Staf · Ringkasan"): a dark-teal sidebar with the groups Operasional,
 * Kepatuhan and Keamanan, the footer items, and the BNI Sekuritas identity; and a header with the simulation chip.
 *
 * On a screen narrower than 1024px the sidebar becomes a top bar and its navigation opens with the "Menu" button,
 * so navigation is never lost on a small screen. "Keluar" asks the sign-out service (useExit.js).
 * The simulation chip is in the header at every width.
 */
export function StaffLayout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const panelId = useId();
  const menuButtonRef = useRef(null);
  const { pathname } = useLocation();
  const mainRef = useRouteFocus();
  const close = () => setMenuOpen(false);
  const { pending, message, exit } = useExit();
  const user = useAuthStore((state) => state.user);
  const groups = visibleStaffNav(STAFF_NAV_GROUPS, user); // only what the grants of the session open (Batch 21b); the server still decides
  const help = visibleStaffNav([{ title: '', items: STAFF_FOOTER_NAV }], user).flatMap((group) => group.items);

  return (
    <div className="min-h-screen bg-bg lg:grid lg:grid-cols-[240px_minmax(0,1fr)]">
      <a href="#konten-utama" className="focus-ring-light sr-only rounded-sm bg-panel px-4 py-2 font-bold focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50">
        Lewati ke konten
      </a>
      <aside
        onKeyDown={(event) => {
          // Escape closes the open menu of a small screen and gives the focus back to the Menu button.
          if (event.key === 'Escape' && menuOpen) {
            setMenuOpen(false);
            menuButtonRef.current?.focus();
          }
        }}
        className="bg-teal-deep text-nav-ink lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:overflow-y-auto"
      >
        <div className="flex items-center justify-between gap-3 px-4 py-3 lg:px-5 lg:pt-6">
          <Link to="/staff" aria-label="BIONS, ke Ringkasan staf" className="focus-ring-light inline-flex min-h-11 items-center rounded-sm">
            <BrandLogo tone="white" className="h-9 w-auto" />
          </Link>
          <button
            ref={menuButtonRef}
            type="button"
            aria-expanded={menuOpen}
            aria-controls={panelId}
            onClick={() => setMenuOpen((value) => !value)}
            className="mo-tint focus-ring-light inline-flex min-h-11 items-center gap-2 rounded-pill border border-nav-ink px-4 font-bold text-panel hover:bg-nav-active lg:hidden"
          >
            Menu
            <span className="mo-chevron"><Icon name="chevron-down" size={16} /></span>
          </button>
        </div>

        <div id={panelId} className={`${menuOpen ? 'mo-sheet flex' : 'hidden'} flex-col gap-4 px-3 pb-4 lg:flex lg:flex-1`}>
          <nav aria-label="Navigasi staf" className="flex flex-col gap-4">
            {groups.map((group) => (
              <div key={group.title}>
                <p className={GROUP_TITLE}>{group.title}</p>
                <ul className="flex flex-col gap-1">
                  {group.items.map((item) => (
                    <li key={item.to}>
                      <StaffNavLink item={item} onNavigate={close} />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>

          <nav aria-label="Bantuan dan akun" className="flex flex-col gap-4 border-t border-nav-active pt-4 lg:mt-auto">
            {help.length > 0 ? (
              <div>
                <p className={GROUP_TITLE}>Bantuan</p>
                <ul className="flex flex-col gap-1">
                  {help.map((item) => (
                    <li key={item.to}>
                      <StaffNavLink item={item} onNavigate={close} />
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <div>
              <p className={GROUP_TITLE}>Akun</p>
              <ul className="flex flex-col gap-1">
                <li>
                  <button
                    type="button"
                    aria-busy={pending ? 'true' : undefined}
                    aria-disabled={pending ? 'true' : undefined}
                    onClick={exit}
                    className={`${ITEM} w-full border-transparent text-nav-ink hover:bg-nav-active aria-disabled:cursor-wait aria-disabled:opacity-70`}
                  >
                    <Icon name="logout" size={22} className="shrink-0" />
                    {pending ? 'Sedang keluar…' : 'Keluar'}
                  </button>
                  {message ? <p role="alert" className="px-3 pt-1 text-label font-bold text-panel">{message}</p> : null}
                </li>
              </ul>
            </div>
            <div className="px-3">
              <p className="text-label text-nav-ink">Produk simulasi dari</p>
              <img src={`${BASE}assets/brand/logo_bnisek_white.png`} alt="BNI Sekuritas" width={83} height={40} className="mt-1 h-10 w-auto" />
            </div>
          </nav>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 py-4 md:px-6 lg:px-10">
          <p className="min-w-0 break-words text-section font-bold text-ink">{staffPageTitle(pathname)}</p>
          <div className="flex items-center gap-3">
            <span role="note" className="rounded-pill bg-sim px-3 py-1 text-label font-bold text-ink">
              Simulasi — uang virtual
            </span>
            <UserAvatar />
          </div>
        </header>
        <main id="konten-utama" ref={mainRef} tabIndex={-1} className="min-w-0 flex-1 px-4 pb-10 focus:outline-none md:px-6 lg:px-10">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
