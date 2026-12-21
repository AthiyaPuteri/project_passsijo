import { createOnboardingWriteApi } from './onboardingWriteApi.js';
import { createOnboardingWriteTransport } from './onboardingWriteTransport.js';
import { getAuthTransport } from './authServices.js';
import { getOnboardingApi } from './readTransport.js';
import { useAuthStore } from '../stores/useAuthStore.js';

/**
 * The composition root of the onboarding writes (Batch 18c). It is the sixth file that may import authServices.js (src/services/authArchitecture.test.js), after authActions.js, accountWriteSetup.js, communityTransport.js, orderTransport.js and readTransport.js.
 * The write transport gets the same app auth transport (Bearer, refresh on a read) but sends every write with replay 'never', and only the operations of onboardingWritePolicy.js.
 *
 * It does not widen the read transport or the non-trading write transport of 17a, and nothing there is reachable through here.
 */
const readAuth = () => {
  const { status, generation } = useAuthStore.getState();
  return { status, generation };
};

let writeApi = null;

/** The onboarding write operations, built once. */
export function getOnboardingWriteApi() {
  if (writeApi === null) {
    writeApi = createOnboardingWriteApi({
      writeTransport: createOnboardingWriteTransport({ transport: getAuthTransport(), getAuth: readAuth }),
      listConsents: (options) => getOnboardingApi().listConsents(options),
      listRiskAssessments: (options) => getOnboardingApi().listRiskAssessments(options),
      listApplications: (options) => getOnboardingApi().listApplications(options),
      listAccounts: (options) => getOnboardingApi().listAccounts(options),
    });
  }
  return writeApi;
}
