import { useEffect, useId, useRef, useState } from 'react';
import { Link, NavLink } from 'react-router';
import { Icon } from '../../components/index.js';
import { ProfileCard } from '../../features/profile/ProfileCard.jsx';
import { ProfileLinkContext } from '../../features/profile/profileLinks.js';
import { useOwnProfile } from '../../features/profile/useOwnProfile.js';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { ACCOUNT_MENU } from '../navigation.js';
import { UserAvatar } from './UserAvatar.jsx';
import { useExit } from './useExit.js';

const renderLink = (props) => <Link {...props} />;

/**
 * The avatar button of the customer header and the panel it opens: the profile card (features/profile: cover, name, numbers, sign-in data; read each time the panel opens), then the routes of FE guide §6 that the prototype
 * does not show in the main navigation (Pantauan, Dana virtual, Dokumen, Bantuan, Pengaturan).
 * Disclosure pattern: a button with aria-expanded; Escape and a click outside close it. "Keluar" (prototype s15, no confirmation step)
 * asks the sign-out service (useExit.js); while it runs the menu stays open, and a failure before anything was sent is shown in the menu.
 */
export function AccountMenu() {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);
  const menuId = useId();
  const user = useAuthStore((state) => state.user);
  const profile = useOwnProfile({ enabled: open });
  const { pending, message, exit, clear } = useExit();

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target) && !pending) setOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && !pending) {
        setOpen(false);
        clear();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, pending, clear]);

  return (
    <div ref={containerRef} className="sm:relative">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label="Menu akun"
        onClick={() => {
          if (open && pending) return;
          if (open) clear();
          setOpen((value) => !value);
        }}
        className="focus-ring inline-flex items-center rounded-pill"
      >
        <UserAvatar />
      </button>
      {open ? (
        <div id={menuId} className="mo-fade absolute inset-x-4 top-16 z-30 mt-2 overflow-hidden rounded-card border border-line bg-panel shadow-overlay sm:inset-x-auto sm:right-0 sm:top-full sm:w-88">
          <ProfileLinkContext.Provider value={renderLink}>
            <ProfileCard section={profile} user={user} onNavigate={() => setOpen(false)} />
          </ProfileLinkContext.Provider>
          <ul className="border-t border-line p-2">
            {ACCOUNT_MENU.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  onClick={() => setOpen(false)}
                  className={({ isActive }) =>
                    `mo-tint focus-ring flex min-h-11 items-center gap-3 rounded-sm px-3 text-body text-ink hover:bg-bg ${isActive ? 'font-bold' : ''}`
                  }
                >
                  <Icon name={item.icon} size={20} />
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
          <div className="border-t border-line p-2">
            <button
              type="button"
              aria-busy={pending ? 'true' : undefined}
              aria-disabled={pending ? 'true' : undefined}
              onClick={exit}
              className="mo-tint focus-ring flex min-h-11 w-full items-center gap-3 rounded-sm px-3 text-left text-body text-ink hover:bg-bg aria-disabled:cursor-wait aria-disabled:text-ink-3"
            >
              <Icon name="logout" size={20} />
              {pending ? 'Sedang keluar…' : 'Keluar'}
            </button>
            {message ? <p role="alert" className="px-3 py-2 text-label text-loss">{message}</p> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
