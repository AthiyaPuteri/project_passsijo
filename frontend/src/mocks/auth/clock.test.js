import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { authClock, isoAfter } from './clock.js';

beforeEach(() => authClock.reset());
afterEach(() => authClock.reset());

describe('the mock clock', () => {
  it('follows the real time by default', () => {
    const before = Date.now();
    const now = authClock.now();
    expect(now).toBeGreaterThanOrEqual(before);
    expect(now).toBeLessThanOrEqual(Date.now());
    expect(authClock.frozen).toBe(false);
  });

  it('set() freezes it at a moment, given as milliseconds or as a UTC time', () => {
    authClock.set('2026-12-14T08:00:00Z');
    expect(authClock.now()).toBe(Date.parse('2026-12-14T08:00:00Z'));
    expect(authClock.frozen).toBe(true);
    authClock.set(1_000);
    expect(authClock.now()).toBe(1_000);
  });

  it('a frozen clock does not move by itself', async () => {
    authClock.set('2026-12-14T08:00:00Z');
    await new Promise((resolve) => setTimeout(resolve, 15));
    expect(authClock.now()).toBe(Date.parse('2026-12-14T08:00:00Z'));
  });

  it('advance() moves a frozen clock forward by exactly that much', () => {
    authClock.set('2026-12-14T08:00:00Z');
    authClock.advance(900_000);
    expect(authClock.nowIso()).toBe('2026-12-14T08:15:00Z');
    authClock.advance(0);
    expect(authClock.nowIso()).toBe('2026-12-14T08:15:00Z');
  });

  it('advance() on the real clock shifts it forward and it keeps running', async () => {
    const before = Date.now();
    authClock.advance(60_000);
    expect(authClock.now()).toBeGreaterThanOrEqual(before + 60_000);
    expect(authClock.frozen).toBe(false);
    const first = authClock.now();
    await new Promise((resolve) => setTimeout(resolve, 15));
    expect(authClock.now()).toBeGreaterThan(first);
  });

  it('reset() returns to the real time', () => {
    authClock.set(5);
    authClock.advance(10);
    authClock.reset();
    expect(authClock.frozen).toBe(false);
    expect(Math.abs(authClock.now() - Date.now())).toBeLessThan(50);
  });

  it('nowIso() is a UTC time ending in Z without milliseconds', () => {
    authClock.set('2026-12-14T08:00:00.789Z');
    expect(authClock.nowIso()).toBe('2026-12-14T08:00:00Z');
  });

  it.each([[undefined], [null], ['yesterday'], ['2026-12-14T08:00:00+07:00'], [Number.NaN], [Number.POSITIVE_INFINITY], [{}]])('set() refuses %j', (time) => {
    expect(() => authClock.set(time)).toThrow(RangeError);
  });

  it.each([[-1], [1.5], ['10'], [undefined], [Number.NaN]])('advance() refuses %j', (milliseconds) => {
    expect(() => authClock.advance(milliseconds)).toThrow(RangeError);
  });

  it('a refused call changes nothing', () => {
    authClock.set(100);
    expect(() => authClock.set('nope')).toThrow(RangeError);
    expect(() => authClock.advance(-5)).toThrow(RangeError);
    expect(authClock.now()).toBe(100);
  });

  it('isoAfter() adds seconds to a moment', () => {
    expect(isoAfter(Date.parse('2026-12-14T08:00:00Z'), 900)).toBe('2026-12-14T08:15:00Z');
    expect(isoAfter(Date.parse('2026-12-14T08:00:00Z'), 0)).toBe('2026-12-14T08:00:00Z');
  });

  it('is its own clock: the order simulation of Batch 5 is untouched', async () => {
    const { elapsedMs, resetOrderSimulation } = await import('../orderSimulation.js');
    let moment = 1_000_000;
    resetOrderSimulation({ now: () => moment });
    authClock.set(5);
    authClock.advance(10_000_000);
    moment += 2_000;
    expect(elapsedMs()).toBe(2_000);
    resetOrderSimulation();
  });
});
