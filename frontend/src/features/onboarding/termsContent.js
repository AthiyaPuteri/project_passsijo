/**
 * The AUTHORITATIVE text of the terms (Batch 18c, decision D-04). It does not exist yet: the discovery (18a) found no approved Terms of Service or Privacy Policy, the contract's `textUri` is "simulated", and this app must not
 * invent legal text. So `getTermsContent()` returns `null`, and the consent step shows an honest "content not available" state with the acceptance button DISABLED. That is the whole switch: there is no flag, query parameter, storage key,
 * route or hidden control that turns it on.
 *
 * When product/legal supply the approved text (and where it comes from: a bundled document or a server address), this function is the one place that returns `{ title: string, text: string }` and the consent step becomes actionable.
 * Until then the flow is CONTRACT PENDING (docs/backend-dependencies.md ONB-02). The consent SERVICE (services/onboardingWriteApi.js) is complete and tested with synthetic fixtures; a synthetic fixture is not an approved text.
 *
 * @returns {{ title: string, text: string } | null}
 */
export function getTermsContent() {
  return null;
}
