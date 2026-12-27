import { Link } from 'react-router';
import { SimulationPage } from '../../features/simulation/SimulationPage.jsx';

const RouterLink = ({ to, className, children }) => <Link to={to} className={className}>{children}</Link>;

/** Route element of /app/simulasi-dan-akun-asli: fixed text, no reads. It must never suggest that a real account can be used. */
export function SimulationExplainerPage() {
  return <SimulationPage Link={RouterLink} />;
}
