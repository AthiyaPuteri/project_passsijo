import { Navigate, useLocation } from 'react-router';
import { useAuthStore } from '../../stores/useAuthStore.js';
import { signedInDestination } from '../routePolicy.js';

/**
 * Around the sign-in pages (/login, /verify-device): a user who already has a session never sees them, and goes to the area the
 * route policy gives them (a valid `?next=` of their own area, else the home of the area). `replace`, so Back does not return to
 * a finished step. Only the `authenticated` status redirects; `checking` and `temporarilyUnavailable` are not treated as signed in
 * or signed out. A user without an area (SYSTEM, suspended, staff without an active role) stays: no loop, no private content.
 */
export function SignedInRedirect({ children }) {
  const user = useAuthStore((state) => (state.status === 'authenticated' ? state.user : null));
  const { search } = useLocation();
  const destination = user ? signedInDestination(user, search) : null;
  if (destination !== null) return <Navigate to={destination} replace />;
  return children;
}
