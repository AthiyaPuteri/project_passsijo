// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const text = readFileSync(join(import.meta.dirname, 'LoginPage.jsx'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

describe('Batch 8e-1 scope of the login screen', () => {
  it('imports no authentication service, store, transport or mock, and starts no request', () => {
    const imports = [...text.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
    expect(imports.sort()).toEqual(['../../components/index.js', '../../services/authErrors.js', '../../utils/dates.js', 'react']);
    expect(text).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|getAuthApi|useAuthStore|mocks\//);
  });

  it('stores nothing in the browser and starts no timers', () => {
    expect(text).not.toMatch(/localStorage|sessionStorage|document\.cookie|indexedDB/);
    expect(text).not.toMatch(/\bset(Timeout|Interval)\s*\(/);
  });

  it('has no OTP screen, no sign-out and no bypass', () => {
    expect(text).not.toMatch(/verify-device|verifyCode|signOut|logout|setSession|markAnonymous|requireVerification/i);
  });
});
