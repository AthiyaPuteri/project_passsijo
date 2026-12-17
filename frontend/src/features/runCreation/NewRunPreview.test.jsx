// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NEW_RUN_PREVIEW_VARIANTS, newRunPreviewOf } from './newRunFixture.js';
import NewRunPreview from './NewRunPreview.jsx';

/** The development preview (Batch 15c): illustrative states, no timer, nothing sent, buttons only close it or move it to RECOVERING. jsdom evidence; the layout and focus are measured in Chromium (see the batch document). */
afterEach(() => { document.body.style.overflow = ''; });
const source = readFileSync(join(import.meta.dirname, 'NewRunPreview.jsx'), 'utf8');

describe('NewRunPreview', () => {
  it('knows every variant of the fixture and nothing else: an unknown variant draws nothing', () => {
    expect(newRunPreviewOf('nope')).toBeNull();
    const { container } = render(<NewRunPreview variant="nope" onClose={() => {}} />);
    expect(container).toBeEmptyDOMElement();
    for (const variant of NEW_RUN_PREVIEW_VARIANTS) expect(newRunPreviewOf(variant), variant).not.toBeNull();
  });

  it.each(NEW_RUN_PREVIEW_VARIANTS)('%s draws a heading and a way out', (variant) => {
    const { unmount } = render(<NewRunPreview variant={variant} onClose={() => {}} />);
    expect(screen.getAllByRole('heading', { level: 2 }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button').length).toBeGreaterThan(0);
    unmount();
  });

  it('the confirmation variants are the dialog (modal); the others are the result panel in a plain scrim, not a dialog', () => {
    const dialog = render(<NewRunPreview variant="confirm" onClose={() => {}} />);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    dialog.unmount();
    render(<NewRunPreview variant="created" onClose={() => {}} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('"Periksa status" only moves the preview to RECOVERING: nothing is sent, nothing is stored, and the focus stays on the same button', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const onClose = vi.fn();
    render(<NewRunPreview variant="uncertain" onClose={onClose} />);
    const check = screen.getByRole('button', { name: 'Periksa status' });
    check.focus();
    fireEvent.click(check);
    expect(screen.getByRole('heading', { level: 2, name: 'Memeriksa status run baru…' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Memeriksa…' })).toBe(check);
    expect(check).toHaveFocus();
    expect(onClose).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });

  it('every other button only closes the preview (confirm included: no run is created)', () => {
    for (const [variant, name] of [['confirm', 'Mulai run baru'], ['confirm', 'Batal'], ['created', 'Kembali'], ['rejected-blocked', 'Lihat order terbuka'], ['rejected-unavailable', 'Coba lagi'], ['unavailable', 'Buka Portofolio']]) {
      const onClose = vi.fn();
      const { unmount } = render(<NewRunPreview variant={variant} onClose={onClose} />);
      fireEvent.click(screen.getByRole('button', { name }));
      expect(onClose, `${variant} ${name}`).toHaveBeenCalledTimes(1);
      unmount();
    }
  });

  it('has no timer, no request, no storage, no router and no controller: the repository rule that timers live in the poller and the HTTP client only is kept', () => {
    expect(source).not.toMatch(/\bset(?:Timeout|Interval)\b|useEffect|fetch\s*\(|localStorage|sessionStorage|react-router|newRunController|runCreation(Recovery)?Api|services\//);
  });

  it('the illustrative fixture says it is not data and holds exactly one money figure: a starting cash the "server" gave, in the created variant only', () => {
    const text = readFileSync(join(import.meta.dirname, 'newRunFixture.js'), 'utf8');
    expect(text).toMatch(/ILLUSTRATIVE/);
    expect([...new Set(text.match(/\d{6,}\.\d{2}/g))]).toEqual(['1234567.00']);
    expect(text).not.toMatch(/reservedCash|estimatedFees|releasedCash|10000000|Rp\s?\d/);
  });
});
