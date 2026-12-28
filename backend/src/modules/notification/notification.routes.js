/**
 * Notification routes (signed-in user, own notifications only).
 *
 *   GET  /api/v1/notifications?unreadOnly=true&page=&pageSize=   newest first, with unreadCount
 *   POST /api/v1/notifications/:notificationId/read              mark one as read
 *   POST /api/v1/notifications/read-all                          mark all as read
 *   GET  /api/v1/me/notification-preferences                     my switches per category and channel
 *   PUT  /api/v1/me/notification-preferences
 *        body: { "preferences": [{ "category": "RESEARCH", "channel": "IN_APP", "enabled": false }] }
 */
import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { pageQuerySchema, pageResponse } from '../../shared/pagination.js';
import { idParam } from '../../shared/schemas.js';
import { CATEGORIES, CHANNELS } from './notification.rules.js';

const listQuery = pageQuerySchema
  .extend({ unreadOnly: z.enum(['true', 'false']).default('false').transform((value) => value === 'true') })
  .strict();
const emptyBody = z.object({}).strict();
const notificationParams = z.object({ notificationId: idParam }).strict();
const preferencesBody = z
  .object({
    preferences: z
      .array(z.object({ category: z.enum(CATEGORIES), channel: z.enum(CHANNELS), enabled: z.boolean() }).strict())
      .min(1)
      .max(CATEGORIES.length * CHANNELS.length),
  })
  .strict();

export function createNotificationRouter({ notificationService, authenticate }) {
  const router = Router();

  router.get('/notifications', authenticate, validate({ query: listQuery }), async (req, res) => {
    const { page, pageSize, unreadOnly } = req.valid.query;
    const result = await notificationService.listMyNotifications({ userId: req.auth.userId, unreadOnly, page: { page, pageSize } });
    res.json({ ...pageResponse(result.data, { page, pageSize }, result.total), unreadCount: result.unreadCount });
  });

  router.post('/notifications/read-all', authenticate, validate({ body: emptyBody }), async (req, res) => {
    res.json(await notificationService.markAllRead(req.auth.userId));
  });

  router.post('/notifications/:notificationId/read', authenticate, validate({ params: notificationParams, body: emptyBody }), async (req, res) => {
    res.json(await notificationService.markRead({ userId: req.auth.userId, ...req.valid.params }));
  });

  router.get('/me/notification-preferences', authenticate, async (req, res) => {
    res.json({ data: await notificationService.getPreferences(req.auth.userId) });
  });

  router.put('/me/notification-preferences', authenticate, validate({ body: preferencesBody }), async (req, res) => {
    res.json({ data: await notificationService.updatePreferences(req.auth.userId, req.valid.body.preferences) });
  });

  return router;
}
