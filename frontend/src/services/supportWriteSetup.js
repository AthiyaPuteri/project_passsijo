import { getAuthTransport } from './authServices.js';
import { getSupportApi } from './readTransport.js';
import { createSupportWriteApi } from './supportWriteApi.js';
import { createSupportWriteTransport } from './supportWriteTransport.js';
import { useAuthStore } from '../stores/useAuthStore.js';

/**
 * The composition root of the Support writes (Batch 19c). It is the seventh file that may import authServices.js (src/services/authArchitecture.test.js), after authActions.js, accountWriteSetup.js, communityTransport.js, onboardingWriteSetup.js,
 * orderTransport.js and readTransport.js. The write transport gets the same app auth transport (Bearer) but sends every write with replay 'never', and only the two operations of supportWritePolicy.js.
 * It does not widen the read transport or any other write transport, and nothing there is reachable through here.
 */
const readAuth = () => {
  const { status, generation } = useAuthStore.getState();
  return { status, generation };
};

let writeApi = null;

/** The Support write operations, built once. */
export function getSupportWriteApi() {
  if (writeApi === null) {
    writeApi = createSupportWriteApi({
      writeTransport: createSupportWriteTransport({ transport: getAuthTransport(), getAuth: readAuth }),
      reader: getSupportApi(),
    });
  }
  return writeApi;
}
