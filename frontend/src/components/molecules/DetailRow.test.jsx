// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DetailRow } from './DetailRow.jsx';

describe('DetailRow (shared molecule, Batch 15c)', () => {
  it('draws a term and its value as a dt/dd pair, and nothing else', () => {
    render(<dl><DetailRow label="Run baru">Run 3</DetailRow></dl>);
    expect(screen.getByText('Run baru').tagName).toBe('DT');
    expect(screen.getByText('Run 3').tagName).toBe('DD');
    expect(screen.getByText('Run baru').nextSibling).toBe(screen.getByText('Run 3'));
  });
  it('shows what it is given: a node is kept as it is, and nothing is calculated or formatted', () => {
    render(<dl><DetailRow label="Dimulai"><time dateTime="2026-12-17">17 Des 2026</time></DetailRow></dl>);
    expect(screen.getByText('17 Des 2026').tagName).toBe('TIME');
  });
});
