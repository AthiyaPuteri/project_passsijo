import { createBrowserRouter, RouterProvider } from 'react-router';
import { LeaveGuard } from './LeaveGuard.jsx';
import { AppProviders } from './providers.jsx';
import { AppRoutes } from './routes.jsx';

/** The application: one browser router with one route that holds the providers, the route tree (routes.jsx) and the guard. It is a data router only because holding back the back button (useBlocker) needs one. */
const router = createBrowserRouter([{ path: '*', element: <AppProviders><AppRoutes /><LeaveGuard /></AppProviders> }]);

export default function App() {
  return <RouterProvider router={router} />;
}
