/**
 * Saving a Blob as a file in the browser, and finding the file name in Content-Disposition.
 * No UI here: a later page or hook calls these helpers. Binary downloads use the httpClient with
 * `parseAs: 'blob'` (FE guide §8.2 step 10), then `downloadFromResult`.
 */

import { AppError, ERROR_CODES } from './appError.js';

const MAX_FILENAME_LENGTH = 150;
const RESERVED_WINDOWS_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
const DEFAULT_REVOKE_DELAY_MS = 1000;

/**
 * Invisible format characters that change how a file name is displayed, for example the right-to-left
 * override that makes "invoice<U+202E>gpj.exe" look like "invoiceexe.jpg":
 * U+200B (zero-width space), U+200E and U+200F (left-to-right and right-to-left marks),
 * U+202A–U+202E (embeddings and overrides), U+2066–U+2069 (isolates).
 * Deliberately NOT removed: U+200C (zero-width non-joiner) and U+200D (zero-width joiner). They are part of
 * normal text (joined emoji such as a family, Persian and Indic words), so removing them would damage valid names.
 */
function isDisplayManipulatingCharacter(code) {
  return (
    code === 0x200b ||
    code === 0x200e ||
    code === 0x200f ||
    (code >= 0x202a && code <= 0x202e) ||
    (code >= 0x2066 && code <= 0x2069)
  );
}

/**
 * Make a file name safe to hand to the browser: no folders, no control or reserved characters,
 * no characters that can disguise the name (bidirectional and zero-width controls),
 * no leading or trailing dots and spaces, a bounded length.
 * @param {unknown} name
 * @returns {string | null} null when nothing usable is left
 */
export function sanitizeFilename(name) {
  if (typeof name !== 'string') return null;
  let text = '';
  for (const char of name) {
    const code = char.codePointAt(0);
    text += code < 0x20 || code === 0x7f || isDisplayManipulatingCharacter(code) ? '' : char;
  }
  text = text.split(/[/\\]/).pop() ?? '';
  text = text.replace(/[<>:"|?*]/g, '_').trim().replace(/^[. ]+|[. ]+$/g, '');
  if (text === '') return null;

  const dot = text.lastIndexOf('.');
  const hasExtension = dot > 0 && text.length - dot <= 10;
  const extension = hasExtension ? text.slice(dot) : '';
  let base = hasExtension ? text.slice(0, dot) : text;
  base = base.slice(0, Math.max(1, MAX_FILENAME_LENGTH - extension.length));
  if (RESERVED_WINDOWS_NAMES.test(base)) base = `_${base}`;
  return `${base}${extension}`;
}

function splitParameters(value) {
  const parts = [];
  let current = '';
  let quoted = false;
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index];
    if (char === '\\' && quoted && index + 1 < value.length) {
      current += char + value[index + 1];
      index += 1;
    } else if (char === '"') {
      quoted = !quoted;
      current += char;
    } else if (char === ';' && !quoted) {
      parts.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  parts.push(current);
  return parts.map((part) => part.trim()).filter(Boolean);
}

function unquote(value) {
  const text = value.trim();
  if (text.length >= 2 && text.startsWith('"') && text.endsWith('"')) {
    return text.slice(1, -1).replace(/\\(.)/g, '$1');
  }
  return text;
}

/**
 * Read the file name from a Content-Disposition header value.
 * Understands `filename*=UTF-8''...` (preferred, RFC 6266) and `filename="..."`.
 *
 * @param {string | null | undefined} value
 * @returns {string | null} a sanitized file name, or null
 */
export function parseContentDisposition(value) {
  if (typeof value !== 'string' || value.trim() === '') return null;
  const parameters = splitParameters(value).slice(1); // the first part is "attachment" or "inline"
  let plain = null;
  let extended = null;

  for (const parameter of parameters) {
    const equals = parameter.indexOf('=');
    if (equals < 1) continue;
    const key = parameter.slice(0, equals).trim().toLowerCase();
    const raw = parameter.slice(equals + 1);

    if (key === 'filename*') {
      const match = /^([A-Za-z0-9-]+)'[^']*'(.*)$/.exec(unquote(raw));
      if (match && match[1].toLowerCase() === 'utf-8') {
        try {
          extended = sanitizeFilename(decodeURIComponent(match[2]));
        } catch {
          extended = null; // malformed percent-encoding
        }
      }
    } else if (key === 'filename') {
      plain = sanitizeFilename(unquote(raw));
    }
  }
  return extended ?? plain;
}

/**
 * The file name to save a response under: Content-Disposition when it has one, otherwise the fallback.
 * @param {{ get(name: string): string | null } | null | undefined} headers
 * @param {string} [fallbackFilename]
 * @returns {string}
 */
export function resolveDownloadFilename(headers, fallbackFilename = 'download') {
  const fromHeader = headers && typeof headers.get === 'function' ? parseContentDisposition(headers.get('Content-Disposition')) : null;
  return fromHeader ?? sanitizeFilename(fallbackFilename) ?? 'download';
}

/**
 * Save a Blob as a file: object URL → hidden link → click → remove the link → revoke the URL.
 * The URL is revoked on a short timer (not at once) because some browsers need a moment to start
 * the download, and immediately when anything fails, so it can not leak.
 *
 * @param {Blob} blob
 * @param {object} [options]
 * @param {string} [options.filename] used after sanitizing
 * @param {string} [options.fallbackFilename='download'] used when `filename` is missing or unusable
 * @param {number} [options.revokeDelayMs=1000]
 * @param {Document} [options.document] injected for tests
 * @param {Pick<typeof URL, 'createObjectURL' | 'revokeObjectURL'>} [options.urlApi] injected for tests
 * @param {(callback: () => void, delay: number) => unknown} [options.setTimeoutFn] injected for tests
 * @returns {{ filename: string }}
 * @throws {AppError} INVALID_REQUEST, DOWNLOAD_UNSUPPORTED or DOWNLOAD_FAILED
 */
export function downloadBlob(blob, options = {}) {
  const {
    filename,
    fallbackFilename = 'download',
    revokeDelayMs = DEFAULT_REVOKE_DELAY_MS,
    document: doc = globalThis.document,
    urlApi = globalThis.URL,
    setTimeoutFn = globalThis.setTimeout,
  } = options;

  if (typeof Blob === 'undefined' || !(blob instanceof Blob)) {
    throw new AppError('Berkas yang akan diunduh tidak valid.', { code: ERROR_CODES.INVALID_REQUEST });
  }
  if (!doc?.createElement || !doc.body || typeof urlApi?.createObjectURL !== 'function' || typeof urlApi?.revokeObjectURL !== 'function') {
    throw new AppError('Peramban ini tidak mendukung pengunduhan berkas.', { code: ERROR_CODES.DOWNLOAD_UNSUPPORTED });
  }

  const name = sanitizeFilename(filename) ?? sanitizeFilename(fallbackFilename) ?? 'download';
  let url = null;
  let anchor = null;
  const revoke = () => {
    if (url === null) return;
    const current = url;
    url = null;
    try {
      urlApi.revokeObjectURL(current);
    } catch {
      // nothing useful can be done if the browser refuses to revoke
    }
  };

  try {
    url = urlApi.createObjectURL(blob);
    anchor = doc.createElement('a');
    anchor.href = url;
    anchor.download = name;
    anchor.rel = 'noopener';
    anchor.style.display = 'none';
    doc.body.appendChild(anchor); // Firefox needs the link to be in the document
    anchor.click();
  } catch (cause) {
    revoke();
    anchor?.remove?.();
    throw new AppError('Berkas tidak dapat diunduh. Coba lagi.', { code: ERROR_CODES.DOWNLOAD_FAILED, cause });
  }

  anchor.remove();
  setTimeoutFn(revoke, revokeDelayMs);
  return { filename: name };
}

/**
 * Save the Blob of an httpClient result (`parseAs: 'blob'`) under the name the server suggested.
 * @param {{ data: unknown, headers: { get(name: string): string | null } }} result
 * @param {string} [fallbackFilename]
 * @param {Parameters<typeof downloadBlob>[1]} [options]
 * @returns {{ filename: string }}
 */
export function downloadFromResult(result, fallbackFilename = 'download', options = {}) {
  return downloadBlob(result?.data, { ...options, filename: resolveDownloadFilename(result?.headers, fallbackFilename) });
}
