/**
 * Rate limits: how often one IP address may call the sign-in routes, and how often one signed-in user may
 * call everything else. (The education chatbot has its own, stricter limits: see education.limiter.js.)
 *
 * The sign-in limit is the first line of defence against password guessing. The second line is the per-account
 * lock in the database (LOGIN_MAX_FAILED_ATTEMPTS).
 *
 * Note: the counters live in this process's memory. With more than one API instance, each instance
 * counts separately; a shared store (or gateway limit) is needed before scaling out.
 */
import { rateLimit } from 'express-rate-limit';
import { AppError } from '../shared/errors.js';

const tooMany = (message) => (_req, _res, next) => next(new AppError(429, 'TOO_MANY_REQUESTS', message));

/** `options` are options of express-rate-limit that differ on one route. */
export function loginRateLimit(maxPer15Minutes, options = {}) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: maxPer15Minutes,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    // Only failed attempts count: people on one Wi-Fi share one address, and the account lock and the
    // 5 tries per code already stop guessing (counting successes locked out the 7th person in a room).
    skipSuccessfulRequests: true,
    ...options,
    // express-rate-limit already sets Retry-After to the time left in this client's window.
    handler: tooMany('Too many attempts. Please wait and try again.'),
  });
}

/**
 * Per signed-in user per minute, over all their devices: changes (orders, uploads, posts) and reads (search,
 * lists) are counted apart. It runs right after `authenticate`, so a refused request has changed nothing.
 */
export function userRateLimit({ writesPerMin, readsPerMin }) {
  const isRead = (req) => req.method === 'GET' || req.method === 'HEAD';
  return rateLimit({
    windowMs: 60 * 1000,
    limit: (req) => (isRead(req) ? readsPerMin : writesPerMin),
    keyGenerator: (req) => `${req.auth.userId}:${isRead(req) ? 'read' : 'write'}`,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: tooMany('Too many requests. Please wait and try again.'),
  });
}
