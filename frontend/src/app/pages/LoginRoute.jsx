import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { LoginPage } from '../../features/auth/LoginPage.jsx';
import { submitCredentials } from '../../features/auth/authActions.js';
import { readRegistrationHandoff } from '../../features/auth/registrationHandoff.js';
import { verifyDevicePathFor } from '../routePolicy.js';
import { authContextFor } from '../staffAuthContext.js';
import { SignedInRedirect } from './SignedInRedirect.jsx';
import { useExitNotice } from './useExitNotice.js';

/**
 * Route element of /login (Batch 8e-3): the screen with the service behind it. After a verified session the store becomes
 * `authenticated` and SignedInRedirect moves the user; after "a code was e-mailed" (the store holds the challenge) this goes to the code screen.
 */
export function LoginRoute() {
  const navigate = useNavigate();
  const { pathname, search, state } = useLocation();
  const exitNotice = useExitNotice();
  // Batch 18b: arriving from /register. Read once (the user name and a notice, never a password) and cleared from the history entry, so a reload does not repeat it.
  const [handoff] = useState(() => readRegistrationHandoff(state));
  useEffect(() => {
    if (handoff !== null) navigate({ pathname, search }, { replace: true, state: null });
  }, [handoff, navigate, pathname, search]);
  const notice = exitNotice ?? handoff?.notice ?? null;

  const onSubmit = useCallback(async ({ username, password, signal }) => {
    const outcome = await submitCredentials({ username, password, signal });
    if (!signal.aborted && outcome.kind === 'verificationRequired') navigate(verifyDevicePathFor(search), { replace: true });
  }, [navigate, search]);

  return (
    <SignedInRedirect>
      <LoginPage onSubmit={onSubmit} notice={notice} initialUsername={handoff?.username ?? ''} context={authContextFor(search)} />
    </SignedInRedirect>
  );
}
