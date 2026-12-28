/**
 * Ketentuan layanan, kebijakan privasi, dan teks persetujuan opsional yang sudah disetujui admin (GET /legal, tanpa masuk).
 */
import { request } from './apiClient';

/**
 * @typedef {{ title: string, intro: string, sections: Array<{ title: string, text: string }> }} LegalDocument
 * @typedef {{ version: number, publishedAt: string, terms: { id: LegalDocument, en: LegalDocument },
 *   privacy: { id: LegalDocument, en: LegalDocument },
 *   consents: Record<string, { version: number, id: string, en: string }> }} LegalText
 */

/** @returns {Promise<LegalText|{ version: null }>} `version` null: belum ada teks yang disetujui. */
export async function getLegalText(signal) {
  let legal;
  try {
    legal = await request('/legal', { auth: false, signal });
  } catch (error) {
    if (error.code === 'LEGAL_TEXT_NOT_PUBLISHED') return { version: null }; // 404 lain: alamat salah atau backend lama
    throw error;
  }
  return legal;
}
