/**
 * Removes what a photo says besides the picture: where and when it was taken, the camera, the
 * author, comments and hidden previews (EXIF, XMP, text). Pure functions, no database.
 *
 * - Only the parts listed here are copied, so a kind of metadata nobody thought of is dropped too.
 * - The pixels are not decoded or compressed again.
 * - The orientation is kept, as an EXIF block with nothing else in it: phones save a photo as the
 *   sensor saw it, and without that number it would lie on its side.
 */
import { crc32 } from 'node:zlib';

const EXIF_HEADER = Buffer.from('Exif\0\0', 'latin1');
const PNG_KEEP = new Set(
  ['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'cHRM', 'gAMA', 'iCCP', 'sBIT', 'sRGB', 'cICP', 'mDCV', 'cLLI', 'bKGD', 'hIST', 'sPLT', 'pHYs', 'acTL', 'fcTL', 'fdAT'],
);
const WEBP_KEEP = new Set(['VP8 ', 'VP8L', 'VP8X', 'ALPH', 'ANIM', 'ANMF', 'ICCP']);
const WEBP_HAS_EXIF = 0x08;
const WEBP_HAS_XMP = 0x04;

const text = (data, start, end) => data.subarray(start, end).toString('latin1');

/** The EXIF block with only the orientation, or null when the picture is upright already (or the block is unreadable). */
function orientationOnly(block) {
  const tiff = block.subarray(0, 6).equals(EXIF_HEADER) ? block.subarray(6) : block;
  const byteOrder = text(tiff, 0, 2);
  if (tiff.length < 10 || (byteOrder !== 'II' && byteOrder !== 'MM')) return null;
  const u16 = (at) => (byteOrder === 'II' ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at));
  const directory = byteOrder === 'II' ? tiff.readUInt32LE(4) : tiff.readUInt32BE(4);
  if (directory + 2 > tiff.length) return null;
  for (let i = 0; i < u16(directory); i += 1) {
    const entry = directory + 2 + i * 12;
    if (entry + 12 > tiff.length) return null;
    if (u16(entry) !== 0x0112) continue;
    const orientation = u16(entry + 8);
    if (orientation < 2 || orientation > 8) return null;
    // "MM", 42, the directory starts at byte 8; one entry: tag 0x0112, a SHORT, one value; no next directory.
    return Buffer.from([0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0]);
  }
  return null;
}

function cleanJpeg(data) {
  const parts = [data.subarray(0, 2)];
  let at = 2;
  while (at < data.length) {
    if (data[at] !== 0xff) return null;
    while (data[at + 1] === 0xff) at += 1; // fill bytes before a marker
    const marker = data[at + 1];
    if (marker === 0xd9) {
      parts.push(data.subarray(at, at + 2));
      return Buffer.concat(parts); // what follows is not this picture: a second one, or the video of a "live" photo
    }
    if (at + 4 > data.length) return null;
    const length = data.readUInt16BE(at + 2);
    let end = at + 2 + length;
    if (length < 2 || end > data.length) return null;
    const content = data.subarray(at + 4, end);

    if (marker === 0xe1 && content.subarray(0, 6).equals(EXIF_HEADER)) {
      const kept = orientationOnly(content);
      if (kept) parts.push(Buffer.from([0xff, 0xe1, 0, 2 + EXIF_HEADER.length + kept.length]), EXIF_HEADER, kept);
    } else if (marker === 0xda) {
      // The picture data runs to the next real marker: 0xff00 is a plain 0xff in it, 0xffd0 to 0xffd7 belong to it.
      while (end < data.length && !(data[end] === 0xff && data[end + 1] !== 0 && !(data[end + 1] >= 0xd0 && data[end + 1] <= 0xd7))) end += 1;
      parts.push(data.subarray(at, end));
    } else {
      const isMetadata = marker === 0xfe || (marker >= 0xe0 && marker <= 0xef);
      // Needed to show the colours right: JFIF, a colour profile and Adobe's colour transform.
      const isColour =
        (marker === 0xe0 && text(content, 0, 5) === 'JFIF\0') ||
        (marker === 0xe2 && text(content, 0, 12) === 'ICC_PROFILE\0') ||
        (marker === 0xee && text(content, 0, 5) === 'Adobe');
      if (!isMetadata || isColour) parts.push(data.subarray(at, end));
    }
    at = end;
  }
  return null;
}

function cleanPng(data) {
  const parts = [data.subarray(0, 8)];
  let at = 8;
  while (at + 12 <= data.length) {
    const type = text(data, at + 4, at + 8);
    const end = at + 12 + data.readUInt32BE(at);
    if (end > data.length) return null;
    if (PNG_KEEP.has(type)) parts.push(data.subarray(at, end));
    else if (type === 'eXIf') {
      const kept = orientationOnly(data.subarray(at + 8, end - 4));
      if (kept) {
        const typeAndData = Buffer.concat([Buffer.from('eXIf', 'latin1'), kept]);
        const [length, checksum] = [Buffer.alloc(4), Buffer.alloc(4)];
        length.writeUInt32BE(kept.length);
        checksum.writeUInt32BE(crc32(typeAndData));
        parts.push(length, typeAndData, checksum);
      }
    }
    if (type === 'IEND') return Buffer.concat(parts);
    at = end;
  }
  return null;
}

function cleanWebp(data) {
  const fileEnd = Math.min(8 + data.readUInt32LE(4), data.length);
  const parts = [Buffer.from(data.subarray(0, 12))];
  let flags = null; // the byte of the VP8X part that says which other parts exist
  let hasPicture = false;
  let at = 12;
  while (at + 8 <= fileEnd) {
    const type = text(data, at, at + 4);
    const size = data.readUInt32LE(at + 4);
    const end = at + 8 + size;
    if (end > fileEnd) return null;
    const content = data.subarray(at + 8, end);
    const kept = WEBP_KEEP.has(type) ? Buffer.from(content) : type === 'EXIF' ? orientationOnly(content) : null;
    if (type === 'VP8X' && size > 0) {
      flags = kept;
      flags[0] &= ~(WEBP_HAS_EXIF | WEBP_HAS_XMP);
    }
    if (type === 'EXIF' && kept && flags) flags[0] |= WEBP_HAS_EXIF;
    if (['VP8 ', 'VP8L', 'ANMF'].includes(type)) hasPicture = true;
    if (kept) {
      const head = Buffer.from(data.subarray(at, at + 8));
      head.writeUInt32LE(kept.length, 4);
      parts.push(head, kept, Buffer.alloc(kept.length % 2)); // parts start at an even byte
    }
    at = end + (size % 2);
  }
  if (!hasPicture) return null;
  const cleaned = Buffer.concat(parts);
  cleaned.writeUInt32LE(cleaned.length - 8, 4);
  return cleaned;
}

const CLEANERS = { 'image/jpeg': cleanJpeg, 'image/png': cleanPng, 'image/webp': cleanWebp };

/**
 * The same picture without its metadata, or null when the file is broken or cut off.
 * @param {Buffer} data a whole file whose first bytes match `type` (see detectType)
 * @param {'image/jpeg' | 'image/png' | 'image/webp'} type
 */
export const withoutMetadata = (data, type) => CLEANERS[type](data);
