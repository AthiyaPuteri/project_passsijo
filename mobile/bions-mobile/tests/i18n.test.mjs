import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { texts as en } from '../src/i18n/en/app.js';
import { texts as id } from '../src/i18n/id/app.js';
import { getLanguage, setLanguage } from '../src/i18n/language.js';
import { sentences } from '../src/i18n/sentences.js';
import { texts } from '../src/i18n/texts.js';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const sources = ['App.js', ...readdirSync(`${ROOT}src`, { recursive: true }).map((file) => `src/${file}`)]
  .map((file) => file.replaceAll('\\', '/'))
  .filter((file) => file.endsWith('.js') && !/^src\/i18n\/(id|en)\//.test(file))
  .map((file) => ({ file, code: readFileSync(ROOT + file, 'utf8') }));

afterEach(() => setLanguage('id'));

/** Bentuk teks: jenis tiap kunci, jumlah parameter fungsi, sampai ke objek di dalamnya. */
function shapeOf(value) {
  if (typeof value === 'function') return `function(${value.length})`;
  if (Array.isArray(value)) return value.map(shapeOf);
  if (value === null || typeof value !== 'object') return typeof value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, shapeOf(value[key])]));
}

test('Indonesian and English have the same keys, down to nested ones and function arguments', () => {
  assert.deepEqual(shapeOf(en), shapeOf(id));
});

test('no text is empty', () => {
  const walk = (value, path) => {
    if (typeof value === 'string') assert.notEqual(value.trim(), '', path);
    else if (value && typeof value === 'object') for (const key of Object.keys(value)) walk(value[key], `${path}.${key}`);
  };
  walk(id, 'id');
  walk(en, 'en');
});

// Teks satu kalimat yang tetap bertitik: satu dari beberapa kalimat yang tampil bersama.
const RUNNING_TEXT = ['simulationPointPrice', 'simulationPointOrder', 'orderTypeBody', 'orderTypeDetail', 'orderTypeOnly'];

test('a text of one sentence ends without a full stop, as on the web', () => {
  const wrong = [];
  const walk = (a, b, path) => {
    for (const key of Object.keys(a)) {
      const said = [a[key], b[key]];
      if (a[key] && typeof a[key] === 'object') walk(a[key], b[key], `${path}${key}.`);
      else if (
        said.every((text) => typeof text === 'string') &&
        !RUNNING_TEXT.includes(key) &&
        said.some((text) => /[^.]\.$/.test(text)) &&
        !said.some((text) => /[.!?…]["”)]?\s+["“(]?[A-Z{0-9]/.test(text))
      ) {
        wrong.push(path + key);
      }
    }
  };
  walk(id, en, '');
  assert.deepEqual(wrong, []);
});

test('joined texts get the full stops they need between them, and one text alone gets none', () => {
  assert.equal(sentences('Kode salah'), 'Kode salah');
  assert.equal(sentences('Kode salah', null, ''), 'Kode salah');
  assert.equal(sentences('Kode salah', 'Sisa percobaan: 2'), 'Kode salah. Sisa percobaan: 2.');
  assert.equal(sentences('Yakin?', 'Coba lagi. Lalu tunggu.'), 'Yakin? Coba lagi. Lalu tunggu.');
});

test('every text the code uses exists', () => {
  const missing = sources.flatMap(({ file, code }) =>
    [...code.matchAll(/\btexts\.(\w+)/g)].filter(([, key]) => !(key in id)).map(([, key]) => `${file}: ${key}`),
  );
  assert.deepEqual(missing, []);
});

test('texts follow the language at once; an unknown language is ignored', () => {
  assert.equal(texts.tabHome, id.tabHome);
  setLanguage('en');
  assert.equal(texts.tabHome, en.tabHome);
  setLanguage('fr');
  assert.equal(getLanguage(), 'en');
});

/**
 * Teks yang disalin ke konstanta tingkat modul tidak ikut berganti bahasa. Di dalam fungsi (`=>` atau `get`) aman.
 */
test('no module-level constant copies a text', () => {
  const copies = sources.flatMap(({ file, code }) => {
    let isConstant = false;
    return code.split('\n').flatMap((line, index) => {
      if (/^\S/.test(line) && !/^[)\]}]/.test(line)) isConstant = /^(export )?const \w+ = (?!.*(=>|function))/.test(line);
      const at = line.search(/\btexts\.\w/);
      if (!isConstant || at < 0 || /=>|\bget \w|^\s*\*|\/\//.test(line.slice(0, at))) return [];
      return [`${file}:${index + 1}`];
    });
  });
  assert.deepEqual(copies, []);
});

/** Komponen yang memakai teks atau warna harus digambar ulang saat bahasa atau tema berganti. */
test('every component that shows texts or colours listens to the display choice', () => {
  const deaf = sources
    .filter(({ file }) => /^src\/(components|screens|navigation)\//.test(file))
    .flatMap(({ file, code }) =>
      code
        .split(/^(?=(?:export default |export )?function )/m)
        .map((part) => part.split(/^}/m)[0])
        .filter((part) => /^(export default |export )?function [A-Z]/.test(part))
        .filter((part) => /\btexts\.\w|\bcolors\.\w/.test(part) && !/\buse(Theme|Language)\(/.test(part))
        .map((part) => `${file}: ${part.match(/function (\w+)/)[1]}`),
    );
  assert.deepEqual(deaf, []);
});

test('no component writes its own colour', () => {
  const own = sources
    .filter(({ file }) => /^(App\.js|src\/(components|screens|navigation)\/)/.test(file))
    .flatMap(({ file, code }) => [...code.matchAll(/'#[0-9a-fA-F]{3,8}'/g)].map(([hex]) => `${file}: ${hex}`));
  assert.deepEqual(own, []);
});
