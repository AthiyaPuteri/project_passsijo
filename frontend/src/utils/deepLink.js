/**
 * What a notification's `deepLink` may open in the customer app (Batch 17c; W17-04). Pure: no React, no router, no network.
 *
 * Contract (backend/docs/openapi.yaml, read only: Notification.deepLink and POST /me/deep-links/check; backend/src/shared/deepLinks.js is the server's own list): a link is a path WITHOUT the `/app` prefix,
 * only these, ids are plain positive numbers, no query, no host:
 *   /home  /portfolio  /orders  /orders/{id}  /accounts/{id}  /documents/{id}  /support/cases/{id}  /posts/{id}  /research/{id}  /notifications  /settings/devices  /security
 *
 * The app opens a link only if it is EXACTLY one of those AND the app has a page for it. The text is never decoded, normalised or trimmed: anything that is not exactly on the list is "not openable"
 * (null): a scheme (`https:`, `javascript:`, `data:`), a host or a protocol-relative `//host`, a query or fragment, a dot segment, an encoded character, a backslash, an upper-case word, a leading zero or sign in an id, an id beyond a safe
 * integer, a length over 200. The answer is an INTERNAL path of this app, built here from the matched pattern and the numeric id, never copied from the input.
 *
 * Where the server's list has no page in the app, the link is not openable (the notification is still shown, without a link, and says so): /accounts/{id} (no account page) and /security. Where the app has only the list page, the link
 * opens that list: /documents/{id} -> /app/documents (there is no page of one document), /settings/devices -> /app/settings?tab=devices (Batch 17d: the Devices tab; the query is a CONSTANT of this table, never copied from the input). Nothing is invented: every target is a
 * route that exists in src/app/routes.jsx.
 *
 * The server's own check (`POST /me/deep-links/check`: "does it exist and is it yours") is NOT used: it is a POST outside the allowlist of the non-trading write transport (Batch 17a). The page a link opens enforces ownership
 * itself (the server answers 404 for something that is not yours), exactly as when the address is typed.
 */
const MAX_LENGTH = 200;
const SHAPE = /^(\/[a-z0-9-]+)+$/;
const ID = /^[1-9][0-9]{0,14}$/;

/** server pattern -> { app path (":id" is the numeric id), label of the link }. `null` = the server has it, the app does not. */
const ROUTES = Object.freeze([
  Object.freeze({ link: '/home', to: '/app', label: 'Buka Beranda' }),
  Object.freeze({ link: '/portfolio', to: '/app/portfolio', label: 'Buka Portofolio' }),
  Object.freeze({ link: '/orders', to: '/app/orders', label: 'Buka Daftar order' }),
  Object.freeze({ link: '/orders/:id', to: '/app/orders/:id', label: 'Buka order' }),
  Object.freeze({ link: '/accounts/:id', to: null }),
  Object.freeze({ link: '/documents/:id', to: '/app/documents', label: 'Buka Dokumen' }),
  Object.freeze({ link: '/support/cases/:id', to: '/app/support/:id', label: 'Buka kasus bantuan' }),
  Object.freeze({ link: '/posts/:id', to: '/app/community/posts/:id', label: 'Buka postingan' }),
  Object.freeze({ link: '/research/:id', to: '/app/research/:id', label: 'Buka riset' }),
  Object.freeze({ link: '/notifications', to: '/app/notifications', label: 'Buka Notifikasi' }),
  Object.freeze({ link: '/settings/devices', to: '/app/settings?tab=devices', label: 'Buka Perangkat & sesi' }),
  Object.freeze({ link: '/security', to: null }),
]);

/**
 * @param {unknown} raw the `deepLink` of a notification
 * @returns {{ to: string, label: string } | null} an internal path of the app and the words of the link, or null when the app must not open it
 */
export function resolveDeepLink(raw) {
  if (typeof raw !== 'string' || raw.length > MAX_LENGTH || !SHAPE.test(raw)) return null;
  const parts = raw.split('/').slice(1);
  for (const route of ROUTES) {
    const expected = route.link.split('/').slice(1);
    if (expected.length !== parts.length) continue;
    let id = null;
    const matches = expected.every((segment, index) => {
      if (segment !== ':id') return segment === parts[index];
      if (!ID.test(parts[index])) return false;
      id = parts[index];
      return Number.isSafeInteger(Number(id));
    });
    if (!matches) continue;
    if (route.to === null) return null;
    return { to: id === null ? route.to : route.to.replace(':id', id), label: route.label };
  }
  return null;
}
