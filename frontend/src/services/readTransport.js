import { getAuthTransport } from './authServices.js';
import { createCommunityApi } from './communityApi.js';
import { createDashboardApi } from './dashboardApi.js';
import { createDocumentApi } from './documentApi.js';
import { createMarketApi } from './marketApi.js';
import { createOrderApi } from './orderApi.js';
import { createPortfolioApi } from './portfolioApi.js';
import { createProfileApi } from './profileApi.js';

/**
 * The way the screens READ business data (Batch 9b): the app transport of authServices.js (Bearer token, one refresh on
 * TOKEN_EXPIRED, one replay of a read), narrowed to GET. A screen's data service receives this object, so it can not write: there is
 * no post, put, patch or delete here, and `auth` is always "bearer".
 *
 * It is the second (and last) file besides features/auth/authActions.js that may import authServices.js (src/services/authArchitecture.test.js).
 */
let readTransport = null;
let communityApi = null;
let dashboardApi = null;
let marketApi = null;
let orderApi = null;
let portfolioApi = null;
let profileApi = null;
let documentApi = null;

export function getReadTransport() {
  if (readTransport === null) {
    const transport = getAuthTransport();
    readTransport = Object.freeze({ get: (path, options = {}) => transport.get(path, { ...options, auth: 'bearer' }) });
  }
  return readTransport;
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
