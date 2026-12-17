/**
 * The Idempotency-Key of an order attempt (Batch 14b). The contract (backend/docs/openapi.yaml, parameter Idempotency-Key) wants a UUID that the CLIENT creates once per intent and sends again unchanged when
 * it retries. The server, not this file, is what makes the key protect against a second order; this file only makes keys that nobody can guess or repeat.
 *
 * Only the browser's cryptographic generator is used (`crypto.randomUUID`). Where it does not exist the function throws: a key made from Math.random(), the clock or a counter would be predictable, so the
 * attempt fails closed and nothing is sent.
 */
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** Whether the text is a lower-case version-4 UUID, the form this app creates. */
export const isIdempotencyKey = (value) => typeof value === 'string' && UUID_V4.test(value);

/**
 * @param {{ randomUUID?: () => string } | undefined} [cryptoImpl] the generator (tests pass a fake one); default: the global `crypto`
 * @returns {string} a new key
 * @throws {TypeError} SECURE_KEY_UNAVAILABLE when there is no cryptographic generator, or it gave something that is not a UUID
 */
export function newIdempotencyKey(cryptoImpl = globalThis.crypto) {
  if (!cryptoImpl || typeof cryptoImpl.randomUUID !== 'function') {
    throw new TypeError('SECURE_KEY_UNAVAILABLE: no cryptographic random generator, so no Idempotency-Key is made.');
  }
  const key = String(cryptoImpl.randomUUID()).toLowerCase();
  if (!isIdempotencyKey(key)) throw new TypeError('SECURE_KEY_UNAVAILABLE: the generator did not give a version 4 UUID.');
  return key;
}
