// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { communitySearch, parseCommunityFilters } from './communityFilters.js';

const parse = (search) => parseCommunityFilters(new URLSearchParams(search));

describe('the filters of the feed in the address', () => {
  it('reads what the contract supports and treats anything else as absent', () => {
    expect(parse('scope=following&topic=jenis-order&page=3')).toEqual({ scope: 'following', topic: 'jenis-order', page: 3 });
    expect(parse('')).toEqual({ scope: 'all', topic: null, page: 1 });
    expect(parse('scope=semua&topic=Jenis%20Order&page=-1')).toEqual({ scope: 'all', topic: null, page: 1 });
    expect(parse('topic=../orders')).toMatchObject({ topic: null });
  });

  it('writes the plain address for the plain feed, and reads back what it wrote', () => {
    expect(communitySearch()).toEqual({});
    for (const filters of [{ scope: 'following', topic: null, page: 1 }, { scope: 'all', topic: 'rencana-latihan', page: 4 }]) expect(parse(new URLSearchParams(communitySearch(filters)).toString())).toEqual(filters);
  });
});
