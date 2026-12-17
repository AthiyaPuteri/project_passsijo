// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..', '..');
const src = join(root, 'src');

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}
const rel = (path) => relative(root, path).split(sep).join('/');
const files = walk(src);
const isTest = (path) => /\.test\.jsx?$/.test(path) || rel(path).startsWith('src/test/');
const production = files.filter((path) => !isTest(path) && !rel(path).startsWith('src/mocks/'));

describe('the mock layer stays separate from the app', () => {
  it('only main.jsx imports it, and only dynamically', () => {
    const offenders = [];
    for (const path of production) {
      if (!/\.jsx?$/.test(path)) continue;
      const text = readFileSync(path, 'utf8');
      if (/from\s+['"][^'"]*\/mocks\//.test(text) || /import\s+['"][^'"]*\/mocks\//.test(text)) offenders.push(`${rel(path)} (static import)`);
      if (/\bmsw\b/.test(text.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, ''))) offenders.push(`${rel(path)} (msw)`);
    }
    expect(offenders).toEqual([]);
    const main = readFileSync(join(src, 'main.jsx'), 'utf8');
    expect(main).toMatch(/await import\('\.\/mocks\/browser\.js'\)/);
    expect(main).toMatch(/VITE_API_MODE === 'mock'/);
  });

  it('msw is a devDependency only, pinned exactly', () => {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    expect(pkg.devDependencies.msw).toMatch(/^\d+\.\d+\.\d+$/);
    expect(pkg.dependencies?.msw).toBeUndefined();
  });

  it('the project is JavaScript only (no TypeScript files or setup)', () => {
    expect(files.filter((path) => /\.tsx?$/.test(path))).toEqual([]);
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    expect(pkg.devDependencies.typescript).toBeUndefined();
    expect(pkg.scripts.typecheck).toBeUndefined();
  });

  it('the MSW service worker is not kept in public/ (everything there is copied into every build)', () => {
    expect(files.some((path) => rel(path).endsWith('mockServiceWorker.js'))).toBe(false);
    expect(() => statSync(join(root, 'public', 'mockServiceWorker.js'))).toThrow();
  });

  it('no mock source holds a credential or a real-looking address', () => {
    for (const path of files.filter((p) => rel(p).startsWith('src/mocks/') && !isTest(p))) {
      const text = readFileSync(path, 'utf8');
      expect(text, rel(path)).not.toMatch(/(?:password|secret|api[_-]?key)\s*[:=]\s*['"][^'"]+['"]/i);
      expect(text, rel(path)).not.toMatch(/Bearer\s+[A-Za-z0-9._-]{10,}/);
      expect(text, rel(path)).not.toMatch(/https?:\/\/(?!localhost|example\.)/);
    }
  });

  it('every mock handler is a GET, except the sign-in steps and the three non-trading watchlist writes: nothing here pretends to submit or cancel an order', () => {
    // Batch 8b: handlers/auth.js may answer POST, and only the paths listed here. Batch 17b: handlers/watchlists.js may answer the watchlist writes (two POST and one DELETE, named
    // below; none is trading, none takes an Idempotency-Key). PUT and PATCH stay forbidden everywhere, and DELETE everywhere else.
    const SIGN_IN_POST_PATHS = ['/auth/login', '/auth/login/verify', '/auth/refresh', '/auth/logout'];
    const WATCHLIST_POST_PATHS = ['/watchlists', '/watchlists/:watchlistId/items'];
    const WATCHLIST_DELETE_PATHS = ['/watchlists/:watchlistId/items/:instrumentId'];
    for (const path of files.filter((p) => rel(p).startsWith('src/mocks/handlers/') && !isTest(p))) {
      const text = readFileSync(path, 'utf8');
      expect(text, rel(path)).not.toMatch(/http\.(put|patch)\(/);
      const deletes = [...text.matchAll(/http\.delete\(\s*apiPath\('([^']+)'\)/g)].map((m) => m[1]);
      expect(text.match(/http\.delete\(/g)?.length ?? 0, `${rel(path)}: every DELETE must use apiPath('...') with a literal path`).toBe(deletes.length);
      if (rel(path) === 'src/mocks/handlers/watchlists.js') expect(deletes.sort()).toEqual([...WATCHLIST_DELETE_PATHS].sort());
      else expect(deletes, rel(path)).toEqual([]);
      const posts = [...text.matchAll(/http\.post\(\s*apiPath\('([^']+)'\)/g)].map((m) => m[1]);
      expect(text.match(/http\.post\(/g)?.length ?? 0, `${rel(path)}: every POST must use apiPath('...') with a literal path`).toBe(posts.length);
      if (rel(path) === 'src/mocks/handlers/auth.js') expect(posts.sort()).toEqual([...SIGN_IN_POST_PATHS].sort());
      else if (rel(path) === 'src/mocks/handlers/watchlists.js') expect(posts.sort()).toEqual([...WATCHLIST_POST_PATHS].sort());
      else expect(posts, rel(path)).toEqual([]);
    }
  });

  it('no handler answers a business POST: nothing at /orders, /accounts or /instruments can be submitted', () => {
    const all = files.filter((p) => rel(p).startsWith('src/mocks/handlers/') && !isTest(p)).map((p) => readFileSync(p, 'utf8')).join('\n');
    expect(all).not.toMatch(/http\.post\(\s*apiPath\('\/(orders|accounts|instruments)/);
  });
});
