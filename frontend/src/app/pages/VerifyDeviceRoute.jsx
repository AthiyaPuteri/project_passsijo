import { Link, useLocation } from 'react-router';
import { VerifyDevicePage } from '../../features/auth/VerifyDevicePage.jsx';
import { leaveVerification, submitCode } from '../../features/auth/authActions.js';
import { readRedirectParam, REDIRECT_PARAM } from '../routePolicy.js';
import { authContextFor } from '../staffAuthContext.js';
import { SignedInRedirect } from './SignedInRedirect.jsx';

/** Every way back to the password step forgets the challenge first (so an answer still on its way is refused), then navigates. */
function LeaveLink({ onClick, ...rest }) {
  return (
    <Link
      {...rest}
      onClick={(event) => {
        leaveVerification();
        onClick?.(event);
      }}
    />
  );
}

/** Route element of /verify-device (Batch 8e-3): the code screen with the service behind it. A verified session is installed by the flow; SignedInRedirect moves the user. */
export function VerifyDeviceRoute() {
  const { search } = useLocation();
  const context = authContextFor(search);
  // The way back to the password step keeps the SAFE `?next=` of a Staff visit, so the Staff look survives "Masuk lagi". A default visit still goes to plain /login.
  const loginTo = context === 'staff' ? `/login?${REDIRECT_PARAM}=${encodeURIComponent(readRedirectParam(search, '/staff'))}` : '/login';
  return (
    <SignedInRedirect>
      <VerifyDevicePage LoginLink={LeaveLink} onSubmit={submitCode} context={context} loginTo={loginTo} />
    </SignedInRedirect>
  );
}
