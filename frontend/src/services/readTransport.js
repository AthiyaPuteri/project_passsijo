import { AppError, ERROR_CODES } from './appError.js';
import { getAuthTransport } from './authServices.js';
import { createCommunityApi } from './communityApi.js';
import { createDashboardApi } from './dashboardApi.js';
import { createDocumentApi } from './documentApi.js';
import { createLegalApi } from './legalApi.js';
import { createMarketApi } from './marketApi.js';
import { createNotificationApi } from './notificationApi.js';
import { createOnboardingApi } from './onboardingApi.js';
import { createOrderApi } from './orderApi.js';
import { createPortfolioApi } from './portfolioApi.js';
import { createPostRevisionsApi } from './postRevisionsApi.js';
import { createProfileApi } from './profileApi.js';
import { createResearchApi } from './researchApi.js';
import { createSettingsApi } from './settingsApi.js';
import { createSupportApi } from './supportApi.js';
import { createTransferReadApi } from './transferApi.js';

/**
 * The way the screens READ business data (Batch 9b): the app transport of authServices.js (Bearer token, one refresh on
 * TOKEN_EXPIRED, one replay of a read), narrowed to GET. A screen's data service receives this object, so it can not write: there is
 * no post, put, patch or delete here, and `auth` is always "bearer".
 *
 * It is the second (and last) file besides features/auth/authActions.js that may import authServices.js (src/services/authArchitecture.test.js).
 */
let readTransport = null;
let communityApi = null;
let postRevisionsApi = null;
let dashboardApi = null;
let marketApi = null;
let orderApi = null;
let portfolioApi = null;
let profileApi = null;
let documentApi = null;
let notificationApi = null;
let settingsApi = null;
let onboardingApi = null;
let supportApi = null;
let researchApi = null;
let legalApi = null;

/** The customer reads never reach the staff routes (Batch 21b): those have their own, narrower boundary (services/staffReadTransport.js). */
function withoutStaffPaths(inner) {
  return {
    get: (path, options) => {
      if (typeof path === 'string' && /^\/staff(\/|$|\?)/.test(path)) throw new AppError('Not a customer read.', { code: ERROR_CODES.INVALID_REQUEST });
      return inner.get(path, options);
    },
  };
}

export function getReadTransport() {
  if (readTransport === null) {
    const transport = withoutStaffPaths(getAuthTransport());
    readTransport = Object.freeze({ get: (path, options = {}) => transport.get(path, { ...options, auth: 'bearer' }) });
  }
  return readTransport;
}

/** The approved terms and privacy policy: the one public read, so it goes past the Bearer of the read transport. */
export function getLegalApi() {
  if (legalApi === null) legalApi = createLegalApi(getAuthTransport());
  return legalApi;
}

/** The history of a post (Batch 20c). */
export function getPostRevisionsApi() {
  if (postRevisionsApi === null) postRevisionsApi = createPostRevisionsApi(getReadTransport());
  return postRevisionsApi;
}

/** The data service of the Komunitas feed and the post page, built once on the read transport. */
export function getCommunityApi() {
  if (communityApi === null) communityApi = createCommunityApi(getReadTransport());
  return communityApi;
}

/** The data service of the customer Beranda, built once on the read transport. */
export function getDashboardApi() {
  if (dashboardApi === null) dashboardApi = createDashboardApi(getReadTransport());
  return dashboardApi;
}

/** The data service of Pasar and Detail saham (Batch 10b), built once on the read transport. */
export function getMarketApi() {
  if (marketApi === null) marketApi = createMarketApi(getReadTransport());
  return marketApi;
}

/** The data service of the order list and the order detail (Batch 11b), built once on the read transport. */
export function getOrderApi() {
  if (orderApi === null) orderApi = createOrderApi(getReadTransport());
  return orderApi;
}

/** The data service of the Portofolio (Batch 12b), built once on the read transport. */
export function getPortfolioApi() {
  if (portfolioApi === null) portfolioApi = createPortfolioApi(getReadTransport());
  return portfolioApi;
}

/** The data service of the documents (Batch 17b): the list and the PDF download, built once on the read transport (GET only). */
export function getDocumentApi() {
  if (documentApi === null) documentApi = createDocumentApi(getReadTransport());
  return documentApi;
}

/** The data service of the profile card and the profile pages, built once on the read transport. */
export function getProfileApi() {
  if (profileApi === null) profileApi = createProfileApi(getReadTransport());
  return profileApi;
}

/** The data service of the notifications (Batch 17c): the list and the unread count, built once on the read transport (GET only). */
export function getNotificationApi() {
  if (notificationApi === null) notificationApi = createNotificationApi(getReadTransport());
  return notificationApi;
}

/** The data service of Settings (Batch 17d): the account (GET /me), the notification preferences and the consents, built once on the read transport (GET only). */
export function getSettingsApi() {
  if (settingsApi === null) settingsApi = createSettingsApi(getReadTransport());
  return settingsApi;
}

/** The read service of the onboarding (Batch 18c): the accounts and the consents, built once on the read transport (GET only). */
export function getOnboardingApi() {
  if (onboardingApi === null) onboardingApi = createOnboardingApi(getReadTransport());
  return onboardingApi;
}

/** The read service of the customer Support (Batch 19b): my cases and one case, built once on the read transport (GET only; there is no Support write transport yet). */
export function getSupportApi() {
  if (supportApi === null) supportApi = createSupportApi(getReadTransport());
  return supportApi;
}

/** The read service of the customer Research (Batch 20b): the list, one document, one version and the PDF of a version, built once on the read transport (GET only; nothing is written). */
export function getResearchApi() {
  if (researchApi === null) researchApi = createResearchApi(getReadTransport());
  return researchApi;
}

let transferReadApi = null;

/** The virtual top-ups and withdrawals of a run (GET only; the writes are in orderTransport.js). */
export function getTransferReadApi() {
  if (transferReadApi === null) transferReadApi = createTransferReadApi(getReadTransport());
  return transferReadApi;
}
