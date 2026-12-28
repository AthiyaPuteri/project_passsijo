import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { parseConfig } from '../src/config.js';

/**
 * Vite plugin for the mock layer (Batch 5).
 *
 * 1. Development: serves MSW's own, unmodified service worker file at `<base>mockServiceWorker.js`, straight from
 *    node_modules. The file is NOT kept in public/, because everything in public/ is copied into every build.
 * 2. Production: `vite build` stops with a clear error when VITE_API_MODE=mock, because a production build must
 *    never ship (or switch on) the mock API. It stops as well when a setting the app needs is missing or wrong:
 *    without this the build is green and the browser shows only the configuration error screen.
 * 3. Demo: `vite build --mode demo` (npm run build:demo) is the ONE exception, for a public mockup without a backend.
 *    It must be in mock mode and must not call itself production; it gets the worker file and a "noindex" tag.
 */
export const WORKER_FILE_NAME = 'mockServiceWorker.js';
export const DEMO_MODE = 'demo';

export function readMswWorker() {
  const require = createRequire(import.meta.url);
  return readFileSync(require.resolve('msw/mockServiceWorker.js'), 'utf8');
}

export function assertNoMockInBuild(env) {
  if (String(env.VITE_API_MODE ?? '').trim().toLowerCase() === 'mock') {
    throw new Error(
      'VITE_API_MODE=mock is not allowed in a build. The mock API (MSW) runs only in development and tests; ' +
        'set VITE_API_MODE=real (and VITE_API_BASE_URL) for a build.',
    );
  }
}

/** A demo must be exactly that: mock data, and not labelled production. */
export function assertDemoBuild(env) {
  const read = (name) => String(env[name] ?? '').trim().toLowerCase();
  if (read('VITE_API_MODE') !== 'mock') throw new Error('A demo build needs VITE_API_MODE=mock. Use "npm run build" for a build that talks to the real API.');
  if (['production', 'prod'].includes(read('VITE_APP_ENV'))) throw new Error('A demo build must not use VITE_APP_ENV=production.');
}

export default function mswWorkerPlugin() {
  let base = '/';
  let isDemoBuild = false;
  return {
    name: 'bions-msw-worker',
    configResolved(config) {
      base = config.base;
      if (config.command !== 'build') return;
      isDemoBuild = config.mode === DEMO_MODE;
      if (isDemoBuild) assertDemoBuild(config.env);
      else assertNoMockInBuild(config.env);
      parseConfig({ ...config.env, DEV: false }); // throws one message with every problem; a build never gets the defaults of development
    },
    generateBundle() {
      if (isDemoBuild) this.emitFile({ type: 'asset', fileName: WORKER_FILE_NAME, source: readMswWorker() });
    },
    transformIndexHtml() {
      return isDemoBuild ? [{ tag: 'meta', attrs: { name: 'robots', content: 'noindex, nofollow' }, injectTo: 'head' }] : undefined;
    },
    configureServer(server) {
      const url = `${base.replace(/\/?$/, '/')}${WORKER_FILE_NAME}`;
      server.middlewares.use((req, res, next) => {
        if (req.method !== 'GET' || req.url?.split('?')[0] !== url) return next();
        res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.end(readMswWorker());
      });
    },
  };
}
