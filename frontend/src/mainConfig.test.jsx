// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfigErrorScreen } from './app/ConfigErrorScreen.jsx';

const startMockWorker = vi.fn().mockResolvedValue(undefined);
const rendered = [];
const bootstrapSession = vi.fn().mockResolvedValue({ kind: 'recoveryPermitted' });
vi.mock('./services/authRefreshSetup.js', () => ({ bootstrapSession }));
vi.mock('./mocks/browser.js', () => ({ startMockWorker }));
vi.mock('./app/App.jsx', () => ({ default: function AppStub() { return null; } }));
vi.mock('./styles/index.css', () => ({}));
vi.mock('react-dom/client', () => ({ createRoot: () => ({ render: (element) => rendered.push(element) }) }));

/** Which screen did main.jsx put on the page? */
const screenShown = () => {
  const inner = rendered.at(-1)?.props.children;
  return inner?.type?.name;
};

async function boot(env) {
  vi.resetModules();
  vi.stubEnv('DEV', env.dev ?? true);
  vi.stubEnv('PROD', !(env.dev ?? true));
  for (const name of ['VITE_API_MODE', 'VITE_API_BASE_URL', 'VITE_APP_ENV', 'VITE_ENABLE_AI', 'VITE_ENABLE_PUSH']) vi.stubEnv(name, env[name] ?? '');
  await import('./main.jsx');
  await new Promise((resolve) => setTimeout(resolve, 20));
}

beforeEach(() => {
  document.body.innerHTML = '<div id="root"></div>';
  startMockWorker.mockClear();
  rendered.length = 0;
  bootstrapSession.mockClear();
});
afterEach(() => vi.unstubAllEnvs());

describe('main.jsx validates the configuration before the app starts', () => {
  it('invalid configuration: the error screen is shown, the app and the mock API do not start', async () => {
    await boot({ VITE_API_MODE: 'real' }); // real mode without VITE_API_BASE_URL
    expect(rendered).toHaveLength(1);
    expect(screenShown()).toBe('ConfigErrorScreen');
    expect(startMockWorker).not.toHaveBeenCalled();
    expect(bootstrapSession).not.toHaveBeenCalled();
  });

  it('an unknown mode is a configuration error too', async () => {
    await boot({ VITE_API_MODE: 'demo' });
    expect(screenShown()).toBe('ConfigErrorScreen');
  });

  it('valid real configuration: the app starts, and the mock API does not', async () => {
    await boot({ VITE_API_MODE: 'real', VITE_API_BASE_URL: '/api/v1' });
    expect(screenShown()).toBe('AppStub');
    expect(startMockWorker).not.toHaveBeenCalled();
  });

  it('development without a mode (mock-first): the mock API starts, then the app', async () => {
    await boot({});
    expect(startMockWorker).toHaveBeenCalledTimes(1);
    expect(screenShown()).toBe('AppStub');
  });

  it('development with mode mock: the mock API starts, then the app', async () => {
    await boot({ VITE_API_MODE: 'mock' });
    expect(startMockWorker).toHaveBeenCalledTimes(1);
    expect(screenShown()).toBe('AppStub');
  });

  it('production with mode mock is still refused before anything else (Batch 5 rule)', async () => {
    const rejections = [];
    const handler = (reason) => rejections.push(reason);
    globalThis.process.on('unhandledRejection', handler);
    await boot({ dev: false, VITE_API_MODE: 'mock', VITE_APP_ENV: 'production' });
    await new Promise((resolve) => setTimeout(resolve, 20));
    globalThis.process.off('unhandledRejection', handler);
    expect(rendered).toHaveLength(0);
    expect(startMockWorker).not.toHaveBeenCalled();
    expect(String(rejections[0]?.message ?? rejections[0])).toMatch(/not allowed in a production build/);
  });

  it('production with a valid real configuration starts the app without the mock API', async () => {
    await boot({ dev: false, VITE_API_MODE: 'real', VITE_API_BASE_URL: '/api/v1', VITE_APP_ENV: 'production' });
    expect(screenShown()).toBe('AppStub');
    expect(startMockWorker).not.toHaveBeenCalled();
  });

  it('production without the required variables shows the error screen', async () => {
    await boot({ dev: false });
    expect(screenShown()).toBe('ConfigErrorScreen');
  });
});

describe('ConfigErrorScreen', () => {
  it('explains the problem, lists every problem, and keeps the simulation notice', () => {
    render(<ConfigErrorScreen problems={['VITE_API_BASE_URL is required when VITE_API_MODE is "real".', 'VITE_APP_ENV is required in a production build.']} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Konfigurasi aplikasi tidak valid');
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByText(/VITE_API_BASE_URL is required/)).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent('uang virtual');
  });

  it('shows what the real configuration parser reports for a URL with credentials, without the URL itself', async () => {
    const { parseConfig, ConfigError } = await import('./config.js');
    let problems;
    try {
      parseConfig({ DEV: true, VITE_API_MODE: 'real', VITE_API_BASE_URL: 'https://user:s3cret@example.test/api/v1' });
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError);
      problems = error.problems;
    }
    render(<ConfigErrorScreen problems={problems} />);
    expect(document.body.textContent).not.toMatch(/s3cret|user:|example\.test/);
  });
});
