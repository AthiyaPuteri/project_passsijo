// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { feed, replies } from '../mocks/data/community.js';
import { createCommunityApi } from './communityApi.js';
import { createCommunityWriteApi } from './communityWriteApi.js';

const page = (data, number = 1) => ({ data: structuredClone(data), page: number, pageSize: 10, total: 30 });
const reading = (data) => {
  const get = vi.fn(async () => ({ data }));
  return { get, api: createCommunityApi({ get }) };
};

describe('createCommunityApi', () => {
  it('asks the server for one page of the feed, with a topic only when there is one', async () => {
    const { get, api } = reading(page(feed));
    const { signal } = new AbortController();
    await api.listFeed({ page: 1, pageSize: 10, signal });
    await api.listFeed({ scope: 'following', topic: 'jenis-order', page: 1, pageSize: 10 });
    expect(get.mock.calls).toEqual([
      ['/feed', { signal, query: { scope: 'all', page: 1, pageSize: 10 } }],
      ['/feed', { signal: undefined, query: { scope: 'following', topic: 'jenis-order', page: 1, pageSize: 10 } }],
    ]);
  });

  it('refuses an answer about another page or another post', async () => {
    await expect(reading(page(feed, 2)).api.listFeed({ page: 1, pageSize: 10 })).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
    await expect(reading(structuredClone(feed[0])).api.getPost({ postId: 202 })).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
    await expect(reading(page([replies[0]])).api.listReplies({ postId: 202, page: 1, pageSize: 10 })).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  });

  it('an impossible post id is never asked for', async () => {
    const { get, api } = reading(null);
    for (const postId of [0, -1, 1.5, '201', null]) {
      await expect(api.getPost({ postId })).rejects.toMatchObject({ code: 'INVALID_REQUEST' });
      await expect(api.listReplies({ postId, page: 1, pageSize: 10 })).rejects.toMatchObject({ code: 'INVALID_REQUEST' });
    }
    expect(get).not.toHaveBeenCalled();
  });
});

describe('createCommunityWriteApi, posts and replies', () => {
  const mine = { ...structuredClone(feed[3]), isMine: true };
  const writing = (data) => {
    const transport = { put: vi.fn(async () => ({ data })), post: vi.fn(async () => ({ data })), delete: vi.fn() };
    return { transport, api: createCommunityWriteApi(transport) };
  };
  const signed = { auth: 'bearer', generation: 7 };

  it('a post, a reply and an edit each make one call, tied to the sign-in', async () => {
    const post = writing(mine);
    expect(await post.api.createPost({ post: { body: 'x' }, generation: 7 })).toMatchObject({ postId: 204 });
    expect(post.transport.post.mock.calls).toEqual([['/posts', { body: 'x' }, signed]]);
    const reply = writing({ ...structuredClone(replies[2]), isMine: true });
    await reply.api.createReply({ postId: 201, reply: { body: 'x' }, generation: 7 });
    expect(reply.transport.post.mock.calls).toEqual([['/posts/201/replies', { body: 'x' }, signed]]);
    await post.api.editPost({ postId: 204, revisionNo: 3, post: { body: 'y' }, generation: 7 });
    expect(post.transport.put.mock.calls).toEqual([['/posts/204', { body: 'y', expectedRevisionNo: 3 }, signed]]);
  });

  it('a success that can not be read may well have been written: the outcome is uncertain', async () => {
    await expect(writing({}).api.createPost({ post: {}, generation: 7 })).rejects.toMatchObject({ code: 'INVALID_RESPONSE', outcomeUncertain: true });
    await expect(writing(mine).api.createReply({ postId: 201, reply: {}, generation: 7 })).rejects.toMatchObject({ outcomeUncertain: true });
  });
});
