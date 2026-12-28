// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { isAllowedPath } from '../app/routePolicy.js';
import { resolveDeepLink } from './deepLink.js';

describe('resolveDeepLink (W17-04: the server sends paths WITHOUT /app; the app opens only its own pages)', () => {
  it.each([
    ['/home', '/app'],
    ['/portfolio', '/app/portfolio'],
    ['/orders', '/app/orders'],
    ['/orders/1234', '/app/orders/1234'],
    ['/documents/7', '/app/documents'],
    ['/support/cases/2', '/app/support/2'],
    ['/posts/3', '/app/community/posts/3'],
    ['/research/5', '/app/research/5'],
    ['/notifications', '/app/notifications'],
    ['/settings/devices', '/app/settings?tab=devices'],
  ])('%s opens %s', (link, to) => {
    const result = resolveDeepLink(link);
    expect(result.to).toBe(to);
    expect(typeof result.label).toBe('string');
    expect(isAllowedPath(result.to.split('?')[0])).toBe(true); // a route the app really has (src/app/routePolicy.js)
  });

  it('the server\'s /security has no page in the app: not openable; an account opens Portfolio', () => {
    expect(resolveDeepLink('/accounts/1')).toEqual({ to: '/app/portfolio', label: 'Buka Portofolio' });
    expect(resolveDeepLink('/security')).toBeNull();
  });

  it.each([
    ['null', null],
    ['undefined', undefined],
    ['a number', 42],
    ['an object', { to: '/orders' }],
    ['empty', ''],
    ['a slash only', '/'],
    ['an external URL', 'https://evil.test/orders/1'],
    ['http', 'http://evil.test'],
    ['a protocol-relative URL', '//evil.test/orders/1'],
    ['javascript:', 'javascript:alert(1)'],
    ['data:', 'data:text/html,<script>alert(1)</script>'],
    ['mailto:', 'mailto:a@b.test'],
    ['the app prefix (the server never sends it)', '/app/orders/1'],
    ['a query', '/orders/1?x=1'],
    ['a fragment', '/orders/1#x'],
    ['a trailing slash', '/orders/'],
    ['a double slash', '/orders//1'],
    ['a dot segment', '/orders/../portfolio'],
    ['an encoded id', '/orders/%31'],
    ['an encoded slash', '/orders%2F1'],
    ['a backslash', '/orders\\1'],
    ['upper case', '/Orders/1'],
    ['a space', '/orders/ 1'],
    ['a leading space', ' /orders/1'],
    ['a tab or newline', '/orders/1\n'],
    ['a zero id', '/orders/0'],
    ['a leading zero', '/orders/01'],
    ['a signed id', '/orders/-1'],
    ['a decimal id', '/orders/1.5'],
    ['an exponent id', '/orders/1e3'],
    ['a text id', '/orders/abc'],
    ['an id beyond a safe integer', '/orders/9007199254740993999'],
    ['an unknown word', '/funding'],
    ['trading paths', '/orders/1/cancel'],
    ['a path of the API', '/api/v1/orders/1'],
    ['a staff path', '/staff/moderasi'],
    ['too long', `/orders/${'1'.repeat(300)}`],
  ])('%s is not openable', (_name, value) => {
    expect(resolveDeepLink(value)).toBeNull();
  });

  it('builds the answer from the matched pattern and the numeric id, never from the input text (nothing but digits reaches the path)', () => {
    const result = resolveDeepLink('/orders/42');
    expect(result.to).toBe('/app/orders/42');
    expect(JSON.stringify(result)).not.toMatch(/evil|script|%/);
  });

  it('every answer is an internal path that starts with /app, has no scheme and no host', () => {
    for (const link of ['/home', '/orders', '/orders/9', '/documents/1', '/support/cases/1', '/posts/1', '/research/1', '/notifications', '/settings/devices', '/portfolio']) {
      const { to } = resolveDeepLink(link);
      expect(to).toMatch(/^\/app(\/|$)/);
      // Batch 17d: the ONLY query is the constant tab of /settings/devices (the table's own text, never the input's)
      expect(to.replace('?tab=devices', '')).not.toMatch(/:|\/\/|\?|#|\.\./);
      expect(to).toMatch(/^[a-z0-9/-]+(\?tab=devices)?$/);
    }
  });
});
