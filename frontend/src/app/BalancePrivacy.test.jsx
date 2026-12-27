// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { BalanceToggle, MoneyText } from '../components/index.js';
import { usePreferencesStore } from '../stores/usePreferencesStore.js';
import { BalancePrivacy } from './BalancePrivacy.jsx';

afterEach(() => usePreferencesStore.getState().setPreferences({ maskBalances: false }));

const Balances = () => (
  <>
    <BalanceToggle />
    <p data-testid="balance"><MoneyText value="4992500.00" tone="auto" signed /></p>
    <p data-testid="missing"><MoneyText value={null} /></p>
    <p data-testid="price"><MoneyText value="5500.00" symbol={false} isPrice /></p>
  </>
);

describe('hiding balances', () => {
  it('the eye hides every balance and its direction, also for a screen reader; prices and missing figures stay, and the choice is kept', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<BalancePrivacy><Balances /></BalancePrivacy>);
    expect(screen.getByTestId('balance')).toHaveTextContent('+Rp4.992.500,00');
    await user.click(screen.getByRole('button', { name: 'Sembunyikan saldo' }));
    expect(screen.getByTestId('balance').textContent).toBe('Rp••••••Disembunyikan');
    expect(screen.getByTestId('missing')).toHaveTextContent('Belum tersedia');
    expect(screen.getByTestId('price')).toHaveTextContent('5.500,00');
    unmount();
    render(<BalancePrivacy><Balances /></BalancePrivacy>);
    expect(screen.getByTestId('balance')).not.toHaveTextContent('4.992');
    await user.click(screen.getByRole('button', { name: 'Tampilkan saldo' }));
    expect(screen.getByTestId('balance')).toHaveTextContent('+Rp4.992.500,00');
  });

  it('outside those pages nothing is hidden and there is no button', () => {
    usePreferencesStore.getState().setPreferences({ maskBalances: true });
    render(<Balances />);
    expect(screen.getByTestId('balance')).toHaveTextContent('Rp4.992.500,00');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
