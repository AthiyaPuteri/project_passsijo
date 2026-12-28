// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Batch 17b: the boundaries of the watchlist and document features. Source scanning, like the other architecture tests. */
const root = join(import.meta.dirname, '..', '..', '..');
const walk = (dir) => readdirSync(dir).flatMap((name) => (statSync(join(dir, name)).isDirectory() ? walk(join(dir, name)) : [join(dir, name)]));
const rel = (p) => relative(root, p).split(sep).join('/');
const strip = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const read = (file) => strip(readFileSync(join(root, file), 'utf8'));
const importsOf = (file) => [...read(file).matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
const all = walk(join(root, 'src')).map(rel).filter((file) => /\.jsx?$/.test(file));
const own = (feature) => all.filter((file) => file.startsWith(`src/features/${feature}/`) && !/\.test\./.test(file));

const WATCHLIST_FILES = ['Card.jsx', 'DeleteListDialog.jsx', 'InstrumentPicker.jsx', 'Missing.jsx', 'WatchlistCard.jsx', 'WatchlistLink.jsx', 'WatchlistsPage.jsx', 'messages.js', 'useWatchlistLists.js', 'useWatchlistToggle.js', 'useWatchlistWrites.js', 'useWatchlistsPage.js', 'watchlistLinks.js', 'watchlistModel.js'];
const DOCUMENT_FILES = ['Card.jsx', 'DocumentListCard.jsx', 'DocumentsPage.jsx', 'StatementRequest.jsx', 'documentModel.js', 'messages.js', 'useDocumentDownload.js', 'useDocumentsPage.js', 'useStatementRequest.js'];
const HOOKS = (names) => names.filter((name) => /^use[A-Z]/.test(name));
const PRESENTATION = (names) => names.filter((name) => !/^use[A-Z]/.test(name));
const IO = /\bfetch\s*\(|XMLHttpRequest|createHttpClient|useAuthStore|useWorkspaceStore|useReadResource|localStorage|sessionStorage|indexedDB|document\.cookie|navigator\.locks|BroadcastChannel|\bset(Timeout|Interval)\s*\(|navigate\(|usePolling|readTransport|accountWrite|authServices|\/mocks\/|\/test\//;

describe.each([['watchlists', WATCHLIST_FILES], ['documents', DOCUMENT_FILES]])('Batch 17b: the %s feature', (feature, files) => {
  it('holds exactly these files (presentation, model, hooks), and nothing else, no preview and no fixture', () => {
    expect(own(feature).map((file) => file.split('/').pop()).sort()).toEqual([...files].sort());
  });

  it('the presentation and the model know no router, HTTP, store, storage, timer, mock layer or write service: they draw what they are given', () => {
    for (const name of PRESENTATION(files)) {
      const file = `src/features/${feature}/${name}`;
      expect(readFileSync(join(root, file), 'utf8'), file).not.toMatch(/from\s+['"]react-router/);
      expect(read(file), file).not.toMatch(IO);
    }
  });

  it('imports no private file of another feature except the shared read helpers that Pasar, Order and Portofolio already share', () => {
    const SHARED = new Set(['../market/pantauanContext.js', '../market/useWorkspaceAccount.js', '../dashboard/dashboardModel.js']);
    for (const name of files) {
      const file = `src/features/${feature}/${name}`;
      const foreign = importsOf(file).filter((spec) => /^\.\.\/(?!\.\.)/.test(spec) && !/^\.\.\/(components|hooks|services|stores|utils)\//.test(spec));
      for (const spec of foreign) expect(SHARED.has(spec), `${file} imports ${spec}`).toBe(true);
    }
  });

  it('a screen that fetches does it through a hook, and only through the read transport, the write setup of Batch 17a, or the shared read hook: no second HTTP client, no auth service', () => {
    for (const name of HOOKS(files)) {
      const file = `src/features/${feature}/${name}`;
      expect(read(file), file).not.toMatch(/createHttpClient|\bfetch\s*\(|authServices|authTransport|localStorage|sessionStorage|\bset(Timeout|Interval)\s*\(/);
    }
  });
});

describe('Batch 17b: who may use the write setup and the document service', () => {
  it('only one hook per kind of change (watchlists, notifications, devices, settings, statements, display preferences, the password) imports the write setup; only the documents hooks import the document service, through the read transport', () => {
    expect(all.filter((file) => importsOf(file).some((spec) => /accountWriteSetup/.test(spec)) && !/\.test\./.test(file)).sort()).toEqual(['src/app/usePreferenceSync.js', 'src/features/documents/useStatementRequest.js', 'src/features/notifications/useNotificationWrites.js', 'src/features/settings/useDeviceManagement.js', 'src/features/settings/usePasswordChange.js', 'src/features/settings/useSettingChanges.js', 'src/features/watchlists/useWatchlistWrites.js']);
    expect(all.filter((file) => /getDocumentApi/.test(read(file)) && !/\.test\./.test(file) && !file.endsWith('readTransport.js')).sort()).toEqual(['src/features/documents/useDocumentDownload.js', 'src/features/documents/useDocumentsPage.js']);
  });

  it('the app routes import the pages and hooks of 17b and the router only lives in src/app: the two pages are reached through a link context', () => {
    expect(importsOf('src/app/pages/WatchlistsRoute.jsx').sort()).toEqual(['../../features/watchlists/WatchlistsPage.jsx', '../../features/watchlists/useWatchlistsPage.js', '../../features/watchlists/watchlistLinks.js', 'react-router']);
    expect(importsOf('src/app/pages/DocumentsRoute.jsx').sort()).toEqual(['../../features/documents/DocumentsPage.jsx', '../../features/documents/useDocumentDownload.js', '../../features/documents/useDocumentsPage.js', '../../features/documents/useStatementRequest.js', '../../utils/documentFilters.js', 'react-router']);
  });

  it('the allowlist of the write transport is exactly these operations', () => {
    const text = read('src/services/accountWritePolicy.js');
    expect([...text.matchAll(/name: '([A-Za-z]+)'/g)].map((m) => m[1]).sort()).toEqual(['addWatchlistItem', 'changeNotifications', 'changePassword', 'createWatchlist', 'decideConsent', 'deleteWatchlist', 'markAllNotificationsRead', 'markNotificationRead', 'removeWatchlistItem', 'renameDevice', 'requestStatement', 'revokeDevice', 'savePreferences']);
  });

  it('no trading mutation is reachable from these features: no order, run, cancellation, funding or statement path in their sources', () => {
    for (const feature of ['watchlists', 'documents']) {
      for (const file of own(feature)) expect(read(file), file).not.toMatch(/['"`]\/(orders|runs|accounts\/[^'"`]*\/(statements|orders|runs|funding))|\/cancel|submitOrder|placeOrder|createRun|\/funding/);
    }
  });

  it('no dependency was added', () => {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    expect(Object.keys(pkg.dependencies).sort()).toEqual(['immer', 'react', 'react-dom', 'react-router', 'zustand']);
  });
});
