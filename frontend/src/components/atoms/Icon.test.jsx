import { existsSync, readFileSync } from 'node:fs';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Icon } from './Icon.jsx';
import { ICON_FILES, iconUrl } from './icons.js';

describe('icon registry', () => {
  it('maps each name to the matching original FigCraft file', () => {
    expect(ICON_FILES).toMatchObject({ search: 'icon-search.svg', info: 'icon-info.svg' }); // Batch 7 added the navigation icons
    expect(iconUrl('search')).toMatch(/\/assets\/icons\/icon-search\.svg$/);
    expect(iconUrl('info')).toMatch(/\/assets\/icons\/icon-info\.svg$/);
  });

  it.each(Object.entries(ICON_FILES))('"%s" points to an existing, unmodified-style FigCraft SVG (%s)', (name, file) => {
    const path = `public/assets/icons/${file}`;
    expect(existsSync(path)).toBe(true);
    const svg = readFileSync(path, 'utf8');
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('viewBox="0 0 24 24"');
    expect(svg).toContain('stroke-width="1.75"');
    expect(svg).toContain('stroke-linejoin="round"');
    expect(name).toBe(file.replace(/^icon-/, '').replace(/\.svg$/, ''));
  });

  it.each(['nope', '', 'constructor', 'toString', '__proto__', null, undefined, 3])(
    'iconUrl returns null for the unknown name %j (inherited object keys are not icons)',
    (name) => {
      expect(iconUrl(name)).toBeNull();
    },
  );
});

describe('Icon', () => {
  it.each(Object.keys(ICON_FILES))('renders the "%s" icon from its own asset URL', (name) => {
    const { container } = render(<Icon name={name} />);
    const icon = container.querySelector(`[data-icon="${name}"]`);
    expect(icon).toBeInTheDocument();
    expect(icon.getAttribute('style')).toContain(`mask-image: url("${iconUrl(name)}")`);
    expect(iconUrl(name)).toContain(`icon-${name}.svg`);
  });

  it('is decorative by default (hidden from assistive technology)', () => {
    const { container } = render(<Icon name="search" />);
    const icon = container.querySelector('[data-icon="search"]');
    expect(icon).toHaveAttribute('aria-hidden', 'true');
    expect(icon).not.toHaveAttribute('role');
  });

  it('exposes an accessible name when a label is given', () => {
    render(<Icon name="info" label="Informasi" />);
    const icon = screen.getByRole('img', { name: 'Informasi' });
    expect(icon).not.toHaveAttribute('aria-hidden');
  });

  it('uses the requested size and defaults to 24px', () => {
    const { container, rerender } = render(<Icon name="search" />);
    expect(container.firstChild).toHaveStyle({ width: '24px', height: '24px' });
    rerender(<Icon name="search" size={16} />);
    expect(container.firstChild).toHaveStyle({ width: '16px', height: '16px' });
  });

  it('follows the surrounding text colour (currentColor), so it is never a fixed colour', () => {
    const { container } = render(<Icon name="search" className="text-loss" />);
    expect(container.firstChild).toHaveClass('bg-current', 'text-loss');
  });

  // jsdom cannot emulate forced-colors; the visual result is checked in a real browser (see the Batch 3 doc).
  it('opts out of forced-colour replacement so the mask stays visible in high contrast mode', () => {
    const { container } = render(<Icon name="search" />);
    expect(container.firstChild).toHaveClass('forced-color-adjust-none');
  });

  it.each(['does-not-exist', '', 'constructor', null, undefined])(
    'renders nothing and reports the unknown icon %j',
    (name) => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      const { container } = render(<Icon name={name} />);
      expect(container).toBeEmptyDOMElement();
      expect(error).toHaveBeenCalledWith(expect.stringContaining('Icon: unknown icon'));
    },
  );
});
