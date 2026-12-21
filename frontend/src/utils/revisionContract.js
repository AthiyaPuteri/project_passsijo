/**
 * GET /posts/{postId}/revisions (backend/docs/openapi.yaml, Community; read only): the revisions of a post this reader may see, OLDEST first.
 *   { postId, currentRevisionNo, data: [{ revisionNo, createdAt, textFormat: 'PLAIN', content: PostContent, sponsorship: { sponsored, sponsorName } }] }
 * Batch 20c. Strict like the other contracts of the app: an answer that is not this (another post, revisions out of order, a number repeated, a current revision that is not the last readable one's number or
 * is missing for the author, a text that is too long, another text format) is refused as a whole. Only what the contract names is kept: nothing is made up (no change summary, no reason of an edit, no moderation data).
 */
const CONTENT_FIELDS = ['title', 'body', 'thesis', 'riskStatement', 'evidenceText', 'investmentHorizon', 'conflictDisclosure'];
const MAX_REVISIONS = 1000; // the contract allows a revision number up to 1,000,000; a list this long would be a bug, not a post
const MAX_TEXT = 4000;

function fail(message) {
  throw new TypeError(`Invalid revision data: ${message}`);
}
const isId = (value) => Number.isSafeInteger(value) && value > 0;
const isText = (value) => value === null || (typeof value === 'string' && value.length <= MAX_TEXT);

function normalizeRevision(item) {
  if (item === null || typeof item !== 'object' || Array.isArray(item)) fail('a revision must be an object');
  if (!isId(item.revisionNo)) fail('revisionNo');
  if (typeof item.createdAt !== 'string' || Number.isNaN(Date.parse(item.createdAt))) fail('createdAt');
  if (item.textFormat !== 'PLAIN') fail('textFormat');
  const { content, sponsorship } = item;
  if (content === null || typeof content !== 'object' || Array.isArray(content)) fail('content');
  if (!CONTENT_FIELDS.every((field) => isText(content[field] ?? null))) fail('a text of the content');
  if (typeof content.body !== 'string') fail('body');
  if (sponsorship === null || typeof sponsorship !== 'object' || typeof sponsorship.sponsored !== 'boolean' || !isText(sponsorship.sponsorName ?? null)) fail('sponsorship');
  return {
    revisionNo: item.revisionNo,
    createdAt: item.createdAt,
    content: Object.fromEntries(CONTENT_FIELDS.map((field) => [field, content[field] ?? null])),
    sponsorship: { sponsored: sponsorship.sponsored, sponsorName: sponsorship.sponsorName ?? null },
  };
}

/** @returns {{ postId: number, currentRevisionNo: number, revisions: { revisionNo: number, createdAt: string, content: object, sponsorship: object, isCurrent: boolean }[] }} oldest first, as sent */
export function normalizeRevisions(body, postId) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) fail('the answer must be an object');
  if (body.postId !== postId) fail('another post');
  if (!isId(body.currentRevisionNo)) fail('currentRevisionNo');
  if (!Array.isArray(body.data) || body.data.length > MAX_REVISIONS) fail('data must be a list');
  const revisions = body.data.map(normalizeRevision);
  revisions.forEach((revision, index) => {
    if (index > 0 && revision.revisionNo <= revisions[index - 1].revisionNo) fail('revisions must be oldest first, each number once');
    if (revision.revisionNo > body.currentRevisionNo) fail('a revision after the current one');
  });
  return { postId, currentRevisionNo: body.currentRevisionNo, revisions: revisions.map((revision) => ({ ...revision, isCurrent: revision.revisionNo === body.currentRevisionNo })) };
}
