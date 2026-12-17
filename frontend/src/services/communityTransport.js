import { getAuthTransport } from './authServices.js';
import { createCommunityWriteApi } from './communityWriteApi.js';

/**
 * The one way the app CHANGES community data (my profile, follow, block, posts, replies, reactions, reports): the write service on the app transport, narrowed to the three methods it needs. Reading stays in
 * readTransport.js, which can not write. It is the fourth file that may import authServices.js (src/services/authArchitecture.test.js).
 */
let writeApi = null;

export function getCommunityWriteApi() {
  if (writeApi === null) {
    const { put, post, delete: remove } = getAuthTransport();
    writeApi = createCommunityWriteApi(Object.freeze({ put, post, delete: remove }));
  }
  return writeApi;
}
