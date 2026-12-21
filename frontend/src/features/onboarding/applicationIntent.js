/**
 * One application INTENT (Batch 18d, decision D-08): the Idempotency-Key of ONE explicit "Ajukan akun simulasi", made when the customer first presses the button and kept in MEMORY for as long as that intent is active.
 *   - it is never written to a storage (a reload ends the intent; the next one starts from what GET /applications and GET /accounts say),
 *   - it is never reused for another application, and never replaced while the outcome of this one is unknown (the hook keeps the intent until the server's lists settle it),
 *   - this module only makes and compares; it sends nothing and starts no timer.
 * The key is a random UUID (v4) from the platform's `crypto.randomUUID()`.
 *
 * @returns {{ key: string, label: string | null }}
 */
export function createApplicationIntent(label = null, makeKey = () => globalThis.crypto.randomUUID()) {
  const key = makeKey();
  if (typeof key !== 'string' || key === '') throw new TypeError('An application intent needs a key.');
  return Object.freeze({ key, label: typeof label === 'string' && label.trim() !== '' ? label : null });
}
