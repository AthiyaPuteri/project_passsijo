import * as accountService from '../services/accountService';
import * as documentService from '../services/documentService';
import * as legalService from '../services/legalService';
import * as meService from '../services/meService';
import * as supportService from '../services/supportService';
import { useRequest } from './useRequest';

/** Satu halaman daftar dokumen (frame A7) dan kasus bantuan (frame A8). */
export const DOCUMENT_PAGE_SIZE = 20;
export const SUPPORT_PAGE_SIZE = 20;

/**
 * @param {number|null} accountId
 * @param {string|null} documentType
 * @param {number} page
 * @param {number} reloadKey
 */
export function useDocuments(accountId, documentType, page, reloadKey) {
  return useRequest(
    (signal) => documentService.listDocuments({ accountId, documentType, page, pageSize: DOCUMENT_PAGE_SIZE }, signal),
    `documents:${accountId}:${documentType ?? 'all'}:${page}`,
    { enabled: Boolean(accountId), reloadKey },
  );
}

/** Semua run akun ini, untuk nomor run di daftar dokumen. */
export function useAccountRuns(accountId, reloadKey) {
  return useRequest((signal) => accountService.getRuns(accountId, signal), `runs:${accountId}`, {
    enabled: Boolean(accountId),
    reloadKey,
  });
}

/** Satu dokumen (dari tautan notifikasi /documents/{id}). */
export function useDocument(documentId, reloadKey) {
  return useRequest((signal) => documentService.getDocument(documentId, signal), `document:${documentId}`, {
    enabled: Boolean(documentId),
    reloadKey,
  });
}

/** Kasus bantuan saya, terbaru dulu (frame A8). */
export function useSupportCases(page, reloadKey) {
  return useRequest(
    (signal) => supportService.listCases({ page, pageSize: SUPPORT_PAGE_SIZE }, signal),
    `support:${page}`,
    { reloadKey },
  );
}

/** Satu kasus dengan pesannya. */
export function useSupportCase(caseId, reloadKey) {
  return useRequest((signal) => supportService.getCase(caseId, signal), `support:case:${caseId}`, { reloadKey });
}

/** Saklar notifikasi (frame A9). */
export function useNotificationPreferences(reloadKey) {
  return useRequest((signal) => meService.getNotificationPreferences(signal), 'me:notification-preferences', {
    reloadKey,
  });
}

/** Perangkat tepercaya (frame A9 "Keamanan"). */
export function useDevices(reloadKey) {
  return useRequest((signal) => meService.getDevices(signal), 'me:devices', { reloadKey });
}

/** Kebijakan dan persetujuan saya (Persetujuan dan privasi, onboarding A3). */
export function useConsents(reloadKey) {
  return useRequest((signal) => meService.getConsents(signal), 'me:consents', { reloadKey });
}

/** Teks yang berlaku untuk syarat, privasi, dan persetujuan opsional; `data.version` null bila belum ada. */
export function useLegalText(reloadKey) {
  return useRequest((signal) => legalService.getLegalText(signal), 'legal', { reloadKey });
}
