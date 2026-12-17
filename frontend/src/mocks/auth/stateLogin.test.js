import { beforeEach, describe, expect, it } from 'vitest';
import { authClock } from './clock.js';
import * as auth from './state.js';

// The state added for the sign-in handlers (Batch 8b-2): the simulated browser, the mail service, challenge endings and
// the confirmed e-mail.

const PENGGUNA_BARU = 2;
const RAKA = 1;
beforeEach(() => auth.resetAuthMock({ now: '2026-12-14T08:00:00Z' }));
const issue = () => auth.createChallenge({ userId: PENGGUNA_BARU, purpose: 'NEW_DEVICE_SIGN_IN' });

describe('the simulated browser device', () => {
  it('has one device to start with, and a challenge remembers the device that asked for it', () => {
    expect(auth.getBrowserDevice()).toBe('mock-browser-1');
    expect(issue().deviceId).toBe('mock-browser-1');
    auth.setBrowserDevice('another');
    expect(issue().deviceId).toBe('another');
  });

  it.each([[''], [null], [undefined], [5]])('refuses %j as a device', (value) => {
    expect(() => auth.setBrowserDevice(value)).toThrow(TypeError);
  });

  it('goes back to the first device on reset', () => {
    auth.setBrowserDevice('another');
    auth.resetAuthMock();
    expect(auth.getBrowserDevice()).toBe('mock-browser-1');
  });
});

describe('the simulated mail service', () => {
  it('works at first, can be made to fail, and is repaired by a reset', () => {
    expect(auth.isCodeDeliveryFailing()).toBe(false);
    auth.setCodeDeliveryFailing(true);
    expect(auth.isCodeDeliveryFailing()).toBe(true);
    auth.resetAuthMock();
    expect(auth.isCodeDeliveryFailing()).toBe(false);
  });

  it('only a real true breaks it', () => {
    auth.setCodeDeliveryFailing('yes');
    expect(auth.isCodeDeliveryFailing()).toBe(false);
  });
});

describe('expireChallengeIfDue', () => {
  it('is false while the code is valid, and true exactly once when it has run out', () => {
    const { challengeId } = issue();
    expect(auth.expireChallengeIfDue(challengeId)).toBe(false);
    authClock.advance(600_000 - 1);
    expect(auth.expireChallengeIfDue(challengeId)).toBe(false);
    authClock.advance(1);
    expect(auth.expireChallengeIfDue(challengeId)).toBe(true);
    expect(auth.expireChallengeIfDue(challengeId)).toBe(false); // from now on it is simply "ended"
    expect(auth.getChallenge(challengeId).status).toBe('EXPIRED');
  });

  it('does nothing for a challenge that already ended, or is unknown', () => {
    const { challengeId } = issue();
    auth.markChallengeVerified(challengeId);
    authClock.advance(700_000);
    expect(auth.expireChallengeIfDue(challengeId)).toBe(false);
    expect(auth.getChallenge(challengeId).status).toBe('VERIFIED');
    expect(auth.expireChallengeIfDue('nope')).toBe(false);
    expect(auth.expireChallengeIfDue(undefined)).toBe(false);
  });
});

describe('cancelChallenge', () => {
  it('ends a pending challenge, once', () => {
    const { challengeId } = issue();
    expect(auth.cancelChallenge(challengeId)).toBe(true);
    expect(auth.getChallenge(challengeId).status).toBe('CANCELED');
    expect(auth.cancelChallenge(challengeId)).toBe(false);
  });

  it('does not touch a challenge that is already over, or an unknown one', () => {
    const { challengeId } = issue();
    auth.markChallengeVerified(challengeId);
    expect(auth.cancelChallenge(challengeId)).toBe(false);
    expect(auth.getChallenge(challengeId).status).toBe('VERIFIED');
    expect(auth.cancelChallenge('nope')).toBe(false);
  });
});

describe('the confirmed e-mail address', () => {
  it('a user as they stand now: the fixture, plus a confirmed address once a right code was entered', () => {
    expect(auth.getMockUser(PENGGUNA_BARU).emailVerified).toBe(false);
    auth.markEmailVerified(PENGGUNA_BARU);
    expect(auth.getMockUser(PENGGUNA_BARU).emailVerified).toBe(true);
    expect(auth.getMockUser(RAKA).emailVerified).toBe(true);
  });

  it('never changes the fixture, and a reset forgets it', async () => {
    const { findMockUserById } = await import('./users.js');
    auth.markEmailVerified(PENGGUNA_BARU);
    expect(findMockUserById(PENGGUNA_BARU).emailVerified).toBe(false);
    auth.resetAuthMock();
    expect(auth.getMockUser(PENGGUNA_BARU).emailVerified).toBe(false);
  });

  it('an unknown user is null and is ignored', () => {
    expect(auth.getMockUser(99)).toBeNull();
    auth.markEmailVerified(99);
    expect(auth.getMockUser(99)).toBeNull();
  });
});
