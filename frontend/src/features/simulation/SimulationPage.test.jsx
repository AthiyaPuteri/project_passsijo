import { render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { usePreferencesStore } from '../../stores/usePreferencesStore.js';
import { SimulationPage } from './SimulationPage.jsx';

describe('Simulasi dan akun asli', () => {
  beforeEach(() => usePreferencesStore.setState({ language: 'id' }));
  afterEach(() => usePreferencesStore.setState({ language: 'id' }));

  it('compares the two side by side: every row has an answer for both, and one screen holds seven facts at most', () => {
    render(<SimulationPage />);
    const table = screen.getByRole('table', { name: 'Perbedaan simulasi dan akun asli' });
    expect(within(table).getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(['Simulasi Sedang dipakai', 'Akun asli Segera hadir']);
    const rows = within(table).getAllByRole('row').slice(1);
    for (const row of rows) expect(within(row).getAllByRole('cell').every((cell) => cell.textContent !== ''), row.textContent).toBe(true);
    expect(within(rows[0]).getAllByRole('cell').map((cell) => cell.textContent)).toEqual(['Uang virtual', 'Uang Anda di rekening dana nasabah (RDN)']);
    const same = screen.getByRole('region', { name: 'Yang sama' });
    expect(within(same).getAllByRole('term').map((term) => term.textContent)).toEqual(['1 lot', 'Harga limit']);
    expect(rows.length + within(same).getAllByRole('term').length).toBeLessThanOrEqual(7);
  });

  it('never offers a real account: the only way on is the simulated market, and it warns against typing real credentials', () => {
    render(<SimulationPage />);
    expect(screen.queryAllByRole('button')).toEqual([]);
    expect(screen.queryAllByRole('textbox')).toEqual([]);
    expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/app/market']);
    expect(screen.getByText(/Jangan masukkan PIN atau sandi/)).toBeInTheDocument();
  });

  it('reads the same in English', () => {
    usePreferencesStore.setState({ language: 'en' });
    render(<SimulationPage />);
    expect(screen.getByRole('table', { name: 'Differences between the simulation and a real account' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Market' })).toBeInTheDocument();
  });
});
