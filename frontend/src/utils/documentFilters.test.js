// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { documentFilterSearch, parseDocumentFilters } from './documentFilters.js';

const parse = (query) => parseDocumentFilters(new URLSearchParams(query));

describe('document filters of the address', () => {
  it('knows the two contract types and a page', () => {
    expect(parse('')).toEqual({ type: null, page: 1, invalidType: false });
    expect(parse('type=MONTHLY_STATEMENT&page=3')).toEqual({ type: 'MONTHLY_STATEMENT', page: 3, invalidType: false });
  });
  it.each([['monthly_statement'], ['TAX_FORM'], ['TRADE_CONFIRMATION,MONTHLY_STATEMENT'], ['']])('ignores and reports the type "%s"', (type) => {
    expect(parse(`type=${encodeURIComponent(type)}`)).toEqual({ type: null, page: 1, invalidType: true });
  });
  it.each([['0'], ['-1'], ['1.5'], ['abc'], ['01'], ['9999999']])('page "%s" is page 1', (page) => {
    expect(parse(`page=${page}`).page).toBe(1);
  });
  it('writes no parameter for "all" and page 1', () => {
    expect(documentFilterSearch({ type: null, page: 1 })).toEqual({});
    expect(documentFilterSearch({ type: 'TRADE_CONFIRMATION', page: 2 })).toEqual({ type: 'TRADE_CONFIRMATION', page: '2' });
  });
});
