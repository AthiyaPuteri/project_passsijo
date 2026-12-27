/**
 * Simpan dan buka PDF yang sudah diunduh (Riset Tahap 16, Dokumen Tahap 18).
 * Dependensi expo-file-system + expo-sharing disetujui pemilik 17 Des 2026.
 * Isi dicek SHA-256-nya dulu; berkas yang tidak cocok tidak pernah disimpan atau dibuka.
 */
import * as Crypto from 'expo-crypto';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { ApiError } from './apiClient';

/** ArrayBuffer → hex huruf kecil (sama dengan format sha256 dari server). */
function toHex(buffer) {
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** @throws {ApiError} SHARING_UNAVAILABLE bila HP tidak bisa membuka lembar bagikan/buka. */
export async function ensureSharing() {
  if (!(await Sharing.isAvailableAsync())) throw new ApiError({ code: 'SHARING_UNAVAILABLE' });
}

/** Laporan akun berisi data pribadi: PDF yang pernah dibuka dihapus dari HP saat keluar. */
export function deleteSavedPdfs() {
  try {
    for (const item of Paths.cache.list()) if (item.uri.endsWith('.pdf')) item.delete();
  } catch {
    // Cache yang tidak bisa dibaca tidak boleh membatalkan keluar; sistem juga membersihkannya sendiri.
  }
}

/**
 * @param {{ bytes: Uint8Array, sha256?: string|null, fileName: string, dialogTitle: string }} input
 *   fileName hanya huruf, angka, "-" dan "." (dibuat app, bukan dari header server).
 * @returns {Promise<void>}
 * @throws {ApiError} FILE_CHECK_FAILED bila isi tidak cocok dengan SHA-256.
 */
export async function savePdfAndShare({ bytes, sha256, fileName, dialogTitle }) {
  if (sha256) {
    const actual = toHex(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, bytes));
    if (actual !== sha256.toLowerCase()) throw new ApiError({ code: 'FILE_CHECK_FAILED' });
  }
  const file = new File(Paths.cache, fileName);
  file.create({ overwrite: true });
  await file.write(bytes);
  await Sharing.shareAsync(file.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle });
}
