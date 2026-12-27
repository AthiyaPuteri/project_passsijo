// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { MoneyPrivacyContext } from '../moneyPrivacy.js';
import { EquityHead } from './EquityHead.jsx';

const show = (over, hidden = false) => render(
  <MoneyPrivacyContext value={{ hidden, toggle: () => {} }}>
    <EquityHead id="t" equity={{ totalEquity: '9500000.00', netProfitLoss: '-500000.00', asOf: '2026-12-10T07:06:00Z', ...over }} />
  </MoneyPrivacyContext>,
).container;

it('says in words and with a sign whether the run made a profit or a loss; zero is neither', () => {
  expect(show()).toHaveTextContent('Rugi−Rp500.000,00');
  expect(show({ netProfitLoss: '500000.00' })).toHaveTextContent('Laba+Rp500.000,00');
  expect(show({ netProfitLoss: '0.00' })).toHaveTextContent('Laba/rugiRp0,00');
  expect(show({ netProfitLoss: null, totalEquity: null })).not.toHaveTextContent(/Laba|Rugi|Rp/);
});

it('while balances are hidden it does not tell a loss from a profit, in words, sign or arrow', () => {
  const loss = show({}, true);
  expect(loss).not.toHaveTextContent(/Rugi|−|\.000/);
  expect(loss.querySelector('polygon')).toBeNull();
  expect(loss.innerHTML).toBe(show({ netProfitLoss: '500000.00' }, true).innerHTML);
  expect(screen.getAllByRole('button', { name: 'Tampilkan saldo' })).toHaveLength(2);
});
