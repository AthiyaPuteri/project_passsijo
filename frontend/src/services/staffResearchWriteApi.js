import { AppError, ERROR_CODES } from './appError.js';
import { isValidId } from '../utils/identifiers.js';

/**
 * The nine Staff Research writes of Batch 21f as functions, on the Staff Research write transport (staffResearchWriteTransport.js). Every function needs the `generation` the screen started under. Nothing is sent twice by this file, it does not
 * touch the authentication state and it never decides that a write that was not answered "did not happen": the screen reads again (a read that sends nothing) and says it can not be sure. A PDF is sent as the Blob it is (type application/pdf):
 * the file is re-typed here so that the Content-Type is the contract's, whatever the browser guessed.
 * @param {{ request: Function }} writeTransport
 */
export function createStaffResearchWriteApi({ writeTransport } = {}) {
  if (!writeTransport || typeof writeTransport.request !== 'function') throw new TypeError('createStaffResearchWriteApi needs the write transport.');
  const refuse = (what) => Promise.reject(new AppError(`${what} must be a positive whole number.`, { code: ERROR_CODES.INVALID_REQUEST }));
  const send = (method, path, body, generation, signal) => writeTransport.request(method, path, { ...(body === undefined ? {} : { body }), generation, ...(signal === undefined ? {} : { signal }) }).then((result) => result.data);
  const doc = (documentId) => `/staff/research/documents/${documentId}`;
  return Object.freeze({
    /** @param {{ file: Blob, generation: number, signal?: AbortSignal }} input @returns {Promise<object>} the stored file (PENDING) */
    uploadPdf({ file, generation, signal } = {}) {
      if (typeof Blob === 'undefined' || !(file instanceof Blob)) return Promise.reject(new AppError('file must be a file.', { code: ERROR_CODES.INVALID_REQUEST }));
      return send('POST', '/staff/research/uploads', file.slice(0, file.size, 'application/pdf'), generation, signal);
    },
    createDocument({ body, generation, signal } = {}) {
      return send('POST', '/staff/research/documents', body, generation, signal);
    },
    updateDocument({ documentId, body, generation, signal } = {}) {
      if (!isValidId(documentId)) return refuse('documentId');
      return send('PATCH', doc(documentId), body, generation, signal);
    },
    createVersion({ documentId, body, generation, signal } = {}) {
      if (!isValidId(documentId)) return refuse('documentId');
      return send('POST', `${doc(documentId)}/versions`, body, generation, signal);
    },
    updateVersion({ documentId, versionNo, body, generation, signal } = {}) {
      if (!isValidId(documentId)) return refuse('documentId');
      if (!isValidId(versionNo)) return refuse('versionNo');
      return send('PATCH', `${doc(documentId)}/versions/${versionNo}`, body, generation, signal);
    },
    workflow({ documentId, versionNo, body, generation, signal } = {}) {
      if (!isValidId(documentId)) return refuse('documentId');
      if (!isValidId(versionNo)) return refuse('versionNo');
      return send('POST', `${doc(documentId)}/versions/${versionNo}/workflow`, body, generation, signal);
    },
    createGrant({ documentId, body, generation, signal } = {}) {
      if (!isValidId(documentId)) return refuse('documentId');
      return send('POST', `${doc(documentId)}/grants`, body, generation, signal);
    },
    revokeGrant({ documentId, grantId, body, generation, signal } = {}) {
      if (!isValidId(documentId)) return refuse('documentId');
      if (!isValidId(grantId)) return refuse('grantId');
      return send('POST', `${doc(documentId)}/grants/${grantId}/revoke`, body, generation, signal);
    },
    createAuthor({ body, generation, signal } = {}) {
      return send('POST', '/staff/research/authors', body, generation, signal);
    },
  });
}
