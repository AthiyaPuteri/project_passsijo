import { createAccountWriteApi } from './accountWriteApi.js';
import { createAccountWriteTransport } from './accountWriteTransport.js';
import { getAuthTransport } from './authServices.js';
import { createDeviceApi } from './deviceApi.js';
import { getMarketApi, getReadTransport } from './readTransport.js';
import { useAuthStore } from '../stores/useAuthStore.js';

/**
 * The composition root of the non-trading writes (Batch 17a). It is the third and last file, after features/auth/authActions.js and services/readTransport.js, that may
 * import authServices.js (src/services/authArchitecture.test.js). Nothing in the application imports this file yet: the pages of 17b-17d do, through hooks.
 *
 * It does not widen the read transport. The write transport gets the same app auth transport (Bearer, refresh on a read) but sends every write with replay 'never'.
 */
/** The authentication state NOW (status and generation): read only, nothing is kept. authTransportSetup.js stays reserved for the auth composition. */
const readAuth = () => {
  const { status, generation } = useAuthStore.getState();
  return { status, generation };
};

let writeApi = null;
let deviceApi = null;

/** The device READ service, on the read transport (GET only). */
export function getDeviceApi() {
  if (deviceApi === null) deviceApi = createDeviceApi(getReadTransport());
  return deviceApi;
}

/** The non-trading write operations, built once. */
export function getAccountWriteApi() {
  if (writeApi === null) {
    writeApi = createAccountWriteApi({
      writeTransport: createAccountWriteTransport({ transport: getAuthTransport(), getAuth: readAuth }),
      listWatchlists: (options) => getMarketApi().listWatchlists(options),
      listDevices: (options) => getDeviceApi().listDevices(options),
    });
  }
  return writeApi;
}
