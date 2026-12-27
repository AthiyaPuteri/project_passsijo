// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { ERROR_CODES } from './appError.js';
import { guardCommunityTransport } from './communityWritePolicy.js';

const world = () => {
  const transport = { put: vi.fn(async () => ({})), post: vi.fn(async () => ({})), delete: vi.fn(async () => ({})) };
  return { transport, guarded: guardCommunityTransport(transport) };
};
const ok = { auth: 'bearer', generation: 2 };
const fail = (promise) => promise.then(() => null, (error) => error);

describe('guardCommunityTransport', () => {
  it('passes every verified community change, with its method, to the transport', async () => {
    const { transport, guarded } = world();
    await guarded.put('/me/profile', { handle: 'abc' }, ok);
    await guarded.put('/profiles/budi_trader/follow', undefined, ok);
    await guarded.delete('/profiles/budi_trader/follow', ok);
    await guarded.put('/profiles/budi_trader/block', undefined, ok);
    await guarded.delete('/profiles/budi_trader/block', ok);
    await guarded.put('/posts/12/reaction', { type: 'LIKE' }, ok);
    await guarded.delete('/posts/12/reaction', ok);
    await guarded.post('/posts', {}, ok);
    await guarded.post('/posts/12/replies', {}, ok);
    await guarded.post('/posts/12/reports', {}, ok);
    await guarded.put('/posts/12', {}, ok);
    await guarded.delete('/posts/12', ok);
    expect(transport.put).toHaveBeenCalledTimes(5);
    expect(transport.post).toHaveBeenCalledTimes(3);
    expect(transport.delete).toHaveBeenCalledTimes(4);
  });

  it.each([
    ['put', '/orders', {}],
    ['post', '/orders', {}],
    ['post', '/orders/7/cancel', {}],
    ['post', '/accounts/1/runs', {}],
    ['post', '/accounts/1/funding', {}],
    ['post', '/watchlists', {}],
    ['post', '/notifications/read-all', {}],
    ['post', '/me/devices/2/revoke', {}],
    ['put', '/me/preferences', {}],
    ['put', '/me/notification-preferences', {}],
    ['post', '/auth/logout', {}],
    ['post', '/staff/research/documents', {}],
    ['delete', '/posts/abc', undefined],
    ['delete', '/posts', undefined],
    ['delete', '/me/profile', undefined],
    ['post', '/me/profile', {}],
    ['put', '/posts', {}],
    ['post', '/posts/12', {}],
    ['put', '/posts/12/replies', {}],
    ['put', '/profiles/budi_trader', {}],
    ['put', '/posts/12/reaction?x=1', {}],
    ['put', '/posts/../orders', {}],
    ['put', 'http://evil.test/me/profile', {}],
  ])('refuses %s %s: INVALID_REQUEST and nothing is sent', async (method, path, body) => {
    const { transport, guarded } = world();
    const error = await fail(method === 'delete' ? guarded.delete(path, ok) : guarded[method](path, body, ok));
    expect(error.code).toBe(ERROR_CODES.INVALID_REQUEST);
    for (const name of ['put', 'post', 'delete']) expect(transport[name]).not.toHaveBeenCalled();
  });

  it.each([['0'], ['-1'], ['01'], ['1.5'], ['abc'], ['9007199254740993999'], ['1%2F2'], ['']])('a post id "%s" is not a post id', async (id) => {
    const { transport, guarded } = world();
    expect((await fail(guarded.put(`/posts/${id}/reaction`, {}, ok))).code).toBe(ERROR_CODES.INVALID_REQUEST);
    expect((await fail(guarded.post(`/posts/${id}/replies`, {}, ok))).code).toBe(ERROR_CODES.INVALID_REQUEST);
    expect(transport.put).not.toHaveBeenCalled();
    expect(transport.post).not.toHaveBeenCalled();
  });

  it.each([['has space'], ['../x'], ['a/b'], ['UPPER_ONLY_NOT_A_HANDLE_TOO_LONG_TO_BE_VALID_xxxxxxxxxxxxxxxxxxxxxx'], ['%2e%2e']])('a handle "%s" is not a handle', async (handle) => {
    const { transport, guarded } = world();
    expect((await fail(guarded.put(`/profiles/${handle}/follow`, undefined, ok))).code).toBe(ERROR_CODES.INVALID_REQUEST);
    expect((await fail(guarded.delete(`/profiles/${handle}/block`, ok))).code).toBe(ERROR_CODES.INVALID_REQUEST);
    expect(transport.put).not.toHaveBeenCalled();
    expect(transport.delete).not.toHaveBeenCalled();
  });

  it.each([
    ['no options', undefined],
    ['no generation', { auth: 'bearer' }],
    ['a generation that is text', { auth: 'bearer', generation: '2' }],
    ['a negative generation', { auth: 'bearer', generation: -1 }],
    ['auth none', { auth: 'none', generation: 2 }],
    ['headers', { auth: 'bearer', generation: 2, headers: { 'Idempotency-Key': 'k' } }],
    ['a replay option', { auth: 'bearer', generation: 2, replay: 'safe' }],
    ['credentials', { auth: 'bearer', generation: 2, credentials: 'include' }],
  ])('refuses %s', async (_name, options) => {
    const { transport, guarded } = world();
    expect((await fail(guarded.post('/posts', {}, options))).code).toBe(ERROR_CODES.INVALID_REQUEST);
    expect((await fail(guarded.put('/me/profile', {}, options))).code).toBe(ERROR_CODES.INVALID_REQUEST);
    expect((await fail(guarded.delete('/posts/12/reaction', options))).code).toBe(ERROR_CODES.INVALID_REQUEST);
    for (const name of ['put', 'post', 'delete']) expect(transport[name]).not.toHaveBeenCalled();
  });

  it('lets the picture upload through with its image type as the only header, and nothing else', async () => {
    const { transport, guarded } = world();
    const bytes = new ArrayBuffer(4);
    await guarded.post('/uploads', bytes, { ...ok, headers: { 'Content-Type': 'image/png' } });
    expect(transport.post).toHaveBeenCalledTimes(1);
    for (const headers of [undefined, { 'Content-Type': 'text/plain' }, { 'Content-Type': 'image/png', 'Idempotency-Key': 'k' }, { 'content-type': 'image/png' }]) {
      expect((await fail(guarded.post('/uploads', bytes, { ...ok, headers }))).code).toBe(ERROR_CODES.INVALID_REQUEST);
    }
    expect((await fail(guarded.post('/posts', {}, { ...ok, headers: { 'Content-Type': 'image/png' } }))).code).toBe(ERROR_CODES.INVALID_REQUEST);
    expect((await fail(guarded.put('/uploads', bytes, { ...ok, headers: { 'Content-Type': 'image/png' } }))).code).toBe(ERROR_CODES.INVALID_REQUEST);
    expect(transport.post).toHaveBeenCalledTimes(1);
  });

  it('accepts a signal, hands out only put, post and delete, and needs a transport that has them', () => {
    const { guarded } = world();
    expect(Object.keys(guarded).sort()).toEqual(['delete', 'post', 'put']);
    expect(Object.isFrozen(guarded)).toBe(true);
    expect(() => guardCommunityTransport({ put() {}, post() {} })).toThrow(TypeError);
  });
});
