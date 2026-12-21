import { describe, expect, it, vi } from 'vitest';
import { normalizeRevisions } from '../utils/revisionContract.js';
import { createPostRevisionsApi } from './postRevisionsApi.js';

/** Batch 20c: the read of the history of a post (GET /posts/{id}/revisions): strict contract, one GET, no write. */
const content = { title: null, body: 'Isi', thesis: null, riskStatement: null, evidenceText: null, investmentHorizon: null, conflictDisclosure: 'Tidak ada' };
const revision = (revisionNo, overrides = {}) => ({ revisionNo, createdAt: '2026-12-08T04:20:00Z', textFormat: 'PLAIN', content, sponsorship: { sponsored: false, sponsorName: null }, ...overrides });
const body = (overrides = {}) => ({ postId: 7, currentRevisionNo: 2, data: [revision(1), revision(2)], ...overrides });

describe('normalizeRevisions', () => {
  it('keeps only what the contract names, oldest first, and marks the current one', () => {
    const answer = normalizeRevisions(body({ data: [revision(1, { extra: 'x', content: { ...content, secret: 'y' } }), revision(2)] }), 7);
    expect(answer.revisions.map((item) => [item.revisionNo, item.isCurrent])).toEqual([[1, false], [2, true]]);
    expect(JSON.stringify(answer)).not.toMatch(/secret|extra/);
    expect(Object.keys(answer.revisions[0].content).sort()).toEqual(['body', 'conflictDisclosure', 'evidenceText', 'investmentHorizon', 'riskStatement', 'thesis', 'title']);
  });

  it('an author sees all, another reader fewer: a gap in the numbers is allowed, a wrong order or a repeat is not', () => {
    expect(normalizeRevisions(body({ data: [revision(2)] }), 7).revisions).toHaveLength(1);
    for (const data of [[revision(2), revision(1)], [revision(1), revision(1)], [revision(1), revision(3)]]) expect(() => normalizeRevisions(body({ data }), 7)).toThrow(TypeError);
  });

  it('refuses the whole answer for another post, a missing number, another text format, a body that is not text, a list that is not a list', () => {
    for (const bad of [body({ postId: 8 }), body({ currentRevisionNo: 0 }), body({ data: 'x' }), body({ data: [revision(1, { textFormat: 'HTML' })] }), body({ data: [revision(1, { content: { ...content, body: 5 } })] }), body({ data: [revision(1, { createdAt: 'x' })] }), body({ data: [revision(1, { sponsorship: null })] }), null, []]) {
      expect(() => normalizeRevisions(bad, 7)).toThrow(TypeError);
    }
  });
});

describe('createPostRevisionsApi', () => {
  it('asks GET /posts/{id}/revisions once with the signal, and refuses an id that is not one before any request', async () => {
    const get = vi.fn().mockResolvedValue({ data: body() });
    const api = createPostRevisionsApi({ get });
    const signal = new AbortController().signal;
    expect((await api.listRevisions({ postId: 7, signal })).revisions).toHaveLength(2);
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith('/posts/7/revisions', { signal });
    for (const postId of [0, -1, 1.5, '7', null]) await expect(api.listRevisions({ postId })).rejects.toMatchObject({ code: 'INVALID_REQUEST' });
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('an answer that is not the contract is INVALID_RESPONSE; a failure of the transport is passed on; the object has no write', async () => {
    const api = createPostRevisionsApi({ get: vi.fn().mockResolvedValue({ data: body({ postId: 9 }) }) });
    await expect(api.listRevisions({ postId: 7 })).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
    const failing = createPostRevisionsApi({ get: vi.fn().mockRejectedValue(Object.assign(new Error('x'), { code: 'POST_NOT_FOUND', status: 404 })) });
    await expect(failing.listRevisions({ postId: 7 })).rejects.toMatchObject({ code: 'POST_NOT_FOUND' });
    expect(Object.keys(api)).toEqual(['listRevisions']);
    expect(() => createPostRevisionsApi({})).toThrow(TypeError);
  });
});
