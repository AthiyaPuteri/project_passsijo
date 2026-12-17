import { BrowserRouter } from 'react-router';
import { AppProviders } from './providers.jsx';
import { AppRoutes } from './routes.jsx';

/** The application: one BrowserRouter, the providers, then the route tree (routes.jsx). */
export default function App() {
  return (
    <BrowserRouter>
      <AppProviders>
        <AppRoutes />
      </AppProviders>
    </BrowserRouter>
  );
}
