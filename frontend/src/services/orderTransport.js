import { getAuthTransport } from './authServices.js';
import { createOrderRecoveryApi } from './orderRecoveryApi.js';
import { createOrderSubmissionApi } from './orderSubmissionApi.js';
import { getReadTransport } from './readTransport.js';

/**
 * The one way the app SENDS an order: the submission service on the app transport, narrowed to `post`, and the recovery service on the read transport (GET only). Everything else that reads business data keeps using
 * readTransport.js, which can not write. It is the third file that may import authServices.js (src/services/authArchitecture.test.js). The transport never refreshes or replays a POST.
 */
let submissionApi = null;
let recoveryApi = null;

export function getOrderSubmissionApi() {
  submissionApi ??= createOrderSubmissionApi(Object.freeze({ post: getAuthTransport().post }));
  return submissionApi;
}

export function getOrderRecoveryApi() {
  recoveryApi ??= createOrderRecoveryApi(getReadTransport());
  return recoveryApi;
}
