import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { palettes } from '../src/theme/colors.js';
import { resolveScheme, stylesFor } from '../src/theme/scheme.js';
import { TEXT_SCALES, textStyle } from '../src/theme/typography.js';

const WEB_CSS = new URL('../../../frontend/src/styles/index.css', import.meta.url);

/** Warna web per tema: token gelap menimpa token terang, seperti di CSS-nya. */
function webTokens() {
  const css = readFileSync(WEB_CSS, 'utf8');
  const split = css.indexOf('color-scheme: dark');
  const read = (part) =>
    Object.fromEntries(
      [...part.matchAll(/--color-([a-z0-9-]+):\s*(#[0-9a-f]{6});/gi)].map(([, name, hex]) => [name, hex.toUpperCase()]),
    );
  const light = read(css.slice(0, split));
  return { light, dark: { ...light, ...read(css.slice(split)) } };
}

/** `ink2` → `ink-2`, `surfaceLime` → `surface-lime`; hanya dua nama yang berbeda dari web. */
const RENAMED = { actionPressed: 'action-hover' };
const webName = (name) => RENAMED[name] ?? name.replace(/([A-Z]|\d)/g, (part) => `-${part.toLowerCase()}`);

/** Web belum punya nilai gelap untuk panel Komunitas; di HP dibuat sendiri supaya teksnya tetap terbaca. */
const OWN_VALUES = { dark: ['surfaceBlush'] };

test('colours equal the web tokens in both themes', { skip: !existsSync(WEB_CSS) && 'frontend/ is not here' }, () => {
  const web = webTokens();
  for (const scheme of ['light', 'dark']) {
    for (const [name, value] of Object.entries(palettes[scheme])) {
      if (OWN_VALUES[scheme]?.includes(name)) continue;
      assert.equal(value.toUpperCase(), web[scheme][webName(name)], `${scheme} ${name}`);
    }
  }
});

function luminance(hex) {
  const [r, g, b] = [1, 3, 5]
    .map((start) => parseInt(hex.slice(start, start + 2), 16) / 255)
    .map((value) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

const SURFACES = ['surfaceLime', 'surfaceSky', 'surfaceButter', 'surfacePeach', 'surfaceLavender', 'surfaceBlush'];
/** Teks di atas latarnya: minimal 4,5:1 (WCAG AA). */
const TEXT_PAIRS = [
  ...['ink', 'ink2', 'ink3'].flatMap((ink) => [[ink, 'bg'], [ink, 'panel']]),
  ...SURFACES.flatMap((surface) => [['ink', surface], ['ink2', surface]]),
  ...['gain', 'loss', 'primaryInk'].map((ink) => [ink, 'panel']),
  ['primaryInk', 'primarySoft'],
  ['gain', 'gainSoft'],
  ['loss', 'lossSoft'],
  ['warning', 'warningSoft'],
  ['proposal', 'proposalSoft'],
  ['orangeInk', 'orangeSoft'],
  ['onBright', 'action'],
  ['onBright', 'sim'],
  ...['onDeep', 'navInk', 'sim'].flatMap((ink) => [[ink, 'tealDeep'], [ink, 'navActive']]),
];
/** Garis isian dan penanda pilihan di atas latarnya: minimal 3:1. */
const SHAPE_PAIRS = [['ink3', 'panel'], ['primary', 'panel'], ['primary', 'bg']];

for (const scheme of ['light', 'dark']) {
  test(`contrast is high enough in the ${scheme} theme`, () => {
    const colors = palettes[scheme];
    const low = [...TEXT_PAIRS.map((pair) => [...pair, 4.5]), ...SHAPE_PAIRS.map((pair) => [...pair, 3])]
      .map(([ink, ground, minimum]) => ({
        pair: `${ink}/${ground}`,
        ratio: contrast(colors[ink], colors[ground]),
        minimum,
      }))
      .filter(({ ratio, minimum }) => ratio < minimum)
      .map(({ pair, ratio }) => `${pair} ${ratio.toFixed(2)}`);
    assert.deepEqual(low, []);
  });
}

test('both themes define the same colours', () => {
  assert.deepEqual(Object.keys(palettes.dark).sort(), Object.keys(palettes.light).sort());
});

test('theme choice: fixed, or following the device', () => {
  assert.equal(resolveScheme('LIGHT', 'dark'), 'light');
  assert.equal(resolveScheme('DARK', 'light'), 'dark');
  assert.equal(resolveScheme('SYSTEM', 'dark'), 'dark');
  assert.equal(resolveScheme('SYSTEM', 'light'), 'light');
  assert.equal(resolveScheme('SYSTEM', null), 'light');
});

test('styles are made once per palette', () => {
  let made = 0;
  const makeStyles = (colors) => {
    made += 1;
    return { box: { backgroundColor: colors.panel } };
  };
  assert.equal(stylesFor(makeStyles, palettes.light), stylesFor(makeStyles, palettes.light));
  assert.equal(stylesFor(makeStyles, palettes.dark).box.backgroundColor, palettes.dark.panel);
  assert.equal(made, 2);
});

test('text size scales the font and the line together, inside the range the server accepts', () => {
  assert.deepEqual([textStyle('body').fontSize, textStyle('body').lineHeight], [15, 22]);
  assert.deepEqual([textStyle('body', 1.5).fontSize, textStyle('body', 1.5).lineHeight], [22.5, 33]);
  assert.ok(TEXT_SCALES.includes(1) && Math.min(...TEXT_SCALES) >= 0.85 && Math.max(...TEXT_SCALES) <= 1.5);
});
