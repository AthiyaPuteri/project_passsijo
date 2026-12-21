import { useCallback } from 'react';
import { useNavigate } from 'react-router';
import { RegisterPage } from '../../features/auth/RegisterPage.jsx';
import { submitRegistration } from '../../features/auth/registerActions.js';
import { SignedInRedirect } from './SignedInRedirect.jsx';

/**
 * Route element of /register (Batch 18b): the screen with the service behind it. Registering creates an account and NOTHING else: no token, no
 * session, no auto sign-in (decision D-09). When the server says 201, this goes to /login and passes the user name, which is not secret, as
 * router state (memory of the history entry; never in the address). The password never leaves the form.
 */
export function RegisterRoute() {
  const navigate = useNavigate();

  const toLogin = useCallback(({ username }, registered) => {
    navigate('/login', { replace: true, state: username ? { registered, username } : { registered } });
  }, [navigate]);

  return (
    <SignedInRedirect>
      <RegisterPage
        onSubmit={submitRegistration}
        onRegistered={(result) => toLogin(result, true)}
        onGoToLogin={(result) => toLogin(result, false)}
      />
    </SignedInRedirect>
  );
}
