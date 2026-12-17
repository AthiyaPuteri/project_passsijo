import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

/**
 * Vite plugin for the mock layer (Batch 5).
 *
 * 1. Development: serves MSW's own, unmodified service worker file at `<base>mockServiceWorker.js`, straight from
 *    node_modules. The file is NOT kept in public/, because everything in public/ is copied into every build.
 * 2. Production: `vite build` stops with a clear error when VITE_API_MODE=mock, because a production build must
 *    never ship (or switch on) the mock API.
 */
export const WORKER_FILE_NAME = 'mockServiceWorker.js';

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

export default function mswWorkerPlugin() {
  let base = '/';
  return {
    name: 'bions-msw-worker',
    configResolved(config) {
      base = config.base;
      if (config.command === 'build') assertNoMockInBuild(config.env);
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
