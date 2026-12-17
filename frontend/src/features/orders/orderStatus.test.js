import { describe, expect, it } from 'vitest';
import { ORDER_STATUSES, describeOrderStatus, isTerminalOrderStatus } from './orderStatus.js';

describe('describeOrderStatus', () => {
  it('has a word and a tone for every status of the contract, and the list is the contract\'s (QUEUED to UNKNOWN)', () => {
    expect(ORDER_STATUSES).toEqual(['QUEUED', 'PENDING_ACK', 'WORKING', 'PARTIALLY_FILLED', 'FILLED', 'CANCELED', 'REJECTED', 'EXPIRED', 'UNKNOWN']);
    for (const status of ORDER_STATUSES) {
      const view = describeOrderStatus(status);
      expect(view.known, status).toBe(true);
      expect(view.label.length, status).toBeGreaterThan(2);
      expect(['aktif', 'naik', 'menunggu', 'netral', 'turun']).toContain(view.tone);
    }
  });

  it.each([
    ['QUEUED', 'Dalam antrean'], ['PENDING_ACK', 'Menunggu konfirmasi'], ['WORKING', 'Menunggu'], ['PARTIALLY_FILLED', 'Terisi sebagian'], ['FILLED', 'Terisi'],
    ['CANCELED', 'Dibatalkan'], ['REJECTED', 'Ditolak'], ['EXPIRED', 'Kedaluwarsa'], ['UNKNOWN', 'Hasil belum pasti'],
  ])('%s is "%s"', (status, label) => expect(describeOrderStatus(status).label).toBe(label));

  it('REVIEW NOTE 11a: CANCELED is "Dibatalkan", always: the status alone does not say whether anything was filled, so the word is never "Dibatalkan sebagian"', () => {
    expect(describeOrderStatus('CANCELED').label).toBe('Dibatalkan');
    expect(describeOrderStatus('CANCELED', { filledQuantity: 200 }).label).toBe('Dibatalkan'); // an old caller that still passes the quantity gets the same neutral word
    expect(describeOrderStatus('FILLED', { filledQuantity: 200 }).label).toBe('Terisi');
    expect(describeOrderStatus('PARTIALLY_FILLED').label).toBe('Terisi sebagian');
  });

  it('PARTIALLY_FILLED, CANCELED and the rest are all different words (no two statuses are merged)', () => {
    const labels = ORDER_STATUSES.map((status) => describeOrderStatus(status).label);
    expect(new Set(labels).size).toBe(ORDER_STATUSES.length);
  });

  it('which statuses may still be open: the four live ones, not UNKNOWN (not known) and not a finished one', () => {
    const open = ORDER_STATUSES.filter((status) => describeOrderStatus(status).open);
    expect(open).toEqual(['QUEUED', 'PENDING_ACK', 'WORKING', 'PARTIALLY_FILLED']);
  });

  it('UNKNOWN is said to be unsure, and is neither a success nor a failure tone', () => {
    const view = describeOrderStatus('UNKNOWN');
    expect(view.unsure).toBe(true);
    expect(view.tone).toBe('menunggu');
    expect(describeOrderStatus('FILLED').unsure).toBe(false);
  });

  it.each(['SETTLED', 'filled', '', 'toString', '__proto__', 'constructor', null, undefined, 7, {}, []])('the unknown status %j is "Status belum dikenal": neutral, not open, never a success or a failure, and it does not throw', (status) => {
    const view = describeOrderStatus(status);
    expect(view).toEqual({ label: 'Status belum dikenal', tone: 'netral', known: false, open: false, unsure: true, terminal: false });
  });
});

describe('which statuses are finished (Batch 11c)', () => {
  it('FILLED, CANCELED, REJECTED and EXPIRED are finished (the backend\'s FINAL_ORDER_STATES); nothing else is', () => {
    expect(ORDER_STATUSES.filter((status) => isTerminalOrderStatus(status))).toEqual(['FILLED', 'CANCELED', 'REJECTED', 'EXPIRED']);
    expect(ORDER_STATUSES.filter((status) => describeOrderStatus(status).terminal)).toEqual(['FILLED', 'CANCELED', 'REJECTED', 'EXPIRED']);
  });

  it('UNKNOWN is NOT finished: the outcome is not known yet and the order may still resolve', () => {
    expect(isTerminalOrderStatus('UNKNOWN')).toBe(false);
    expect(describeOrderStatus('UNKNOWN').terminal).toBe(false);
  });

  it('the open statuses are not finished, and an open status and a finished status are never both', () => {
    for (const status of ORDER_STATUSES) expect(describeOrderStatus(status).open && describeOrderStatus(status).terminal, status).toBe(false);
    for (const status of ['QUEUED', 'PENDING_ACK', 'WORKING', 'PARTIALLY_FILLED']) expect(isTerminalOrderStatus(status)).toBe(false);
  });

  it.each(['SETTLED', 'filled', 'Filled', ' FILLED', '', '__proto__', 'toString', 'constructor', 'hasOwnProperty', null, undefined, 7, {}, [], ['FILLED']])('a status that is not one of the four (%j) is not finished, so it is never taken for an end', (status) => {
    expect(isTerminalOrderStatus(status)).toBe(false);
  });
});
