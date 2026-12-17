import { describe, expect, it } from 'vitest';
import { runName } from './runs.js';

describe('runName', () => {
  it('uses the account\'s own number, and never shows the id', () => {
    expect(runName({ paperRunId: 41, runNumber: 2 })).toBe('Run 2');
    expect(runName({ paperRunId: 41, runNumber: null })).toBe('Run');
    expect(runName({ paperRunId: 41 })).toBe('Run');
  });
});
