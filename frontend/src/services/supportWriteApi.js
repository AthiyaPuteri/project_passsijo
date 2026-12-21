import { AppError, ERROR_CODES } from './appError.js';
import { isValidId } from '../utils/identifiers.js';

/**
 * The two Support writes of Batch 19c as functions, on the Support write transport (supportWriteTransport.js), and the READS that check a result that was not answered. Every function needs the `generation` the screen started under.
 *
 *   openCase     POST /support/cases                     -> the case the server made (never read from the form)
 *   replyCase    POST /support/cases/{caseId}/messages   -> the case with its messages
 *   checkCases   GET /support/cases (page 1)             the read that follows an unclear "open": it sends nothing
 *   checkCase    GET /support/cases/{caseId}             the read that follows an unclear "reply": it sends nothing
 *
 * Nothing is sent twice by this file and it does not touch the authentication state. A write that was not answered is NEVER read as "not done": the checks below only LIST what the server shows. What they find is EVIDENCE, not
 * proof: the contract gives a case no key of the request that made it, so a case with the same subject opened around the same time may be this one, or may be another one with the same words. The caller says that to the customer.
 *
 * @param {object} options
 * @param {{ request: Function, isCurrent: (generation: number) => boolean }} options.writeTransport
 * @param {{ listCases: Function, getCase: Function }} options.reader the Support read service (supportApi)
 */
export function createSupportWriteApi({ writeTransport, reader } = {}) {
  if (!writeTransport || typeof writeTransport.request !== 'function' || typeof writeTransport.isCurrent !== 'function') throw new TypeError('createSupportWriteApi needs the write transport.');
  if (!reader || typeof reader.listCases !== 'function' || typeof reader.getCase !== 'function') throw new TypeError('createSupportWriteApi needs the Support read service.');
  const refuse = (message) => new AppError(message, { code: ERROR_CODES.INVALID_REQUEST });
  const sameSession = (generation) => {
    if (!writeTransport.isCurrent(generation)) throw new AppError('The session changed while the request was running.', { code: ERROR_CODES.REQUEST_ABORTED });
  };

  return Object.freeze({
    /** @param {{ subject: string, category: string, message: string, generation: number, signal?: AbortSignal }} input */
    async openCase({ subject, category, message, generation, signal } = {}) {
      const result = await writeTransport.request('POST', '/support/cases', { body: { subject, category, message }, generation, ...(signal === undefined ? {} : { signal }) });
      return result.data;
    },

    /** @param {{ caseId: number, body: string, generation: number, signal?: AbortSignal }} input */
    async replyCase({ caseId, body, generation, signal } = {}) {
      if (!isValidId(caseId)) throw refuse('caseId must be a positive whole number.');
      const result = await writeTransport.request('POST', `/support/cases/${caseId}/messages`, { body: { body }, generation, ...(signal === undefined ? {} : { signal }) });
      return result.data;
    },

    /** The first page of my cases, for the check after an unclear "open". It reads ONE page (the newest ten), so it also says how many cases the server has in all: the caller must say what it did NOT look at. @returns {Promise<{ items: Array<object>, total: number }>} */
    async checkCases({ generation, signal }) {
      const page = await reader.listCases({ page: 1, pageSize: 10, signal });
      sameSession(generation);
      return { items: page.items, total: page.total };
    },

    /** One case with its messages, for the check after an unclear reply. */
    async checkCase({ caseId, generation, signal }) {
      const found = await reader.getCase({ caseId, signal });
      sameSession(generation);
      return found;
    },
  });
}
