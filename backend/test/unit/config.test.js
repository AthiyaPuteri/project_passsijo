import { resolve } from 'node:path';
import { loadConfig } from '../../src/config.js';
import { TEST_ENV } from '../helpers/testConfig.js';

const PRODUCTION_ENV = { ...TEST_ENV, NODE_ENV: 'production', BCRYPT_COST: '12' };

describe('loadConfig', () => {
  test('reads a valid environment', () => {
    const config = loadConfig(TEST_ENV);
    expect(config.bionsEnv).toBe('TEST');
    expect(config.http.port).toBe(3000);
    expect(config.http.corsOrigins).toEqual(['http://localhost:5173']);
    expect(config.auth.jwtSecret).toHaveLength(32);
    expect(config.auth.accessTokenTtlSeconds).toBe(900);
    expect(Object.isFrozen(config)).toBe(true);
  });

  test('lists every missing required value at once', () => {
    const { DB_USER: _u, DB_PASSWORD: _p, JWT_SECRET_HEX: _s, ...env } = TEST_ENV;
    expect(() => loadConfig(env)).toThrow(/DB_USER is required[\s\S]*DB_PASSWORD is required[\s\S]*JWT_SECRET_HEX/);
  });

  test('rejects a short JWT secret', () => {
    expect(() => loadConfig({ ...TEST_ENV, JWT_SECRET_HEX: 'abcd' })).toThrow(/at least 32 bytes/);
  });

  test('runs in UTC: TZ may be left out or UTC, nothing else', () => {
    expect(loadConfig(TEST_ENV).timeZone).toBe('UTC');
    expect(loadConfig({ ...TEST_ENV, TZ: 'UTC' }).timeZone).toBe('UTC');
    expect(loadConfig({ ...TEST_ENV, TZ: 'Etc/UTC' }).timeZone).toBe('UTC');
    expect(() => loadConfig({ ...TEST_ENV, TZ: 'Asia/Jakarta' })).toThrow(/TZ must be UTC/);
  });

  test('rejects a wildcard CORS origin', () => {
    expect(() => loadConfig({ ...TEST_ENV, CORS_ORIGINS: '*' })).toThrow(/exact origins/);
  });

  test('PAPER_PROD must use production mode', () => {
    expect(() => loadConfig({ ...TEST_ENV, BIONS_ENV: 'PAPER_PROD', NODE_ENV: 'development' })).toThrow(/NODE_ENV=production/);
  });

  test('sign-in code settings have safe defaults and limits', () => {
    const config = loadConfig(TEST_ENV);
    expect(config.auth).toMatchObject({ codeTtlSeconds: 600, codesPer15Min: 5 });
    expect(() => loadConfig({ ...TEST_ENV, SIGN_IN_CODE_TTL_SECONDS: '30' })).toThrow(/SIGN_IN_CODE_TTL_SECONDS/);
  });

  test('the tests never share the file folder of another environment, because the orphan clean-up would empty it', () => {
    const rootOf = (env) => loadConfig({ ...TEST_ENV, ...env }).storage.root;
    expect(rootOf({ NODE_ENV: 'test' })).toBe(resolve('var/files-test'));
    expect(rootOf({ NODE_ENV: 'development', BIONS_ENV: 'DEV' })).toBe(resolve('var/files'));
    expect(rootOf(PRODUCTION_ENV)).toBe(resolve('var/files'));
    expect(rootOf({ NODE_ENV: 'test', FILE_STORAGE_DIR: 'elsewhere' })).toBe(resolve('elsewhere'));
  });

  test('production turns off API docs and turns on secure cookies', () => {
    const config = loadConfig(PRODUCTION_ENV);
    expect(config.http.docsEnabled).toBe(false);
    expect(config.auth.secureCookies).toBe(true);
  });

  test('production refuses weak password settings and web origins without https', () => {
    expect(() => loadConfig({ ...PRODUCTION_ENV, BCRYPT_COST: '11', PASSWORD_MIN_LENGTH: '14' })).toThrow(/BCRYPT_COST must be at least 12[\s\S]*PASSWORD_MIN_LENGTH must be at least 15/);
    expect(() => loadConfig({ ...PRODUCTION_ENV, CORS_ORIGINS: 'https://trade.example.com,http://trade.example.com' })).toThrow(/must use https/);
    expect(() => loadConfig({ ...PRODUCTION_ENV, CORS_ORIGINS: 'http://localhost.example.com' })).toThrow(/must use https/);
    const { BCRYPT_COST: _c, PASSWORD_MIN_LENGTH: _l, ...defaults } = { ...PRODUCTION_ENV, CORS_ORIGINS: 'https://trade.example.com' };
    expect(loadConfig(defaults).auth).toMatchObject({ bcryptCost: 12, passwordMinLength: 15 });
  });

  test('production mode with BIONS_ENV=DEV is only for the local gateway', () => {
    const { BIONS_ENV: _e, ...forgotten } = PRODUCTION_ENV; // DEV is the default
    // As in infra/compose.yml.
    expect(loadConfig({ ...forgotten, CORS_ORIGINS: 'https://localhost,http://localhost:5173' }).bionsEnv).toBe('DEV');
    for (const CORS_ORIGINS of ['https://trade.example.com', 'https://localhost,https://trade.example.com', '']) {
      expect(() => loadConfig({ ...forgotten, CORS_ORIGINS })).toThrow(/only for the local gateway/);
      expect(loadConfig({ ...forgotten, CORS_ORIGINS, BIONS_ENV: 'PAPER_PROD' }).bionsEnv).toBe('PAPER_PROD');
    }
  });

  test('TRUST_PROXY accepts false or a hop count', () => {
    expect(loadConfig({ ...TEST_ENV, TRUST_PROXY: '1' }).http.trustProxy).toBe(1);
    expect(() => loadConfig({ ...TEST_ENV, TRUST_PROXY: 'maybe' })).toThrow(/TRUST_PROXY/);
  });
});
