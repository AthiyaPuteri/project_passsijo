/**
 * Protects cookie-based routes (/auth/refresh, /auth/logout and /auth/password) against cross-site requests.
 *
 * Browsers send the refresh-token cookie automatically. If a request carries an `Origin` header,
 * it must be one of CORS_ORIGINS. Together with the SameSite=Strict cookie this stops another
 * website from using a signed-in user's cookie. Requests without an Origin header (mobile app,
 * curl, tests) pass, because they cannot carry a browser cookie by accident.
 */
import { forbidden } from '../shared/errors.js';

export function requireAllowedOrigin(allowedOrigins) {
  return (req, _res, next) => {
    const origin = req.headers.origin;
    if (origin && !allowedOrigins.includes(origin)) {
      return next(forbidden('ORIGIN_NOT_ALLOWED', 'This request came from a website that is not allowed.'));
    }
    return next();
  };
}
