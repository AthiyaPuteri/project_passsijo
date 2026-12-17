// @vitest-environment node
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, createServer } from 'vite';
import { afterAll, describe, expect, it } from 'vitest';
import { WORKER_FILE_NAME, assertNoMockInBuild, readMswWorker } from '../../tools/mswWorkerPlugin.js';

const root = join(import.meta.dirname, '..', '..');
const outDirs = [];
// Batch 15d (RUN-15): this test builds and starts a Vite server IN-PROCESS under vitest (NODE_ENV=test). Sharing the project's default `node_modules/.vite` with a developer's running `npm run dev`, its dependency optimizer saw another config hash,
// removed the dev server's `node_modules/.vite/deps` and left a `deps_temp_*` folder behind (reproduced: deps present -> missing after only this test; the dev server then answered 504 "Outdated Optimize Dep"). A cache directory of its own keeps the two apart.
const cacheDir = mkdtempSync(join(tmpdir(), 'bions-vite-cache-'));

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

async function runBuild(env) {
  const saved = { mode: process.env.VITE_API_MODE, base: process.env.VITE_API_BASE_URL, appEnv: process.env.VITE_APP_ENV };
  Object.assign(process.env, env);
  const outDir = mkdtempSync(join(tmpdir(), 'bions-build-'));
  outDirs.push(outDir);
  try {
    await build({ root, cacheDir, logLevel: 'silent', build: { outDir, emptyOutDir: true } });
    return outDir;
  } finally {
    for (const [key, name] of [['mode', 'VITE_API_MODE'], ['base', 'VITE_API_BASE_URL'], ['appEnv', 'VITE_APP_ENV']]) {
      if (saved[key] === undefined) delete process.env[name];
      else process.env[name] = saved[key];
    }
  }
}

afterAll(() => [...outDirs, cacheDir].forEach((dir) => rmSync(dir, { recursive: true, force: true })));

describe('production build with VITE_API_MODE=real', () => {
  it('builds, and holds no MSW, worker file, mock data or developer controls', async () => {
    const outDir = await runBuild({ VITE_API_MODE: 'real', VITE_API_BASE_URL: '/api/v1', VITE_APP_ENV: 'production' });
    const all = files(outDir);
    expect(all.some((path) => path.endsWith(WORKER_FILE_NAME))).toBe(false);
    expect(all.some((path) => /browser-[\w-]+\.js$/.test(path))).toBe(false);
    for (const path of all.filter((p) => /\.(js|html|css)$/.test(p))) {
      const text = readFileSync(path, 'utf8');
      expect(text, path).not.toMatch(/mockServiceWorker|setupWorker|bionsMock|raka_demo|DEMO-A|PAPER_RUN_CLOSED|@mswjs|mock-only-sign-in-phrase|pengguna_baru|sinta_ops|mock-access\.|mock-refresh\.|SIMCOMP|SIM-INDEX-1\.0|Nadia P\.|Tim Riset BIONS|TICKET_PREVIEW|REVIEW_PREVIEW|reviewPreview|OrderReviewPreview|2754125|Idempotency-Key|IDEMPOTENCY_KEY|createOrderSubmissionApi|createSubmissionController|SECURE_KEY_UNAVAILABLE|submissionMock|PlaceOrderRequest|OUTCOME_UNCERTAIN|ALREADY_ACCEPTED|resultPreview|SubmissionResultPreview|RESULT_PREVIEW|SubmissionResultPanel|orderRecoveryApi|createOrderRecoveryApi|RECEIPT_NOT_FOUND|RECOVERY_AUTH_REQUIRED|Periksa status|2750000|Kelipatan 25|Dihitung setelah order dikirim|5\.075 sampai|createOrderCancelApi|createOrderCancelRecoveryApi|createCancelController|cancellationContextOf|cancelPreview|CancelPreview|CancelOrderDialog|CancelResultPanel|CANCEL_ORDER|expectedVersion|ORDER_NOT_CANCELABLE|VERSION_CONFLICT|STALE_VERSION|Hasil pembatalan belum pasti|Pembatalan berhasil dikonfirmasi|Periksa order lagi|Pembatalan tidak diproses|cancelMock|createRunCreationApi|createRunCreationRecoveryApi|createNewRunController|newRunContextOf|planActiveRunSync|applyRunSyncPlan|runPreview|NewRunPreview|NewRunDialog|NewRunResultPanel|RESET_RUN|RUN_RESET_BLOCKED|currentPaperRunId|newRunMock|1234567|Run baru dikonfirmasi server|Hasil run baru belum pasti|Run baru tidak dimulai|Memulai run baru\?|Memeriksa status run baru/);
    }
  }, 60_000);
});

describe('a build with VITE_API_MODE=mock is refused', () => {
  it('fails with a clear message and writes nothing', async () => {
    await expect(runBuild({ VITE_API_MODE: 'mock', VITE_APP_ENV: 'production' })).rejects.toThrow(/VITE_API_MODE=mock is not allowed in a build/);
  }, 60_000);

  it.each([['mock'], [' MOCK '], ['Mock']])('assertNoMockInBuild rejects %j', (value) => {
    expect(() => assertNoMockInBuild({ VITE_API_MODE: value })).toThrow(/not allowed/);
  });

  it.each([['real'], [''], [undefined]])('assertNoMockInBuild accepts %j', (value) => {
    expect(() => assertNoMockInBuild({ VITE_API_MODE: value })).not.toThrow();
  });
});

describe('the development server', () => {
  it('serves MSW\'s unmodified worker file from node_modules, and it is in no public folder', async () => {
    const server = await createServer({ root, cacheDir, logLevel: 'silent', server: { port: 5188, strictPort: false } });
    try {
      await server.listen();
      const address = server.httpServer.address();
      const response = await fetch(`http://localhost:${address.port}/${WORKER_FILE_NAME}`);
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toMatch(/javascript/);
      expect(await response.text()).toBe(readMswWorker());
      expect(readMswWorker()).toMatch(/INTEGRITY_CHECKSUM/);
    } finally {
      await server.close();
    }
  }, 60_000);
});
