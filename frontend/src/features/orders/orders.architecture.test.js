// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..', '..', '..');
const src = join(root, 'src');
const walk = (dir) => readdirSync(dir).flatMap((name) => (statSync(join(dir, name)).isDirectory() ? walk(join(dir, name)) : [join(dir, name)]));
const rel = (p) => relative(root, p).split(sep).join('/');
const strip = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const code = walk(src).filter((p) => /\.jsx?$/.test(p) && !/\.test\./.test(p) && !rel(p).startsWith('src/test/'));
const orders = code.filter((p) => rel(p).startsWith('src/features/orders/'));
const read = (p) => strip(readFileSync(join(root, p), 'utf8'));
const importsOf = (p) => [...read(p).matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((match) => match[1]);
const name = (p) => p.split(sep).pop();

const PRESENTATION = ['Card.jsx', 'Missing.jsx', 'OrderDetailPage.jsx', 'OrderDetailScreen.jsx', 'OrderEventsCard.jsx', 'OrderFillsCard.jsx', 'OrderFilter.jsx', 'OrderFundsCard.jsx', 'OrderHeaderCard.jsx', 'OrderLink.jsx', 'OrderListCard.jsx', 'OrderSummaryCard.jsx', 'OrdersHero.jsx', 'OrdersPage.jsx', 'orderDetailModel.js', 'orderFormat.js', 'orderPolling.js', 'orderStatus.js', 'ordersLinks.js', 'messages.js'];
const DATA = ['useOrderDetail.js', 'useOrdersPage.js', 'usePolledValue.js'];

describe('Batch 11b: the order screens draw state; the data layer is separate', () => {
  it('has the expected files in src/features/orders: presentation, two read hooks, and nothing else (no preview, no fixture), plus two routes in src/app/pages', () => {
    expect(orders.map(name).sort()).toEqual([...PRESENTATION, ...DATA].sort());
    for (const file of ['OrdersRoute.jsx', 'OrderDetailRoute.jsx']) expect(statSync(join(src, 'app/pages', file)).isFile()).toBe(true);
  });

  it('the presentation knows no router, API, auth, store, mock layer, storage, timer, channel or lock: it draws what it is given', () => {
    for (const file of orders.filter((p) => PRESENTATION.includes(name(p)))) {
      const text = read(rel(file));
      expect(readFileSync(file, 'utf8'), rel(file)).not.toMatch(/from\s+['"]react-router/);
      expect(text, rel(file)).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|createHttpClient|useAuthStore|useWorkspaceStore|useReadResource|localStorage|sessionStorage|document\.cookie|navigator\.locks|BroadcastChannel|\bset(Timeout|Interval)\s*\(|navigate\(|usePolling/);
      expect(importsOf(rel(file)).filter((i) => /services\/|stores\/|mocks\/|hooks\//.test(i)), rel(file)).toEqual([]);
    }
  });

  it('the read hooks read through the existing read transport and read hook only: no fetch, no HTTP client, no mock layer, no router, no storage, no timer, no write', () => {
    for (const file of orders.filter((p) => DATA.includes(name(p)))) {
      const text = read(rel(file));
      expect(readFileSync(file, 'utf8'), rel(file)).not.toMatch(/from\s+['"]react-router/);
      expect(text, rel(file)).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|createHttpClient|createAuthTransport|authServices|localStorage|sessionStorage|document\.cookie|navigator\.locks|BroadcastChannel|\bset(Timeout|Interval)\s*\(|createPoller|\.(post|put|patch|delete)\s*\(/);
      expect(importsOf(rel(file)).filter((i) => /mocks\/|authServices|httpClient|authTransport/.test(i)), rel(file)).toEqual([]);
      if (name(file) === 'usePolledValue.js') expect(importsOf(rel(file)).filter((i) => /services\//.test(i)), rel(file)).toEqual([]); // it only wraps the poller
      else expect(importsOf(rel(file)).filter((i) => /services\//.test(i)), rel(file)).toEqual(['../../services/readTransport.js']);
    }
  });

  it('polling reuses the existing poller: only usePolledValue imports hooks/usePolling.js, the two screens poll through it, and no order file makes a timer or a poller of its own', () => {
    expect(orders.filter((p) => importsOf(rel(p)).some((i) => /hooks\/usePolling/.test(i))).map(name)).toEqual(['usePolledValue.js']);
    expect(orders.filter((p) => importsOf(rel(p)).some((i) => /usePolledValue/.test(i))).map(name).sort()).toEqual(['useOrderDetail.js', 'useOrdersPage.js']);
    for (const file of orders) expect(read(rel(file)), rel(file)).not.toMatch(/\bset(Timeout|Interval)\s*\(|clearTimeout|clearInterval|requestAnimationFrame|createPoller|new Worker|EventSource|WebSocket/);
    expect(read('src/features/orders/usePolledValue.js')).toMatch(/immediate: false/);
    // one poller per screen, never one per row or card: the cards are presentation and know no poller
    for (const file of orders.filter((p) => PRESENTATION.includes(name(p)))) expect(read(rel(file)), rel(file)).not.toMatch(/usePolling|usePolledValue/);
  });

  it('the polling numbers live in one place and no application file changes them (only tests do)', () => {
    expect(read('src/features/orders/orderPolling.js')).toMatch(/intervalMs: 5000/);
    expect(code.filter((p) => /ORDER_POLLING\.\w+\s*=[^=]/.test(read(rel(p)))).map(rel)).toEqual([]);
  });

  it('nothing sends, cancels or changes an order: no form, no text input, no submit, no HTTP verb, no dialog (the status select is the one field, in OrderFilter only)', () => {
    for (const file of orders) {
      const text = read(rel(file));
      expect(text, rel(file)).not.toMatch(/<form|<input|<textarea|type="submit"|onSubmit|\.(post|put|patch|delete)\s*\(|method:\s*['"](POST|PUT|PATCH|DELETE)|createOrder|submitOrder|cancelOrder|role="dialog"|<dialog/i);
      if (name(file) !== 'OrderFilter.jsx') expect(text, rel(file)).not.toMatch(/<select/);
      if (!['OrderFilter.jsx', 'OrderListCard.jsx'].includes(name(file))) expect(text, rel(file)).not.toMatch(/onChange=/); // the list hands the filter's change to its caller
    }
    expect(read('src/features/orders/OrderFilter.jsx')).toMatch(/<select/);
  });

  it('the cancel button is disabled in the source unless the page gives a cancelAction; a click handler exists only on the list\'s own page and filter controls and on that one cancel button', () => {
    expect(read('src/features/orders/OrderHeaderCard.jsx')).toMatch(/<button type="button" disabled/);
    expect([...read('src/features/orders/OrderHeaderCard.jsx').matchAll(/onClick=\{([^}]*)\}/g)].map((m) => m[1])).toEqual(['pending ? cancelAction.onStatus : cancelAction.onCancel']); // the route decides what it does
    for (const file of orders) {
      const text = readFileSync(file, 'utf8');
      if (name(file) === 'OrderListCard.jsx' || name(file) === 'OrderHeaderCard.jsx') continue; // page buttons, "Semua", and the retry: the caller decides what they do
      expect(text, rel(file)).not.toMatch(/onClick/);
    }
  });

  it('no mock figure is part of the application: the preview files and fixture are gone, and no application file reads the test fixture or the mock layer', () => {
    for (const file of ['OrdersPreview.jsx', 'OrderDetailPreview.jsx', 'ordersPreviewData.js']) expect(orders.map(name)).not.toContain(file);
    expect(code.filter((p) => /ordersFixtures|ordersPreviewData|OrdersPreview|OrderDetailPreview/.test(readFileSync(p, 'utf8'))).map(rel)).toEqual([]);
    for (const route of ['OrdersRoute.jsx', 'OrderDetailRoute.jsx']) {
      const text = readFileSync(join(src, 'app/pages', route), 'utf8');
      expect(text).not.toMatch(/import\.meta\.env|lazy\(|mocks\/|isMock/); // the screens are the same in every mode: the data layer decides where the data comes from
    }
  });

  it('only the order data service names the order endpoints (plus the Beranda\'s own read, from Batch 9b); the routes use hooks, not services', () => {
    expect(code.filter((p) => rel(p).startsWith('src/services/') && /['"`]\/orders/.test(read(rel(p)))).map(rel).sort()).toEqual(['src/services/dashboardApi.js', 'src/services/orderApi.js', 'src/services/orderSubmissionApi.js', 'src/services/orderWritePolicy.js']); // Batch 17b-PM: the guard of the order write names the one path it allows; Batch 14b: the submission service is test-isolated (submission.architecture.test.js) and is not a read
    for (const route of ['OrdersRoute.jsx', 'OrderDetailRoute.jsx']) expect(importsOf(`src/app/pages/${route}`).filter((i) => /services|stores/.test(i))).toEqual([]);
    const api = read('src/services/orderApi.js');
    expect(api).not.toMatch(/\.(post|put|patch|delete)\s*\(|\/cancel|Idempotency|\/market\/|\/orders\/\$\{[^}]*\}\/(events|fills)/);
    expect(api).toMatch(/status !== null \? \{ status \} : group !== null \? \{ group \}/); // a status or a tab, never both: the contract refuses that
    expect(api).toMatch(/\/orders\/\$\{encodeURIComponent/);
  });

  it('the status is worded in ONE place: the Beranda uses features/orders/orderStatus.js and keeps no table of its own', () => {
    const card = read('src/features/dashboard/RecentOrdersCard.jsx');
    expect(card).toMatch(/describeOrderStatus/);
    expect(card).not.toMatch(/Terisi sebagian|PARTIALLY_FILLED/);
    expect(read('src/features/orders/orderStatus.js')).not.toMatch(/Dibatalkan sebagian/);
    expect(importsOf('src/features/orders/OrderListCard.jsx')).toContain('./orderStatus.js');
    expect(importsOf('src/features/orders/OrderHeaderCard.jsx')).toContain('./orderStatus.js');
  });

  it('the shared components are reused: money, time and status badges are not formatted by hand', () => {
    for (const file of ['OrderListCard.jsx', 'OrderSummaryCard.jsx', 'OrderFillsCard.jsx']) {
      const text = read(`src/features/orders/${file}`);
      expect(text, file).toMatch(/MoneyText/);
      expect(text, file).not.toMatch(/toLocaleString|Intl\.NumberFormat|toFixed/);
    }
    expect(read('src/features/orders/OrderListCard.jsx')).toMatch(/StatusBadge/);
    expect(read('src/features/orders/OrderHeaderCard.jsx')).toMatch(/StatusBadge/);
    for (const file of ['OrderListCard.jsx', 'OrderDetailScreen.jsx']) expect(read(`src/features/orders/${file}`), file).toMatch(/LoadingState|ErrorState|EmptyState/);
  });

  it('the route table sends the two order routes to their routes and nothing else of the customer area changed', () => {
    const routes = readFileSync(join(src, 'app/routes.jsx'), 'utf8');
    expect(routes).toMatch(/<Route path="orders" element=\{<OrdersRoute \/>\} \/>/);
    expect(routes).toMatch(/<Route path="orders\/:orderId" element=\{<OrderDetailRoute \/>\} \/>/);
    expect(routes).toMatch(/<Route path="portfolio" element=\{<PortfolioRoute \/>\} \/>/); // Batch 12a: the Portofolio has its own route (before it was a placeholder)
    expect(routes).toMatch(/<Route path="market" element=\{<MarketRoute \/>\} \/>/);
    expect(routes).toMatch(/<Route index element=\{<DashboardRoute \/>\} \/>/);
  });

  it('the layout was not changed for the orders, and the illustration is an original FigCraft file in public/assets', () => {
    expect(readFileSync(join(src, 'app/layouts/CustomerLayout.jsx'), 'utf8')).not.toMatch(/features\/orders|OrderLink|OrdersPage/);
    expect(statSync(join(root, 'public', 'assets', 'illustrations', 'daftar-order.webp')).size).toBeGreaterThan(1000);
    for (const file of orders) for (const tag of readFileSync(file, 'utf8').match(/<img[\s\S]*?\/>/g) ?? []) expect(tag, rel(file)).toMatch(/alt=""/);
  });
});
