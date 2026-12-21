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

/** Staff sidebar groups (prototype "Staf · Ringkasan"). `page` is a key of STAFF_PAGES (utils/staffPermissions.js): the layout shows only the items the user's grants open (Batch 21b). */
export const STAFF_NAV_GROUPS = Object.freeze([
  {
    title: 'Operasional',
    items: [
      { label: 'Ringkasan', to: '/staff', end: true, icon: 'home', page: 'dashboard' },
      { label: 'Moderasi', to: '/staff/moderasi', icon: 'community', page: 'moderation' },
      { label: 'Dukungan', to: '/staff/dukungan', icon: 'support', page: 'support' },
      { label: 'Penerbitan riset', to: '/staff/riset', icon: 'research', page: 'research' },
      { label: 'Kontrol simulasi', to: '/staff/kontrol-simulasi', icon: 'settings', page: 'serviceControls' },
      { label: 'Status layanan', to: '/staff/status-layanan', icon: 'market', page: 'serviceStatus' },
    ],
  },
  { title: 'Kepatuhan', items: [{ label: 'Log audit', to: '/staff/log-audit', icon: 'documents', page: 'auditLog' }] },
  { title: 'Keamanan', items: [{ label: 'Peran dan akses', to: '/staff/peran-akses', icon: 'info', page: 'access' }] },
]);

/** Staff items below the groups ("Keluar" is a button of the layout, not a route). */
export const STAFF_FOOTER_NAV = Object.freeze([
  { label: 'Panduan staf', to: '/staff/panduan', icon: 'support', page: 'guide' },
  { label: 'Pengaturan', to: '/staff/pengaturan', icon: 'settings', page: 'settings' },
]);

export const DISCLAIMER_APP =
  'BIONS adalah tempat latihan investasi. Semua saldo, harga, dan order adalah simulasi dan tidak terhubung ke bursa, broker, atau rekening bank.';
export const DISCLAIMER_PUBLIC = 'BIONS adalah produk simulasi dari BNI Sekuritas. Tidak terhubung ke bursa, broker, atau rekening bank.';
