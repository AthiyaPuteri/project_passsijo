/**
 * Navigation data for the layouts. Labels follow the prototype (BIONS Prototype Visual Enhancement); targets follow
 * FE guide §6. Data only, so tests and layouts read the same list.
 */

/** Main navigation of the customer header (prototype order). `end` makes /app match only the dashboard. */
export const CUSTOMER_NAV = Object.freeze([
  { label: 'Beranda', to: '/app', end: true },
  { label: 'Pasar', to: '/app/market' },
  { label: 'Portofolio', to: '/app/portfolio' },
  { label: 'Order', to: '/app/orders' },
  { label: 'Riset', to: '/app/research' },
  { label: 'Komunitas', to: '/app/community' },
]);

/**
 * Routes of FE guide §6 that the prototype does not show in the header: reachable from the account menu.
 * Sign-out is not here: it belongs to the auth batch.
 */
export const ACCOUNT_MENU = Object.freeze([
  { label: 'Pantauan', to: '/app/watchlists', icon: 'watchlist' },
  { label: 'Dana virtual', to: '/app/funding', icon: 'funds' },
  { label: 'Dokumen', to: '/app/documents', icon: 'documents' },
  { label: 'Bantuan', to: '/app/support', icon: 'support' },
  { label: 'Pengaturan', to: '/app/settings', icon: 'settings' },
]);

/**
 * Staff sidebar groups. Labels, groups and order follow the final FigCraft "BIONS Konsol Staf" pages (UX-1B.1).
 * `page` is a key of STAFF_PAGES (utils/staffPermissions.js): the layout shows only the items the user's grants open
 * (Batch 21b). Routes and `page` keys did not change. `note` is a short caption shown under the label.
 */
export const STAFF_NAV_GROUPS = Object.freeze([
  { title: 'Utama', items: [{ label: 'Ringkasan Operasional', to: '/staff', end: true, icon: 'home', page: 'dashboard' }] },
  {
    title: 'Operasional',
    items: [
      { label: 'Dukungan Nasabah', to: '/staff/dukungan', icon: 'support', page: 'support' },
      { label: 'Moderasi Komunitas', to: '/staff/moderasi', icon: 'community', page: 'moderation' },
      { label: 'Penerbitan Riset', to: '/staff/riset', icon: 'research', page: 'research' },
      { label: 'Status Layanan', to: '/staff/status-layanan', icon: 'market', page: 'serviceStatus' },
      { label: 'Kontrol Simulasi', to: '/staff/kontrol-simulasi', icon: 'settings', page: 'serviceControls' },
    ],
  },
  {
    title: 'Akses & informasi',
    items: [
      { label: 'Peran dan Akses', to: '/staff/peran-akses', icon: 'info', page: 'access' },
      { label: 'Log Audit', to: '/staff/log-audit', icon: 'documents', page: 'auditLog', note: 'Belum tersedia' },
    ],
  },
]);

/** Staff items of the group "Bantuan" below the groups ("Keluar", group "Akun", is a button of the layout, not a route). */
export const STAFF_FOOTER_NAV = Object.freeze([
  { label: 'Panduan Staf', to: '/staff/panduan', icon: 'support', page: 'guide' },
  { label: 'Pengaturan', to: '/staff/pengaturan', icon: 'settings', page: 'settings' },
]);

export const DISCLAIMER_APP =
  'BIONS adalah tempat latihan investasi. Semua saldo, harga, dan order adalah simulasi dan tidak terhubung ke bursa, broker, atau rekening bank.';
export const DISCLAIMER_PUBLIC = 'BIONS adalah produk simulasi dari BNI Sekuritas. Tidak terhubung ke bursa, broker, atau rekening bank.';
