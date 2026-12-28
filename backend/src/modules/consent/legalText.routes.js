/**
 * The terms and the privacy policy.
 *
 *   GET  /api/v1/legal                  open to everybody: people read it before they register
 *   GET  /api/v1/staff/legal            ADMIN: the approved text and the one that waits
 *   POST /api/v1/staff/legal/approval   ADMIN, body: { "textSha256": "...", "reason": "..." } (audited)
 */
import { Router } from 'express';
import { z } from 'zod';
import { loginRateLimit } from '../../middleware/rateLimit.js';
import { requireStaffRole } from '../../middleware/requireStaffRole.js';
import { validate } from '../../middleware/validate.js';
import { boundedText } from '../../shared/schemas.js';

const approvalBody = z.object({ textSha256: z.string().regex(/^[0-9a-f]{64}$/), reason: boundedText({ min: 10, max: 400 }) }).strict();

export function createLegalTextRouter({ legalTextService, authService, authenticate, config }) {
  const router = Router();
  const admin = requireStaffRole({ authService, config }, 'ADMIN');

  router.get('/legal', loginRateLimit(300, { skipSuccessfulRequests: false }), async (_req, res) => {
    res.json(await legalTextService.getPublished());
  });

  router.get('/staff/legal', authenticate, admin, async (_req, res) => {
    res.json(await legalTextService.getForStaff());
  });

  router.post('/staff/legal/approval', authenticate, admin, validate({ body: approvalBody }), async (req, res) => {
    res.status(201).json(await legalTextService.approve({ actorUserId: req.auth.userId, ...req.valid.body, requestId: req.id }));
  });

  return router;
}
