import { getConfig } from '../config.js';
import { getAuthTransport } from './authServices.js';
import { createOrderCancelApi } from './orderCancelApi.js';
import { createOrderCancelRecoveryApi } from './orderCancelRecoveryApi.js';
import { createOrderRecoveryApi } from './orderRecoveryApi.js';
import { createOrderSubmissionApi } from './orderSubmissionApi.js';
import { guardCancelPost, guardOrderPost, guardRunPost, guardTransferPost } from './orderWritePolicy.js';
import { getReadTransport } from './readTransport.js';
import { createRunCreationApi } from './runCreationApi.js';
import { createRunCreationRecoveryApi } from './runCreationRecoveryApi.js';
import { createTransferRecoveryApi, createTransferWriteApi } from './transferApi.js';

/**
 * The one way the app SENDS an order: the submission service on the app transport, narrowed to `post` and wrapped by services/orderWritePolicy.js (one path, a mandatory authentication generation, no other option, and
 * nothing at all while order submission is switched off), and the recovery service on the read transport (GET only). Everything else that reads business data keeps using readTransport.js, which can not write. It is
 * the third file that may import authServices.js (src/services/authArchitecture.test.js). The transport never refreshes or replays a POST.
 *
 * The switch is VITE_ENABLE_ORDER_SUBMISSION (src/config.js): OFF unless it is explicitly turned on, in every mode.
 *
 * The two other customer trading writes are built here the same way, each with its own switch and its own guard: cancelling an order (VITE_ENABLE_ORDER_CANCEL, POST /orders/{id}/cancel) and starting a new simulation
 * run (VITE_ENABLE_RUN_RESET, POST /accounts/{id}/runs). Their recovery services only read.
 *
 * Virtual funds (VITE_ENABLE_TRANSFERS, POST /accounts/{id}/transfers) are built the same way, with their own recovery service that only reads.
 */
let submissionApi = null;
let recoveryApi = null;
let cancelApi = null;
let cancelRecoveryApi = null;
let runApi = null;
let runRecoveryApi = null;
let transferApi = null;
let transferRecoveryApi = null;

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

/** Whether "Batalkan order" is switched on in this build (VITE_ENABLE_ORDER_CANCEL). */
export const isOrderCancelEnabled = () => getConfig().features.orderCancel === true;

/** Whether "Mulai run baru" is switched on in this build (VITE_ENABLE_RUN_RESET). */
export const isRunResetEnabled = () => getConfig().features.runReset === true;

export function getOrderCancelApi() {
  cancelApi ??= createOrderCancelApi(Object.freeze({ post: guardCancelPost(getAuthTransport().post, { isEnabled: isOrderCancelEnabled }) }));
  return cancelApi;
}

export function getOrderCancelRecoveryApi() {
  cancelRecoveryApi ??= createOrderCancelRecoveryApi(getReadTransport());
  return cancelRecoveryApi;
}

export function getRunCreationApi() {
  runApi ??= createRunCreationApi(Object.freeze({ post: guardRunPost(getAuthTransport().post, { isEnabled: isRunResetEnabled }) }));
  return runApi;
}

export function getRunCreationRecoveryApi() {
  runRecoveryApi ??= createRunCreationRecoveryApi(getReadTransport());
  return runRecoveryApi;
}

/** Whether "Tambah dana" and "Tarik dana" are switched on in this build (VITE_ENABLE_TRANSFERS). */
export const isTransfersEnabled = () => getConfig().features.transfers === true;

export function getTransferApi() {
  transferApi ??= createTransferWriteApi(Object.freeze({ post: guardTransferPost(getAuthTransport().post, { isEnabled: isTransfersEnabled }) }));
  return transferApi;
}

export function getTransferRecoveryApi() {
  transferRecoveryApi ??= createTransferRecoveryApi(getReadTransport());
  return transferRecoveryApi;
}
