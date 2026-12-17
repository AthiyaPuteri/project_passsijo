import { MOCK_ONLY_SIGN_IN_PHRASE, MOCK_ONLY_VERIFICATION_CODE } from './auth/credentials.js';

/**
 * The notice on top of the public demo (`npm run build:demo` only; main.jsx loads it through a dynamic import).
 * The demo is a public address with a sign-in form, so it must say that it is not a real service, that nobody should
 * type a real password, and which fictional account works.
 */
export function showDemoBanner(rootElement) {
  const banner = document.createElement('aside');
  banner.setAttribute('aria-label', 'Keterangan situs demo');
  banner.className = 'bg-warning-soft px-4 py-3 text-center text-label text-warning';

  const code = (text) => {
    const element = document.createElement('code');
    element.className = 'font-bold break-all';
    element.textContent = text;
    return element;
  };
  const strong = document.createElement('strong');
  strong.textContent = 'Situs demo proyek belajar, bukan layanan resmi. ';
  banner.append(
    strong,
    'Semua data fiktif. Jangan masukkan sandi asli Anda. Masuk dengan nama pengguna ',
    code('raka_demo'),
    ' dan sandi ',
    code(MOCK_ONLY_SIGN_IN_PHRASE),
    ' (kode verifikasi bila diminta: ',
    code(MOCK_ONLY_VERIFICATION_CODE),
    ').',
  );
  rootElement.before(banner);
  return banner;
}

/** The fictional data is served by a service worker. Some private windows and browsers refuse one, and then nothing can be shown. */
export function showDemoUnavailable(rootElement) {
  const message = document.createElement('p');
  message.setAttribute('role', 'alert');
  message.className = 'px-4 py-8 text-center text-body text-ink';
  message.textContent = 'Demo tidak bisa dimulai karena browser ini memblokir service worker. Buka lagi di jendela biasa (bukan mode privat) dengan Chrome, Edge, Firefox, atau Safari terbaru.';
  rootElement.replaceChildren(message);
}
