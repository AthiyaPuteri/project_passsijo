import { useLocation } from 'react-router';

/** Prints the current address, so a test can check where a redirect went. */
export function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
}
