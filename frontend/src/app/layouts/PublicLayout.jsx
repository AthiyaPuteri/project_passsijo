import { Link, Outlet, useLocation } from 'react-router';
import { SimulationBanner } from '../../components/index.js';
import { leaveVerification } from '../../features/auth/authActions.js';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { authContextFor } from '../staffAuthContext.js';
import { DISCLAIMER_PUBLIC } from '../navigation.js';
import { useRouteFocus } from '../useRouteFocus.js';
import { BrandLogo } from './BrandLogo.jsx';
import { useExit } from './useExit.js';

const PILL = 'mo-tint focus-ring inline-flex min-h-11 items-center rounded-pill border border-ink px-5 font-bold text-ink hover:bg-bg';

/**
 * Layout of the pages a visitor sees before signing in (landing, sign in, register, verify device).
 * Prototype "Masuk": logo, "Belum punya akun? Daftar", the simulation strip (variant "public"), content, disclaimer.
 * The landing page offers both ways in: "Masuk" and "Daftar".
 * Indonesian only: there is no language switch.
 */
export function PublicLayout() {
  const { pathname, search } = useLocation();
  const mainRef = useRouteFocus();
  const onLanding = pathname === '/';
  const onRegister = pathname === '/register';
  const onVerify = pathname === '/verify-device';
  // Batch 18c: /onboarding is a signed-in page in this layout (prototype s9: "Masuk sebagai ... Keluar"). "Keluar" is the same sign-out service as the account menu (useExit): no new lifecycle.
  const onOnboarding = pathname === '/onboarding';
  const who = useAuthStore((state) => (onOnboarding && state.status === 'authenticated' ? state.user?.email ?? state.user?.username ?? null : null));
  const exit = useExit();
  // UX-1B.2: the sign-in pages reached on the way to the Staff Console get the Staff top bar (presentation only; see staffAuthContext.js).
  const staffSignIn = (pathname === '/login' || onVerify) && authContextFor(search) === 'staff';

  return (
    <div className="flex min-h-screen flex-col bg-bg">
      <a href="#konten-utama" className="focus-ring sr-only rounded-sm bg-panel px-4 py-2 font-bold focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50">
        Lewati ke konten
      </a>
      {staffSignIn ? (
        <header className="bg-teal-deep">
          <div className="mx-auto flex w-full max-w-[1440px] items-center justify-between gap-4 px-4 py-3 md:px-8">
            <BrandLogo tone="white" className="h-11 w-auto" />
            <span className="text-body text-nav-ink">Konsol staf</span>
          </div>
        </header>
      ) : (
      <header className="bg-panel">
        <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 md:px-6 xl:px-20">
          <Link to="/" aria-label="BIONS, ke halaman awal" className="focus-ring inline-flex min-h-11 items-center rounded-sm">
            <BrandLogo />
          </Link>
          <nav aria-label="Akses akun" className="flex flex-wrap items-center gap-3 text-body text-ink-2">
            {onOnboarding ? (
              <>
                {who ? <span className="max-w-[60vw] truncate" title={who}>Masuk sebagai {who}</span> : null}
                <button type="button" onClick={exit.exit} disabled={exit.pending} className={PILL}>
                  {exit.pending ? 'Sedang keluar…' : 'Keluar'}
                </button>
              </>
            ) : onVerify ? (
              <>
                <span className="hidden sm:inline">Bukan akun Anda?</span>
                <Link to="/login" onClick={leaveVerification} className={PILL}>
                  Ganti akun
                </Link>
              </>
            ) : onLanding ? (
              <>
                <Link to="/register" className={PILL}>
                  Daftar
                </Link>
                <Link to="/login" className={PILL}>
                  Masuk
                </Link>
              </>
            ) : onRegister ? (
              <>
                <span>Sudah punya akun?</span>
                <Link to="/login" className={PILL}>
                  Masuk
                </Link>
              </>
            ) : (
              <>
                <span className="hidden sm:inline">Belum punya akun?</span>
                <Link to="/register" className={PILL}>
                  Daftar
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>
      )}
      {exit.message ? <p role="alert" className="mx-auto w-full max-w-[1440px] px-4 pt-3 text-label text-loss md:px-6 xl:px-20">{exit.message}</p> : null}
      <SimulationBanner variant="public" />
      <main id="konten-utama" ref={mainRef} tabIndex={-1} className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-8 focus:outline-none md:px-6 xl:px-20">
        <Outlet />
      </main>
      <footer className="border-t border-line">
        <p className="mx-auto w-full max-w-[1440px] px-4 py-6 text-label text-ink-2 md:px-6 xl:px-20">{DISCLAIMER_PUBLIC}</p>
      </footer>
    </div>
  );
}
