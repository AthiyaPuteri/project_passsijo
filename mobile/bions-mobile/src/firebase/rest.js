/**
 * Firebase Authentication dan Cloud Firestore lewat REST, tanpa SDK: jalan di Expo Go tanpa dependensi baru, dan
 * mengikuti AbortSignal serta batas waktu apiClient.
 * https://firebase.google.com/docs/reference/rest/auth
 * https://firebase.google.com/docs/firestore/use-rest-api
 */
import { firebaseConfig } from './config';
import { BackendFailure, fail } from './failure';
import { decodeFields, encodeFields, encodeValue } from './values';

const ACCOUNTS = 'https://identitytoolkit.googleapis.com/v1/accounts';
const REFRESH_URL = 'https://securetoken.googleapis.com/v1/token';
const FIRESTORE = 'https://firestore.googleapis.com/v1';

const databasePath = () => `projects/${firebaseConfig.projectId}/databases/(default)/documents`;

/** Kode internal: dokumen berubah sejak dibaca. Ditangani pemanggil dengan membaca ulang. */
export const CONFLICT = 'FIRESTORE_CONFLICT';

async function post(url, { json, form, token, signal, method = 'POST' }) {
  const headers = { Accept: 'application/json' };
  if (json) headers['Content-Type'] = 'application/json';
  if (form) headers['Content-Type'] = 'application/x-www-form-urlencoded';
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(url, { method, headers, body: json ? JSON.stringify(json) : form, signal });
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    if (response.ok) fail(response.status, 'INVALID_RESPONSE');
  }
  const error = (Array.isArray(data) ? data[0] : data)?.error;
  if (response.ok && !error) return data;
  return { failure: { status: error?.code ?? response.status, name: error?.status ?? '', message: String(error?.message ?? '') } };
}

// ---------------------------------------------------------------------------------------------- Authentication

/** Kode Auth → [status, kode app]. Kodenya di awal `message`, kadang diikuti " : penjelasan". */
const AUTH_ERRORS = {
  EMAIL_EXISTS: [409, 'USERNAME_TAKEN'],
  EMAIL_NOT_FOUND: [401, 'INVALID_CREDENTIALS'],
  INVALID_PASSWORD: [401, 'INVALID_CREDENTIALS'],
  INVALID_LOGIN_CREDENTIALS: [401, 'INVALID_CREDENTIALS'],
  INVALID_EMAIL: [401, 'INVALID_CREDENTIALS'],
  USER_DISABLED: [403, 'ACCOUNT_NOT_ACTIVE'],
  TOO_MANY_ATTEMPTS_TRY_LATER: [429, 'TOO_MANY_REQUESTS'],
  WEAK_PASSWORD: [400, 'VALIDATION_FAILED'],
  PASSWORD_DOES_NOT_MEET_REQUIREMENTS: [400, 'VALIDATION_FAILED'],
  OPERATION_NOT_ALLOWED: [500, 'FIREBASE_SIGN_IN_OFF'],
  PASSWORD_LOGIN_DISABLED: [500, 'FIREBASE_SIGN_IN_OFF'],
  CONFIGURATION_NOT_FOUND: [500, 'FIREBASE_SIGN_IN_OFF'],
  TOKEN_EXPIRED: [401, 'SESSION_EXPIRED'],
  USER_NOT_FOUND: [401, 'SESSION_EXPIRED'],
  INVALID_REFRESH_TOKEN: [401, 'SESSION_EXPIRED'],
  MISSING_REFRESH_TOKEN: [401, 'SESSION_EXPIRED'],
  PROJECT_NUMBER_MISMATCH: [401, 'SESSION_EXPIRED'],
};

async function auth(url, options) {
  const data = await post(`${url}?key=${encodeURIComponent(firebaseConfig.apiKey)}`, options);
  if (!data?.failure) return data;
  const { status, message } = data.failure;
  const known = AUTH_ERRORS[message.split(/[ :]/)[0]];
  if (known) fail(...known);
  // Salah isi .env tidak boleh terbaca sebagai "sesi berakhir" (400/401/403 dari refresh mengeluarkan pengguna).
  if (/api key|api_key|identity ?toolkit|blocked/i.test(message)) fail(500, 'FIREBASE_KEY_INVALID');
  return fail(status >= 500 || status === 429 ? status : 500, status === 429 ? 'TOO_MANY_REQUESTS' : 'SERVICE_UNAVAILABLE');
}

export const signUp = (email, password, signal) =>
  auth(`${ACCOUNTS}:signUp`, { json: { email, password, returnSecureToken: true }, signal });

export const signIn = (email, password, signal) =>
  auth(`${ACCOUNTS}:signInWithPassword`, { json: { email, password, returnSecureToken: true }, signal });

export const deleteSignIn = (idToken) => auth(`${ACCOUNTS}:delete`, { json: { idToken } });

export const exchangeRefreshToken = (refreshToken, signal) =>
  auth(REFRESH_URL, { form: `grant_type=refresh_token&refresh_token=${encodeURIComponent(refreshToken)}`, signal });

/** Isi token (uid, email). Tanda tangannya diperiksa Firestore; di sini hanya untuk tahu dokumen siapa yang dibaca. */
export function readToken(token) {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const claims = JSON.parse(globalThis.atob(part.padEnd(Math.ceil(part.length / 4) * 4, '=')));
    const uid = claims.user_id ?? claims.sub;
    if (typeof uid === 'string' && /^[A-Za-z0-9]{1,128}$/.test(uid)) return { uid, email: claims.email ?? '' };
  } catch {
    // Bukan token Firebase, mis. sisa dari backend lain.
  }
  return fail(401, 'UNAUTHENTICATED');
}

// --------------------------------------------------------------------------------------------------- Firestore

function firestoreFailure({ status, name, message }) {
  if (status === 401) return new BackendFailure(401, 'TOKEN_EXPIRED');
  if (/database .*(does not exist|not found)/i.test(message)) return new BackendFailure(500, 'FIREBASE_DATABASE_MISSING');
  if (status === 403 && /has not been used|is disabled/i.test(message)) return new BackendFailure(500, 'FIREBASE_DATABASE_MISSING');
  if (status === 403) return new BackendFailure(403, 'FIREBASE_RULES');
  if (['FAILED_PRECONDITION', 'ALREADY_EXISTS', 'ABORTED'].includes(name) || status === 409) return new BackendFailure(409, CONFLICT);
  if (status === 404) return new BackendFailure(404, 'NOT_FOUND');
  if (status === 429) return new BackendFailure(429, 'TOO_MANY_REQUESTS');
  return new BackendFailure(status >= 500 ? 503 : 500, 'SERVICE_UNAVAILABLE');
}

/** @typedef {{ id: string, data: any, updateTime: string|null }} Row */

const toRow = (document) => ({
  id: document.name.slice(document.name.lastIndexOf('/') + 1),
  data: decodeFields(document.fields),
  updateTime: document.updateTime ?? null,
});

/** Tulisan untuk commit(). `previous`: Row yang tadi dibaca, null = dokumen harus belum ada, undefined = bebas. */
export function writeSet(path, data, previous) {
  const write = { update: { name: `${databasePath()}/${path}`, fields: encodeFields(data) } };
  if (previous !== undefined) write.currentDocument = previous ? { updateTime: previous.updateTime } : { exists: false };
  return write;
}
export const writeDelete = (path) => ({ delete: `${databasePath()}/${path}` });

/** Akses Firestore atas nama satu token. */
export function openDatabase(token, signal) {
  async function call(url, options) {
    const data = await post(url, { ...options, token, signal });
    if (data?.failure) throw firestoreFailure(data.failure);
    return data;
  }
  return {
    /** @returns {Promise<Row|null>} */
    async get(path) {
      try {
        return toRow(await call(`${FIRESTORE}/${databasePath()}/${path}`, { method: 'GET' }));
      } catch (error) {
        if (error.code === 'NOT_FOUND') return null;
        throw error;
      }
    },
    /** @returns {Promise<Row[]>} Yang tidak ada dilewati. */
    async getMany(paths) {
      if (paths.length === 0) return [];
      const documents = paths.map((path) => `${databasePath()}/${path}`);
      const rows = await call(`${FIRESTORE}/${databasePath()}:batchGet`, { json: { documents } });
      return rows.filter((row) => row.found).map((row) => toRow(row.found));
    },
    /**
     * Satu saringan saja, supaya tidak perlu membuat indeks gabungan di konsol.
     * @param {string} collection
     * @param {{ where?: [string, 'EQUAL'|'IN', any], newestBy?: string, limit?: number }} [options]
     * @returns {Promise<Row[]>}
     */
    async query(collection, { where, newestBy, limit } = {}) {
      const structuredQuery = { from: [{ collectionId: collection }] };
      if (where) {
        structuredQuery.where = { fieldFilter: { field: { fieldPath: where[0] }, op: where[1], value: encodeValue(where[2]) } };
      }
      if (newestBy) structuredQuery.orderBy = [{ field: { fieldPath: newestBy }, direction: 'DESCENDING' }];
      if (limit) structuredQuery.limit = limit;
      const rows = await call(`${FIRESTORE}/${databasePath()}:runQuery`, { json: { structuredQuery } });
      return rows.filter((row) => row.document).map((row) => toRow(row.document));
    },
    /**
     * Semua tulisan berhasil, atau tidak satu pun. Gangguan server (5xx) saat menyimpan: mungkin sudah tersimpan, jadi
     * kodenya sama dengan backend yang commit-nya tidak terjawab.
     */
    commit: (writes) =>
      call(`${FIRESTORE}/${databasePath()}:commit`, { json: { writes } }).catch((error) => {
        throw error.status === 503 ? new BackendFailure(503, 'OUTCOME_UNCONFIRMED') : error;
      }),
  };
}
