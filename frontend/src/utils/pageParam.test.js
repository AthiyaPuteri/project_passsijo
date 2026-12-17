import { describe, expect, it } from 'vitest';
import { parsePageParam } from './pageParam.js';

describe('parsePageParam', () => {
  it.each([['1', 1], ['2', 2], ['10', 10], ['999999', 999999]])('%s is page %i', (text, page) => expect(parsePageParam(text)).toBe(page));
  it.each([null, undefined, '', '0', '-1', '2.5', 'abc', '1e3', '01', ' 2', '2 ', '1000000', '99999999999999999999', 3, {}])('%j is page 1', (value) => expect(parsePageParam(value)).toBe(1));
});
