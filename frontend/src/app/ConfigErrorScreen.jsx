import { SimulationBanner } from '../components/index.js';

/**
 * Shown instead of the app when the configuration (src/config.js) is invalid. It lists the problems that
 * getConfig() reports: those lines name variables and never contain a URL (config.js does not echo it) or any other secret value.
 * No router, store or request is needed, so it works even when everything else is misconfigured.
 *
 * @param {{ problems: string[] }} props
 */
export function ConfigErrorScreen({ problems }) {
  return (
    <div className="flex min-h-screen flex-col bg-bg">
      <SimulationBanner variant="public" />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10 md:px-6">
        <div role="alert" className="flex flex-col gap-3 rounded-card bg-panel p-6 shadow-card md:p-8">
          <h1 className="text-section text-ink">Konfigurasi aplikasi tidak valid</h1>
          <p className="text-body text-ink-2">
            Aplikasi tidak dapat dimulai karena pengaturan lingkungannya salah. Perbaiki file <code>.env.local</code> (contoh ada di{' '}
            <code>.env.example</code>), lalu muat ulang halaman.
          </p>
          <ul className="list-disc space-y-1 pl-5 text-label text-ink">
            {problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        </div>
      </main>
    </div>
  );
}
