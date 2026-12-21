import { readFileSync } from 'node:fs';
import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { resetAuthStoreForTests } from '../../stores/useAuthStore.js';
import { renderApp } from '../../test/routerHelpers.jsx';
import { STAFF_ALL } from '../../test/staffFixtures.js';

afterEach(() => resetAuthStoreForTests());

// Colour contrast of the staff sidebar (WCAG 2.2: text 4.5:1, icons and other meaningful graphics 3:1).
// The colours are read from the real tokens, so a palette change that breaks contrast fails here.
const css = readFileSync('src/styles/index.css', 'utf8');
const token = (name) => {
  const match = new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css);
  if (!match) throw new Error(`token --color-${name} not found`);
  return match[1];
};
const luminance = (hex) => {
  const channel = (offset) => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
};
const contrast = (a, b) => {
  const [light, dark] = [luminance(token(a)), luminance(token(b))].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
};

describe('staff sidebar contrast (tokens)', () => {
  it.each([
    ['text and icons: nav-ink on the sidebar (teal-deep)', 'nav-ink', 'teal-deep', 4.5],
    ['text and icons: nav-ink on a hovered item (nav-active)', 'nav-ink', 'nav-active', 4.5],
    ['text and icons: white on the active item (nav-active)', 'panel', 'nav-active', 4.5],
    ['text: white on the sidebar (Menu button label)', 'panel', 'teal-deep', 4.5],
    ['the "Menu" button border: nav-ink on the sidebar', 'nav-ink', 'teal-deep', 3],
    ['the focus ring on the sidebar: white on teal-deep', 'panel', 'teal-deep', 3],
    ['the focus ring on the active item: white on nav-active', 'panel', 'nav-active', 3],
    ['the logo: white on the sidebar', 'panel', 'teal-deep', 3],
    ['the simulation chip text: ink on sim', 'ink', 'sim', 4.5],
  ])('%s is at least %s:1', (_label, foreground, background, minimum) => {
    expect(contrast(foreground, background)).toBeGreaterThanOrEqual(minimum);
  });

  it('documents why the normal focus ring is not used on the dark sidebar (it would fail 3:1)', () => {
    expect(contrast('primary', 'teal-deep')).toBeLessThan(3);
  });

  it('the light focus ring utility draws a 3px ring in the panel (white) colour', () => {
    expect(css).toMatch(/@utility focus-ring-light\s*\{[^}]*box-shadow:\s*0 0 0 3px var\(--color-panel\)/s);
  });
});

describe('staff sidebar controls use the light focus ring', () => {
  it('every link and enabled button inside the sidebar uses focus-ring-light, never the dark-on-dark ring', () => {
    renderApp('/staff', { user: STAFF_ALL });
    const sidebar = screen.getByRole('complementary');
    const controls = [...sidebar.querySelectorAll('a, button')].filter((element) => !element.disabled);
    expect(controls.length).toBeGreaterThan(10);
    for (const control of controls) {
      expect(control, control.textContent || control.getAttribute('aria-label')).toHaveClass('focus-ring-light');
      expect(control).not.toHaveClass('focus-ring');
    }
  });
});
