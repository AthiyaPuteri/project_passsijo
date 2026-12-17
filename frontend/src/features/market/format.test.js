import { describe, expect, it } from 'vitest';
import { formatAge } from './format.js';

describe('formatAge', () => {
  it.each([[0, '0 detik'], [45, '45 detik'], [59, '59 detik'], [60, '1 menit'], [300, '5 menit'], [3599, '59 menit'], [3600, '1 jam'], [90000, '25 jam']])('%i s is "%s"', (seconds, words) => expect(formatAge(seconds)).toBe(words));
  it.each([null, undefined, -1, 1.5, '60', Number.NaN, Infinity])('%j is null (no invented age)', (value) => expect(formatAge(value)).toBeNull());
});
