import { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { LoginPage } from '../../features/auth/LoginPage.jsx';
import { submitCredentials } from '../../features/auth/authActions.js';
import { verifyDevicePathFor } from '../routePolicy.js';
import { SignedInRedirect } from './SignedInRedirect.jsx';
import { useExitNotice } from './useExitNotice.js';

/**
 * Route element of /login (Batch 8e-3): the screen with the service behind it. After a verified session the store becomes
 * `authenticated` and SignedInRedirect moves the user; after "a code was e-mailed" (the store holds the challenge) this goes to the code screen.
 */
export function LoginRoute() {
  const navigate = useNavigate();
  const { search } = useLocation();
  const notice = useExitNotice();

  const onSubmit = useCallback(async ({ username, password, signal }) => {
    const outcome = await submitCredentials({ username, password, signal });
    if (!signal.aborted && outcome.kind === 'verificationRequired') navigate(verifyDevicePathFor(search), { replace: true });
  }, [navigate, search]);

  return (
    <SignedInRedirect>
      <LoginPage onSubmit={onSubmit} notice={notice} />
    </SignedInRedirect>
  );
}
