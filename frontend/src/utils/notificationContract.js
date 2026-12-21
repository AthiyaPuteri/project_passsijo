import { isValidId } from './identifiers.js';

/**
 * Pure helpers for GET /notifications (Batch 17c). Source of the contract: backend/docs/openapi.yaml (read only): schema Notification and the page { data, page, pageSize, total, unreadCount }. Anything the contract
 * does not give is dropped; a field that must be there but is missing or of the wrong kind makes the whole answer unreadable (TypeError), never a guess. Text is kept as text (React escapes it); nothing is parsed as HTML.
 * No React, no store, no network.
 *
 * A notification belongs to the USER (the contract has no account or run on it). `readAt` is null for an unread one. `deepLink` is kept as given (or null): whether the app may open it is utils/deepLink.js.
 */
export const NOTIFICATION_CATEGORIES = Object.freeze(['ACCOUNT', 'ORDER', 'CASH', 'COMMUNITY', 'RESEARCH', 'SECURITY', 'SUPPORT', 'MARKETING']);
const MAX_PAGE_SIZE = 100;
const MAX_TITLE = 300;
const MAX_BODY = 2000;
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

function fail(message) {
  throw new TypeError(`Invalid notification data: ${message}`);
}

function instant(value, name) {
  if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) fail(`${name} must be a time`);
  return value;
}

/** One Notification. */
export function normalizeNotification(raw) {
  if (!isObject(raw)) fail('a notification must be an object');
  if (!isValidId(raw.notificationId)) fail('notificationId must be a positive whole number');
  if (typeof raw.type !== 'string' || raw.type === '' || raw.type.length > 80) fail('type must be text');
  if (!NOTIFICATION_CATEGORIES.includes(raw.category)) fail('category is not one of the contract values');
  if (typeof raw.title !== 'string' || raw.title === '' || raw.title.length > MAX_TITLE) fail('title must be text');
  if (typeof raw.body !== 'string' || raw.body.length > MAX_BODY) fail('body must be text');
  const deepLink = raw.deepLink ?? null;
  if (deepLink !== null && typeof deepLink !== 'string') fail('deepLink must be text or null');
  return {
    notificationId: raw.notificationId,
    type: raw.type,
    category: raw.category,
    title: raw.title,
    body: raw.body,
    deepLink,
    readAt: raw.readAt === null || raw.readAt === undefined ? null : instant(raw.readAt, 'readAt'),
    createdAt: instant(raw.createdAt, 'createdAt'),
  };
}

/**
 * @param {unknown} body the JSON of GET /notifications
 * @returns {{ items: ReturnType<typeof normalizeNotification>[], page: number, pageSize: number, total: number, unreadCount: number }}
 */
export function normalizeNotificationPage(body) {
  if (!isObject(body) || !Array.isArray(body.data)) fail('data must be a list');
  const { page, pageSize, total, unreadCount } = body;
  if (!Number.isSafeInteger(page) || page < 1) fail('page must be a whole number of at least 1');
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > MAX_PAGE_SIZE) fail('pageSize must be a whole number from 1 to 100');
  if (!Number.isSafeInteger(total) || total < 0) fail('total must be a whole number');
  if (!Number.isSafeInteger(unreadCount) || unreadCount < 0) fail('unreadCount must be a whole number');
  if (unreadCount > total) fail('unreadCount can not be more than total');
  const items = body.data.map(normalizeNotification);
  if (items.length > pageSize) fail('a page holds more than pageSize notifications');
  if (new Set(items.map((item) => item.notificationId)).size !== items.length) fail('a notification is listed twice');
  return { items, page, pageSize, total, unreadCount };
}
