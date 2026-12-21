import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  API_MODES,
  ConfigError,
  DEFAULT_MOCK_API_BASE_URL,
  getConfig,
  normalizeApiBaseUrl,
  parseBoolean,
  parseConfig,
} from './config.js';

afterEach(() => {
  vi.unstubAllEnvs();
});

const VALID_REAL = {
  DEV: false,
  PROD: true,
  VITE_API_MODE: 'real',
  VITE_API_BASE_URL: '/api/v1',
  VITE_APP_ENV: 'production',
  VITE_ENABLE_AI: 'false',
  VITE_ENABLE_PUSH: 'false',
};

function problemsOf(env) {
  try {
    parseConfig(env);
  } catch (error) {
    expect(error).toBeInstanceOf(ConfigError);
    return error.problems;
  }
  throw new Error('expected parseConfig to throw a ConfigError');
}

describe('parseBoolean (explicit, never Boolean(value))', () => {
  it.each(['true', 'TRUE', ' True ', '1'])('%j is true', (value) => {
    expect(parseBoolean(value)).toBe(true);
  });

  it.each(['false', 'FALSE', ' False ', '0'])('%j is false (the string "false" must not be truthy)', (value) => {
    expect(parseBoolean(value)).toBe(false);
  });

  it.each([undefined, null, '', '   '])('%j means "not set"', (value) => {
    expect(parseBoolean(value)).toBeUndefined();
  });

  it.each(['yes', 'no', 'on', 'off', '2', '-1', 'truee', 'null', 't', 'y'])('%j is rejected', (value) => {
    expect(() => parseBoolean(value)).toThrow(TypeError);
  });

  it.each([true, false, 1, 0, {}, []])('a non-string value (%j) is rejected, not coerced', (value) => {
    expect(() => parseBoolean(value)).toThrow(TypeError);
  });
});

describe('normalizeApiBaseUrl', () => {
  it.each([
    ['/api/v1', '/api/v1'],
    ['/api/v1/', '/api/v1'],
    ['/api/v1///', '/api/v1'],
    ['  /api/v1  ', '/api/v1'],
    ['/', ''],
    ['https://api.example.com/api/v1/', 'https://api.example.com/api/v1'],
    ['http://localhost:3000/api/v1', 'http://localhost:3000/api/v1'],
    ['https://api.example.com', 'https://api.example.com'],
  ])('accepts %j as %j', (input, expected) => {
    expect(normalizeApiBaseUrl(input)).toBe(expected);
  });

  it.each([
    '/api/%2e%2e',
    '/api/%2E%2E/x',
    '/api%2fv1',
    '/api%5cv1',
    'https://api.example.com/%2e/x',
    'https://api.example.com/a%2Fb',
  ])('rejects encoded dots and separators in the base: %j', (input) => {
    expect(normalizeApiBaseUrl(input)).toBeNull();
  });

  it.each([
    'https://host:abc/api',
    'http://host:99999/api',
    'api/v1',
    '//evil.example/api',
    'ftp://host/api',
    'javascript:alert(1)',
    'https://user:secret@host/api',
    '/api/v1?x=1',
    '/api/v1#top',
    'https://host/api?x=1',
    '/api/../admin',
    '/api v1',
    '/api\\v1',
    '',
    'https://',
  ])('rejects %j', (input) => {
    expect(normalizeApiBaseUrl(input)).toBeNull();
  });
});

describe('parseConfig: valid environments', () => {
  it('reads a complete real-mode configuration', () => {
    expect(parseConfig(VALID_REAL)).toEqual({
      apiMode: 'real',
      isMock: false,
      isReal: true,
      apiBaseUrl: '/api/v1',
      appEnv: 'production',
      features: { ai: false, push: false, orderSubmission: false },
    });
  });

  it('reads the values of .env.example (mock mode)', () => {
    const config = parseConfig({
      DEV: true,
      VITE_API_BASE_URL: '/api/v1',
      VITE_API_MODE: 'mock',
      VITE_APP_ENV: 'development',
      VITE_ENABLE_AI: 'false',
      VITE_ENABLE_PUSH: 'false',
    });
    expect(config.isMock).toBe(true);
    expect(config.isReal).toBe(false);
    expect(config.appEnv).toBe('development');
  });

  it('a fresh development checkout without any .env works in mock mode', () => {
    expect(parseConfig({ DEV: true })).toEqual({
      apiMode: 'mock',
      isMock: true,
      isReal: false,
      apiBaseUrl: DEFAULT_MOCK_API_BASE_URL,
      appEnv: 'development',
      features: { ai: false, push: false, orderSubmission: false },
    });
  });

  it('mock mode with an empty base URL uses the documented default, never a localhost address', () => {
    const config = parseConfig({ ...VALID_REAL, VITE_API_MODE: 'mock', VITE_API_BASE_URL: '' });
    expect(config.apiBaseUrl).toBe('/api/v1');
  });

  it('strips a trailing slash from the base URL', () => {
    expect(parseConfig({ ...VALID_REAL, VITE_API_BASE_URL: 'https://api.example.com/api/v1/' }).apiBaseUrl).toBe(
      'https://api.example.com/api/v1',
    );
  });

  it.each([
    ['DEV', 'development'],
    ['dev', 'development'],
    ['Development', 'development'],
    ['test', 'test'],
    ['STAGING', 'staging'],
    [' prod ', 'production'],
    ['production', 'production'],
  ])('VITE_APP_ENV %j means %s', (input, expected) => {
    expect(parseConfig({ ...VALID_REAL, VITE_APP_ENV: input }).appEnv).toBe(expected);
  });

  it('is case-insensitive for the API mode', () => {
    expect(parseConfig({ ...VALID_REAL, VITE_API_MODE: ' REAL ' }).apiMode).toBe('real');
  });

  it('returns a frozen object and does not modify the environment it reads', () => {
    const env = Object.freeze({ ...VALID_REAL });
    const config = parseConfig(env);
    expect(Object.isFrozen(config)).toBe(true);
    expect(Object.isFrozen(config.features)).toBe(true);
    expect(env.VITE_API_BASE_URL).toBe('/api/v1');
  });

  it('ignores variables it does not know, including secrets that should not be there', () => {
    const config = parseConfig({ ...VALID_REAL, VITE_SOMETHING_ELSE: 'x', DB_PASSWORD: 'nope' });
    expect(JSON.stringify(config)).not.toContain('nope');
  });
});

describe('parseConfig: boolean feature flags', () => {
  it('"true" and "1" enable a flag', () => {
    expect(parseConfig({ ...VALID_REAL, VITE_ENABLE_AI: 'true', VITE_ENABLE_PUSH: '1' }).features).toEqual({ ai: true, push: true, orderSubmission: false });
  });

  it('"false" and "0" disable a flag (the string "false" does not enable anything)', () => {
    expect(parseConfig({ ...VALID_REAL, VITE_ENABLE_AI: 'false', VITE_ENABLE_PUSH: '0' }).features).toEqual({ ai: false, push: false, orderSubmission: false });
  });

  it('an unset flag is off', () => {
    const env = { ...VALID_REAL };
    delete env.VITE_ENABLE_AI;
    delete env.VITE_ENABLE_PUSH;
    expect(parseConfig(env).features).toEqual({ ai: false, push: false, orderSubmission: false });
  });

  it('an invalid boolean is an error that names the variable', () => {
    const problems = problemsOf({ ...VALID_REAL, VITE_ENABLE_AI: 'yes' });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('VITE_ENABLE_AI');
    expect(problems[0]).toContain('"yes"');
  });
});

describe('parseConfig: invalid or missing environment', () => {
  it('production build without mode and environment reports both', () => {
    const problems = problemsOf({ DEV: false, PROD: true, VITE_API_BASE_URL: '/api/v1' });
    expect(problems.join('\n')).toContain('VITE_API_MODE is required');
    expect(problems.join('\n')).toContain('VITE_APP_ENV is required');
  });

  it('real mode without a base URL fails instead of falling back to a developer address', () => {
    const problems = problemsOf({ ...VALID_REAL, VITE_API_BASE_URL: '' });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('VITE_API_BASE_URL is required');
    expect(problems[0]).not.toContain('localhost');
  });

  it('real mode with the base URL missing entirely fails too', () => {
    const env = { ...VALID_REAL };
    delete env.VITE_API_BASE_URL;
    expect(problemsOf(env)[0]).toContain('VITE_API_BASE_URL is required');
  });

  it('an unknown API mode is rejected', () => {
    const problems = problemsOf({ ...VALID_REAL, VITE_API_MODE: 'live' });
    expect(problems[0]).toContain('VITE_API_MODE must be "mock" or "real"');
  });

  it('an unknown environment name is rejected', () => {
    const problems = problemsOf({ ...VALID_REAL, VITE_APP_ENV: 'qa-lab' });
    expect(problems[0]).toContain('VITE_APP_ENV must be one of');
  });

  it.each(['api/v1', '//evil.example/x', 'ftp://host/x', '/a?b=1'])('rejects the base URL %j', (value) => {
    expect(problemsOf({ ...VALID_REAL, VITE_API_BASE_URL: value })[0]).toContain('VITE_API_BASE_URL must be');
  });

  it('never prints a rejected base URL, because a URL may contain credentials by mistake', () => {
    const problems = problemsOf({ ...VALID_REAL, VITE_API_BASE_URL: 'https://admin:hunter2@host/api' });
    expect(problems.join('\n')).not.toContain('hunter2');
    expect(problems.join('\n')).not.toContain('admin');
  });

  it('reports every problem at once, in one error', () => {
    let caught;
    try {
      parseConfig({ DEV: false, VITE_API_MODE: 'live', VITE_APP_ENV: 'moon', VITE_API_BASE_URL: 'nope', VITE_ENABLE_AI: 'maybe', VITE_ENABLE_PUSH: '2' });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ConfigError);
    expect(caught.problems).toHaveLength(5);
    expect(caught.message).toContain('Invalid frontend configuration');
    for (const name of ['VITE_API_MODE', 'VITE_APP_ENV', 'VITE_API_BASE_URL', 'VITE_ENABLE_AI', 'VITE_ENABLE_PUSH']) {
      expect(caught.message).toContain(name);
    }
  });

  it('tolerates a missing environment object by treating it as an empty production environment', () => {
    expect(problemsOf(undefined).length).toBeGreaterThan(0);
  });

  it('API_MODES lists exactly mock and real', () => {
    expect(API_MODES).toEqual(['mock', 'real']);
  });
});

describe('getConfig reads import.meta.env', () => {
  it('uses the Vite environment of the running app', () => {
    vi.stubEnv('VITE_API_MODE', 'real');
    vi.stubEnv('VITE_API_BASE_URL', '/api/v1');
    vi.stubEnv('VITE_APP_ENV', 'staging');
    vi.stubEnv('VITE_ENABLE_PUSH', 'true');
    const config = getConfig();
    expect(config.isReal).toBe(true);
    expect(config.appEnv).toBe('staging');
    expect(config.features.push).toBe(true);
  });

  it('throws a ConfigError when the real environment is invalid', () => {
    vi.stubEnv('VITE_API_MODE', 'real');
    vi.stubEnv('VITE_API_BASE_URL', '');
    expect(() => getConfig()).toThrow(ConfigError);
  });
});

describe('VITE_ENABLE_ORDER_SUBMISSION (Batch 17b-PM)', () => {
  it('is OFF when it is missing, empty or false, in every mode and environment', () => {
    for (const env of [VALID_REAL, { ...VALID_REAL, VITE_APP_ENV: 'production' }, { ...VALID_REAL, VITE_APP_ENV: 'development' }, { ...VALID_REAL, VITE_API_MODE: 'mock' }]) {
      expect(parseConfig(env).features.orderSubmission).toBe(false);
      expect(parseConfig({ ...env, VITE_ENABLE_ORDER_SUBMISSION: '' }).features.orderSubmission).toBe(false);
      expect(parseConfig({ ...env, VITE_ENABLE_ORDER_SUBMISSION: 'false' }).features.orderSubmission).toBe(false);
    }
    expect(parseConfig({ DEV: true }).features.orderSubmission).toBe(false);
  });
  it('is ON only when it is explicitly true (or 1)', () => {
    expect(parseConfig({ ...VALID_REAL, VITE_API_MODE: 'mock', VITE_ENABLE_ORDER_SUBMISSION: 'true' }).features.orderSubmission).toBe(true);
    expect(parseConfig({ ...VALID_REAL, VITE_ENABLE_ORDER_SUBMISSION: '1' }).features.orderSubmission).toBe(true);
  });
  it('a value that is not a boolean is a configuration problem, never a silent "on"', () => {
    expect(() => parseConfig({ ...VALID_REAL, VITE_ENABLE_ORDER_SUBMISSION: 'yes' })).toThrow(/VITE_ENABLE_ORDER_SUBMISSION/);
  });
});
