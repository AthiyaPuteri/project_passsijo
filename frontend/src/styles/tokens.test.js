import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Reads the real design tokens from index.css so that a palette change cannot silently break contrast.
const css = readFileSync('src/styles/index.css', 'utf8');
const colour = (name) => {
  const match = new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css);
  if (!match) throw new Error(`token --color-${name} not found`);
  return match[1];
};

function luminance(hex) {
  const channel = (offset) => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function contrast(a, b) {
  const [light, dark] = [luminance(colour(a)), luminance(colour(b))].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

describe('design tokens come from FigCraft', () => {
  it.each([
    ['action', '#71dbd3'],
    ['primary', '#0b7a70'],
    ['ink', '#18222e'],
    ['bg', '#f3f5f7'],
    ['panel', '#ffffff'],
    ['sim', '#d6ec6a'],
    ['gain', '#1e7b4a'],
    ['loss', '#b42318'],
  ])('--color-%s is %s', (name, hex) => {
    expect(colour(name).toLowerCase()).toBe(hex);
  });

  it('does not use the teal #006885 that the FE guide proposed (decision A)', () => {
    expect(css.toLowerCase()).not.toContain('#006885');
  });

  it('uses Verdana', () => {
    expect(css).toMatch(/--font-sans:\s*Verdana, Geneva, sans-serif/);
  });
});

describe('text contrast is at least 4.5:1 (WCAG 1.4.3)', () => {
  it.each([
    ['ink', 'panel'],
    ['ink', 'bg'],
    ['ink-2', 'panel'],
    ['ink-2', 'bg'],
    ['ink-3', 'panel'],
    ['ink-3', 'bg'],
    ['ink', 'action'],
    ['ink', 'action-hover'],
    ['ink-2', 'action-disabled'],
    ['ink', 'sim'],
    ['gain', 'panel'],
    ['gain', 'gain-soft'],
    ['loss', 'panel'],
    ['loss', 'loss-soft'],
    ['warning', 'warning-soft'],
    ['warning', 'panel'], // "Data lama" in the Pantauan strip and the market table (Batch 10d)
    ['primary-ink', 'primary-soft'],
    ['proposal', 'proposal-soft'],
    ['ink-2', 'disabled'],
    ['ink-3', 'disabled'],
    ['panel', 'teal-deep'],
    ['panel', 'nav-active'], // hovered Staff primary button
    ['panel', 'danger'], // Staff destructive button (UX-1B.1)
    ['panel', 'danger-hover'],
    ['danger', 'orange-soft'], // the Staff error ribbon on the sign-in pages (UX-1B.2)
    ['danger', 'panel'],
    ['warning', 'warning-soft'], // the key chip of the Staff code screen
    // Beranda (Batch 9a): text on the hero surface; other pairs used on cards
    ['ink', 'surface-lime'],
    ['ink-2', 'surface-lime'],
    ['ink', 'surface-sky'],
    ['ink-2', 'surface-sky'],
    ['ink', 'surface-peach'], // the order list hero (Batch 11a)
    ['ink-2', 'surface-peach'],
    ['orange-ink', 'panel'], // "Beli" in the order list
    ['primary-ink', 'panel'], // "Jual" in the order list
    ['orange-ink', 'primary-soft'], // a hovered row
    ['primary-ink', 'primary-soft'],
    ['orange-ink', 'orange-soft'],
    ['ink', 'pillar-invest'],
    ['ink', 'pillar-learn'],
    ['ink', 'pillar-connect'],
    ['gain', 'gain-soft'],
    ['primary-ink', 'panel'],
  ])('%s on %s', (foreground, background) => {
    expect(contrast(foreground, background)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('component boundaries and focus indicators are at least 3:1 (WCAG 1.4.11)', () => {
  it.each([
    ['ink-3', 'panel'], // input border on a card
    ['ink-3', 'bg'], // input border on the page, read-only border
    ['loss', 'panel'], // invalid border
    ['primary', 'panel'], // focus ring / focus border
    ['primary', 'bg'],
  ])('%s against %s', (foreground, background) => {
    expect(contrast(foreground, background)).toBeGreaterThanOrEqual(3);
  });

  it('documents the one pair that must NOT be used: ink-3 text on the simulation lime', () => {
    expect(contrast('ink-3', 'sim')).toBeLessThan(4.5);
  });
});
