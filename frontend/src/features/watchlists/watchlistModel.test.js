// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { DEFAULT_LIST_NAME, describeWriteError, listsContaining, membershipIn, pickTargetList, toggleModeOf } from './watchlistModel.js';

const list = (watchlistId, name, ids = []) => ({ watchlistId, name, items: ids.map((instrumentId) => ({ instrumentId })) });

describe('pickTargetList', () => {
  it('is null with no list, "Pantauan Utama" when there is one, else the OLDEST (the first the contract answers)', () => {
    expect(pickTargetList([])).toBeNull();
    expect(pickTargetList(null)).toBeNull();
    expect(pickTargetList([list(1, 'Bank'), list(2, DEFAULT_LIST_NAME), list(3, 'Teknologi')]).watchlistId).toBe(2);
    expect(pickTargetList([list(5, 'Bank'), list(6, 'Teknologi')]).watchlistId).toBe(5);
  });
  it('the default name is the approved one', () => {
    expect(DEFAULT_LIST_NAME).toBe('Pantauan Utama');
  });
});

describe('toggleModeOf (what the Detail saham button may do without a hidden multi-write)', () => {
  it('add when on no list, remove when on exactly one, manage when on several', () => {
    expect(toggleModeOf([list(1, 'A', [2])], 1)).toEqual({ mode: 'add', holder: null });
    expect(toggleModeOf([], 1)).toEqual({ mode: 'add', holder: null });
    expect(toggleModeOf([list(1, 'A', [1]), list(2, 'B', [])], 1).mode).toBe('remove');
    expect(toggleModeOf([list(1, 'A', [1]), list(2, 'B', [1])], 1)).toEqual({ mode: 'manage', holder: null });
    expect(listsContaining([list(1, 'A', [1]), list(2, 'B', [])], 1).map((entry) => entry.watchlistId)).toEqual([1]);
  });
});

describe('membershipIn (the read-back that settles an unanswered write)', () => {
  it('is present, absent, or unknown without a read-back', () => {
    const lists = [list(1, 'A', [1])];
    expect(membershipIn(lists, 1, 1)).toBe('present');
    expect(membershipIn(lists, 1, 2)).toBe('absent');
    expect(membershipIn(lists, 9, 1)).toBe('absent');
    expect(membershipIn(null, 1, 1)).toBe('unknown');
  });
});

describe('describeWriteError', () => {
  it.each([
    [{ code: 'WATCHLIST_FULL', status: 409 }, 'add', 'penuh'],
    [{ code: 'WATCHLIST_NAME_TAKEN', status: 409 }, 'create', 'sudah dipakai'],
    [{ code: 'WATCHLIST_LIMIT_REACHED', status: 409 }, 'create', 'batas'],
    [{ code: 'WATCHLIST_NOT_FOUND', status: 404 }, 'add', 'Muat ulang'],
    [{ code: 'INSTRUMENT_NOT_FOUND', status: 404 }, 'add', 'tidak ditemukan'],
    [{ code: 'TOKEN_EXPIRED', status: 401 }, 'add', 'ulangi'],
    [{ status: 429 }, 'add', 'Terlalu banyak'],
    [{ status: 500 }, 'remove', 'dihapus'],
    [{ status: 500 }, 'create', 'dibuat'],
    [{ status: 500 }, 'add', 'ditambahkan'],
  ])('%j (%s) says "%s"', (error, kind, word) => {
    expect(describeWriteError(error, kind)).toContain(word);
  });
  it('never shows the server\'s own text', () => {
    expect(describeWriteError({ status: 500, message: 'SQL error near x' }, 'add')).not.toMatch(/SQL/);
  });
});
