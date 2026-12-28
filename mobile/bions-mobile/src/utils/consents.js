import { getLanguage } from '../i18n/language';
import { sentences } from '../i18n/sentences';
import { texts } from '../i18n/texts';

/**
 * Kebijakan yang relevan untuk app ini. Persetujuan fitur yang tidak ada di app (wondr, AI portofolio,
 * tautan akun) tidak ditampilkan supaya pengguna tidak menyetujui sesuatu yang tidak bisa dipakai.
 */
export const SHOWN_PURPOSES = ['TERMS_ACCEPTANCE', 'MARKETING_COMMUNICATIONS', 'OPTIONAL_ANALYTICS'];

/** @param {import('../services/meService').Consent[]} consents */
export function shownConsents(consents) {
  return consents
    .filter((item) => SHOWN_PURPOSES.includes(item.purposeCode))
    .sort((a, b) => SHOWN_PURPOSES.indexOf(a.purposeCode) - SHOWN_PURPOSES.indexOf(b.purposeCode));
}

/** Wajib = syarat layanan (TERMS) dan pemberitahuan (NOTICE). CONSENT selalu opsional. */
export function isRequired(consent) {
  return consent.policyKind !== 'CONSENT';
}

/**
 * Aksi untuk menyetujui (on=true) atau menarik/menolak (on=false), sesuai jenis kebijakan:
 * TERMS: ACCEPT/DECLINE, CONSENT: GRANT/REVOKE, NOTICE: ACCEPT. Null bila aksi itu tidak diizinkan.
 * @param {import('../services/meService').Consent} consent
 * @param {boolean} on
 * @returns {'GRANT'|'REVOKE'|'ACCEPT'|'DECLINE'|null}
 */
export function consentAction(consent, on) {
  const wanted = consent.policyKind === 'CONSENT' ? (on ? 'GRANT' : 'REVOKE') : on ? 'ACCEPT' : 'DECLINE';
  return consent.allowedActions?.includes(wanted) ? wanted : null;
}

/**
 * Teks yang berlaku untuk versi kebijakan ini, dalam bahasa app: isi persetujuannya, atau untuk syarat layanan kalimat
 * pembukanya. Null bila belum ada teks untuk versi itu: yang tidak bisa dibaca tidak boleh disetujui.
 * @param {import('../services/meService').Consent} consent
 * @param {import('../services/legalService').LegalText|null} legal
 */
export function consentText(consent, legal) {
  if (consent.policyKind === 'TERMS') {
    return legal?.version === consent.version ? legal.terms[getLanguage()].intro : null;
  }
  const text = legal?.consents?.[consent.purposeCode];
  return text?.version === consent.version ? text[getLanguage()] : null;
}

/** "Versi 3, terbit 1 Des 2026" + status bila perlu diputuskan ulang. */
export function consentLine(consent, publishedDate) {
  const line = texts.consentVersion(consent.version, publishedDate);
  return consent.status === 'OUTDATED' ? sentences(line, texts.consentOutdated) : line;
}
