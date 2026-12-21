import { getConfig } from '../config.js';
import { getAuthTransport } from './authServices.js';
import { createOrderRecoveryApi } from './orderRecoveryApi.js';
import { createOrderSubmissionApi } from './orderSubmissionApi.js';
import { guardOrderPost } from './orderWritePolicy.js';
import { getReadTransport } from './readTransport.js';

/**
 * The one way the app SENDS an order: the submission service on the app transport, narrowed to `post` and wrapped by services/orderWritePolicy.js (one path, a mandatory authentication generation, no other option, and
 * nothing at all while order submission is switched off), and the recovery service on the read transport (GET only). Everything else that reads business data keeps using readTransport.js, which can not write. It is
 * the third file that may import authServices.js (src/services/authArchitecture.test.js). The transport never refreshes or replays a POST.
 *
 * The switch is VITE_ENABLE_ORDER_SUBMISSION (src/config.js): OFF unless it is explicitly turned on, in every mode.
 */
let submissionApi = null;
let recoveryApi = null;

/** Whether the customer's order submission is switched on in this build. Read each time, so a test or a later configuration is honoured. */
export const isOrderSubmissionEnabled = () => getConfig().features.orderSubmission === true;

export function getOrderSubmissionApi() {
  submissionApi ??= createOrderSubmissionApi(Object.freeze({ post: guardOrderPost(getAuthTransport().post, { isEnabled: isOrderSubmissionEnabled }) }));
  return submissionApi;
}

export function getOrderRecoveryApi() {
  recoveryApi ??= createOrderRecoveryApi(getReadTransport());
  return recoveryApi;
}
