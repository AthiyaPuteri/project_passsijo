import { describe, expect, it } from 'vitest';
import { FILTER_STATUSES, orderFilterSearch, parseOrderFilters } from './orderFilters.js';

const parse = (query) => parseOrderFilters(new URLSearchParams(query));

describe('the filters of the order list in the address', () => {
  it('are the statuses of the contract, nothing more', () => {
    expect(FILTER_STATUSES).toEqual(['QUEUED', 'PENDING_ACK', 'WORKING', 'PARTIALLY_FILLED', 'FILLED', 'CANCELED', 'REJECTED', 'EXPIRED', 'UNKNOWN']);
  });

  it('an address without filters is all orders on page 1', () => {
    expect(parse('')).toEqual({ status: null, page: 1, invalidStatus: false });
  });

  it.each(FILTER_STATUSES)('the status %s is read', (status) => expect(parse(`status=${status}`)).toEqual({ status, page: 1, invalidStatus: false }));

  it('a status and a page are read together', () => {
    expect(parse('status=FILLED&page=3')).toEqual({ status: 'FILLED', page: 3, invalidStatus: false });
  });

  it.each(['filled', ' FILLED', 'FILLED ', 'FILLED,WORKING', 'OPEN', 'terbuka', '', '__proto__', 'toString', 'FILLED&status=WORKING', 'DROP TABLE', '<script>'])('the status "%s" is NOT a status: it is ignored, and it is said to be (never taken as a filter)', (raw) => {
    const result = parse(`status=${encodeURIComponent(raw)}`);
    expect(result.status).toBeNull();
    expect(result.invalidStatus).toBe(true);
  });

  it('a repeated status uses the first one (what URLSearchParams.get gives), never both', () => {
    expect(parse('status=FILLED&status=WORKING').status).toBe('FILLED');
  });

  it('the filters the contract does not have (side, instrument, date, group) are not read', () => {
    expect(parse('side=BUY&instrumentId=1&from=2026-01-01&group=open')).toEqual({ status: null, page: 1, invalidStatus: false });
  });

  it.each(['abc', '0', '-1', '1.5', '01', '1e3', '99999999999999999999', ''])('the page "%s" is page 1', (raw) => expect(parse(`page=${encodeURIComponent(raw)}`).page).toBe(1));

  it('the address for a filter is clean: no status and page 1 give nothing; a status and a page give both; an unknown status is never written', () => {
    expect(orderFilterSearch()).toEqual({});
    expect(orderFilterSearch({ status: null, page: 1 })).toEqual({});
    expect(orderFilterSearch({ status: 'FILLED', page: 1 })).toEqual({ status: 'FILLED' });
    expect(orderFilterSearch({ status: 'FILLED', page: 3 })).toEqual({ status: 'FILLED', page: '3' });
    expect(orderFilterSearch({ status: null, page: 2 })).toEqual({ page: '2' });
    expect(orderFilterSearch({ status: 'NOPE', page: 0 })).toEqual({});
    expect(orderFilterSearch({ status: 'FILLED', page: 1.5 })).toEqual({ status: 'FILLED' });
  });
});
