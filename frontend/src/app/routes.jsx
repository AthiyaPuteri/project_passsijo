import { Route, Routes } from 'react-router';
import { RequireSession } from './guards.jsx';
import { CustomerLayout } from './layouts/CustomerLayout.jsx';
import { PublicLayout } from './layouts/PublicLayout.jsx';
import { StaffLayout } from './layouts/StaffLayout.jsx';
import { NotFoundPage } from './pages/NotFoundPage.jsx';
import { CommunityRoute } from './pages/CommunityRoute.jsx';
import { DashboardRoute } from './pages/DashboardRoute.jsx';
import { MarketRoute } from './pages/MarketRoute.jsx';
import { MyProfileRoute } from './pages/MyProfileRoute.jsx';
import { OrderDetailRoute } from './pages/OrderDetailRoute.jsx';
import { OrdersRoute } from './pages/OrdersRoute.jsx';
import { PortfolioRoute } from './pages/PortfolioRoute.jsx';
import { PostDetailRoute } from './pages/PostDetailRoute.jsx';
import { PublicProfileRoute } from './pages/PublicProfileRoute.jsx';
import { StockDetailRoute } from './pages/StockDetailRoute.jsx';
import { DocumentsRoute } from './pages/DocumentsRoute.jsx';
import { WatchlistsRoute } from './pages/WatchlistsRoute.jsx';
import { LoginRoute } from './pages/LoginRoute.jsx';
import { VerifyDeviceRoute } from './pages/VerifyDeviceRoute.jsx';
import { PlaceholderPage } from './pages/PlaceholderPage.jsx';
import { ResearchPlaceholderPage } from './pages/ResearchPlaceholderPage.jsx';
import { ResourcePlaceholderPage } from './pages/ResourcePlaceholderPage.jsx';
import { SimulationExplainerPage } from './pages/SimulationExplainerPage.jsx';

const page = (title, description) => <PlaceholderPage title={title} description={description} />;
const resource = (param, title) => <ResourcePlaceholderPage param={param} title={title} />;

/**
 * The route tree (FE guide §6). Layouts are parents that render their page through <Outlet />.
 * A page drawn by `page(...)` or `resource(...)` is a placeholder: its screen is built in a later batch.
 *
 *   PublicLayout    /  /login  /register  /verify-device         anyone
 *   PublicLayout    /onboarding                                  signed-in customer (guard)
 *   CustomerLayout  /app/...                                     signed-in customer (guard)
 *   StaffLayout     /staff/...                                   signed-in staff (guard)
 *   *                                                            404
 *
 * The guards only read the session from the auth store (see guards.jsx). Not part of FE guide §6, but needed by the
 * prototype: /app/simulasi-dan-akun-asli (target of "Apa bedanya dengan akun asli?"), and the /staff/* pages named in
 * the prototype's staff sidebar.
 */
export function AppRoutes() {
  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route index element={page('BIONS', 'Latihan investasi saham dengan uang virtual.')} />
        <Route path="login" element={<LoginRoute />} />
        <Route path="register" element={page('Daftar')} />
        <Route path="verify-device" element={<VerifyDeviceRoute />} />

        <Route path="*" element={<NotFoundPage />} />
      </Route>

      {/* The guard is OUTSIDE the layout, so a visitor whose session is unknown or refused never sees the layout around it. */}
      <Route element={<RequireSession area="customer" />}>
        <Route element={<PublicLayout />}>
          <Route path="onboarding" element={page('Penyiapan akun')} />
        </Route>
      </Route>

      <Route element={<RequireSession area="customer" />}>
        <Route path="app" element={<CustomerLayout />}>
          <Route index element={<DashboardRoute />} />
          <Route path="market" element={<MarketRoute />} />
          <Route path="market/:instrumentId" element={<StockDetailRoute />} />
          <Route path="watchlists" element={<WatchlistsRoute />} />
          <Route path="orders" element={<OrdersRoute />} />
          <Route path="orders/:orderId" element={<OrderDetailRoute />} />
          <Route path="portfolio" element={<PortfolioRoute />} />
          <Route path="funding" element={page('Dana virtual')} />
          <Route path="documents" element={<DocumentsRoute />} />
          <Route path="research" element={<ResearchPlaceholderPage />} />
          <Route path="research/:researchId" element={resource('researchId', 'Detail riset')} />
          <Route path="community" element={<CommunityRoute />} />
          <Route path="community/posts/:postId" element={<PostDetailRoute />} />
          <Route path="community/profiles/:handle" element={<PublicProfileRoute />} />
          <Route path="profile" element={<MyProfileRoute />} />
          <Route path="notifications" element={page('Notifikasi')} />
          <Route path="support" element={page('Bantuan')} />
          <Route path="support/:caseId" element={resource('caseId', 'Detail kasus bantuan')} />
          <Route path="settings" element={page('Pengaturan')} />
          <Route path="simulasi-dan-akun-asli" element={<SimulationExplainerPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>

      <Route element={<RequireSession area="staff" />}>
        <Route path="staff" element={<StaffLayout />}>
          <Route index element={page('Ringkasan', 'Pekerjaan yang menunggu Anda hari ini, sesuai peran Anda.')} />
          <Route path="moderasi" element={page('Moderasi')} />
          <Route path="dukungan" element={page('Dukungan')} />
          <Route path="riset" element={page('Penerbitan riset')} />
          <Route path="kontrol-simulasi" element={page('Kontrol simulasi')} />
          <Route path="status-layanan" element={page('Status layanan')} />
          <Route path="log-audit" element={page('Log audit')} />
          <Route path="peran-akses" element={page('Peran dan akses')} />
          <Route path="panduan" element={page('Panduan staf')} />
          <Route path="pengaturan" element={page('Pengaturan')} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
    </Routes>
  );
}
