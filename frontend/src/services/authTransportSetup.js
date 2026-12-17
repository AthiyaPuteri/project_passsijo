import { getConfig } from '../config.js';
import { useAuthStore } from '../stores/useAuthStore.js';
import { createAuthTransport } from './authTransport.js';
import { createHttpClient } from './httpClient.js';

/**
 * The first layer of the wiring of the running app (Batch 8c-1, reorganised in 8c-4): the HTTP client built from the
 * configuration, a callback that reads the authentication store, and the BASE transport: the transport WITHOUT refresh or replay.
 * The refresh itself (authApi.refresh, a public request) travels on the base transport, so it can never start a refresh of its own.
 * The transport with replay is made one layer up, in authServices.js. This file and authRefreshSetup.js are the only places where
 * the store meets the transport and the coordinator, so authTransport.js and httpClient.js import neither the store nor each other
 * (FE guide §4.3).
 *
 * Everything is created on first use, so importing this file reads no configuration.
 * A relative API base is same-origin, so the cookies of /api/v1/auth travel with the default credentials mode; an absolute
 * base needs "include".
 */

/** The state the transport needs, read now: status, token and generation together. Nothing is kept. */
export function readAuthSnapshot() {
  const { status, accessToken, generation } = useAuthStore.getState();
  return { status, accessToken, generation };
}

let appClient = null;
let baseTransport = null;

/** The one HTTP client of the app, from the validated configuration. */
export function getAppClient() {
  if (appClient === null) {
    const { apiBaseUrl } = getConfig();
    appClient = createHttpClient({ baseUrl: apiBaseUrl, credentials: apiBaseUrl === '' || apiBaseUrl.startsWith('/') ? 'same-origin' : 'include' });
  }
  return appClient;
}

/** The transport without refresh or replay (used for the refresh call itself). */
export function getBaseTransport() {
  if (baseTransport === null) baseTransport = createAuthTransport({ client: getAppClient(), getAuth: readAuthSnapshot });
  return baseTransport;
}
