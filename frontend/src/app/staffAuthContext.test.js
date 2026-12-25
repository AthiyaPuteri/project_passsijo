import { describe, expect, it } from 'vitest';
import { authContextFor } from './staffAuthContext.js';

const q = (next) => `?next=${encodeURIComponent(next)}`;

describe('authContextFor: the Staff look comes only from a SAFE /staff redirect target', () => {
  it.each(['/staff', '/staff/moderasi', '/staff/dukungan', '/staff/riset', '/staff/peran-akses'])('%s is the Staff context', (next) => {
    expect(authContextFor(q(next))).toBe('staff');
  });

  it.each([
    ['no query', ''],
    ['undefined', undefined],
    ['a customer page', q('/app/orders')],
    ['the customer home', q('/app')],
    ['a staff path that is not on the allowlist', q('/staff/tidak-ada')],
    ['a look-alike prefix', q('/staffing')],
    ['an external address', q('https://evil.example/staff')],
    ['a protocol-relative address', q('//evil.example/staff')],
    ['a javascript address', q('javascript:alert(1)')],
    ['a backslash trick', '?next=%2Fstaff%5C..%5C'],
    ['an encoded slash', '?next=%2Fstaff%2F%2e%2e%2fapp'],
    ['another parameter name', '?redirect=%2Fstaff'],
    ['an empty value', '?next='],
  ])('%s is the default context', (_label, search) => {
    expect(authContextFor(search)).toBe('default');
  });

  it('a /staff target with extra harmless parameters is still the Staff context; it never reads a username', () => {
    expect(authContextFor(`${q('/staff/dukungan?scope=mine')}&username=sinta_ops`)).toBe('staff');
    expect(authContextFor('?username=sinta_ops')).toBe('default');
  });
});
