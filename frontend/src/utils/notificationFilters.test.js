// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { notificationFilterSearch, parseNotificationFilters } from './notificationFilters.js';

const parse = (query) => parseNotificationFilters(new URLSearchParams(query));

describe('notification filters of the address', () => {
  it('knows "unread" and a page; everything else is "all", reported', () => {
    expect(parse('')).toEqual({ unreadOnly: false, page: 1, invalidFilter: false });
    expect(parse('filter=unread&page=3')).toEqual({ unreadOnly: true, page: 3, invalidFilter: false });
    for (const value of ['read', 'UNREAD', 'all', 'true', '']) expect(parse(`filter=${value}`)).toEqual({ unreadOnly: false, page: 1, invalidFilter: true });
  });
  it.each([['0'], ['-1'], ['1.5'], ['abc'], ['01'], ['9999999']])('page "%s" is page 1', (page) => {
    expect(parse(`page=${page}`).page).toBe(1);
  });
  it('writes no parameter for "all" and page 1', () => {
    expect(notificationFilterSearch({ unreadOnly: false, page: 1 })).toEqual({});
    expect(notificationFilterSearch({ unreadOnly: true, page: 2 })).toEqual({ filter: 'unread', page: '2' });
  });
});
