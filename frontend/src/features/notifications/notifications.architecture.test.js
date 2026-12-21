// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Batch 17c: the boundaries of the notification feature. Source scanning, like the other architecture tests. */
const root = join(import.meta.dirname, '..', '..', '..');
const walk = (dir) => readdirSync(dir).flatMap((name) => (statSync(join(dir, name)).isDirectory() ? walk(join(dir, name)) : [join(dir, name)]));
const rel = (p) => relative(root, p).split(sep).join('/');
const strip = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const read = (file) => strip(readFileSync(join(root, file), 'utf8'));
const importsOf = (file) => [...read(file).matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
const all = walk(join(root, 'src')).map(rel).filter((file) => /\.jsx?$/.test(file));
const own = all.filter((file) => file.startsWith('src/features/notifications/') && !/\.test\./.test(file));
const FILES = ['Card.jsx', 'NotificationItem.jsx', 'NotificationLink.jsx', 'NotificationPanel.jsx', 'NotificationsPage.jsx', 'notificationContext.js', 'notificationLinks.js', 'notificationModel.js', 'useNotificationFeed.js', 'useNotificationWrites.js', 'useNotificationsPage.js'];
const HOOKS = FILES.filter((name) => /^use[A-Z]/.test(name));
const PRESENTATION = FILES.filter((name) => !/^use[A-Z]/.test(name));
const IO = /\bfetch\s*\(|XMLHttpRequest|createHttpClient|useAuthStore|useWorkspaceStore|useReadResource|localStorage|sessionStorage|indexedDB|document\.cookie|navigator\.locks|BroadcastChannel|navigate\(|usePolling|readTransport|accountWrite|authServices|\/mocks\/|\/test\//;
const NO_PUSH = /\bnew Notification\b|Notification\.requestPermission|requestPermission|\bEventSource\b|\bWebSocket\b|serviceWorker|PushManager|pushManager|\bset(Timeout|Interval)\s*\(|requestAnimationFrame|createPoller|usePolling/;

describe('Batch 17c: the notification feature', () => {
  it('holds exactly these files (presentation, model, hooks), and nothing else; no preview, no fixture', () => {
    expect(own.map((file) => file.split('/').pop()).sort()).toEqual([...FILES].sort());
  });

  it('the presentation and the model know no router, HTTP, store, storage, mock layer or write service: they draw what they are given', () => {
    for (const name of PRESENTATION) {
      const file = `src/features/notifications/${name}`;
      expect(readFileSync(join(root, file), 'utf8'), file).not.toMatch(/from\s+['"]react-router/);
      expect(read(file), file).not.toMatch(IO);
    }
  });

  it('NO polling, no timer, no push, no browser permission, no stream: nothing of the feature (or the bell) starts one (decision K9)', () => {
    for (const file of [...own, 'src/app/layouts/NotificationMenu.jsx', 'src/services/notificationApi.js', 'src/utils/deepLink.js', 'src/utils/notificationContract.js', 'src/utils/notificationFilters.js']) {
      expect(read(file), file).not.toMatch(NO_PUSH);
    }
  });

  it('imports no private file of another feature except the shared helper that other screens already share (dashboardModel)', () => {
    for (const name of FILES) {
      const file = `src/features/notifications/${name}`;
      const foreign = importsOf(file).filter((spec) => /^\.\.\/(?!\.\.)/.test(spec) && !/^\.\.\/(components|hooks|services|stores|utils)\//.test(spec));
      for (const spec of foreign) expect(spec, `${file} imports ${spec}`).toBe('../dashboard/dashboardModel.js');
    }
  });

  it('only the hooks reach the data: the read service through the read transport, the writes ONLY through the Batch 17a write setup, no second HTTP client, no auth service', () => {
    for (const name of HOOKS) {
      const file = `src/features/notifications/${name}`;
      expect(read(file), file).not.toMatch(/createHttpClient|\bfetch\s*\(|authServices|authTransport|localStorage|sessionStorage/);
    }
    expect(all.filter((file) => importsOf(file).some((spec) => /accountWriteSetup/.test(spec)) && /features\/notifications\//.test(file))).toEqual(['src/features/notifications/useNotificationWrites.js']);
    expect(all.filter((file) => /getNotificationApi/.test(read(file)) && !/\.test\./.test(file) && !file.endsWith('readTransport.js')).sort()).toEqual(['src/features/notifications/useNotificationFeed.js', 'src/features/notifications/useNotificationsPage.js']);
  });

  it('the write allowlist was NOT widened by this batch (still the six operations of 17a, POST and DELETE only) and there is no other mutation transport', () => {
    const text = read('src/services/accountWritePolicy.js');
    expect([...text.matchAll(/name: '([A-Za-z]+)'/g)].map((m) => m[1]).sort()).toEqual(['addWatchlistItem', 'createWatchlist', 'markAllNotificationsRead', 'markNotificationRead', 'removeWatchlistItem', 'revokeDevice']);
    expect(all.filter((file) => /notification/i.test(file) && /Transport/.test(file) && !/\.test\./.test(file))).toEqual([]);
    expect(read('src/services/notificationApi.js')).not.toMatch(/\.(post|put|patch|delete)\s*\(/);
  });

  it('the layout reaches the feature through the bell and one hook; the route through the page and its hook; the router lives only in src/app', () => {
    expect(importsOf('src/app/pages/NotificationsRoute.jsx').sort()).toEqual(['../../features/notifications/NotificationsPage.jsx', '../../features/notifications/notificationLinks.js', '../../features/notifications/useNotificationsPage.js', '../../utils/notificationFilters.js', 'react-router']);
    expect(importsOf('src/app/layouts/NotificationMenu.jsx').filter((i) => /features\//.test(i)).sort()).toEqual(['../../features/notifications/NotificationPanel.jsx', '../../features/notifications/notificationContext.js', '../../features/notifications/notificationLinks.js', '../../features/notifications/notificationModel.js']);
    expect(importsOf('src/app/layouts/CustomerLayout.jsx').filter((i) => /notifications/.test(i)).sort()).toEqual(['../../features/notifications/notificationContext.js', '../../features/notifications/useNotificationFeed.js']);
    expect(importsOf('src/app/layouts/CustomerLayout.jsx')).toContain('./NotificationMenu.jsx');
  });

  it('a link from a notification is only ever the answer of resolveDeepLink: the item builds no path of its own and the destination comes from one pure function', () => {
    expect(read('src/features/notifications/notificationModel.js')).toMatch(/resolveDeepLink\(notification\.deepLink\)/);
    const item = read('src/features/notifications/NotificationItem.jsx');
    expect(item).toMatch(/item\.destination\.to/);
    expect(item).not.toMatch(/deepLink|window\.location|location\.href|dangerouslySetInnerHTML|href=\{/);
    for (const file of own) expect(read(file), file).not.toMatch(/dangerouslySetInnerHTML|innerHTML|window\.open|location\.(href|assign|replace)/);
    expect(importsOf('src/utils/deepLink.js')).toEqual([]);
  });

  it('no trading mutation is reachable from the feature: no order, run, cancellation, funding or statement path in its sources', () => {
    for (const file of own) expect(read(file), file).not.toMatch(/['"`]\/(orders|runs|accounts\/[^'"`]*\/(statements|orders|runs|funding))|\/cancel|submitOrder|placeOrder|createRun|\/funding/);
  });

  it('no dependency was added', () => {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    expect(Object.keys(pkg.dependencies).sort()).toEqual(['react', 'react-dom', 'react-router', 'zustand']);
  });
});
