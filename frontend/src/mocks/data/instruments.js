import { deepFreeze } from './freeze.js';

/**
 * Four fictional instruments (schema Instrument, list form). Names are invented; "DEMO-" is not a ticker.
 *
 * ASUMSI: venueCode "SIMX" is invented (no example in the contract).
 * lotSize 100 and settlementDays 2 follow the guides (100 shares per lot, T+2).
 */
export const instruments = deepFreeze([
  { instrumentId: 1, symbol: 'DEMO-A', name: 'Saham sintetis A', status: 'ACTIVE', assetType: 'EQUITY', currency: 'IDR', venueCode: 'SIMX', lotSize: 100, settlementDays: 2 },
  { instrumentId: 2, symbol: 'DEMO-B', name: 'Saham sintetis B', status: 'ACTIVE', assetType: 'EQUITY', currency: 'IDR', venueCode: 'SIMX', lotSize: 100, settlementDays: 2 },
  { instrumentId: 3, symbol: 'DEMO-C', name: 'Saham sintetis C', status: 'ACTIVE', assetType: 'EQUITY', currency: 'IDR', venueCode: 'SIMX', lotSize: 100, settlementDays: 2 },
  { instrumentId: 4, symbol: 'DEMO-D', name: 'Saham sintetis D', status: 'ACTIVE', assetType: 'EQUITY', currency: 'IDR', venueCode: 'SIMX', lotSize: 100, settlementDays: 2 },
]);

/**
 * ASUMSI: price step per instrument, following the usual tick ladder of the Indonesian market
 * (25 from 5000, 10 from 2000, 5 from 500). The "Kelipatan 25" shown for DEMO-A in the FigCraft
 * prototype agrees. The rule itself (priceStepRules) is NOT DOCUMENTED in the contract.
 */
export const TICK_SIZES = deepFreeze({ 1: '25.00', 2: '5.00', 3: '5.00', 4: '10.00' });

export function findInstrument(instrumentId) {
  return instruments.find((item) => item.instrumentId === instrumentId) ?? null;
}
