import { normalizePost, normalizePostPage } from './profileContract.js';
import { utf8ByteLength } from './textLimits.js';

/**
 * Pure helpers for writing and reading posts and replies: the checked answers of the post routes, and the checks of what the customer types.
 * Source of the contract: backend/docs/openapi.yaml (read only): PostRequest, ReplyRequest, CommunityPost, PostPage, and the topics route. The shape of one post is in profileContract.js.
 *
 * An edit REPLACES the text of a post: a text field that is left out becomes empty on the server, so every text field is always sent. Topics, stocks, attachments and research links are kept when they are left out.
 *
 * No React, no store, no network.
 */

export const FEED_SCOPES = Object.freeze(['all', 'following']);
export const MAX_TOPICS = 3;
export const MAX_SYMBOLS = 5;

/** Limits of the contract, in characters AND in UTF-8 bytes (an emoji counts as four). */
export const POST_LIMITS = Object.freeze({
  title: { label: 'Judul', max: 150, maxBytes: 200 },
  body: { label: 'Isi', max: 3000, maxBytes: 4000 },
  thesis: { label: 'Tesis', max: 1000, maxBytes: 4000 },
  evidenceText: { label: 'Bukti', max: 2000, maxBytes: 4000 },
  riskStatement: { label: 'Risiko', max: 1000, maxBytes: 4000 },
  investmentHorizon: { label: 'Jangka waktu', max: 100, maxBytes: 200 },
  conflictDisclosure: { label: 'Kepentingan penulis', max: 500, maxBytes: 4000 },
  sponsorName: { label: 'Nama sponsor', max: 100, maxBytes: 200 },
});

const TEXT_FIELDS = Object.keys(POST_LIMITS);
const REPLY_FIELDS = ['body', 'conflictDisclosure'];
const REQUIRED = { body: 'Tulis isinya dulu.', conflictDisclosure: 'Tulis kepentingan Anda. Jika tidak ada, tulis "Tidak ada".' };
const TOPIC_SLUG = /^[a-z0-9-]{1,60}$/;
/** The stock codes the server takes; whether such a stock exists is the server's answer. The stocks of the mock API ("DEMO-A") have a hyphen, so only there it is allowed. */
const SYMBOL = /^[A-Z0-9]{1,12}$/;
const MOCK_SYMBOL = /^[A-Z0-9-]{1,12}$/;
const symbolRule = () => (import.meta.env.VITE_API_MODE === 'mock' || !import.meta.env.VITE_API_MODE ? MOCK_SYMBOL : SYMBOL);

/** True for a topic that may stand in an address (and so may be asked for). */
export const isTopicSlug = (value) => typeof value === 'string' && TOPIC_SLUG.test(value);

function fail(message) {
  throw new TypeError(`Invalid post data: ${message}`);
}

/** GET /feed: one page of published top-level posts. */
export function normalizeFeedPage(body) {
  const answer = normalizePostPage(body);
  if (answer.posts.some((post) => post.parentPostId !== null || post.status !== 'PUBLISHED')) fail('the feed holds published posts only');
  return answer;
}

/** GET /posts/{id}/replies: one page, oldest first. */
export function normalizeReplies(body, postId) {
  const answer = normalizePostPage(body);
  if (answer.posts.some((post) => post.parentPostId !== postId)) fail('a reply to another post');
  return answer;
}

/** GET /posts/{id}, and the answer to an edit. */
export function normalizeOnePost(body, postId) {
  const post = normalizePost(body);
  return post.postId === postId ? post : fail('another post');
}

/** The answer to writing: my own new post (`parentPostId` null), or my own new reply to that post. */
export function normalizeWritten(body, parentPostId) {
  const post = normalizePost(body);
  return post.isMine && post.parentPostId === parentPostId ? post : fail('not what was written');
}

/** GET /community/topics. */
export function normalizeTopics(body) {
  if (!Array.isArray(body?.data)) fail('topics must be a list');
  return body.data.map((topic) => (isTopicSlug(topic?.slug) && typeof topic.name === 'string' && topic.name.length <= 400 ? { slug: topic.slug, name: topic.name } : fail('topic')));
}

const typed = (value) => value ?? '';

/** The form of a post as text boxes: empty, or filled with a post that is edited. */
export const toPostInput = (post = null) => ({
  ...Object.fromEntries(TEXT_FIELDS.map((field) => [field, typed(post?.[field])])),
  topics: post ? post.topics.map((topic) => topic.slug) : [],
  symbols: post ? post.symbols.join(', ') : '',
});
export const toReplyInput = (reply = null) => Object.fromEntries(REPLY_FIELDS.map((field) => [field, typed(reply?.[field])]));

/** "dema, DEMB" -> ["DEMA", "DEMB"], each once. */
export const parseSymbols = (text) => [...new Set(text.toUpperCase().split(/[\s,;]+/).filter(Boolean))];

function checkTexts(input, fields) {
  const body = {};
  const errors = {};
  for (const field of fields) {
    const { label, max, maxBytes } = POST_LIMITS[field];
    const text = input[field].normalize('NFC').replace(/\r\n?/g, '\n').trim();
    body[field] = text || null;
    if (text === '' && REQUIRED[field]) errors[field] = REQUIRED[field];
    else if (text.length > max || utf8ByteLength(text) > maxBytes) errors[field] = `${label} terlalu panjang. Paling banyak ${max} karakter (huruf khusus dan emoji dihitung lebih).`;
  }
  return { body, errors };
}

const sameList = (a, b) => a.length === b.length && [...a].sort().every((value, index) => value === [...b].sort()[index]);

/**
 * The post form: what would be sent, and what is wrong with it. The server decides (whether a stock or topic exists is only known there); this catches what can be seen at once.
 * @param {object} input see toPostInput
 * @param {object | null} [original] the post that is edited: topics and stocks are sent only when they changed
 * @returns {{ body: object, errors: Record<string, string> }}
 */
export function checkPostInput(input, original = null) {
  const { body, errors } = checkTexts(input, TEXT_FIELDS);
  const symbols = parseSymbols(input.symbols);
  if (input.topics.length > MAX_TOPICS) errors.topics = `Pilih paling banyak ${MAX_TOPICS} topik.`;
  if (symbols.length > MAX_SYMBOLS) errors.symbols = `Tulis paling banyak ${MAX_SYMBOLS} kode saham.`;
  else if (!symbols.every((symbol) => symbolRule().test(symbol))) errors.symbols = 'Kode saham hanya berisi huruf dan angka, paling banyak 12 karakter. Pisahkan dengan koma.';
  const before = toPostInput(original);
  if (!sameList(input.topics, before.topics)) body.topics = [...input.topics];
  if (!sameList(symbols, original ? original.symbols : [])) body.symbols = symbols;
  return { body, errors };
}

/** The reply form. A reply has a text and the interest of the writer, nothing else. */
export const checkReplyInput = (input) => checkTexts(input, REPLY_FIELDS);

/** Does this post already say exactly what was sent? (An edit whose answer got lost is then already saved.) */
export function saysTheSame(post, sent) {
  return Object.entries(sent).every(([field, value]) => {
    if (field === 'topics') return sameList(post.topics.map((topic) => topic.slug), value);
    if (field === 'symbols') return sameList(post.symbols, value);
    return (post[field] ?? null) === value;
  });
}
