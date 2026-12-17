import { describe, expect, it } from 'vitest';
import { DIRECTION_TONE_CLASS, directionToneClass } from './direction.js';

describe('directionToneClass', () => {
  it('colours gains, losses and zero', () => {
    expect(directionToneClass('150.00')).toBe(DIRECTION_TONE_CLASS.up);
    expect(directionToneClass('-15.00')).toBe(DIRECTION_TONE_CLASS.down);
    expect(directionToneClass('0.00')).toBe(DIRECTION_TONE_CLASS.flat);
  });

  it('never gives unknown data a gain or loss colour', () => {
    for (const value of [null, undefined, '', 'abc', '1', 5]) {
      expect(directionToneClass(value)).toBe('text-ink-2');
    }
  });

  it('keeps gain and loss visibly different', () => {
    expect(DIRECTION_TONE_CLASS.up).not.toBe(DIRECTION_TONE_CLASS.down);
  });
});
