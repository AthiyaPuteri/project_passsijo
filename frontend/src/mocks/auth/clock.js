import { parseUtcInstant } from '../../utils/dates.js';

/**
 * The clock of the mock authentication, under the control of tests and developers (same idea as the injectable clock
 * of orderSimulation.js, which is not touched).
 *
 *   now()        milliseconds. By default the real time, so a development session behaves like real life.
 *   set(time)    FREEZE the clock at a moment (milliseconds, or a UTC time such as "2026-12-14T08:00:00Z").
 *   advance(ms)  move forward by a whole number of milliseconds (a frozen clock stays frozen).
 *   reset()      back to the real time.
 *
 * Everything that expires (access token, refresh token and session, a verification code, an account lock) compares
 * against this clock, so a test can pass the end of any of them in one call, without timers.
 */

let frozenAt = null;
let offsetMs = 0;

function toMilliseconds(time) {
  const ms = typeof time === 'string' ? (parseUtcInstant(time)?.getTime() ?? Number.NaN) : time;
  if (typeof ms !== 'number' || !Number.isFinite(ms)) throw new RangeError('A time must be milliseconds or a UTC time such as "2026-12-14T08:00:00Z".');
  return ms;
}

export const authClock = Object.freeze({
  now: () => (frozenAt !== null ? frozenAt : Date.now() + offsetMs),

  /** @returns {string} now as a UTC time ending in Z, without milliseconds */
  nowIso() {
    return new Date(authClock.now()).toISOString().replace(/\.\d{3}Z$/, 'Z');
  },

  set(time) {
    frozenAt = toMilliseconds(time);
  },

  advance(milliseconds) {
    if (!Number.isInteger(milliseconds) || milliseconds < 0) throw new RangeError('advance() needs a whole number of milliseconds, zero or more.');
    if (frozenAt !== null) frozenAt += milliseconds;
    else offsetMs += milliseconds;
  },

  reset() {
    frozenAt = null;
    offsetMs = 0;
  },

  get frozen() {
    return frozenAt !== null;
  },
});

/** An instant (UTC text, ending in Z) that is `seconds` after `fromMs`. */
export const isoAfter = (fromMs, seconds) => new Date(fromMs + seconds * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z');
