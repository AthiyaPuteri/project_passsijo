import { createRegisterApi } from './registerApi.js';
import { createRegistrationTransport } from './registrationWriteTransport.js';
import { getHttpClient } from './httpClient.js';

/**
 * The composition root of the registration (Batch 18b). The registration is a PUBLIC write: it needs the HTTP client of the app (the same factory and
 * the same validated configuration as every other request) and nothing from the session. So this file imports NO auth module (not authServices.js,
 * not authTransportSetup.js, not the auth store): a registration can not read, create or change a session, and the auth boundary tests stay as they are.
 *
 * Created on first use: importing this file reads no configuration and starts nothing.
 */
let registerApi = null;

/** The registration service, built once. */
export function getRegisterApi() {
  if (registerApi === null) registerApi = createRegisterApi(createRegistrationTransport({ client: getHttpClient() }));
  return registerApi;
}
