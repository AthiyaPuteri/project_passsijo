import { Link } from 'react-router';
import { LegalPage } from '../../features/legal/LegalPage.jsx';
import { useLegalText } from '../../features/legal/useLegalText.js';

const RouterLink = ({ to, className, children }) => <Link to={to} className={className}>{children}</Link>;

/** Route element of /terms and /privacy, open to anyone: the registration form links to them. */
export function LegalRoute({ name }) {
  return <LegalPage name={name} legal={useLegalText(name)} Link={RouterLink} />;
}
