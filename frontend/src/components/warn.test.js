import { afterEach, describe, expect, it, vi } from 'vitest';
import { warnUnknownOption } from './warn.js';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('warnUnknownOption', () => {
  it('tells the developer which option was unknown and what was used instead', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    warnUnknownOption('Button', 'variant', 'danger', 'primary');
    expect(warn).toHaveBeenCalledWith('Button: unknown variant "danger", using "primary"');
  });

  it('can describe values that are not strings', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    warnUnknownOption('Spinner', 'size', undefined, 'md');
    expect(warn).toHaveBeenCalledWith('Spinner: unknown size "undefined", using "md"');
  });

  it('is silent outside development', () => {
    vi.stubEnv('DEV', false);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    warnUnknownOption('Button', 'variant', 'danger', 'primary');
    expect(warn).not.toHaveBeenCalled();
  });
});
